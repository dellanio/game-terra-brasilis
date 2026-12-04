import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  axialToWorld,
  coordKey,
  createGameFromScenario,
  findHexPath,
  getCityAt,
  getMilitaryUnitAt,
  getUnitReachableMap,
  hexDistance,
  hexNeighbors,
  loadGameData,
  previewUnitCombat,
  worldToAxial,
} from '../src/core'
import type { Command } from '../src/core'

describe('Marco M0 — Núcleo Puro Determinístico', () => {
  const data = loadGameData()

  it('valida dados JSON por schema e mantém expansão América do Sul desativada', () => {
    expect(data.biomeList.length).toBeGreaterThanOrEqual(4)
    const activeBiomes = data.biomeList.filter(b => b.enabled && b.id !== 'agua').map(b => b.id)
    expect(activeBiomes).toEqual(expect.arrayContaining(['amazonia', 'cerrado', 'pampa']))
    const expansionBiomes = data.biomeList.filter(b => b.expansion)
    expect(expansionBiomes.length).toBe(5)
    expect(expansionBiomes.every(b => !b.enabled)).toBe(true)
  })

  it('converte grade hexagonal axial <-> mundo e encontra caminho A* com custo por bioma', () => {
    const c = { q: 3, r: -2 }
    const w = axialToWorld(c, 1)
    expect(worldToAxial(w.x, w.z, 1)).toEqual(c)
    expect(hexDistance({ q: 0, r: 0 }, { q: 2, r: -1 })).toBe(2)

    const path = findHexPath(
      { q: 0, r: 0 },
      { q: 2, r: 0 },
      (_from, to) => (to.q === 1 && to.r === 0 ? 5 : 1),
    )
    expect(path).not.toBeNull()
    expect(path!.totalCost).toBe(3) // Contorna o hexágono caro (1,0)
  })

  it('é 100% determinístico: mesma semente + mesmos comandos = mesmo estado JSON', () => {
    const scen = data.scenarios.m0_nucleo!
    let s1 = createGameFromScenario(scen, { seed: 'seed-determinismo' }, data)
    let s2 = createGameFromScenario(scen, { seed: 'seed-determinismo' }, data)

    const p0 = s1.players[0]!.id
    const p1 = s1.players[1]!.id
    const cmds: Command[] = [
      { type: 'END_TURN', playerId: p0 },
      { type: 'END_TURN', playerId: p1 },
      { type: 'END_TURN', playerId: p0 },
      { type: 'END_TURN', playerId: p1 },
    ]
    for (const c of cmds) {
      s1 = applyCommand(s1, c, data).state
      s2 = applyCommand(s2, c, data).state
    }
    expect(JSON.stringify(s1)).toBe(JSON.stringify(s2))
  })

  it('permite mover unidade, respeita zona de controle e atualiza névoa de guerra', () => {
    const scen = data.scenarios.m0_nucleo!
    const state = createGameFromScenario(scen, { seed: 'm0-move' }, data)
    const p0 = state.players[0]!
    const unit = Object.values(state.units).find(u => u.ownerId === p0.id)!
    const reach = getUnitReachableMap(state, unit, data)
    expect(reach.size).toBeGreaterThan(0)

    const firstTarget = [...reach.values()][0]!.coord
    const res = applyCommand(state, { type: 'MOVE_UNIT', playerId: p0.id, unitId: unit.id, to: firstTarget }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.units[unit.id]!.coord).toEqual(firstTarget)
    expect(res.state.players[0]!.fog[coordKey(firstTarget)]).toBe(2)
  })

  it('resolve combate com prévia, modificador de terreno e flanqueamento', () => {
    const scen = data.scenarios.m0_nucleo!
    const state = createGameFromScenario(scen, { seed: 'm0-combat' }, data)
    const p0 = state.players[0]!
    const p1 = state.players[1]!
    const myUnits = Object.values(state.units).filter(u => u.ownerId === p0.id)
    const enemy = Object.values(state.units).find(u => u.ownerId === p1.id)!

    // Posiciona atacante adjacente ao inimigo em casa terrestre
    const adj = hexNeighbors(enemy.coord).filter(c => {
      const t = state.tiles[coordKey(c)]
      return t && t.biome !== 'agua' && !getMilitaryUnitAt(state, c) && !getCityAt(state, c)
    })
    expect(adj.length).toBeGreaterThanOrEqual(2)
    myUnits[0]!.coord = adj[0]!
    myUnits[0]!.movement = 2

    const previewSolo = previewUnitCombat(state, myUnits[0]!, enemy, data)
    expect(previewSolo.canAttack).toBe(true)

    // Adiciona segundo aliado adjacente para verificar bônus de flanqueamento (+10%)
    myUnits[1]!.coord = adj[1]!
    const previewFlank = previewUnitCombat(state, myUnits[0]!, enemy, data)
    expect(previewFlank.attackerStrength).toBeGreaterThan(previewSolo.attackerStrength)
    expect(previewFlank.attackerModifiers.some(m => m.includes('Flanqueamento'))).toBe(true)

    const res = applyCommand(
      state,
      { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: myUnits[0]!.id, defenderId: enemy.id },
      data,
    )
    expect(res.error).toBeUndefined()
    const defAfter = res.state.units[enemy.id]
    expect(!defAfter || defAfter.hp < enemy.hp).toBe(true)
  })

  it('produz unidade na cidade e roda 20 turnos sem erro', () => {
    const scen = data.scenarios.m0_nucleo!
    let state = createGameFromScenario(scen, { seed: 'm0-20turns' }, data)
    const p0 = state.players[0]!.id
    const p1 = state.players[1]!.id
    const initialUnits = Object.values(state.units).filter(u => u.ownerId === p0).length

    const city = Object.values(state.cities).find(c => c.ownerId === p0)!
    state = applyCommand(
      state,
      { type: 'SET_PRODUCTION', playerId: p0, cityId: city.id, kind: 'unit', itemId: 'batedor' },
      data,
    ).state

    for (let turn = 0; turn < 20; turn += 1) {
      if (state.phase === 'ended') break
      state = applyCommand(state, { type: 'END_TURN', playerId: p0 }, data).state
      if (state.phase === 'ended') break
      state = applyCommand(state, { type: 'END_TURN', playerId: p1 }, data).state
    }

    const finalUnits = Object.values(state.units).filter(u => u.ownerId === p0).length
    expect(finalUnits).toBeGreaterThan(initialUnits)
    expect(state.turn).toBe(21)
    expect(state.players[0]!.completedTechs.length).toBeGreaterThanOrEqual(1)
  })
})
