import { describe, expect, it } from 'vitest'
import {
  CITY_FOCUS_WEIGHT,
  GROWTH_COST_BASE,
  GROWTH_COST_PER_POP,
  GROWTH_COST_PER_POP_SQUARED,
  applyCommand,
  cloneState,
  computeBuildingUpkeep,
  computeCityYields,
  computeTileYields,
  coordKey,
  getCityFoodBalance,
  getCityTileWeights,
  getEndTurnBlockers,
  getGrowthCost,
  playerHasDoctrine,
  getStabilityYieldBonus,
  getTileYieldsForPlayer,
  getUnitProductionBlocker,
  getValidImprovementsAt,
  hexDistance,
  runAllPendingAiTurns,
  setDiplomacyBoth,
} from '../src/core'
import type { CityFocus, GameEvent, GameState } from '../src/core'
import { data, makeArena, newGame, put, tileAt } from './reforma-helpers'

function capitalOf(state: GameState, index: number) {
  const id = state.players[index]!.id
  return Object.values(state.cities).find(c => c.ownerId === id && c.isCapital)!
}

/** Encerra o turno do humano e joga os turnos das IAs; devolve os eventos do fim de turno do humano. */
function endTurn(state: GameState): { state: GameState; events: GameEvent[] } {
  const res = applyCommand(state, { type: 'END_TURN', playerId: state.players[0]!.id }, data)
  expect(res.error).toBeUndefined()
  return { state: runAllPendingAiTurns(res.state, data).state, events: res.events }
}

/** Reforma 4X, seção 3.1 — Economia. */
describe('Reforma 3.1 — comida, crescimento e fome', () => {
  it('cada habitante consome 1 de comida por turno', () => {
    const state = newGame('r31-consumo')
    const city = capitalOf(state, 0)
    city.population = 4
    const bal = getCityFoodBalance(city, state, state.players[0]!, data)
    expect(bal.consumption).toBe(4)
    expect(bal.net).toBe(bal.gross - 4)
    expect(bal.gross).toBe(computeCityYields(city, state, state.players[0]!, data).food)
  })

  it('o custo de crescimento segue a curva base + linear + quadrática e vale para cidades novas', () => {
    const cost = (pop: number) => GROWTH_COST_BASE + GROWTH_COST_PER_POP * pop + GROWTH_COST_PER_POP_SQUARED * pop * pop
    expect(getGrowthCost(1)).toBe(cost(1))
    expect(getGrowthCost(5)).toBe(cost(5))
    // Barato no começo, caro no fim: cada habitante custa mais que o anterior, e a diferença cresce
    expect(getGrowthCost(2) - getGrowthCost(1)).toBeGreaterThan(0)
    expect(getGrowthCost(8) - getGrowthCost(7)).toBeGreaterThan(getGrowthCost(2) - getGrowthCost(1))
    // A capital chega a 4 habitantes com menos de 100 de comida acumulada
    expect(getGrowthCost(1) + getGrowthCost(2) + getGrowthCost(3)).toBeLessThan(100)
    const state = newGame('r31-crescimento')
    for (const city of Object.values(state.cities)) {
      expect(city.foodNeeded).toBe(getGrowthCost(city.population))
    }
  })

  it('a cidade cresce com o saldo líquido, não com a comida bruta', () => {
    let state = newGame('r31-saldo')
    const city = capitalOf(state, 0)
    const bal = getCityFoodBalance(city, state, state.players[0]!, data)
    const stored = city.foodStored
    state = endTurn(state).state
    const after = state.cities[city.id]!
    if (after.population === city.population) {
      expect(after.foodStored).toBe(stored + bal.net)
    } else {
      expect(after.foodStored).toBe(stored + bal.net - getGrowthCost(city.population))
    }
  })

  it('saldo negativo com estoque zerado por 3 turnos seguidos tira 1 habitante', () => {
    let state = newGame('r31-fome')
    const p0 = state.players[0]!
    const city = capitalOf(state, 0)
    // Cidade grande demais para a terra que tem: só o centro urbano alimenta 12 habitantes
    for (const k of city.territory) {
      if (k !== coordKey(city.coord)) {
        state.tiles[k]!.ownerId = null
        state.tiles[k]!.cityId = null
      }
    }
    city.territory = [coordKey(city.coord)]
    city.population = 12
    city.foodStored = 0
    city.borderProgress = -1000
    expect(getCityFoodBalance(city, state, p0, data).net).toBeLessThan(0)

    const starved: GameEvent[] = []
    for (let i = 0; i < 2; i += 1) {
      const out = endTurn(state)
      state = out.state
      starved.push(...out.events.filter(e => e.type === 'CITY_STARVED'))
      expect(state.cities[city.id]!.population).toBe(12)
      expect(state.cities[city.id]!.starvingTurns).toBe(i + 1)
    }
    const third = endTurn(state)
    state = third.state
    starved.push(...third.events.filter(e => e.type === 'CITY_STARVED'))
    expect(state.cities[city.id]!.population).toBe(11)
    expect(state.cities[city.id]!.starvingTurns).toBe(0)
    expect(starved.length).toBe(1)
    expect(state.log.some(l => l.tag === 'fome' && l.text.includes('fome'))).toBe(true)
  })

  it('a cidade troca hexágonos por comida antes de passar fome por causa do foco', () => {
    const state = newGame('r31-anti-fome')
    const p0 = state.players[0]!
    const city = capitalOf(state, 0)
    city.population = 3
    city.focus = 'equilibrado'
    const balanced = computeCityYields(city, state, p0, data).food
    city.focus = 'producao'
    const focused = computeCityYields(city, state, p0, data).food
    if (balanced >= city.population) expect(focused).toBeGreaterThanOrEqual(city.population)
  })
})

