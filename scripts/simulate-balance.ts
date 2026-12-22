import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { resolve } from 'node:path'
import { applyCommand, createGameFromScenario, loadGameData, runAllPendingAiTurns } from '../src/core'
import type { DifficultyLevel, ScenarioDef } from '../src/core'

const TOTAL_MATCHES = Number(process.env.BALANCE_MATCHES ?? 500)
const SCENARIO_ID = process.env.BALANCE_SCENARIO ?? 'm2_mvp'
const DIFFICULTY = (process.env.BALANCE_DIFFICULTY ?? 'normal') as DifficultyLevel
const OUT_PATH = process.env.BALANCE_OUT ?? resolve(process.cwd(), 'docs', 'balanceamento.md')

const data = loadGameData()
const tribes = data.tribeList

// Cenário real: a Partida Padrão de 60 turnos, com todas as vitórias habilitadas.
const simScenario: ScenarioDef = data.scenarios[SCENARIO_ID]!
const PLAYERS_PER_MATCH = simScenario.aiCount + 1
const MAX_TURNS_PER_SIM = simScenario.maxTurns

// Pré-calcula todos os 500 pods de forma determinística e perfeitamente balanceada
function buildAllPods(total: number): string[][] {
  const counts: Record<string, number> = Object.fromEntries(tribes.map(t => [t.id, 0]))
  const pods: string[][] = []
  for (let m = 0; m < total; m += 1) {
    const ordered = [...tribes].sort((a, b) => {
      const diff = counts[a.id]! - counts[b.id]!
      if (diff !== 0) return diff
      const ha = (a.id.charCodeAt(0) * 31 + m * 17 + a.code.charCodeAt(1) * 13 + a.id.length * 7) % 997
      const hb = (b.id.charCodeAt(0) * 31 + m * 17 + b.code.charCodeAt(1) * 13 + b.id.length * 7) % 997
      return ha - hb
    })
    const pod = ordered.slice(0, PLAYERS_PER_MATCH).map(t => t.id)
    for (const id of pod) counts[id] = (counts[id] ?? 0) + 1
    pods.push(pod)
  }
  return pods
}

const RUN_DATE = process.env.BALANCE_DATE ?? new Date().toISOString().slice(0, 10)
const CRITERION_PLACEHOLDER = '__CRITERIO__'

const MARKERS: Record<string, string> = {
  coalizao: 'Coalizão',
  invasao: 'Invasão Estrangeira',
  saqueadores: 'Saqueadores',
  ira: 'Ira da Mata',
  revolta: 'revolta',
  fome: 'fome',
}
/** Medição feita antes da Reforma 4X (regras e IA antigas) com este mesmo roteiro: 500 partidas no cenário m2_mvp. */
const BASELINE = {
  popT60: 12.95,
  citiesT60: 1.64,
  victories: 'Dominação 15,2% · Hegemonia Econômica 20,6% · Guardião 5,6% · Pontuação 58,6%',
}
function pctDiff(now: number, before: number): string {
  const d = ((now - before) / before) * 100
  return `${now.toFixed(2)} contra ${before.toFixed(2)} (${d >= 0 ? '+' : ''}${d.toFixed(1)}%)`
}

function countMarkers(texts: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, needle] of Object.entries(MARKERS)) out[k] = texts.filter(t => t.includes(needle)).length
  return out
}

interface MatchSummary {
  turns: number
  victoryType: string
  winnerTribeId: string
  entries: Array<{ tribeId: string; score: number; cities: number; population: number; alive: boolean }>
  logKinds: Record<string, number>
  /** Partida que parou sem terminar (comando recusado ou laço de segurança): não pode acontecer. */
  stuck: boolean
  /** População média das capitais no começo do turno 12 (meta: perto de 4). */
  capitalPopT12: number | null
}

