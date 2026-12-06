import { coordKey } from './hex'
import { hashSeed, nextInt } from './rng'
import type { DifficultyLevel, GameData, GameState, ScenarioDef } from './types'

export function getTodayUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isValidDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

/**
 * Gera determinística e identicamente para todos os jogadores do mundo
 * o cenário do Desafio do Dia (30 turnos, mesma tribo e mesmo mapa para todos).
 */
export function createDailyScenario(dateKey: string, data: GameData): ScenarioDef {
  const safeKey = isValidDateKey(dateKey) ? dateKey : getTodayUtcDateKey()
  let rng = hashSeed(`terra-brasilis-daily-v1-${safeKey}`)

  const tribes = [...data.tribeList]
  const pickTribe = (exclude: string[]): string => {
    const pool = tribes.filter(t => !exclude.includes(t.id))
    const r = nextInt(rng, 0, Math.max(0, pool.length - 1))
    rng = r.nextState
    return pool[r.value]?.id ?? tribes[0]!.id
  }

  const playerTribeId = pickTribe([])
  const aiTribeIds: string[] = []
  for (let i = 0; i < 3; i += 1) {
    aiTribeIds.push(pickTribe([playerTribeId, ...aiTribeIds]))
  }

  const mapChoice = nextInt(rng, 0, 2)
  rng = mapChoice.nextState
  const mapType: ScenarioDef['mapType'] = mapChoice.value === 0 ? 'brasil_historico' : 'aleatorio'
  const tribeName = data.tribes[playerTribeId]?.name ?? playerTribeId

  return {
    id: `daily_${safeKey}`,
    name: `Desafio do Dia ${safeKey} — ${tribeName}`,
    description: `Mesmo mapa e mesma tribo (${tribeName}) para todo o Brasil em 30 turnos. Pontue o máximo e compartilhe sua grade hexagonal sem revelar a estratégia.`,
    kind: 'desafio_dia',
    mapType,
    mapWidth: mapType === 'brasil_historico' ? 24 : 20,
    mapHeight: mapType === 'brasil_historico' ? 26 : 20,
    maxTurns: 30,
    maxEra: 4,
    aiCount: 3,
    playerTribeId,
    aiTribeIds,
    seed: `daily-seed-${safeKey}`,
    victoryTypes: ['dominacao', 'economica', 'guardiao', 'pontuacao'],
    startingGold: 65,
    startingExtraUnits: ['colono'],
  }
}

export interface DailyShareGrid {
  readonly dateKey: string
  readonly tribeName: string
  readonly won: boolean
  readonly turn: number
  readonly maxTurns: number
  readonly score: number
  readonly rows: string[][]
  readonly text: string
}

/**
 * Gera a grade de hexágonos coloridos (6x6) compartilhável sem revelar a solução exata.
 */
export function buildDailyShareGrid(
  state: GameState,
  playerId: string,
  data: GameData,
  shareUrl?: string,
): DailyShareGrid {
  const player = state.players.find(p => p.id === playerId) ?? state.players[0]!
  const tribe = data.tribes[player.tribeId]
  const dateKey = state.scenarioId.startsWith('daily_')
    ? state.scenarioId.replace('daily_', '')
    : getTodayUtcDateKey()

  const gridSize = 6
  const rows: string[][] = []
  const tiles = Object.values(state.tiles)
  let minQ = Infinity
  let maxQ = -Infinity
  let minR = Infinity
  let maxR = -Infinity
  for (const t of tiles) {
    if (t.q < minQ) minQ = t.q
    if (t.q > maxQ) maxQ = t.q
    if (t.r < minR) minR = t.r
    if (t.r > maxR) maxR = t.r
  }
  const spanQ = Math.max(1, maxQ - minQ)
  const spanR = Math.max(1, maxR - minR)

  const playerCities = Object.values(state.cities).filter(c => c.ownerId === player.id)
  const capKey = playerCities.find(c => c.isCapital)
    ? coordKey(playerCities.find(c => c.isCapital)!.coord)
    : null

  for (let row = 0; row < gridSize; row += 1) {
    const line: string[] = []
    for (let col = 0; col < gridSize; col += 1) {
      const targetQ = Math.round(minQ + ((col + 0.5) / gridSize) * spanQ)
      const targetR = Math.round(minR + ((row + 0.5) / gridSize) * spanR)
      const key = coordKey({ q: targetQ, r: targetR })
      const tile = state.tiles[key]
      const fog = player.fog[key] ?? 0
      if (!tile || fog === 0) {
        line.push('⬛')
      } else if (capKey && tile.cityId && playerCities.some(c => c.id === tile.cityId && c.isCapital)) {
        line.push('🟨')
      } else if (tile.ownerId === player.id) {
        line.push(tile.nativeForest && !tile.deforested ? '🟩' : '🟧')
      } else if (tile.ownerId && tile.ownerId !== player.id) {
        line.push('🟥')
      } else if (tile.biome === 'agua') {
        line.push('🟦')
      } else {
        line.push('⬜')
      }
    }
    rows.push(line)
  }

  const won = state.winnerId === player.id
  const gridText = rows
    .map((r, idx) => (idx % 2 === 1 ? ' ' : '') + r.join(''))
    .join('\n')

  const statusLabel = won ? `Vitória (${state.victoryType ?? 'pontuacao'})` : 'Concluído'
  const linkLine = shareUrl ? `\nJogue hoje: ${shareUrl}` : ''
  const text = [
    `Terra Brasilis — Desafio do Dia ${dateKey}`,
    `${tribe?.name ?? player.name} · ${statusLabel} · T${state.turn}/${state.maxTurns} · ${player.score} pts`,
    gridText,
    `🟩 Território · 🟨 Capital · 🟥 Rivais · 🟦 Águas · ⬛ Névoa${linkLine}`,
  ].join('\n')

  return {
    dateKey,
    tribeName: tribe?.name ?? player.name,
    won,
    turn: state.turn,
    maxTurns: state.maxTurns,
    score: player.score,
    rows,
    text,
  }
}

