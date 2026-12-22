import { describe, expect, it } from 'vitest'
import {
  COUNTER_ATTACK_FACTOR,
  REGIONAL_DOCTRINES,
  computeCityStability,
  computeTileYields,
  coordKey,
  getBuyProductionCost,
  getPlayerDoctrine,
  getStabilityYieldBonus,
  hexNeighbors,
  previewUnitCombat,
} from '../src/core'
import type { GameState } from '../src/core'
import { data, makeArena, newGame, put } from './reforma-helpers'

function capital(state: GameState) {
  const id = state.players[0]!.id
  return Object.values(state.cities).find(c => c.ownerId === id && c.isCapital)!
}

/** Reforma 4X, sprint 6 — cada região muda uma regra. */
describe('Doutrinas regionais', () => {
  it('toda facção tem uma doutrina e as cinco regiões têm regras diferentes', () => {
    for (const tribe of Object.values(data.tribes)) expect(REGIONAL_DOCTRINES[tribe.region]).toBeDefined()
    expect(new Set(Object.values(REGIONAL_DOCTRINES).map(d => d.rule)).size).toBe(5)
    expect(getPlayerDoctrine(newGame('doutrina', 'acre').players[0], data)?.name).toBe('Mata em Pé')
  })

  it('Norte: floresta nativa em pé rende +1 comida e +0,5 ciência', () => {
    const norte = newGame('regiao-norte', 'acre')
    const outro = newGame('regiao-norte', 'pernambuco')
    for (const state of [norte, outro]) {
      const tile = state.tiles[coordKey(capital(state).coord)]!
      tile.nativeForest = true
      tile.deforested = false
    }
    const yN = computeTileYields(norte.tiles[coordKey(capital(norte).coord)]!, norte, norte.players[0], data)
    const tileN = norte.tiles[coordKey(capital(norte).coord)]!
    tileN.nativeForest = false
    const yNoForest = computeTileYields(tileN, norte, norte.players[0], data)
    expect(yN.food - yNoForest.food).toBe(1)
    expect(yN.science - yNoForest.science).toBe(0.5)

    const tileO = outro.tiles[coordKey(capital(outro).coord)]!
    const withForest = computeTileYields(tileO, outro, outro.players[0], data)
    tileO.nativeForest = false
    const withoutForest = computeTileYields(tileO, outro, outro.players[0], data)
    expect(withForest.science - withoutForest.science).toBe(0)
  })

  it('Nordeste: estabilidade alta rende 3,5% por ponto, teto de 28%', () => {
    expect(getStabilityYieldBonus(8)).toBeCloseTo(0.12)
    expect(getStabilityYieldBonus(8, true)).toBeCloseTo(0.14)
    expect(getStabilityYieldBonus(12, true)).toBeCloseTo(0.28)
    expect(getStabilityYieldBonus(20, true)).toBeCloseTo(0.28)
    expect(getStabilityYieldBonus(4, true)).toBe(0)
  })

  it('Centro-Oeste: a expansão só pesa na estabilidade a partir da 5ª cidade', () => {
    const stabilityWith = (tribeId: string, extraCities: number) => {
      const state = newGame('regiao-centro-oeste', tribeId)
      const owner = state.players[0]!
      const city = capital(state)
      for (let i = 0; i < extraCities; i += 1) {
        state.cities[`extra_${i}`] = { ...city, id: `extra_${i}`, isCapital: false, territory: [], workedTiles: [] }
      }
      return computeCityStability(city, state, owner, data)
    }
    // Com 4 cidades: 2 acima do limite normal (-4), nenhuma acima do limite do Centro-Oeste
    expect(stabilityWith('goias', 0) - stabilityWith('goias', 3)).toBe(0)
    expect(stabilityWith('pernambuco', 0) - stabilityWith('pernambuco', 3)).toBe(4)
    // Com 5 cidades o Centro-Oeste começa a pagar
    expect(stabilityWith('goias', 0) - stabilityWith('goias', 4)).toBe(2)
  })

  it('Sudeste: comprar produção custa 35% menos', () => {
    const sudeste = newGame('regiao-sudeste', 'minas_gerais').players[0]!
    const outro = newGame('regiao-sudeste', 'pernambuco').players[0]!
    expect(getBuyProductionCost(outro, 40, data)).toBe(120)
    expect(getBuyProductionCost(sudeste, 40, data)).toBe(78)
  })

  it('Sul: o defensor contra-ataca com 150% da força', () => {
    const counterDamage = (aiTribeId: string) => {
      const arena = makeArena('regiao-sul', { aiTribeIds: [aiTribeId, 'bahia', 'amazonas', 'goias', 'minas_gerais'] })
      const attacker = put(arena.state, 0, 'guerreiro_borduna', arena.center)
      const defender = put(arena.state, 1, 'guerreiro_borduna', hexNeighbors(arena.center)[0]!)
      return previewUnitCombat(arena.state, attacker, defender, data).expectedAttackerDamage
    }
    expect(COUNTER_ATTACK_FACTOR).toBe(0.8)
    expect(counterDamage('rio_grande_do_sul')).toBeGreaterThan(counterDamage('distrito_federal'))
  })
})
