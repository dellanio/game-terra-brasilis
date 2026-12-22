import { describe, expect, it } from 'vitest'
import {
  CYCLE_HANGOVER_STABILITY,
  CYCLE_HANGOVER_TURNS,
  applyCommand,
  computeCityStability,
  computeTileYields,
  coordKey,
  countCityHangoverTiles,
  getHangoverResources,
  runAllPendingAiTurns,
} from '../src/core'
import type { GameState } from '../src/core'
import { data, newGame } from './reforma-helpers'

function endTurn(state: GameState): GameState {
  const res = applyCommand(state, { type: 'END_TURN', playerId: state.players[0]!.id }, data)
  expect(res.error).toBeUndefined()
  return runAllPendingAiTurns(res.state, data).state
}

function capital(state: GameState) {
  const id = state.players[0]!.id
  return Object.values(state.cities).find(c => c.ownerId === id && c.isCapital)!
}

/** Reforma 4X — Ciclos do Brasil: auge triplo e ressaca de 8 turnos. */
describe('Ciclos do Brasil — auge e ressaca', () => {
  it('recurso em alta rende o triplo do bônus de ouro e, em ressaca, metade', () => {
    const state = newGame('ciclo-rendimento')
    const city = capital(state)
    const tile = state.tiles[city.workedTiles[1] ?? coordKey(city.coord)]!
    tile.resource = 'ouro'
    const bonus = data.resources.ouro!.bonusYields.gold
    expect(bonus).toBeGreaterThan(0)

    state.economicCycle.activeResources = []
    const normal = computeTileYields(tile, state, state.players[0], data).gold

    state.economicCycle.activeResources = ['ouro']
    const boom = computeTileYields(tile, state, state.players[0], data).gold
    expect(boom - normal).toBe(Math.max(2, bonus * 2))

    state.economicCycle.activeResources = []
    state.economicCycle.hangoverResources = ['ouro']
    state.economicCycle.hangoverUntilTurn = state.turn + 3
    const hangover = computeTileYields(tile, state, state.players[0], data).gold
    expect(normal - hangover).toBe(Math.max(1, Math.ceil(bonus / 2)))

    // Acabou a ressaca: volta ao normal
    state.economicCycle.hangoverUntilTurn = state.turn
    expect(computeTileYields(tile, state, state.players[0], data).gold).toBe(normal)
  })

  it('cidade que trabalha 2 hexágonos do recurso em ressaca perde estabilidade; com 1 só, não', () => {
    const state = newGame('ciclo-estabilidade')
    const city = capital(state)
    const owner = state.players[0]!
    const others = Object.values(state.tiles)
      .filter(t => t.ownerId === owner.id && coordKey(t) !== coordKey(city.coord))
      .slice(0, 2)
    expect(others.length).toBe(2)
    for (const t of Object.values(state.tiles)) if (t.ownerId === owner.id) delete t.resource
    city.workedTiles = [coordKey(city.coord), ...others.map(t => coordKey(t))]

    // Um hexágono do recurso: ainda não é dependência
    others[0]!.resource = 'acucar'
    const baseOne = computeCityStability(city, state, owner, data)
    state.economicCycle.hangoverResources = ['acucar']
    state.economicCycle.hangoverUntilTurn = state.turn + CYCLE_HANGOVER_TURNS
    expect(countCityHangoverTiles(city, state)).toBe(1)
    expect(computeCityStability(city, state, owner, data)).toBe(baseOne)

    // Dois hexágonos: a cidade dependia do ciclo e sente a ressaca
    state.economicCycle.hangoverResources = []
    others[1]!.resource = 'acucar'
    const baseTwo = computeCityStability(city, state, owner, data)
    state.economicCycle.hangoverResources = ['acucar']
    expect(countCityHangoverTiles(city, state)).toBe(2)
    expect(computeCityStability(city, state, owner, data)).toBe(Math.max(-5, baseTwo - CYCLE_HANGOVER_STABILITY))
  })

  it('a virada do ciclo abre a ressaca do ciclo anterior, anuncia na Gazeta e ela termina sozinha', () => {
    let state = newGame('ciclo-virada')
    const before = [...state.economicCycle.activeResources]
    state.economicCycle.nextShiftTurn = state.turn + 2
    state = endTurn(state)
    expect(state.economicCycle.announced).toBe(true)
    expect(state.log.some(l => l.kind === 'cycle' && l.text.includes('ressaca'))).toBe(true)
    state = endTurn(state)

    expect(state.economicCycle.activeEra).toBe(2)
    expect(state.economicCycle.hangoverResources).toEqual(before)
    expect(state.economicCycle.hangoverUntilTurn).toBe(state.turn + CYCLE_HANGOVER_TURNS)
    expect(getHangoverResources(state)).toEqual(before)
    expect(state.log.some(l => l.kind === 'cycle' && l.text.includes('Ressaca de'))).toBe(true)

    for (let i = 0; i < CYCLE_HANGOVER_TURNS; i += 1) state = endTurn(state)
    expect(getHangoverResources(state)).toEqual([])
    expect(state.log.some(l => l.kind === 'cycle' && l.text.startsWith('Fim da ressaca'))).toBe(true)
  })
})
