import { describe, expect, it } from 'vitest'
import brazilGeo from '../src/data/brazilGeo.json'
import {
  applyCommand,
  computeCityYields,
  coordKey,
  createGameFromScenario,
  getCityGarrisonMilitaryUnit,
  hexNeighbors,
  loadGameData,
  previewCityAttack,
  previewUnitCombat,
  SELECTABLE_MAPS,
} from '../src/core'
import type { GameData, HeroDef, ScenarioDef, UnitState } from '../src/core'

const data = loadGameData()

describe('Prioridade de Guarnição Militar sobre o HP da Cidade', () => {
  it('atacar cidade com unidade militar em cima fere a guarnição primeiro e preserva 100% do HP da cidade', () => {
    const scenario = data.scenarios.m1_duelo ?? data.scenarioList[0]!
    const state = createGameFromScenario(
      scenario,
      { seed: 'test-garrison-priority', playerTribeId: 'sao_paulo', aiTribeIds: ['bahia'] },
      data,
    )
    const p0 = state.players[0]!
    const p1 = state.players[1]!
    const enemyCity = Object.values(state.cities).find(c => c.ownerId === p1.id)!
    const neighborCoord = hexNeighbors(enemyCity.coord).find(n => {
      const t = state.tiles[coordKey(n)]
      return t && t.biome !== 'agua' && t.relief !== 'serra'
    })!

    for (const [uid, u] of Object.entries(state.units)) {
      if (coordKey(u.coord) === coordKey(enemyCity.coord) || coordKey(u.coord) === coordKey(neighborCoord)) {
        delete state.units[uid]
      }
    }

    const garrison: UnitState = {
      id: 'u_test_garrison',
      defId: 'guerreiro_borduna',
      ownerId: p1.id,
      coord: { ...enemyCity.coord },
      hp: 100,
      maxHp: 100,
      movement: 2,
      maxMovement: 2,
      hasAttacked: false,
      fortified: false,
      xp: 0,
      level: 1,
      promotions: [],
      buildCharges: 0,
      embarked: false,
    }
    const attacker: UnitState = {
      id: 'u_test_attacker',
      defId: 'guerreiro_borduna',
      ownerId: p0.id,
      coord: { ...neighborCoord },
      hp: 100,
      maxHp: 100,
      movement: 2,
      maxMovement: 2,
      hasAttacked: false,
      fortified: false,
      xp: 0,
      level: 1,
      promotions: [],
      buildCharges: 0,
      embarked: false,
    }
    state.units[garrison.id] = garrison
    state.units[attacker.id] = attacker
    p0.diplomacy[p1.id] = { status: 'guerra', warTurns: 1, peaceCooldown: 0 }
    p1.diplomacy[p0.id] = { status: 'guerra', warTurns: 1, peaceCooldown: 0 }

    expect(getCityGarrisonMilitaryUnit(state, enemyCity, data)?.id).toBe(garrison.id)

    const previewBlocked = previewCityAttack(state, attacker, enemyCity, data)
    expect(previewBlocked.expectedDefenderDamage).toBe(0)

    const initialCityHp = enemyCity.hp
    const res1 = applyCommand(
      state,
      { type: 'ATTACK_CITY', playerId: p0.id, attackerId: attacker.id, cityId: enemyCity.id },
      data,
    )
    expect(res1.error).toBeUndefined()
    expect(res1.state.cities[enemyCity.id]!.hp).toBe(initialCityHp)
    const garrisonAfter1 = res1.state.units[garrison.id]
    expect(!garrisonAfter1 || garrisonAfter1.hp < 100).toBe(true)

    const stateKill = structuredClone(state)
    stateKill.units[garrison.id]!.hp = 5
    const resKill = applyCommand(
      stateKill,
      { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: attacker.id, defenderId: garrison.id },
      data,
    )
    expect(resKill.state.units[garrison.id]).toBeUndefined()
    expect(resKill.state.cities[enemyCity.id]!.hp).toBe(initialCityHp)
    expect(coordKey(resKill.state.units[attacker.id]!.coord)).toBe(coordKey(neighborCoord))

    resKill.state.units[attacker.id]!.hasAttacked = false
    const resCityHit = applyCommand(
      resKill.state,
      { type: 'ATTACK_CITY', playerId: p0.id, attackerId: attacker.id, cityId: enemyCity.id },
      data,
    )
    expect(resCityHit.error).toBeUndefined()
    expect(resCityHit.state.cities[enemyCity.id]!.hp).toBeLessThan(initialCityHp)
  })
})