function runWorkerRange(start: number, end: number): void {
  const pods = buildAllPods(TOTAL_MATCHES)
  const results: MatchSummary[] = []
  for (let m = start; m < end; m += 1) {
    const pod = pods[m]!
    let state = createGameFromScenario(
      simScenario,
      { seed: `bal-m4-${m + 1}`, playerTribeId: pod[0]!, aiTribeIds: pod.slice(1), difficulty: DIFFICULTY },
      data,
    )
    ;(state.players[0] as { isHuman: boolean }).isHuman = false

    let safety = 0
    let capitalPopT12: number | null = null
    while (state.phase === 'playing' && safety < MAX_TURNS_PER_SIM * PLAYERS_PER_MATCH + 24) {
      safety += 1
      if (capitalPopT12 === null && state.turn >= 12) {
        const capitals = Object.values(state.cities).filter(c => c.isCapital)
        capitalPopT12 = capitals.length > 0 ? capitals.reduce((a, c) => a + c.population, 0) / capitals.length : 0
      }
      state = runAllPendingAiTurns(state, data).state
      if (state.phase === 'playing') {
        const cur = state.players[state.activePlayerIndex]!
        const res = applyCommand(state, { type: 'END_TURN', playerId: cur.id }, data)
        if (res.error) break
        state = res.state
      }
    }

    const winner =
      state.players.find(p => p.id === state.winnerId)
      ?? [...state.players].sort((a, b) => b.score - a.score)[0]!

    results.push({
      turns: state.turn,
      victoryType: state.victoryType ?? 'pontuacao',
      winnerTribeId: winner.tribeId,
      entries: state.players.map(pl => ({
        tribeId: pl.tribeId,
        score: pl.score,
        cities: Object.values(state.cities).filter(c => c.ownerId === pl.id).length,
        population: Object.values(state.cities).filter(c => c.ownerId === pl.id).reduce((a, c) => a + c.population, 0),
        alive: pl.alive,
      })),
      logKinds: countMarkers(state.log.map(l => l.text)),
      stuck: state.phase === 'playing',
      capitalPopT12,
    })
  }
  process.stdout.write(`__RES__${JSON.stringify(results)}\n`)
}