export interface GuerraPointsResult {
  readonly points: number
  readonly rivalryBonus: boolean
  readonly rivalStateName: string | null
  readonly breakdown: string
}

/**
 * Calcula pontos para o placar nacional Guerra dos Estados a partir do resultado de uma partida.
 * Vitórias sobre rivais históricos valem +50% (GDD Seção 13.7).
 */
export function computeGuerraPoints(
  state: GameState,
  playerId: string,
  difficulty: DifficultyLevel,
  data: GameData,
): GuerraPointsResult {
  const player = state.players.find(p => p.id === playerId)
  if (!player) {
    return { points: 0, rivalryBonus: false, rivalStateName: null, breakdown: 'Partida inválida' }
  }
  const won = state.winnerId === player.id
  const base = won ? 100 : 25
  const scoreBonus = Math.min(120, Math.round(player.score * 0.25))
  const diffMult = difficulty === 'dificil' ? 1.35 : difficulty === 'facil' ? 0.8 : 1.0
  const modeMult =
    state.mode === 'desafio_dia' ? 1.25 : state.mode === 'campanha' ? 1.15 : state.maxTurns >= 120 ? 1.3 : 1.0

  // Verifica se venceu uma partida contendo um rival histórico declarado
  let rivalryBonus = false
  let rivalStateName: string | null = null
  if (won) {
    const myTribe = data.tribes[player.tribeId]
    for (const other of state.players) {
      if (other.id === player.id) continue
      const otherTribe = data.tribes[other.tribeId]
      const isRival = Boolean(
        myTribe?.rivalTribeIds?.includes(other.tribeId) ||
        otherTribe?.rivalTribeIds?.includes(player.tribeId),
      )
      if (isRival) {
        rivalryBonus = true
        rivalStateName = otherTribe?.name ?? other.name
        break
      }
    }
  }

  let total = Math.round((base + scoreBonus) * diffMult * modeMult)
  if (rivalryBonus) {
    total = Math.round(total * 1.5)
  }

  const parts = [
    won ? `Vitória (+${base})` : `Participação (+${base})`,
    `Pontuação (+${scoreBonus})`,
  ]
  if (rivalryBonus && rivalStateName) {
    parts.push(`Rivalidade histórica vs ${rivalStateName} (+50%)`)
  }
  return {
    points: total,
    rivalryBonus,
    rivalStateName,
    breakdown: parts.join(' · '),
  }
}

/**
 * Ponderação da Guerra dos Estados (GDD Seção 13.1):
 * divide pela raiz quadrada dos jogadores ativos para que estados menores (ex: Roraima)
 * possam competir de igual para igual com estados populosos (ex: São Paulo).
 */
export function computeWeightedStateScore(rawPoints: number, activePlayers: number): number {
  const denom = Math.sqrt(Math.max(1, activePlayers))
  return Math.round((rawPoints / denom) * 10) / 10
}
