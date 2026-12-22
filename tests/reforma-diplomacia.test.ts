import { describe, expect, it } from 'vitest'
import {
  PROPOSAL_THRESHOLDS,
  RELATION,
  adjustRelation,
  applyCommand,
  coordKey,
  evaluateProposal,
  executeAiTurn,
  getMilitaryPower,
  getRelation,
  getRelationBreakdown,
  getStoredRelation,
  getWarWeariness,
  processTensionOnNewTurn,
  setDiplomacyBoth,
} from '../src/core'
import type { GameEvent, GameState } from '../src/core'
import { data, makeArena, newGame, tileAt } from './reforma-helpers'

/** Tribos sem rivalidade histórica entre si nem com Pernambuco. */
const NEUTRAL_AIS = ['amapa', 'roraima', 'piaui', 'goias', 'parana']

function neutralGame(seed: string): GameState {
  return newGame(seed, 'pernambuco', NEUTRAL_AIS)
}

function capitalOf(state: GameState, index: number) {
  const id = state.players[index]!.id
  return Object.values(state.cities).find(c => c.ownerId === id && c.isCapital)!
}

/** Reforma 4X, seção 3.3 — Diplomacia. */
describe('Reforma 3.3 — relação por par', () => {
  it('parte de 0, é simétrica e fica entre -100 e +100', () => {
    const state = neutralGame('r33-zero')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    const b = getRelationBreakdown(state, p0.id, p1.id, data)
    expect(b.reasons.filter(r => r.label !== 'Fronteira colada')).toEqual([])
    expect(getStoredRelation(state, p0.id, p1.id)).toBe(0)
    expect(getRelation(state, p0.id, p1.id, data)).toBe(getRelation(state, p1.id, p0.id, data))
    adjustRelation(state, p0.id, p1.id, -500)
    expect(getRelation(state, p0.id, p1.id, data)).toBe(-100)
    adjustRelation(state, p0.id, p1.id, 900)
    expect(getStoredRelation(state, p0.id, p1.id)).toBe(100)
    expect(getRelation(state, p0.id, p1.id, data)).toBeLessThanOrEqual(100)
  })

  it('rivalidade histórica vale -20', () => {
    const state = newGame('r33-rival', 'pernambuco', ['bahia', ...NEUTRAL_AIS])
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    expect(p1.tribeId).toBe('bahia')
    const b = getRelationBreakdown(state, p0.id, p1.id, data)
    expect(b.reasons).toContainEqual({ label: 'Rivalidade histórica', value: -20 })
    expect(RELATION.rivalry).toBe(-20)
  })

  it('fronteira colada vale -10', () => {
    const a = makeArena('r33-fronteira', { atWar: false, aiTribeIds: NEUTRAL_AIS })
    const [p0, p1] = [a.state.players[0]!, a.state.players[1]!]
    const before = getRelation(a.state, p0.id, p1.id, data)
    const had = getRelationBreakdown(a.state, p0.id, p1.id, data).reasons.some(r => r.label === 'Fronteira colada')
    expect(had).toBe(false)
    tileAt(a.state, a.center).ownerId = p0.id
    tileAt(a.state, a.ring[0]!).ownerId = p1.id
    expect(getRelationBreakdown(a.state, p0.id, p1.id, data).reasons).toContainEqual({ label: 'Fronteira colada', value: -10 })
    expect(getRelation(a.state, p0.id, p1.id, data)).toBe(before - 10)
  })

  it('guerra declarada vale -40 e romper um pacto pesa mais 20', () => {
    const state = neutralGame('r33-guerra')
    const [p0, p1, p2] = [state.players[0]!, state.players[1]!, state.players[2]!]
    const war = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'guerra' }, data)
    expect(war.error).toBeUndefined()
    expect(getStoredRelation(war.state, p0.id, p1.id)).toBe(-40)
    expect(war.state.players[1]!.diplomacy[p0.id]!.status).toBe('guerra')
    // Já em guerra: o comando é recusado
    expect(applyCommand(war.state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'guerra' }, data).error).toContain('já estão em guerra')

    setDiplomacyBoth(state, p0.id, p2.id, 'acordo_comercial')
    const betrayal = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p2.id, action: 'guerra' }, data)
    expect(getStoredRelation(betrayal.state, p0.id, p2.id)).toBe(-60)
  })

  it('cada 10 turnos de acordo comercial valem +10, e a paz desfaz 1 ponto de ressentimento por turno', () => {
    const state = neutralGame('r33-comercio')
    const [p0, p1, p2] = [state.players[0]!, state.players[1]!, state.players[2]!]
    setDiplomacyBoth(state, p0.id, p1.id, 'acordo_comercial')
    adjustRelation(state, p0.id, p2.id, -8)
    const events: GameEvent[] = []
    for (let i = 0; i < 9; i += 1) processTensionOnNewTurn(state, data, events)
    expect(getStoredRelation(state, p0.id, p1.id)).toBe(0)
    processTensionOnNewTurn(state, data, events)
    expect(getStoredRelation(state, p0.id, p1.id)).toBe(10)
    expect(state.players[0]!.diplomacy[p1.id]!.dealTurns).toBe(10)
    expect(getStoredRelation(state, p0.id, p2.id)).toBe(0)
    for (let i = 0; i < 10; i += 1) processTensionOnNewTurn(state, data, events)
    expect(getStoredRelation(state, p0.id, p1.id)).toBe(20)
  })

  it('aliado do meu inimigo vale -15', () => {
    const state = neutralGame('r33-aliado')
    const [p0, p1, p2] = [state.players[0]!, state.players[1]!, state.players[2]!]
    setDiplomacyBoth(state, p0.id, p2.id, 'guerra')
    expect(getRelationBreakdown(state, p0.id, p1.id, data).reasons.some(r => r.label === 'Aliado do meu inimigo')).toBe(false)
    setDiplomacyBoth(state, p1.id, p2.id, 'alianca')
    expect(getRelationBreakdown(state, p0.id, p1.id, data).reasons).toContainEqual({ label: 'Aliado do meu inimigo', value: -15 })
  })
})

