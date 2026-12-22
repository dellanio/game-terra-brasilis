import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  canBuildWonderInCity,
  computeCityYields,
  computeMonopolies,
  computeSupplyStatus,
  coordKey,
  createGameFromScenario,
  findBestDistrictTile,
  getAvailablePromotionsForUnit,
  getTechCostForPlayer,
  hexNeighbors,
  loadGameData,
  previewCityAttack,
  runAllPendingAiTurns,
} from '../src/core'
import type { UnitState } from '../src/core'

describe('Marco M3 — Sistemas completos do jogo base', () => {
  const data = loadGameData()

  it('possui exatamente 36 tecnologias em 6 Eras com pré-requisitos válidos, afinidade de bioma e impulsos', () => {
    expect(data.techList.length).toBe(36)
    for (let era = 1; era <= 6; era += 1) {
      const eraTechs = data.techList.filter(t => t.era === era)
      expect(eraTechs.length).toBe(6)
    }
    for (const tech of data.techList) {
      for (const req of tech.prerequisites) {
        expect(data.technologies[req]).toBeDefined()
        expect(data.technologies[req]!.era).toBeLessThanOrEqual(tech.era)
      }
    }

    const scenario = data.scenarios.m3_epico!
    const state = createGameFromScenario(scenario, { seed: 'm3-tech-test', playerTribeId: 'amazonas' }, data)
    const p0 = state.players[0]!
    // Afinidade de bioma (amazonia): extrativismo tem biomeAffinity ['amazonia', 'mata_atlantica'] -> -15%
    const extCost = getTechCostForPlayer(state, p0, 'extrativismo', data)
    expect(extCost).toBe(Math.round(data.technologies.extrativismo!.cost * 0.85))
    // Com impulso (-40%) acumulado
    p0.techImpulses.push('extrativismo')
    const boostedCost = getTechCostForPlayer(state, p0, 'extrativismo', data)
    expect(boostedCost).toBeLessThan(extCost)
  })

  it('permite construir Distritos especializados com bônus de adjacência calculado', () => {
    const scenario = data.scenarios.m3_epico!
    let state = createGameFromScenario(scenario, { seed: 'm3-district', playerTribeId: 'pernambuco' }, data)
    const p0 = state.players[0]!
    p0.completedTechs.push('cartografia', 'metalurgia', 'engenho_acucar')
    const city = Object.values(state.cities).find(c => c.ownerId === p0.id)!

    const before = computeCityYields(city, state, p0, data)
    const bestHex = findBestDistrictTile(state, city, 'liceu', data)
    expect(bestHex).not.toBeNull()

    const setRes = applyCommand(
      state,
      { type: 'SET_PRODUCTION', playerId: p0.id, cityId: city.id, kind: 'district', itemId: 'liceu', targetCoord: bestHex! },
      data,
    )
    expect(setRes.error).toBeUndefined()
    state = setRes.state
    state.players[0]!.gold = 1000
    const buyRes = applyCommand(state, { type: 'BUY_PRODUCTION', playerId: p0.id, cityId: city.id }, data)
    expect(buyRes.error).toBeUndefined()
    state = buyRes.state

    const updatedCity = state.cities[city.id]!
    expect(updatedCity.districts.some(d => d.type === 'liceu')).toBe(true)
    expect(state.tiles[coordKey(bestHex!)]!.district).toBe('liceu')

    const after = computeCityYields(updatedCity, state, state.players[0]!, data)
    expect(after.science).toBeGreaterThan(before.science)
  })

  it('aplica Fortificações níveis 3 e 4 (imunidade sem cerco) e Forte Isolado', () => {
    const scenario = data.scenarios.m3_epico!
    let state = createGameFromScenario(scenario, { seed: 'm3-forts', playerTribeId: 'minas_gerais' }, data)
    const p0 = state.players[0]!
    const p1 = state.players[1]!
    p0.completedTechs.push('fortificacao_pedra', 'exercito_regular')
    const city = Object.values(state.cities).find(c => c.ownerId === p0.id)!

    // Constrói nível 4: Fortaleza Abaluartada
    state.players[0]!.gold = 2000
    let res = applyCommand(
      state,
      { type: 'SET_PRODUCTION', playerId: p0.id, cityId: city.id, kind: 'building', itemId: 'fortaleza_abaluartada' },
      data,
    )
    expect(res.error).toBeUndefined()
    res = applyCommand(res.state, { type: 'BUY_PRODUCTION', playerId: p0.id, cityId: city.id }, data)
    expect(res.error).toBeUndefined()
    state = res.state

    const fortCity = state.cities[city.id]!
    expect(fortCity.fortificationLevel).toBe(4)
    expect(fortCity.maxWallHp).toBe(160)

    // Remove eventual guarnição em cima da cidade para testar diretamente o bombardeio da Fortaleza Nível 4
    for (const [uid, u] of Object.entries(state.units)) {
      if (u.ownerId === fortCity.ownerId && coordKey(u.coord) === coordKey(fortCity.coord)) {
        delete state.units[uid]
      }
    }

    // Coloca infantaria sem cerco e artilharia com cerco adjacentes à cidade para validar regra da Fortaleza nível 4
    const adj = hexNeighbors(fortCity.coord).find(n => {
      const t = state.tiles[coordKey(n)]
      return t && t.biome !== 'agua'
    })!
    const inf: UnitState = {
      id: 'u_inf_test',
      defId: 'fuzileiro',
      ownerId: p1.id,
      coord: adj,
      hp: 100,
      maxHp: 100,
      movement: 2,
      maxMovement: 2,
      hasAttacked: false,
      fortified: false,
      embarked: false,
      xp: 0,
      level: 1,
      promotions: [],
      buildCharges: 0,
    }
    const siege: UnitState = { ...inf, id: 'u_siege_test', defId: 'artilharia_unit' }
    state.units[inf.id] = inf
    state.units[siege.id] = siege

    const infPrev = previewCityAttack(state, inf, fortCity, data)
    const siegePrev = previewCityAttack(state, siege, fortCity, data)
    expect(infPrev.expectedDefenderDamage).toBe(0)
    expect(siegePrev.expectedDefenderDamage).toBeGreaterThan(10)

    // Constrói Forte Isolado em um hex com engenheiro
    const worker: UnitState = {
      id: 'u_worker_fort',
      defId: 'engenheiro',
      ownerId: p0.id,
      coord: adj,
      hp: 100,
      maxHp: 100,
      movement: 2,
      maxMovement: 2,
      hasAttacked: false,
      fortified: false,
      embarked: false,
      xp: 0,
      level: 1,
      promotions: [],
      buildCharges: 3,
    }
    state.units[worker.id] = worker
    const fortRes = applyCommand(
      state,
      { type: 'BUILD_IMPROVEMENT', playerId: p0.id, unitId: worker.id, improvement: 'forte_isolado' },
      data,
    )
    expect(fortRes.error).toBeUndefined()
    expect(fortRes.state.tiles[coordKey(adj)]!.improvement).toBe('forte_isolado')
    expect(fortRes.state.tiles[coordKey(adj)]!.fortLevel).toBe(2)
  })

  it('valida 7 Maravilhas Nacionais com unicidade global, reembolso de 50% em ouro e efeitos globais', () => {
    expect(data.wonderList.length).toBe(7)
    const scenario = data.scenarios.m3_epico!
    let state = createGameFromScenario(scenario, { seed: 'm3-wonders', playerTribeId: 'amazonas' }, data)
    const p0 = state.players[0]!
    const p1 = state.players[1]!
    p0.completedTechs.push('estrada_real', 'pesquisa_cientifica')
    p1.completedTechs.push('estrada_real', 'pesquisa_cientifica')
    p0.gold = 2000
    p1.gold = 200

    const c0 = Object.values(state.cities).find(c => c.ownerId === p0.id)!
    const c1 = Object.values(state.cities).find(c => c.ownerId === p1.id)!

    // P1 começa a construir Estrada Real (sem exigência de bioma/litoral) com progresso acumulado
    c1.currentProduction = { kind: 'wonder', id: 'estrada_real_maravilha', progress: 40, totalCost: 140 }

    // P0 constrói e conclui Estrada Real primeiro
    const elig0 = canBuildWonderInCity(state, c0, 'estrada_real_maravilha', data)
    expect(elig0.ok).toBe(true)

    let res = applyCommand(
      state,
      { type: 'SET_PRODUCTION', playerId: p0.id, cityId: c0.id, kind: 'wonder', itemId: 'estrada_real_maravilha' },
      data,
    )
    expect(res.error).toBeUndefined()
    res = applyCommand(res.state, { type: 'BUY_PRODUCTION', playerId: p0.id, cityId: c0.id }, data)
    expect(res.error).toBeUndefined()
    state = res.state

    expect(state.cities[c0.id]!.wonders).toContain('estrada_real_maravilha')
    expect(state.players[0]!.feats.wondersBuilt).toBe(1)
    // P1 deve ter perdido a fila e recebido reembolso de 50% do progresso (20 ouro)
    expect(state.cities[c1.id]!.currentProduction).toBeNull()
    expect(state.players[1]!.gold).toBe(220)
    // Não pode mais ser construída por ninguém
    expect(canBuildWonderInCity(state, state.cities[c1.id]!, 'estrada_real_maravilha', data).ok).toBe(false)

    // Verifica efeito global de Plano Piloto (+2 ciência todas as cidades)
    state.cities[c0.id]!.wonders.push('plano_piloto')
    const y0 = computeCityYields(state.cities[c0.id]!, state, state.players[0]!, data)
    expect(y0.science).toBeGreaterThanOrEqual(4)
  })

  it('permite Promoções de combate e Modernização (UPGRADE_UNIT) preservando XP e promoções', () => {
    const scenario = data.scenarios.m3_epico!
    let state = createGameFromScenario(scenario, { seed: 'm3-promo', playerTribeId: 'rio_grande_do_sul' }, data)
    const p0 = state.players[0]!
    p0.completedTechs.push('metalurgia')
    p0.gold = 500
    const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!
    const unit = Object.values(state.units).find(u => u.ownerId === p0.id && !u.isHero && (data.units[u.defId]?.strength ?? 0) > 0)!
    unit.defId = 'guerreiro_borduna'
    unit.coord = { ...cap.coord }
    unit.level = 2
    unit.xp = 35

    const promos = getAvailablePromotionsForUnit(unit, data)
    expect(promos.length).toBeGreaterThanOrEqual(2)

    let res = applyCommand(state, { type: 'PROMOTE_UNIT', playerId: p0.id, unitId: unit.id, promotionId: promos[0]!.id }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.units[unit.id]!.promotions).toContain(promos[0]!.id)

    res = applyCommand(res.state, { type: 'UPGRADE_UNIT', playerId: p0.id, unitId: unit.id }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.units[unit.id]!.defId).toBe('lanceiro')
    expect(res.state.units[unit.id]!.promotions).toContain(promos[0]!.id)
    expect(res.state.units[unit.id]!.xp).toBe(35)
  })

  it('valida Diplomacia completa (trégua, acordo comercial, aliança defensiva) e Vassalagem', () => {
    const scenario = data.scenarios.m3_epico!
    let state = createGameFromScenario(scenario, { seed: 'm3-diplo', playerTribeId: 'amazonas' }, data)
    const p0 = state.players[0]!
    const p1 = state.players[1]!
    const p2 = state.players[2]!

    // Guerra -> Paz -> bloqueio de trégua
    let res = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'guerra' }, data)
    expect(res.error).toBeUndefined()
    // (Reforma 4X) a paz depende do aceite: recém-declarada, a guerra não tem cansaço e a IA recusa
    const refused = applyCommand(res.state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'paz' }, data)
    expect(refused.error).toContain('recusou')
    // Depois de uma guerra longa o cansaço pesa e a mesma proposta é aceita
    res.state.players[1]!.diplomacy[p0.id]!.warTurns = 30
    res = applyCommand(res.state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'paz' }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.players[0]!.diplomacy[p1.id]!.peaceCooldown).toBeGreaterThan(0)
    const blockedWar = applyCommand(res.state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p1.id, action: 'guerra' }, data)
    expect(blockedWar.error).toBeDefined()

    // Aliança defensiva entre P1 e P2 -> P0 declara guerra a P2 e P1 entra automaticamente na guerra
    state = res.state
    state.players[1]!.diplomacy[p2.id] = { status: 'alianca', peaceCooldown: 0, warTurns: 0 }
    state.players[2]!.diplomacy[p1.id] = { status: 'alianca', peaceCooldown: 0, warTurns: 0 }
    const pactWar = applyCommand(state, { type: 'DIPLOMACY_ACTION', playerId: p0.id, targetPlayerId: p2.id, action: 'guerra' }, data)
    expect(pactWar.error).toBeUndefined()
    expect(pactWar.state.players[0]!.diplomacy[p1.id]!.status).toBe('guerra')

    // Vassalagem em cidade conquistada
    const city1 = Object.values(pactWar.state.cities).find(c => c.ownerId === p1.id)!
    city1.ownerId = p0.id
    city1.isCapital = false
    const annexedYield = computeCityYields(city1, pactWar.state, pactWar.state.players[0]!, data)
    const vassalRes = applyCommand(
      pactWar.state,
      { type: 'ANNEX_OR_VASSAL', playerId: p0.id, cityId: city1.id, mode: 'vassala' },
      data,
    )
    expect(vassalRes.error).toBeUndefined()
    expect(vassalRes.state.cities[city1.id]!.isVassal).toBe(true)
    const vassalYield = computeCityYields(vassalRes.state.cities[city1.id]!, vassalRes.state, vassalRes.state.players[0]!, data)
    expect(vassalYield.production).toBeLessThanOrEqual(annexedYield.production)
  })

  it('calcula Suprimento, Monopólios, aviso de Ciclo Econômico e Vitória por Hegemonia Econômica', () => {
    const scenario = data.scenarios.m2_mvp!
    let state = createGameFromScenario(scenario, { seed: 'm3-econ-heg', playerTribeId: 'pernambuco' }, data)
    const p0 = state.players[0]!
    const sup = computeSupplyStatus(state, p0.id, data)
    expect(sup.limit).toBeGreaterThanOrEqual(4)

    // Concede monopólio de um recurso de luxo presente no mapa para p0
    const luxTile = Object.values(state.tiles).find(t => t.resource && data.resources[t.resource]?.category === 'luxo')
    if (luxTile?.resource) {
      const targetRes = luxTile.resource
      for (const tile of Object.values(state.tiles)) {
        if (tile.resource === targetRes) {
          tile.ownerId = p0.id
          tile.improvement = 'engenho'
        }
      }
      expect(computeMonopolies(state, data)[p0.id]).toContain(targetRes)
    }

    // Dá amplo domínio de ouro e 5 rotas comerciais ativas para P0 para testar Vitória por Hegemonia Econômica
    p0.gold = 5000
    for (let i = 1; i < state.players.length; i += 1) {
      state.players[i]!.gold = 10
    }
    const cities = Object.values(state.cities)
    for (let r = 0; r < 5; r += 1) {
      state.tradeRoutes.push({
        id: `tr_heg_${r}`,
        ownerId: p0.id,
        fromCityId: cities[0]!.id,
        toCityId: cities[Math.min(cities.length - 1, 1)]!.id,
        toOwnerId: cities[Math.min(cities.length - 1, 1)]!.ownerId,
        unitType: 'terra',
        goldPerTurn: 12,
        foodPerTurn: 1,
        productionPerTurn: 0,
        blocked: false,
        turnsRemaining: 30,
        path: [coordKey(cities[0]!.coord), coordKey(cities[Math.min(cities.length - 1, 1)]!.coord)],
      })
    }

    // Força aviso do ciclo econômico para validar flag de aviso antecipado
    state.economicCycle.nextShiftTurn = state.turn + 5
    let sawCycleNotice = false
    for (let turn = 0; turn < 12 && state.phase === 'playing'; turn += 1) {
      const end = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
      expect(end.error).toBeUndefined()
      state = runAllPendingAiTurns(end.state, data).state
      if (state.economicCycle.announced) sawCycleNotice = true
    }

    expect(state.phase).toBe('ended')
    expect(state.winnerId).toBe(p0.id)
    expect(state.victoryType).toBe('economica')
    expect(sawCycleNotice).toBe(true)
  })

  it('executa simulação no Modo Épico (150 turnos) com Fenômenos Naturais, Acampamentos de Saqueadores e serialização íntegra', () => {
    const scenario = data.scenarios.m3_epico!
    expect(scenario.maxTurns).toBe(150)
    expect(scenario.maxEra).toBe(6)

    // 2 jogadores para simulação rápida e determinística em Vitest
    let state = createGameFromScenario(
      { ...scenario, aiCount: 1 },
      { seed: 'm3-epic-sim', playerTribeId: 'amazonas', aiTribeIds: ['pernambuco'] },
      data,
    )
    ;(state.players[0] as { isHuman: boolean }).isHuman = false

    let sawPhenomenon = false
    let sawRaider = false
    for (let i = 0; i < 60 && state.phase === 'playing' && state.turn <= 20; i += 1) {
      const res = runAllPendingAiTurns(state, data)
      state = res.state
      if (state.phenomena.length > 0) sawPhenomenon = true
      if (Object.keys(state.raiderCamps).length > 0) sawRaider = true
      if (state.phase === 'playing') {
        const cur = state.players[state.activePlayerIndex]!
        const end = applyCommand(state, { type: 'END_TURN', playerId: cur.id }, data)
        if (!end.error) state = end.state
      }
    }

    expect(state.turn).toBeGreaterThanOrEqual(16)
    expect(sawPhenomenon).toBe(true)
    expect(sawRaider).toBe(true)

    const roundTrip = JSON.parse(JSON.stringify(state))
    expect(roundTrip.turn).toBe(state.turn)
    expect(Object.keys(roundTrip.raiderCamps).length).toBe(Object.keys(state.raiderCamps).length)
  }, 15000)
})
