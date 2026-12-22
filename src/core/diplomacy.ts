import { coordKey, hexNeighbors } from './hex'
import { loadGameData } from './data/registry'
import type {
  DiplomacyProposalAction,
  GameData,
  GameState,
  PlayerState,
} from './types'

// ============================================================
// Relação por par e avaliação de propostas (Reforma 4X, seção 3.3)
// ============================================================

/** Números da relação entre dois jogadores (de -100 a +100, parte de 0). */
export const RELATION = {
  rivalry: -20,
  sharedBorder: -10,
  warDeclared: -40,
  pactBroken: -20,
  tradePerTenTurns: 10,
  tradeInterval: 10,
  allyOfMyEnemy: -15,
  /** Extensões desta reforma (D17): inimigo em comum e rota comercial ativa entre os dois aproximam. */
  commonEnemy: 15,
  tradeRouteEach: 5,
  tradeRouteCap: 10,
  coalitionAgainstLeader: -30,
  coalitionAmongMembers: 20,
  /** Em paz, o ressentimento acumulado se desfaz 1 ponto por turno. */
  peaceRecoveryPerTurn: 1,
} as const

/** Limiares de aceite da IA. */
export const PROPOSAL_THRESHOLDS = {
  peaceBase: -20,
  peaceWearinessWeight: 8,
  peacePowerWeight: 40,
  trade: -10,
  openBorders: 10,
  alliance: 40,
} as const

export interface RelationReason {
  readonly label: string
  readonly value: number
}

export interface ProposalEvaluation {
  readonly accepted: boolean
  readonly score: number
  readonly reasons: RelationReason[]
}

function clampRelation(v: number): number {
  return Math.max(-100, Math.min(100, Math.round(v)))
}

export function relationKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** Parcela acumulada (guerras declaradas, comércio, coalizão). Saves antigos não têm o campo: vale 0. */
export function getStoredRelation(state: GameState, a: string, b: string): number {
  return state.relations?.[relationKey(a, b)] ?? 0
}

export function adjustRelation(state: GameState, a: string, b: string, delta: number): void {
  if (a === b || delta === 0) return
  if (!state.relations) state.relations = {}
  const k = relationKey(a, b)
  state.relations[k] = clampRelation((state.relations[k] ?? 0) + delta)
}

/** Fronteira colada: algum hexágono de A é vizinho de um hexágono de B. */
export function playersShareBorder(state: GameState, a: string, b: string): boolean {
  for (const tile of Object.values(state.tiles)) {
    if (tile.ownerId !== a) continue
    for (const nb of hexNeighbors(tile)) {
      if (state.tiles[coordKey(nb)]?.ownerId === b) return true
    }
  }
  return false
}

function isAllyOfEnemy(state: GameState, me: PlayerState, other: PlayerState): boolean {
  for (const third of state.players) {
    if (!third.alive || third.id === me.id || third.id === other.id) continue
    if (me.diplomacy[third.id]?.status === 'guerra' && other.diplomacy[third.id]?.status === 'alianca') return true
  }
  return false
}