describe('Reforma 3.1 — estabilidade', () => {
  it('acima de 4 rende +3% de produção e ouro por ponto, com teto de +24%', () => {
    expect(getStabilityYieldBonus(4)).toBe(0)
    expect(getStabilityYieldBonus(0)).toBe(0)
    expect(getStabilityYieldBonus(5)).toBeCloseTo(0.03)
    expect(getStabilityYieldBonus(8)).toBeCloseTo(0.12)
    expect(getStabilityYieldBonus(12)).toBeCloseTo(0.24)
    expect(getStabilityYieldBonus(20)).toBeCloseTo(0.24)
  })

  it('o bônus de estabilidade aparece no rendimento da cidade', () => {
    const state = newGame('r31-estab-rend')
    const p0 = state.players[0]!
    const city = capitalOf(state, 0)
    city.population = 6
    city.festivalTurnsRemaining = 0
    const calm = computeCityYields(city, state, p0, data)
    const calmStability = city.stability
    city.festivalTurnsRemaining = 3
    const party = computeCityYields(city, state, p0, data)
    expect(city.stability).toBeGreaterThan(Math.max(4, calmStability))
    expect(party.production).toBeGreaterThan(calm.production)
    expect(party.gold).toBeGreaterThanOrEqual(calm.gold)
    // Pernambuco é do Nordeste: a doutrina regional troca a taxa do bônus (5% por ponto em vez de 3%)
    const festa = playerHasDoctrine(p0, data, 'nordeste')
    const ratio = (1 + getStabilityYieldBonus(city.stability, festa)) / (1 + getStabilityYieldBonus(calmStability, festa))
    expect(Math.abs(party.production - calm.production * ratio)).toBeLessThanOrEqual(1.5)
  })

  it('com estabilidade ≤ -3 a cidade mais distante da capital se revolta e só volta a produzir com ≥ -2', () => {
    let state = newGame('r31-revolta', 'sao_paulo')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    const capital = capitalOf(state, 0)
    // Segunda cidade: a capital do vizinho passa para o jogador
    const far = capitalOf(state, 1)
    far.ownerId = p0.id
    far.isCapital = false
    for (const k of far.territory) state.tiles[k]!.ownerId = p0.id
    setDiplomacyBoth(state, p0.id, p1.id, 'guerra')
    p0.diplomacy[p1.id]!.warTurns = 200

    const out = endTurn(state)
    state = out.state
    expect(state.cities[far.id]!.inRevolt).toBe(true)
    expect(Boolean(state.cities[capital.id]!.inRevolt)).toBe(false)
    expect(out.events.some(e => e.type === 'CITY_REVOLT')).toBe(true)
    expect(state.log.some(l => l.tag === 'revolta')).toBe(true)
    const owner = state.players[0]!
    expect(computeCityYields(state.cities[far.id]!, state, owner, data).production).toBe(0)
    expect(computeCityYields(state.cities[capital.id]!, state, owner, data).production).toBeGreaterThan(0)

    // A guerra acaba: a estabilidade sobe e a revolta termina no fim do turno seguinte
    setDiplomacyBoth(state, p0.id, p1.id, 'paz')
    for (const p of state.players) {
      for (const rel of Object.values(p.diplomacy)) rel.warTurns = 0
    }
    state = endTurn(state).state
    expect(state.cities[far.id]!.ownerId === p0.id ? Boolean(state.cities[far.id]!.inRevolt) : false).toBe(false)
  })
})