describe('Reforma 3.3 — a IA avalia propostas', () => {
  it('paz: -20 + cansaço × 8 + (força do proponente ÷ força própria − 1) × 40 + relação ÷ 2', () => {
    const state = neutralGame('r33-paz')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    setDiplomacyBoth(state, p0.id, p1.id, 'guerra')
    adjustRelation(state, p0.id, p1.id, -40)
    p1.diplomacy[p0.id]!.warTurns = 9
    expect(getWarWeariness(state, p1.id, p0.id)).toBe(3)
    const relation = getRelation(state, p0.id, p1.id, data)
    const ratio = Math.min(3, getMilitaryPower(state, p0.id, data) / getMilitaryPower(state, p1.id, data))
    const expected = -20 + 3 * 8 + Math.round((ratio - 1) * 40) + Math.round(relation / 2)
    const ev = evaluateProposal(state, p0.id, p1.id, 'paz', data)
    expect(ev.score).toBe(expected)
    expect(ev.accepted).toBe(expected >= 0)
    expect(ev.reasons.reduce((s, r) => s + r.value, 0)).toBe(ev.score)
    expect(ev.reasons.every(r => typeof r.label === 'string' && r.label.length > 0)).toBe(true)

    // Guerra recente: recusa, e o comando devolve o motivo sem mudar o estado
    p1.diplomacy[p0.id]!.warTurns = 0
    const refused = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'paz' }, data)
    expect(refused.error).toContain('recusou')
    expect(refused.error).toContain('Motivo principal')
    expect(refused.state).toBe(state)
    // Guerra longa: o cansaço vence e a paz é firmada com trégua
    p1.diplomacy[p0.id]!.warTurns = 30
    const peace = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'paz' }, data)
    expect(peace.error).toBeUndefined()
    expect(peace.state.players[1]!.diplomacy[p0.id]!.status).toBe('paz')
    expect(peace.state.players[0]!.diplomacy[p1.id]!.peaceCooldown).toBeGreaterThan(0)
    // Paz só faz sentido em guerra
    expect(applyCommand(peace.state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'paz' }, data).error).toBeTruthy()
  })

  it('comércio exige relação ≥ -10 e fronteiras abertas exigem relação ≥ 10', () => {
    const state = neutralGame('r33-limiares')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    const setRelation = (value: number) => adjustRelation(state, p0.id, p1.id, value - getRelation(state, p0.id, p1.id, data))
    expect(PROPOSAL_THRESHOLDS.trade).toBe(-10)
    expect(PROPOSAL_THRESHOLDS.openBorders).toBe(10)

    setRelation(-10)
    expect(evaluateProposal(state, p0.id, p1.id, 'comercio', data).accepted).toBe(true)
    expect(evaluateProposal(state, p0.id, p1.id, 'fronteiras', data).accepted).toBe(false)
    setRelation(-11)
    const refusedTrade = evaluateProposal(state, p0.id, p1.id, 'comercio', data)
    expect(refusedTrade.accepted).toBe(false)
    expect(refusedTrade.score).toBe(-1)
    expect(applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'comercio' }, data).error).toContain('recusou')

    setRelation(9)
    expect(evaluateProposal(state, p0.id, p1.id, 'fronteiras', data).accepted).toBe(false)
    setRelation(10)
    expect(evaluateProposal(state, p0.id, p1.id, 'fronteiras', data).accepted).toBe(true)
    const open = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'fronteiras' }, data)
    expect(open.error).toBeUndefined()
    expect(open.state.players[1]!.diplomacy[p0.id]!.status).toBe('fronteiras_abertas')
    const trade = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'comercio' }, data)
    expect(trade.error).toBeUndefined()
    expect(trade.state.players[0]!.diplomacy[p1.id]!.status).toBe('acordo_comercial')
    // Repetir o mesmo acordo é recusado
    expect(applyCommand(trade.state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'comercio' }, data).error).toBeTruthy()
  })

  it('aliança exige relação ≥ 40 e inimigo em comum', () => {
    const state = neutralGame('r33-alianca')
    const [p0, p1, p2] = [state.players[0]!, state.players[1]!, state.players[2]!]
    const setRelation = (value: number) => adjustRelation(state, p0.id, p1.id, value - getRelation(state, p0.id, p1.id, data))
    setRelation(80)
    const noEnemy = evaluateProposal(state, p0.id, p1.id, 'alianca', data)
    expect(noEnemy.accepted).toBe(false)
    expect(noEnemy.reasons.some(r => r.label === 'Sem inimigo em comum')).toBe(true)

    setDiplomacyBoth(state, p0.id, p2.id, 'guerra')
    setDiplomacyBoth(state, p1.id, p2.id, 'guerra')
    setRelation(39)
    expect(evaluateProposal(state, p0.id, p1.id, 'alianca', data).accepted).toBe(false)
    setRelation(40)
    const ok = evaluateProposal(state, p0.id, p1.id, 'alianca', data)
    expect(ok.accepted).toBe(true)
    expect(ok.reasons.reduce((s, r) => s + r.value, 0)).toBe(ok.score)
    const res = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'alianca' }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.players[1]!.diplomacy[p0.id]!.status).toBe('alianca')
  })
})