/** Relação entre dois jogadores com cada parcela nomeada (rótulos em pt-BR). */
export function getRelationBreakdown(
  state: GameState,
  a: string,
  b: string,
  data: GameData = loadGameData(),
): { total: number; reasons: RelationReason[] } {
  const pa = state.players.find(p => p.id === a)
  const pb = state.players.find(p => p.id === b)
  if (!pa || !pb || a === b) return { total: 0, reasons: [] }
  const reasons: RelationReason[] = []
  const ta = data.tribes[pa.tribeId]
  const tb = data.tribes[pb.tribeId]
  if (ta?.rivalTribeIds.includes(pb.tribeId) || tb?.rivalTribeIds.includes(pa.tribeId)) {
    reasons.push({ label: 'Rivalidade histórica', value: RELATION.rivalry })
  }
  if (playersShareBorder(state, a, b)) {
    reasons.push({ label: 'Fronteira colada', value: RELATION.sharedBorder })
  }
  if (isAllyOfEnemy(state, pa, pb) || isAllyOfEnemy(state, pb, pa)) {
    reasons.push({ label: 'Aliado do meu inimigo', value: RELATION.allyOfMyEnemy })
  }
  if (hasCommonEnemy(state, a, b)) {
    reasons.push({ label: 'Inimigo em comum', value: RELATION.commonEnemy })
  }
  const routes = state.tradeRoutes.filter(
    r => !r.blocked && ((r.ownerId === a && r.toOwnerId === b) || (r.ownerId === b && r.toOwnerId === a)),
  ).length
  if (routes > 0) {
    reasons.push({
      label: `Rotas comerciais entre os dois (${routes})`,
      value: Math.min(RELATION.tradeRouteCap, routes * RELATION.tradeRouteEach),
    })
  }
  const stored = getStoredRelation(state, a, b)
  if (stored !== 0) {
    reasons.push({ label: 'Histórico (guerras declaradas, comércio e coalizões)', value: stored })
  }
  const total = clampRelation(reasons.reduce((s, r) => s + r.value, 0))
  return { total, reasons }
}

/** Relação entre dois jogadores, de -100 a +100. Simétrica. */
export function getRelation(state: GameState, a: string, b: string, data: GameData = loadGameData()): number {
  return getRelationBreakdown(state, a, b, data).total
}

/** Poder militar aparente: soma da força das unidades de combate, ponderada pela vida. */
export function getMilitaryPower(state: GameState, playerId: string, data: GameData = loadGameData()): number {
  let power = 10
  for (const u of Object.values(state.units)) {
    if (u.ownerId !== playerId) continue
    const hpFactor = 0.5 + 0.5 * (u.hp / Math.max(1, u.maxHp))
    if (u.isHero) {
      power += 20 * hpFactor
      continue
    }
    const def = data.units[u.defId]
    if (!def) continue
    const str = Math.max(def.strength, def.rangedStrength)
    if (str <= 0) continue
    power += str * hpFactor
  }
  return Math.round(power)
}

/** Cansaço de guerra de `evaluatorId` contra `enemyId`: 1 a cada 3 turnos de guerra, +2 por cidade perdida. */
export function getWarWeariness(state: GameState, evaluatorId: string, enemyId: string): number {
  const evaluator = state.players.find(p => p.id === evaluatorId)
  const rel = evaluator?.diplomacy[enemyId]
  if (!rel || rel.status !== 'guerra') return 0
  const lostCities = Object.values(state.cities).filter(
    c => c.originalOwnerId === evaluatorId && c.ownerId === enemyId,
  ).length
  return Math.min(10, Math.floor(rel.warTurns / 3) + lostCities * 2)
}

export function hasCommonEnemy(state: GameState, a: string, b: string): boolean {
  const pa = state.players.find(p => p.id === a)
  const pb = state.players.find(p => p.id === b)
  if (!pa || !pb) return false
  return state.players.some(
    third =>
      third.alive &&
      third.id !== a &&
      third.id !== b &&
      pa.diplomacy[third.id]?.status === 'guerra' &&
      pb.diplomacy[third.id]?.status === 'guerra',
  )
}

function refusal(label: string): ProposalEvaluation {
  return { accepted: false, score: -100, reasons: [{ label, value: -100 }] }
}

/**
 * Como `toId` responde a uma proposta de `fromId`. Devolve aceite ou recusa com os motivos e o valor de cada um
 * (a soma dos motivos é a nota; aceita com nota ≥ 0).
 *
 *  - paz: -20 + cansaço de guerra × 8 + (força do proponente ÷ força própria − 1) × 40 + relação ÷ 2
 *  - comércio: relação ≥ -10
 *  - fronteiras abertas: relação ≥ 10
 *  - aliança: relação ≥ 40 e inimigo em comum
 */