describe('Reforma 3.1 — foco de cidade', () => {
  it('o foco pesa 2,5 vezes o rendimento escolhido', () => {
    expect(CITY_FOCUS_WEIGHT).toBe(2.5)
    const base = getCityTileWeights('equilibrado')
    const pairs: Array<[CityFocus, 'food' | 'production' | 'gold' | 'science']> = [
      ['comida', 'food'],
      ['producao', 'production'],
      ['ouro', 'gold'],
      ['ciencia', 'science'],
    ]
    for (const [focus, key] of pairs) {
      const w = getCityTileWeights(focus)
      expect(w[key]).toBeCloseTo(base[key] * 2.5)
      for (const other of ['food', 'production', 'gold', 'science'] as const) {
        if (other !== key) expect(w[other]).toBe(base[other])
      }
    }
  })

  it('SET_CITY_FOCUS muda os hexágonos trabalhados e rejeita cidade alheia ou foco inválido', () => {
    const state = newGame('r31-foco')
    const p0 = state.players[0]!
    const city = capitalOf(state, 0)
    city.population = 3
    // Dois tipos de terra bem diferentes ao redor: fartura de comida e fartura de produção
    const land = city.territory.filter(k => k !== coordKey(city.coord)).map(k => state.tiles[k]!).filter(t => t.biome !== 'agua')
    expect(land.length).toBeGreaterThanOrEqual(4)
    const sumOf = (focus: CityFocus) => {
      const res = applyCommand(state, { type: 'SET_CITY_FOCUS', playerId: p0.id, cityId: city.id, focus }, data)
      expect(res.error).toBeUndefined()
      const c = res.state.cities[city.id]!
      expect(c.focus).toBe(focus)
      const total = { food: 0, production: 0, gold: 0, science: 0 }
      for (const k of c.workedTiles) {
        const y = computeTileYields(res.state.tiles[k]!, res.state, res.state.players[0]!, data)
        total.food += y.food
        total.production += y.production
        total.gold += y.gold
        total.science += y.science
      }
      return total
    }
    const eq = sumOf('equilibrado')
    expect(sumOf('comida').food).toBeGreaterThanOrEqual(eq.food)
    expect(sumOf('ouro').gold).toBeGreaterThanOrEqual(eq.gold)
    expect(sumOf('ciencia').science).toBeGreaterThanOrEqual(eq.science)
    expect(sumOf('comida').food).toBeGreaterThanOrEqual(sumOf('ouro').food)

    const foreign = capitalOf(state, 1)
    expect(applyCommand(state, { type: 'SET_CITY_FOCUS', playerId: p0.id, cityId: foreign.id, focus: 'ouro' }, data).error).toBeTruthy()
    const bad = applyCommand(state, { type: 'SET_CITY_FOCUS', playerId: p0.id, cityId: city.id, focus: 'luxo' as CityFocus }, data)
    expect(bad.error).toBeTruthy()
    expect(bad.state).toBe(state)
  })
})

describe('Reforma 3.1 — melhorias validadas', () => {
  it('exige hexágono próprio, tecnologia e bioma ou recurso compatível', () => {
    const a = makeArena('r31-melhoria', { atWar: false })
    const p0 = a.state.players[0]!
    const worker = put(a.state, 0, 'trabalhador', a.center)
    p0.completedTechs = p0.completedTechs.filter(t => t !== 'roca_mandioca' && t !== 'engenho_acucar' && t !== 'mineracao')
    const build = (improvement: 'roca' | 'fazenda' | 'mina' | 'seringal' | 'forte_isolado') =>
      applyCommand(a.state, { type: 'BUILD_IMPROVEMENT', playerId: p0.id, unitId: worker.id, improvement }, data)

    // Fora do território
    expect(build('roca').error).toContain('território')
    tileAt(a.state, a.center).ownerId = p0.id
    // Sem tecnologia
    expect(build('roca').error).toContain('tecnologia')
    expect(getValidImprovementsAt(a.state, p0.id, a.center, data, worker)).not.toContain('roca')
    p0.completedTechs.push('roca_mandioca', 'mineracao', 'extrativismo')
    // Bioma e recurso incompatíveis: mina sem colina nem minério, seringal fora da Amazônia
    expect(build('mina').error).toContain('não combina')
    expect(build('seringal').error).toContain('não combina')
    expect(getValidImprovementsAt(a.state, p0.id, a.center, data, worker)).toContain('roca')
    // Colina libera a mina
    tileAt(a.state, a.center).relief = 'colina'
    expect(getValidImprovementsAt(a.state, p0.id, a.center, data, worker)).toContain('mina')
    tileAt(a.state, a.center).relief = 'plano'

    const ok = build('roca')
    expect(ok.error).toBeUndefined()
    expect(ok.state.tiles[coordKey(a.center)]!.improvement).toBe('roca')
    expect(ok.state.units[worker.id]!.buildCharges).toBe(worker.buildCharges - 1)
    // Forte isolado: tecnologia ou Engenheiro
    expect(build('forte_isolado').error).toContain('Engenheiro')
  })
})