describe('Reforma 3.3 — a IA também propõe', () => {
  /** Deixa a IA de índice 1 com a vez, no turno pedido, já conhecendo a capital do humano. */
  function aiToMove(state: GameState, turn: number): GameState {
    state.turn = turn
    const res = applyCommand(state, { type: 'END_TURN', playerId: state.players[0]!.id }, data)
    expect(res.error).toBeUndefined()
    const next = res.state
    for (const other of [0, 2]) {
      next.players[1]!.fog[coordKey(capitalOf(next, other).coord)] = 1
    }
    expect(next.activePlayerIndex).toBe(1)
    return next
  }

  it('propõe paz ao jogador quando está cansada da guerra; o jogador aceita ou recusa por RESPOND_PROPOSAL', () => {
    const state = neutralGame('r33-ia-paz')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    setDiplomacyBoth(state, p0.id, p1.id, 'guerra')
    p1.diplomacy[p0.id]!.warTurns = 15
    const ready = aiToMove(state, 3)
    const turn = executeAiTurn(ready, p1.id, data)
    expect(turn.commands.some(c => c.type === 'DIPLOMACY_ACTION' && c.action === 'paz' && c.targetPlayerId === p0.id)).toBe(true)
    expect(turn.events.some(e => e.type === 'PROPOSAL_RECEIVED')).toBe(true)
    const proposal = (turn.state.pendingProposals ?? []).find(pr => pr.fromId === p1.id && pr.toId === p0.id && pr.action === 'paz')!
    expect(proposal).toBeDefined()
    // A guerra continua até o jogador responder
    expect(turn.state.players[0]!.diplomacy[p1.id]!.status).toBe('guerra')

    let human = turn.state
    for (let guard = 0; guard < 8 && human.activePlayerIndex !== 0; guard += 1) {
      human = executeAiTurn(human, human.players[human.activePlayerIndex]!.id, data).state
    }
    const stillThere = (human.pendingProposals ?? []).find(pr => pr.id === proposal.id)
    expect(stillThere).toBeDefined()

    const refused = applyCommand(human, { type: 'RESPOND_PROPOSAL', playerId: p0.id, proposalId: proposal.id, accept: false }, data)
    expect(refused.error).toBeUndefined()
    expect(refused.state.pendingProposals ?? []).toEqual((human.pendingProposals ?? []).filter(pr => pr.id !== proposal.id))
    expect(refused.state.players[0]!.diplomacy[p1.id]!.status).toBe('guerra')

    const accepted = applyCommand(human, { type: 'RESPOND_PROPOSAL', playerId: p0.id, proposalId: proposal.id, accept: true }, data)
    expect(accepted.error).toBeUndefined()
    expect(accepted.state.players[0]!.diplomacy[p1.id]!.status).toBe('paz')
    expect(accepted.state.players[1]!.diplomacy[p0.id]!.status).toBe('paz')
    // Proposta inexistente
    expect(applyCommand(accepted.state, { type: 'RESPOND_PROPOSAL', playerId: p0.id, proposalId: proposal.id, accept: true }, data).error).toBeTruthy()
  })

  it('propõe comércio a quem tem relação ≥ 20: IA com IA fecha na hora, com o jogador fica pendente', () => {
    const state = neutralGame('r33-ia-comercio')
    const [p0, p1, p2] = [state.players[0]!, state.players[1]!, state.players[2]!]
    adjustRelation(state, p1.id, p2.id, 60)
    adjustRelation(state, p1.id, p0.id, 60)
    const ready = aiToMove(state, 5)
    const turn = executeAiTurn(ready, p1.id, data)
    expect(turn.state.players[1]!.diplomacy[p2.id]!.status).toBe('acordo_comercial')
    expect(turn.state.players[2]!.diplomacy[p1.id]!.status).toBe('acordo_comercial')
    expect((turn.state.pendingProposals ?? []).some(pr => pr.fromId === p1.id && pr.toId === p0.id && pr.action === 'comercio')).toBe(true)
    expect(turn.state.players[0]!.diplomacy[p1.id]!.status).toBe('paz')
  })

  it('não propõe comércio a quem tem relação abaixo de 20', () => {
    const state = neutralGame('r33-ia-sem-comercio')
    const p1 = state.players[1]!
    const ready = aiToMove(state, 5)
    const turn = executeAiTurn(ready, p1.id, data)
    expect(turn.commands.some(c => c.type === 'DIPLOMACY_ACTION' && c.action === 'comercio')).toBe(false)
  })

  it('proposta sem resposta expira em 3 turnos', () => {
    const state = neutralGame('r33-expira')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    state.pendingProposals = [{ id: 'prop_x', fromId: p1.id, toId: p0.id, action: 'comercio', turn: state.turn, expiresTurn: state.turn + 3 }]
    const events: GameEvent[] = []
    state.turn += 3
    processTensionOnNewTurn(state, data, events)
    expect(state.pendingProposals!.length).toBe(1)
    state.turn += 1
    processTensionOnNewTurn(state, data, events)
    expect(state.pendingProposals!.length).toBe(0)
  })
})
