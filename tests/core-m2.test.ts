import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  createGameFromScenario,
  executeAiTurn,
  getProductionCost,
  loadGameData,
  spawnHeroInternal,
  spawnUnitInternal,
} from '../src/core'

describe('Marco M2 — MVP (6 biomas, 6 tribos, Eras 1-3, comércio, povos livres e heróis)', () => {
  const data = loadGameData()

  it('valida os 6 biomas ativos, 5 biomas de expansão desativados, 6 tribos MVP e 18 tecnologias (Eras 1-3)', () => {
    const enabledLand = data.biomeList.filter(b => b.enabled && b.id !== 'agua').map(b => b.id)
    expect(enabledLand.sort()).toEqual(['amazonia', 'caatinga', 'cerrado', 'mata_atlantica', 'pampa', 'pantanal'])
    const disabledExpansion = data.biomeList.filter(b => !b.enabled && b.expansion)
    expect(disabledExpansion.length).toBe(5)

    const mvpTribes = data.tribeList.filter(tr => tr.mvp)
    expect(mvpTribes.length).toBeGreaterThanOrEqual(6)
    for (const id of ['amazonas', 'pernambuco', 'piaui', 'minas_gerais', 'mato_grosso_do_sul', 'rio_grande_do_sul']) {
      const tr = data.tribes[id]
      expect(tr).toBeDefined()
      expect(data.units[tr!.uniqueUnitId]?.uniqueToTribe).toBe(id)
      expect(data.buildings[tr!.uniqueBuildingId]?.uniqueToTribe).toBe(id)
      expect(data.heroes[tr!.heroId]?.tribeId).toBe(id)
    }

    const era1 = data.techList.filter(t => t.era === 1)
    const era2 = data.techList.filter(t => t.era === 2)
    const era3 = data.techList.filter(t => t.era === 3)
    expect(era1.length).toBe(6)
    expect(era2.length).toBe(6)
    expect(era3.length).toBe(6)
  })

  it('gera mapa m2_mvp com todos os 6 biomas brasileiros, rios navegáveis, recursos e povos livres', () => {
    const scenario = data.scenarios.m2_mvp!
    const state = createGameFromScenario(scenario, { seed: 'm2-biomas-teste' }, data)

    expect(state.players.length).toBe(6)
    const biomesPresent = new Set(Object.values(state.tiles).map(t => t.biome))
    for (const b of ['agua', 'amazonia', 'mata_atlantica', 'cerrado', 'caatinga', 'pantanal', 'pampa']) {
      expect(biomesPresent.has(b)).toBe(true)
    }
    expect(Object.values(state.tiles).some(t => t.navigableRiver)).toBe(true)
    expect(Object.values(state.tiles).some(t => Boolean(t.resource))).toBe(true)
    expect(Object.keys(state.freePeoples).length).toBeGreaterThanOrEqual(3)
  })

  it('suporta fortificações nv.1 e nv.2 (alcance 2), desconto de cavalaria do MS e rotas comerciais', () => {
    const scenario = data.scenarios.m2_mvp!
    let state = createGameFromScenario(scenario, { seed: 'm2-mecanicas', playerTribeId: 'mato_grosso_do_sul' }, data)
    const p0 = state.players[0]!
    p0.completedTechs.push('palicada_tech', 'polvora', 'engenho_acucar', 'extrativismo')
    p0.gold = 300

    // Desconto de 20% em cavalaria para Mato Grosso do Sul
    // (Reforma 4X) a unidade única do MS substitui o Batedor Montado, que some da lista
    expect(getProductionCost(p0, 'unit', 'batedor_montado', data)).toBeNull()
    const cavCost = getProductionCost(p0, 'unit', 'cavaleiro_guaicuru', data)!
    expect(cavCost).toBeLessThan(data.units.cavaleiro_guaicuru!.cost)

    const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!
    // Constrói Muralha de Taipa (Fortificação nv.2)
    let r = applyCommand(state, { type: 'SET_PRODUCTION', playerId: p0.id, cityId: cap.id, kind: 'building', itemId: 'muralha_taipa' }, data)
    expect(r.error).toBeUndefined()
    state = r.state
    r = applyCommand(state, { type: 'BUY_PRODUCTION', playerId: p0.id, cityId: cap.id }, data)
    expect(r.error).toBeUndefined()
    state = r.state
    expect(state.cities[cap.id]!.fortificationLevel).toBe(2)
    expect(state.cities[cap.id]!.maxWallHp).toBe(80)

    // Abre rota comercial com Tropa de Mulas para outra cidade
    const otherCity = Object.values(state.cities).find(c => c.ownerId !== p0.id)!
    const trader = spawnUnitInternal(state, p0.id, 'tropa_mulas', cap.coord, data)
    r = applyCommand(
      state,
      { type: 'START_TRADE_ROUTE', playerId: p0.id, unitId: trader.id, fromCityId: cap.id, toCityId: otherCity.id },
      data,
    )
    expect(r.error).toBeUndefined()
    state = r.state
    expect(state.tradeRoutes.length).toBe(1)
    expect(state.tradeRoutes[0]!.goldPerTurn).toBeGreaterThanOrEqual(4)
  })

  it('permite interagir e aliar-se a Povos Livres e usar habilidade ativa de Herói nível 3', () => {
    const scenario = data.scenarios.m2_mvp!
    let state = createGameFromScenario(scenario, { seed: 'm2-heroi-fp', playerTribeId: 'amazonas' }, data)
    const p0 = state.players[0]!
    p0.gold = 120

    // Interação com Povo Livre (aproxima unidade e alia)
    const fp = Object.values(state.freePeoples)[0]!
    const hero = spawnHeroInternal(state, p0, fp.coord, data)!
    hero.level = 3

    let r = applyCommand(
      state,
      { type: 'INTERACT_FREE_PEOPLE', playerId: p0.id, freePeopleId: fp.id, action: 'aliar', unitId: hero.id },
      data,
    )
    expect(r.error).toBeUndefined()
    state = r.state
    expect(state.freePeoples[fp.id]!.allyId).toBe(p0.id)

    // Habilidade ativa do herói Ajuricaba (nível 3)
    const heroBefore = state.units[hero.id]!
    heroBefore.hp = 80
    r = applyCommand(state, { type: 'USE_HERO_ABILITY', playerId: p0.id, heroUnitId: hero.id }, data)
    expect(r.error).toBeUndefined()
    state = r.state
    expect(state.units[hero.id]!.hp).toBe(105)
    expect(state.units[hero.id]!.abilityCooldownRemaining).toBe(4)
  })

  it('completa partida MVP com 6 tribos e 6 IAs até a vitória (Dominação ou Pontuação) sem erros', () => {
    const scenario = { ...data.scenarios.m2_mvp!, maxTurns: 30 }
    let state = createGameFromScenario(scenario, { seed: 'm2-6tribos-sim' }, data)
    state.players[0] = { ...state.players[0]!, isHuman: false }

    let steps = 0
    while (state.phase === 'playing' && steps < 260) {
      const active = state.players[state.activePlayerIndex]!
      const res = executeAiTurn(state, active.id, data)
      state = res.state
      steps += 1
    }

    expect(state.phase).toBe('ended')
    expect(state.winnerId).toBeTruthy()
    expect(state.players.some(p => p.heroSpawned)).toBe(true)
    expect(state.players.some(p => p.era >= 2 || p.completedTechs.length >= 2)).toBe(true)
  }, 20000)
})