describe('Reforma 3.1 — recurso estratégico e manutenção', () => {
  it('unidade com recurso exigido só entra na produção com o recurso no território ou por acordo comercial', () => {
    const state = newGame('r31-recurso', 'pernambuco')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    const city = capitalOf(state, 0)
    p0.completedTechs.push('extrativismo')
    for (const t of Object.values(state.tiles)) {
      if (t.resource === 'cavalos') delete t.resource
    }
    state.tradeRoutes = []
    expect(data.units.batedor_montado!.requiredResource).toBe('cavalos')
    expect(getUnitProductionBlocker(state, p0, 'batedor_montado', data)).toContain('requer o recurso')
    const blocked = applyCommand(state, { type: 'SET_PRODUCTION', playerId: p0.id, cityId: city.id, kind: 'unit', itemId: 'batedor_montado' }, data)
    expect(blocked.error).toContain('requer o recurso')

    // Recurso no próprio território
    const own = cloneState(state)
    const ownTile = own.cities[city.id]!.territory.map(k => own.tiles[k]!).find(t => t.biome !== 'agua' && coordKey(t) !== coordKey(city.coord))!
    ownTile.resource = 'cavalos'
    expect(applyCommand(own, { type: 'SET_PRODUCTION', playerId: p0.id, cityId: city.id, kind: 'unit', itemId: 'batedor_montado' }, data).error).toBeUndefined()

    // Recurso no território de um parceiro comercial
    const trade = cloneState(state)
    const partnerCity = capitalOf(trade, 1)
    trade.tiles[partnerCity.territory.find(k => k !== coordKey(partnerCity.coord))!]!.resource = 'cavalos'
    expect(getUnitProductionBlocker(trade, trade.players[0]!, 'batedor_montado', data)).not.toBeNull()
    setDiplomacyBoth(trade, p0.id, p1.id, 'acordo_comercial')
    expect(getUnitProductionBlocker(trade, trade.players[0]!, 'batedor_montado', data)).toBeNull()
    expect(applyCommand(trade, { type: 'SET_PRODUCTION', playerId: p0.id, cityId: city.id, kind: 'unit', itemId: 'batedor_montado' }, data).error).toBeUndefined()
  })

  it('a manutenção das construções sai do ouro a cada turno', () => {
    const base = newGame('r31-manutencao')
    const p0 = base.players[0]!
    const withWall = cloneState(base)
    capitalOf(withWall, 0).buildings.push('muralha_taipa')
    const upkeep = data.buildings.muralha_taipa!.upkeep
    expect(upkeep).toBeGreaterThan(0)
    expect(computeBuildingUpkeep(withWall, p0.id, data) - computeBuildingUpkeep(base, p0.id, data)).toBe(upkeep)
    const a = applyCommand(base, { type: 'END_TURN', playerId: p0.id }, data)
    const b = applyCommand(withWall, { type: 'END_TURN', playerId: p0.id }, data)
    expect(a.state.players[0]!.gold - b.state.players[0]!.gold).toBe(upkeep)
  })
})