describe('Seleção de Mapas Distintos (>= 5 mapas por geografia e bioma)', () => {
  it('oferece ao menos 6 mapas selecionáveis distintos com assinaturas geográficas reais', () => {
    expect(SELECTABLE_MAPS.length).toBeGreaterThanOrEqual(6)
    const base = data.scenarios.m2_mvp ?? data.scenarioList[0]!

    const stats: Record<string, { waterRatio: number; biomeCounts: Record<string, number>; rivers: number }> = {}
    for (const preset of SELECTABLE_MAPS) {
      const mt = preset.id as ScenarioDef['mapType']
      const st = createGameFromScenario(
        { ...base, aiCount: 3, mapType: mt },
        { seed: `map-test-${mt}`, playerTribeId: 'amazonas', aiTribeIds: ['bahia', 'sao_paulo', 'rio_grande_do_sul'], mapType: mt },
        data,
      )
      expect(Object.keys(st.cities).length).toBe(4)
      const tiles = Object.values(st.tiles)
      const waterCount = tiles.filter(t => t.biome === 'agua').length
      const biomeCounts: Record<string, number> = {}
      let rivers = 0
      for (const t of tiles) {
        biomeCounts[t.biome] = (biomeCounts[t.biome] ?? 0) + 1
        if (t.navigableRiver) rivers += 1
      }
      stats[mt!] = { waterRatio: waterCount / tiles.length, biomeCounts, rivers }
    }

    expect(stats.ilhas!.waterRatio).toBeGreaterThan(stats.sertao_cerrado!.waterRatio + 0.12)
    const amzLand = (stats.bacia_amazonica!.biomeCounts.amazonia ?? 0) + (stats.bacia_amazonica!.biomeCounts.pantanal ?? 0)
    expect(amzLand).toBeGreaterThan(40)
    expect(stats.bacia_amazonica!.rivers).toBeGreaterThan(15)
    const sertLand = (stats.sertao_cerrado!.biomeCounts.caatinga ?? 0) + (stats.sertao_cerrado!.biomeCounts.cerrado ?? 0)
    expect(sertLand).toBeGreaterThan(40)
    const sulLand = (stats.peninsulas_sul!.biomeCounts.pampa ?? 0) + (stats.peninsulas_sul!.biomeCounts.mata_atlantica ?? 0)
    expect(sulLand).toBeGreaterThan(30)
  })
})

describe('27 Heróis Líderes (Retratos Gerados + Traços de Economia/Estratégia) e GeoJSON do Brasil', () => {
  it('todos os 27 estados possuem retrato gerado, traço econômico, traço estratégico e polígonos oficiais em brazilGeo.json', () => {
    expect(data.tribeList.length).toBe(27)
    expect(Object.keys(brazilGeo).length).toBe(27)

    for (const tribe of data.tribeList) {
      const geo = (brazilGeo as Record<string, { center: number[]; polygons: unknown[] }>)[tribe.code]
      expect(geo, `GeoJSON ausente para UF ${tribe.code}`).toBeDefined()
      expect(geo!.polygons.length).toBeGreaterThan(0)

      const hero = data.heroes[tribe.heroId]
      expect(hero, `Herói ausente para ${tribe.id}`).toBeDefined()
      expect(hero!.leaderTitle).toBeTruthy()
      expect(hero!.economyTrait?.name).toBeTruthy()
      expect(hero!.strategyTrait?.name).toBeTruthy()
      expect(hero!.portraitUrl).toMatch(/^\/assets\/heroes\/.+\.jpg$/)
    }
  })

  it('traços econômicos e estratégicos do líder alteram rendimentos e combate reais da tribo', () => {
    const base = data.scenarios.m1_duelo ?? data.scenarioList[0]!
    const stSp = createGameFromScenario(base, { seed: 'trait-check', playerTribeId: 'sao_paulo', aiTribeIds: ['bahia'] }, data)
    const pSp = stSp.players[0]!
    const capSp = Object.values(stSp.cities).find(c => c.ownerId === pSp.id)!
    const yieldsWithTrait = computeCityYields(capSp, stSp, pSp, data)

    const spHero = data.heroes[data.tribes.sao_paulo!.heroId]!
    const { economyTrait: _eco, strategyTrait: _strat, ...strippedRest } = spHero
    const strippedHero: HeroDef = { ...strippedRest }
    const noTraitData: GameData = {
      ...data,
      heroes: { ...data.heroes, [spHero.id]: strippedHero },
    }
    const yieldsWithoutTrait = computeCityYields(capSp, stSp, pSp, noTraitData)
    // José Bonifácio concede +3 Ciência por turno em todas as cidades (city_science)
    expect(yieldsWithTrait.science).toBeGreaterThan(yieldsWithoutTrait.science)

    // Tiradentes (Minas Gerais) concede +12% ataque em combate (attack_bonus_pct)
    const stMg = createGameFromScenario(base, { seed: 'trait-combat', playerTribeId: 'minas_gerais', aiTribeIds: ['bahia'] }, data)
    const pMg = stMg.players[0]!
    const mgHero = data.heroes[data.tribes.minas_gerais!.heroId]!
    const { economyTrait: _e2, strategyTrait: _s2, ...mgRest } = mgHero
    const noMgTraitData: GameData = {
      ...data,
      heroes: { ...data.heroes, [mgHero.id]: { ...mgRest } },
    }
    const uAtt = Object.values(stMg.units).find(u => u.ownerId === pMg.id && !u.isHero && data.units[u.defId]!.strength > 0)!
    const uDef = Object.values(stMg.units).find(u => u.ownerId !== pMg.id && !u.isHero && data.units[u.defId]!.strength > 0)!
    const adjTile = hexNeighbors(uDef.coord).find(n => {
      const t = stMg.tiles[coordKey(n)]
      return t && t.biome !== 'agua'
    })!
    uAtt.coord = { ...adjTile }
    const previewWith = previewUnitCombat(stMg, uAtt, uDef, data)
    const previewWithout = previewUnitCombat(stMg, uAtt, uDef, noMgTraitData)
    expect(previewWith.canAttack).toBe(true)
    expect(previewWith.attackerStrength).toBeGreaterThan(previewWithout.attackerStrength)
  })
})
