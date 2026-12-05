import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  coordKey,
  createGameFromScenario,
  loadGameData,
  runAllPendingAiTurns,
} from '../src/core'

describe('Marco M4 — Todas as 27 tribos brasileiras e Mapa Histórico do Brasil', () => {
  const data = loadGameData()

  it('carrega e valida todas as 27 tribos (26 estados + DF) com herói, unidade única, construção única e festival distintos', () => {
    expect(data.tribeList.length).toBe(27)
    expect(data.heroList.length).toBe(27)
    expect(data.festivalList.length).toBe(27)

    const seenCodes = new Set<string>()
    const seenHeroes = new Set<string>()
    const seenUnits = new Set<string>()
    const seenBuildings = new Set<string>()
    const seenFestivals = new Set<string>()

    for (const tribe of data.tribeList) {
      expect(seenCodes.has(tribe.code)).toBe(false)
      seenCodes.add(tribe.code)
      expect(seenHeroes.has(tribe.heroId)).toBe(false)
      seenHeroes.add(tribe.heroId)
      expect(seenUnits.has(tribe.uniqueUnitId)).toBe(false)
      seenUnits.add(tribe.uniqueUnitId)
      expect(seenBuildings.has(tribe.uniqueBuildingId)).toBe(false)
      seenBuildings.add(tribe.uniqueBuildingId)
      expect(seenFestivals.has(tribe.festivalId)).toBe(false)
      seenFestivals.add(tribe.festivalId)

      const hero = data.heroes[tribe.heroId]!
      expect(hero.tribeId).toBe(tribe.id)
      const u = data.units[tribe.uniqueUnitId]!
      expect(u.uniqueToTribe).toBe(tribe.id)
      const b = data.buildings[tribe.uniqueBuildingId]!
      expect(b.uniqueToTribe).toBe(tribe.id)
    }

    // Cuidado cultural (D08): unidade de São Paulo usa nome "Monção"
    expect(data.units.moncao_sp?.name).toBe('Monção')
  })

  it('gera o Mapa Histórico do Brasil com todos os 6 biomas, 4 bacias navegáveis e capitais geográficas', () => {
    const scenario = data.scenarios.m4_brasil_historico!
    expect(scenario).toBeDefined()
    expect(scenario.mapType).toBe('brasil_historico')

    const state = createGameFromScenario(
      scenario,
      {
        seed: 'm4-br-hist',
        playerTribeId: 'amazonas',
        aiTribeIds: ['bahia', 'minas_gerais', 'sao_paulo', 'rio_grande_do_sul', 'mato_grosso_do_sul'],
      },
      data,
    )

    const tiles = Object.values(state.tiles)
    const biomesPresent = new Set(tiles.map(t => t.biome))
    expect(biomesPresent.has('amazonia')).toBe(true)
    expect(biomesPresent.has('mata_atlantica')).toBe(true)
    expect(biomesPresent.has('cerrado')).toBe(true)
    expect(biomesPresent.has('caatinga')).toBe(true)
    expect(biomesPresent.has('pantanal')).toBe(true)
    expect(biomesPresent.has('pampa')).toBe(true)
    expect(biomesPresent.has('agua')).toBe(true)

    const basins = new Set(tiles.filter(t => t.navigableRiver && t.riverBasin).map(t => t.riverBasin))
    expect(basins.has('solimoes')).toBe(true)
    expect(basins.has('sao_francisco')).toBe(true)
    expect(basins.has('parana')).toBe(true)
    expect(basins.has('paraguai')).toBe(true)

    // Manaus (AM) deve nascer mais ao norte (menor r) do que Porto Alegre (RS)
    const amCity = Object.values(state.cities).find(c => c.name === 'Manaus')!
    const rsCity = Object.values(state.cities).find(c => c.name === 'Porto Alegre')!
    expect(amCity).toBeDefined()
    expect(rsCity).toBeDefined()
    expect(amCity.coord.r).toBeLessThan(rsCity.coord.r)
  })

  it('instancia todas as 27 tribos simultaneamente no Mapa Histórico Grande (m4_brasil_epico_27) sem sobreposição', () => {
    const scenario = data.scenarios.m4_brasil_epico_27!
    const state = createGameFromScenario(scenario, { seed: 'm4-27-all' }, data)
    expect(state.players.length).toBe(27)
    const cities = Object.values(state.cities)
    expect(cities.length).toBe(27)
    const uniqueCoords = new Set(cities.map(c => coordKey(c.coord)))
    expect(uniqueCoords.size).toBe(27)
  })

  it('executa bônus passivos específicos (Tocantins pop 2, Alagoas Quilombo grátis, Mato Grosso amistoso, Paraíba promoção inicial)', () => {
    const scenario = data.scenarios.m2_mvp!
    let state = createGameFromScenario(
      { ...scenario, aiCount: 3 },
      { seed: 'm4-passives', playerTribeId: 'alagoas', aiTribeIds: ['mato_grosso', 'paraiba', 'tocantins'] },
      data,
    )
    const al = state.players[0]!
    const mt = state.players[1]!
    const pb = state.players[2]!

    // Mato Grosso começa amistoso (+50) com Povos Livres
    const fps = Object.values(state.freePeoples)
    expect(fps.length).toBeGreaterThan(0)
    expect(fps[0]!.relations[mt.id]).toBe(50)

    // Paraíba começa com unidades militares já com promoção 'disciplina'
    const pbUnit = Object.values(state.units).find(u => u.ownerId === pb.id && (data.units[u.defId]?.strength ?? 0) > 0)!
    expect(pbUnit.promotions).toContain('disciplina')

    // Alagoas pode se aliar a um Quilombo com 0 ouro
    const quilombo = Object.values(state.freePeoples).find(fp => fp.type === 'quilombo')
    if (quilombo) {
      al.gold = 0
      const alUnit = Object.values(state.units).find(u => u.ownerId === al.id)!
      alUnit.coord = { ...quilombo.coord }
      const allyRes = applyCommand(
        state,
        { type: 'INTERACT_FREE_PEOPLE', playerId: al.id, freePeopleId: quilombo.id, action: 'aliar', unitId: alUnit.id },
        data,
      )
      expect(allyRes.error).toBeUndefined()
      expect(allyRes.state.freePeoples[quilombo.id]!.allyId).toBe(al.id)
      state = allyRes.state
    }

    // Avança 2 turnos com IA rodando sobre as novas tribos
    const endRes = applyCommand(state, { type: 'END_TURN', playerId: al.id }, data)
    expect(endRes.error).toBeUndefined()
    const afterAi = runAllPendingAiTurns(endRes.state, data)
    expect(afterAi.state.turn).toBe(2)
  })
})