describe('Reforma 3.1 — desmatamento (caminho único)', () => {
  it('exige Trabalhador com carga, consome a carga, rende produção e conta como floresta perdida', () => {
    const a = makeArena('r31-desmatar', { atWar: false })
    const p0 = a.state.players[0]!
    const warrior = put(a.state, 0, 'guerreiro_borduna', a.ring[0]!)
    tileAt(a.state, a.ring[0]!).nativeForest = true
    expect(applyCommand(a.state, { type: 'DEFOREST', playerId: p0.id, unitId: warrior.id }, data).error).toContain('Trabalhador')

    const worker = put(a.state, 0, 'trabalhador', a.center)
    expect(applyCommand(a.state, { type: 'DEFOREST', playerId: p0.id, unitId: worker.id }, data).error).toContain('floresta')
    tileAt(a.state, a.center).nativeForest = true
    const city = capitalOf(a.state, 0)
    city.currentProduction = { kind: 'building', id: 'muralha_taipa', progress: 0, totalCost: 500 }
    const res = applyCommand(a.state, { type: 'DEFOREST', playerId: p0.id, unitId: worker.id }, data)
    expect(res.error).toBeUndefined()
    const tile = res.state.tiles[coordKey(a.center)]!
    expect(tile.nativeForest).toBe(true)
    expect(tile.deforested).toBe(true)
    expect(res.state.units[worker.id]!.buildCharges).toBe(worker.buildCharges - 1)
    expect(res.state.cities[city.id]!.currentProduction!.progress).toBe(20)
    expect(res.state.players[0]!.forestWrath).toBe(1)
    // Não dá para desmatar duas vezes o mesmo hexágono
    expect(applyCommand(res.state, { type: 'DEFOREST', playerId: p0.id, unitId: worker.id }, data).error).toBeTruthy()
  })

  it('a cada 3 pontos de Ira da Mata um Encantado age contra o jogador', () => {
    const a = makeArena('r31-ira', { atWar: false })
    const p0 = a.state.players[0]!
    let state = a.state
    const spots = [a.center, a.ring[0]!, a.ring[1]!]
    const wrathEvents: GameEvent[] = []
    for (const spot of spots) {
      state = cloneState(state)
      tileAt(state, spot).nativeForest = true
      const worker = put(state, 0, 'trabalhador', spot)
      for (const u of Object.values(state.units)) {
        if (u.id !== worker.id && hexDistance(u.coord, spot) === 0) delete state.units[u.id]
      }
      const res = applyCommand(state, { type: 'DEFOREST', playerId: p0.id, unitId: worker.id }, data)
      expect(res.error).toBeUndefined()
      wrathEvents.push(...res.events.filter(e => e.type === 'FOREST_WRATH'))
      state = res.state
      delete state.units[worker.id]
    }
    expect(state.players[0]!.forestWrath).toBe(3)
    expect(wrathEvents.length).toBe(1)
    expect(state.log.some(l => l.tag === 'ira_mata' && l.text.startsWith('Ira da Mata'))).toBe(true)
  })
})

describe('Reforma 3.1 — consultas para a interface', () => {
  it('getTileYieldsForPlayer respeita a névoa e bate com o cálculo do motor', () => {
    const state = newGame('r31-lente')
    const p0 = state.players[0]!
    const hidden = Object.values(state.tiles).find(t => (p0.fog[coordKey(t)] ?? 0) === 0)!
    const seen = Object.values(state.tiles).find(t => (p0.fog[coordKey(t)] ?? 0) === 2 && t.ownerId === p0.id)!
    expect(getTileYieldsForPlayer(state, p0.id, hidden, data)).toBeNull()
    expect(getTileYieldsForPlayer(state, p0.id, seen, data)).toEqual(computeTileYields(seen, state, p0, data))
    expect(getTileYieldsForPlayer(state, 'ninguem', seen, data)).toBeNull()
  })

  it('getEndTurnBlockers aponta cidade sem produção e pesquisa vazia', () => {
    const state = newGame('r31-pendencias')
    const p0 = state.players[0]!
    const city = capitalOf(state, 0)
    city.currentProduction = null
    p0.currentTechId = null
    const pending = getEndTurnBlockers(state, p0.id, data)
    expect(pending.citiesWithoutProduction).toEqual([city.id])
    expect(pending.researchEmpty).toBe(true)
    expect(pending.blockers.map(b => b.kind).sort()).toEqual(['pesquisa', 'producao'])

    city.currentProduction = { kind: 'unit', id: 'guerreiro_borduna', progress: 0, totalCost: 30 }
    p0.currentTechId = 'ceramica'
    const clear = getEndTurnBlockers(state, p0.id, data)
    expect(clear.blockers).toEqual([])
    expect(clear.researchEmpty).toBe(false)
  })
})
