import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { resolve } from 'node:path'
import { applyCommand, createGameFromScenario, loadGameData, runAllPendingAiTurns } from '../src/core'
import type { ScenarioDef } from '../src/core'

const TOTAL_MATCHES = Number(process.env.BALANCE_MATCHES ?? 500)
const PLAYERS_PER_MATCH = 6
const MAX_TURNS_PER_SIM = 40

const data = loadGameData()
const tribes = data.tribeList

const simScenario: ScenarioDef = {
  id: 'sim_balance_m4',
  name: 'Simulação de Balanceamento M4',
  kind: 'padrao',
  description: 'Cenário enxuto para simulação de 500 partidas IA vs IA entre as 27 tribos.',
  mapType: 'aleatorio',
  mapWidth: 16,
  mapHeight: 14,
  allowedBiomes: ['amazonia', 'mata_atlantica', 'cerrado', 'caatinga', 'pantanal', 'pampa'],
  maxTurns: MAX_TURNS_PER_SIM,
  maxEra: 6,
  aiCount: PLAYERS_PER_MATCH - 1,
  victoryTypes: ['dominacao', 'economica', 'pontuacao'],
}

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

interface MatchSummary {
  turns: number
  victoryType: string
  winnerTribeId: string
  entries: Array<{ tribeId: string; score: number; cities: number }>
}

function runWorkerRange(start: number, end: number): void {
  const pods = buildAllPods(TOTAL_MATCHES)
  const results: MatchSummary[] = []
  for (let m = start; m < end; m += 1) {
    const pod = pods[m]!
    let state = createGameFromScenario(
      simScenario,
      { seed: `bal-m4-${m + 1}`, playerTribeId: pod[0]!, aiTribeIds: pod.slice(1), difficulty: 'normal' },
      data,
    )
    ;(state.players[0] as { isHuman: boolean }).isHuman = false

    let safety = 0
    while (state.phase === 'playing' && safety < MAX_TURNS_PER_SIM * PLAYERS_PER_MATCH + 24) {
      safety += 1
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
      })),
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
  let scoreTotal = 0
  let totalTurns = 0

  for (const m of allMatches) {
    totalTurns += m.turns
    if (m.victoryType === 'dominacao') dominationTotal += 1
    else if (m.victoryType === 'economica') economicTotal += 1
    else scoreTotal += 1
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
    '# Relatório de Balanceamento — 27 Tribos Brasileiras (Marco M4)',
    '',
    'Simulação automatizada IA vs IA executada sobre o núcleo puro (`src/core/`) em Node.js com semente determinística por partida.',
    '',
    '## Parâmetros da Simulação',
    '',
    `- **Partidas simuladas**: ${allMatches.length}`,
    `- **Tribos por partida**: ${PLAYERS_PER_MATCH} (rotação balanceada entre as 27 tribos, média de ${((allMatches.length * PLAYERS_PER_MATCH) / 27).toFixed(1)} partidas por tribo)`,
    `- **Turnos máximos por partida**: ${MAX_TURNS_PER_SIM} (média real: ${(totalTurns / allMatches.length).toFixed(1)} turnos)`,
    `- **Dificuldade**: Normal (todas as IAs sem bônus assimétrico, respeitando névoa de guerra)`,
    `- **Workers paralelos / tempo total**: ${promises.length} workers · ${elapsedSec} s`,
    `- **Distribuição de vitórias**: Dominação ${dominationTotal} (${((dominationTotal / allMatches.length) * 100).toFixed(1)}%) · Hegemonia Econômica ${economicTotal} (${((economicTotal / allMatches.length) * 100).toFixed(1)}%) · Pontuação ${scoreTotal} (${((scoreTotal / allMatches.length) * 100).toFixed(1)}%)`,
    `- **Critério de aceitação M4** (participação global entre 1,0% e 12,0% por tribo; média ideal = 3,70%): **${violations.length === 0 ? 'APROVADO (27/27 tribos dentro da faixa)' : `REVISAR (${violations.length} alertas)`}**`,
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

  if (violations.length > 0) {
    mdLines.push('', '## Alertas de Balanceamento', '')
    for (const v of violations) mdLines.push(`- ${v}`)
  }

  const outPath = resolve(process.cwd(), 'docs', 'balanceamento.md')
  writeFileSync(outPath, `${mdLines.join('\n')}\n`, 'utf-8')
  console.log(`Concluído em ${elapsedSec}s! Relatório gravado em ${outPath}`)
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