export function evaluateProposal(
  state: GameState,
  fromId: string,
  toId: string,
  action: DiplomacyProposalAction | 'guerra',
  data: GameData = loadGameData(),
): ProposalEvaluation {
  const from = state.players.find(p => p.id === fromId)
  const to = state.players.find(p => p.id === toId)
  if (!from || !to || fromId === toId || !from.alive || !to.alive) return refusal('Tribo alvo inválida')
  if (action === 'guerra') {
    return { accepted: true, score: 0, reasons: [{ label: 'Guerra não depende de aceite', value: 0 }] }
  }
  const status = to.diplomacy[fromId]?.status ?? 'paz'
  const breakdown = getRelationBreakdown(state, fromId, toId, data)
  const relation = breakdown.total

  if (action === 'paz') {
    if (status !== 'guerra') return refusal('Vocês não estão em guerra')
    const weariness = getWarWeariness(state, toId, fromId)
    const powerFrom = getMilitaryPower(state, fromId, data)
    const powerTo = getMilitaryPower(state, toId, data)
    const ratio = Math.max(0, Math.min(3, powerFrom / Math.max(1, powerTo)))
    const reasons: RelationReason[] = [
      { label: 'Disposição para seguir lutando', value: PROPOSAL_THRESHOLDS.peaceBase },
      { label: `Cansaço de guerra (${weariness})`, value: weariness * PROPOSAL_THRESHOLDS.peaceWearinessWeight },
      {
        label: `Força relativa do proponente (${powerFrom} contra ${powerTo})`,
        value: Math.round((ratio - 1) * PROPOSAL_THRESHOLDS.peacePowerWeight),
      },
      { label: `Relação (${relation}) ÷ 2`, value: Math.round(relation / 2) },
    ]
    const score = reasons.reduce((s, r) => s + r.value, 0)
    return { accepted: score >= 0, score, reasons }
  }

  if (status === 'guerra') return refusal('Estão em guerra: proponha a paz primeiro')

  const reasons: RelationReason[] = [...breakdown.reasons]
  if (reasons.length === 0) reasons.push({ label: 'Relação neutra', value: 0 })
  // A soma das parcelas pode passar de ±100; a diferença do teto entra como ajuste
  const rawSum = breakdown.reasons.reduce((s, r) => s + r.value, 0)
  if (rawSum !== relation) reasons.push({ label: 'Limite da relação (-100 a +100)', value: relation - rawSum })

  if (action === 'comercio') {
    if (status === 'acordo_comercial') return refusal('O acordo comercial já está em vigor')
    reasons.push({ label: 'Exigência para comércio (relação ≥ -10)', value: -PROPOSAL_THRESHOLDS.trade })
  } else if (action === 'fronteiras') {
    if (status === 'fronteiras_abertas') return refusal('As fronteiras já estão abertas')
    reasons.push({ label: 'Exigência para abrir fronteiras (relação ≥ 10)', value: -PROPOSAL_THRESHOLDS.openBorders })
  } else {
    if (status === 'alianca') return refusal('A aliança já está em vigor')
    reasons.push({ label: 'Exigência para aliança (relação ≥ 40)', value: -PROPOSAL_THRESHOLDS.alliance })
    if (hasCommonEnemy(state, fromId, toId)) {
      reasons.push({ label: 'Exigência de inimigo em comum: atendida', value: 0 })
    } else {
      reasons.push({ label: 'Sem inimigo em comum', value: -100 })
    }
  }
  const score = reasons.reduce((s, r) => s + r.value, 0)
  return { accepted: score >= 0, score, reasons }
}

/** Texto curto da recusa para a mensagem de erro do comando (o motivo que mais pesou contra). */
export function describeRefusal(targetName: string, ev: ProposalEvaluation): string {
  const worst = [...ev.reasons].sort((a, b) => a.value - b.value)[0]
  const why = worst ? ` Motivo principal: ${worst.label} (${worst.value > 0 ? '+' : ''}${worst.value}).` : ''
  return `${targetName} recusou a proposta (nota ${ev.score}).${why}`
}

export const PROPOSAL_LABELS: Record<DiplomacyProposalAction, string> = {
  paz: 'tratado de paz',
  fronteiras: 'fronteiras abertas',
  comercio: 'acordo comercial',
  alianca: 'aliança defensiva',
}