async function runCoordinator(): Promise<void> {
  const t0 = Date.now()
  const workerCount = Math.min(12, Math.max(2, cpus().length - 2))
  const chunk = Math.ceil(TOTAL_MATCHES / workerCount)
  const scriptPath = resolve(process.cwd(), 'scripts', 'simulate-balance.ts')
  const tsxBin = resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs')

  const promises: Promise<MatchSummary[]>[] = []
  for (let w = 0; w < workerCount; w += 1) {
    const start = w * chunk
    const end = Math.min(TOTAL_MATCHES, start + chunk)
    if (start >= end) break
    promises.push(
      new Promise((res, rej) => {
        const child = spawn(process.execPath, [tsxBin, scriptPath, '--worker', String(start), String(end)], {
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        let out = ''
        let err = ''
        child.stdout.on('data', d => { out += d.toString() })
        child.stderr.on('data', d => { err += d.toString() })
        child.on('close', code => {
          if (code !== 0) return rej(new Error(`Worker ${start}-${end} falhou (${code}): ${err}`))
          const marker = out.lastIndexOf('__RES__')
          if (marker < 0) return rej(new Error(`Worker ${start}-${end} sem payload: ${out.slice(0, 200)}`))
          res(JSON.parse(out.slice(marker + 7)) as MatchSummary[])
        })
      }),
    )
  }

  console.log(`Iniciando simulação de ${TOTAL_MATCHES} partidas IA vs IA em ${promises.length} workers paralelos...`)
  const allParts = await Promise.all(promises)
  const allMatches = allParts.flat()

  interface TribeStat {
    id: string
    code: string
    name: string
    region: string
    appearances: number
    wins: number
    totalScore: number
    totalCities: number
  }
  const stats: Record<string, TribeStat> = {}
  for (const tr of tribes) {
    stats[tr.id] = {
      id: tr.id,
      code: tr.code,
      name: tr.name,
      region: tr.region,
      appearances: 0,
      wins: 0,
      totalScore: 0,
      totalCities: 0,
    }
  }

  let dominationTotal = 0
  let economicTotal = 0
  let guardianTotal = 0
  let scoreTotal = 0
  let totalTurns = 0
  let fullMatches = 0
  let fullPop = 0
  let fullCities = 0
  let fullPlayers = 0
  let allPop = 0
  let allPlayers = 0
  let stuckTotal = 0
  let capT12Sum = 0
  let capT12Count = 0
  const markerTotals: Record<string, number> = {}
  const markerMatches: Record<string, number> = {}

  for (const m of allMatches) {
    totalTurns += m.turns
    if (m.stuck) stuckTotal += 1
    if (typeof m.capitalPopT12 === 'number') {
      capT12Sum += m.capitalPopT12
      capT12Count += 1
    }
    if (m.victoryType === 'dominacao') dominationTotal += 1
    else if (m.victoryType === 'economica') economicTotal += 1
    else if (m.victoryType === 'guardiao') guardianTotal += 1
    else scoreTotal += 1
    for (const [k, v] of Object.entries(m.logKinds ?? {})) {
      markerTotals[k] = (markerTotals[k] ?? 0) + v
      if (v > 0) markerMatches[k] = (markerMatches[k] ?? 0) + 1
    }
    const reachedEnd = m.turns >= MAX_TURNS_PER_SIM
    if (reachedEnd) fullMatches += 1
    for (const e of m.entries) {
      allPop += e.population
      allPlayers += 1
      if (reachedEnd) {
        fullPop += e.population
        fullCities += e.cities
        fullPlayers += 1
      }
    }
    stats[m.winnerTribeId]!.wins += 1
    for (const e of m.entries) {
      const s = stats[e.tribeId]!
      s.appearances += 1
      s.totalScore += e.score
      s.totalCities += e.cities
    }
  }

  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2)
  const rows = Object.values(stats).sort((a, b) => b.wins - a.wins || b.totalScore - a.totalScore)

  const violations: string[] = []
  for (const r of rows) {
    const globalShare = (r.wins / allMatches.length) * 100
    if (globalShare > 12.0) violations.push(`${r.name} (${r.code}) acima de 12%: ${globalShare.toFixed(2)}%`)
    if (globalShare < 1.0) violations.push(`${r.name} (${r.code}) abaixo de 1%: ${globalShare.toFixed(2)}%`)
  }

  const mdLines: string[] = [
    '# Relatório de Balanceamento — 27 Tribos Brasileiras (Reforma 4X, cenário real)',
    '',
    'Simulação automatizada IA vs IA executada sobre o núcleo puro (`src/core/`) em Node.js com semente determinística por partida.',
    '',
    '## Parâmetros da Simulação',
    '',
    `- **Data da medição**: ${RUN_DATE}`,
    `- **Comando**: \`BALANCE_MATCHES=${TOTAL_MATCHES} node node_modules/tsx/dist/cli.mjs scripts/simulate-balance.ts\` (sementes fixas \`bal-m4-1\` a \`bal-m4-${TOTAL_MATCHES}\`)`,
    `- **Partidas simuladas**: ${allMatches.length}`,
    `- **Tribos por partida**: ${PLAYERS_PER_MATCH} (rotação balanceada entre as 27 tribos, média de ${((allMatches.length * PLAYERS_PER_MATCH) / 27).toFixed(1)} partidas por tribo)`,
    `- **Turnos máximos por partida**: ${MAX_TURNS_PER_SIM} (média real: ${(totalTurns / allMatches.length).toFixed(1)} turnos)`,
    `- **Cenário**: \`${simScenario.id}\` — ${simScenario.name} (mapa ${simScenario.mapWidth}×${simScenario.mapHeight}, vitórias: ${simScenario.victoryTypes.join(', ')})`,
    `- **Dificuldade**: ${DIFFICULTY} (todas as IAs com as mesmas regras do jogador, respeitando névoa de guerra)`,
    `- **Workers paralelos / tempo total**: ${promises.length} workers · ${elapsedSec} s`,
    `- **Distribuição de vitórias**: Dominação ${dominationTotal} (${((dominationTotal / allMatches.length) * 100).toFixed(1)}%) · Hegemonia Econômica ${economicTotal} (${((economicTotal / allMatches.length) * 100).toFixed(1)}%) · Guardião ${guardianTotal} (${((guardianTotal / allMatches.length) * 100).toFixed(1)}%) · Pontuação ${scoreTotal} (${((scoreTotal / allMatches.length) * 100).toFixed(1)}%) — meta: pontuação ≤ 50%`,
    `- **População média por jogador no turno ${MAX_TURNS_PER_SIM}** (só partidas que chegaram ao último turno, ${fullMatches}): ${fullPlayers > 0 ? (fullPop / fullPlayers).toFixed(2) : 'n/d'} habitantes em ${fullPlayers > 0 ? (fullCities / fullPlayers).toFixed(2) : 'n/d'} cidades · no fim de todas as partidas: ${(allPop / Math.max(1, allPlayers)).toFixed(2)}`,
    `- **Antes da reforma** (mesmo cenário e mesmo roteiro, regras e IA antigas, 500 partidas): população média de ${BASELINE.popT60.toFixed(2)} habitantes por jogador em ${BASELINE.citiesT60.toFixed(2)} cidades (${(BASELINE.popT60 / BASELINE.citiesT60).toFixed(2)} por cidade); vitórias: ${BASELINE.victories}`,
    `- **Comparação da população no turno ${MAX_TURNS_PER_SIM}**: por jogador ${fullPlayers > 0 ? pctDiff(fullPop / fullPlayers, BASELINE.popT60) : 'n/d'} · por cidade ${fullCities > 0 ? pctDiff(fullPop / fullCities, BASELINE.popT60 / BASELINE.citiesT60) : 'n/d'} (meta: por cidade dentro de ±15%; por jogador o número acompanha a quantidade de cidades)`,
    `- **Capital no turno 12** (meta: 4 habitantes por volta do turno 12): ${capT12Count > 0 ? (capT12Sum / capT12Count).toFixed(2) : 'n/d'} habitantes em média`,
    `- **Partidas travadas** (meta: nenhuma): ${stuckTotal}`,
    `- **Eventos de tensão** (partidas com ao menos uma ocorrência no registro): ${Object.keys(MARKERS).map(k => `${k} ${markerMatches[k] ?? 0}`).join(' · ')}`,
    CRITERION_PLACEHOLDER,
    '',
    '## Resultados por Tribo (27 Estados + DF)',
    '',
    '| # | UF | Tribo | Região | Partidas | Vitórias | % Global (meta 1%–12%) | % por Aparição | Pontuação Média |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ]

  rows.forEach((r, idx) => {
    const globalPct = (r.wins / allMatches.length) * 100
    const appPct = r.appearances > 0 ? (r.wins / r.appearances) * 100 : 0
    const avgScore = r.appearances > 0 ? r.totalScore / r.appearances : 0
    mdLines.push(
      `| ${idx + 1} | ${r.code} | ${r.name} | ${r.region} | ${r.appearances} | ${r.wins} | ${globalPct.toFixed(2)}% | ${appPct.toFixed(1)}% | ${avgScore.toFixed(1)} |`,
    )
  })

  interface RegionStat { wins: number; appearances: number; score: number; cities: number; pop: number; byType: Record<string, number> }
  const regionStats: Record<string, RegionStat> = {}
  const regionOf = (tribeId: string): string => stats[tribeId]?.region ?? 'desconhecida'
  const regionStat = (region: string): RegionStat =>
    (regionStats[region] ??= { wins: 0, appearances: 0, score: 0, cities: 0, pop: 0, byType: {} })
  for (const m of allMatches) {
    const wr = regionStat(regionOf(m.winnerTribeId))
    wr.wins += 1
    wr.byType[m.victoryType] = (wr.byType[m.victoryType] ?? 0) + 1
    for (const e of m.entries) {
      const rs = regionStat(regionOf(e.tribeId))
      rs.appearances += 1
      rs.score += e.score
      rs.cities += e.cities
      rs.pop += e.population
    }
  }
  const regionRows = Object.entries(regionStats).sort((a, b) => b[1].wins - a[1].wins)
  mdLines.push(
    '',
    '## Resultados por Região (doutrina regional e personalidade da IA)',
    '',
    'Meta: nenhuma região acima de 30% nem abaixo de 10% das vitórias.',
    '',
    '| Região | Estados | Vitórias | % das vitórias (meta 10%–30%) | % por Aparição | Dominação | Hegemonia | Guardião | Pontuação | Pontuação média | Cidades | População |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  )
  for (const [region, rs] of regionRows) {
    const share = (rs.wins / allMatches.length) * 100
    const n = Math.max(1, rs.appearances)
    mdLines.push(
      `| ${region} | ${rows.filter(r => r.region === region).length} | ${rs.wins} | ${share.toFixed(1)}% | ${((rs.wins / n) * 100).toFixed(1)}% | ${rs.byType.dominacao ?? 0} | ${rs.byType.economica ?? 0} | ${rs.byType.guardiao ?? 0} | ${rs.byType.pontuacao ?? 0} | ${(rs.score / n).toFixed(0)} | ${(rs.cities / n).toFixed(2)} | ${(rs.pop / n).toFixed(1)} |`,
    )
    if (share > 30.0) violations.push(`Região ${region} acima de 30% das vitórias: ${share.toFixed(1)}%`)
    if (share < 10.0) violations.push(`Região ${region} abaixo de 10% das vitórias: ${share.toFixed(1)}%`)
  }

  // Metas da Reforma 4X além das faixas por tribo e por região
  const scoreShare = (scoreTotal / allMatches.length) * 100
  if (scoreShare > 50) violations.push(`Vitória por pontos acima de 50% das partidas: ${scoreShare.toFixed(1)}%`)
  if (stuckTotal > 0) violations.push(`Partidas travadas: ${stuckTotal}`)
  // Alvo de população: habitantes por cidade no último turno, igual ao de antes da reforma (±15%).
  // Por jogador o número sobe junto com a quantidade de cidades, que a IA nova quase dobrou.
  if (fullCities > 0) {
    const target = BASELINE.popT60 / BASELINE.citiesT60
    const popDiff = ((fullPop / fullCities - target) / target) * 100
    if (Math.abs(popDiff) > 15) violations.push(`População média por cidade no turno ${MAX_TURNS_PER_SIM} fora de ±15% do alvo de ${target.toFixed(2)}: ${(fullPop / fullCities).toFixed(2)} (${popDiff >= 0 ? '+' : ''}${popDiff.toFixed(1)}%)`)
  }
  const criterionIdx = mdLines.indexOf(CRITERION_PLACEHOLDER)
  if (criterionIdx >= 0) {
    mdLines[criterionIdx] =
      `- **Critério de aceitação** (cada tribo entre 1,0% e 12,0% das vitórias; cada região entre 10% e 30%; pontuação ≤ 50%; população por cidade no turno ${MAX_TURNS_PER_SIM} dentro de ±15% do valor de antes da reforma; nenhuma partida travada): **${violations.length === 0 ? 'APROVADO' : `REVISAR (${violations.length} alertas)`}**`
  }

  if (violations.length > 0) {
    mdLines.push('', '## Alertas de Balanceamento', '')
    for (const v of violations) mdLines.push(`- ${v}`)
  }

  const outPath = OUT_PATH
  writeFileSync(outPath, `${mdLines.join('\n')}\n`, 'utf-8')
  console.log(`Concluído em ${elapsedSec}s! Relatório gravado em ${outPath}`)
  console.log(
    `Regiões: ${regionRows.map(([region, rs]) => `${region} ${((rs.wins / allMatches.length) * 100).toFixed(1)}% [d${rs.byType.dominacao ?? 0} e${rs.byType.economica ?? 0} g${rs.byType.guardiao ?? 0} p${rs.byType.pontuacao ?? 0}] pts ${(rs.score / Math.max(1, rs.appearances)).toFixed(0)} cid ${(rs.cities / Math.max(1, rs.appearances)).toFixed(2)} pop ${(rs.pop / Math.max(1, rs.appearances)).toFixed(1)}`).join(' | ')}`,
  )
  console.log(`Vitórias: dom ${dominationTotal} eco ${economicTotal} guard ${guardianTotal} pont ${scoreTotal} | turnos médios ${(totalTurns / allMatches.length).toFixed(1)}`)
  console.log(`Pop média T${MAX_TURNS_PER_SIM} (${fullMatches} partidas completas): ${fullPlayers > 0 ? (fullPop / fullPlayers).toFixed(2) : 'n/d'} em ${fullPlayers > 0 ? (fullCities / fullPlayers).toFixed(2) : 'n/d'} cidades | fim de todas: ${(allPop / Math.max(1, allPlayers)).toFixed(2)}`)
  console.log(`Capital T12: ${capT12Count > 0 ? (capT12Sum / capT12Count).toFixed(2) : 'n/d'} | travadas: ${stuckTotal}`)
  console.log(`Marcadores: ${JSON.stringify(markerMatches)}`)
  console.log(`Alertas: ${violations.length}`)
  for (const r of rows.slice(0, 5)) {
    console.log(`  TOP ${r.code}: ${r.wins} vitórias (${((r.wins / allMatches.length) * 100).toFixed(2)}%)`)
  }
  for (const r of rows.slice(-5)) {
    console.log(`  BOT ${r.code}: ${r.wins} vitórias (${((r.wins / allMatches.length) * 100).toFixed(2)}%)`)
  }
  if (violations.length > 0) {
    for (const v of violations) console.log('  !', v)
    process.exitCode = 1
  }
}

const workerIdx = process.argv.indexOf('--worker')
if (workerIdx >= 0) {
  runWorkerRange(Number(process.argv[workerIdx + 1]), Number(process.argv[workerIdx + 2]))
} else {
  void runCoordinator()
}
