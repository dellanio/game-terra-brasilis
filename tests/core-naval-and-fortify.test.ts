import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  coordKey,
  createGameFromScenario,
  hexNeighbors,
  loadGameData,
  previewCityAttack,
  previewUnitCombat,
  runAllPendingAiTurns,
} from '../src/core'
import type { GameState, UnitState } from '../src/core'

function makeUnit(
  id: string,
  ownerId: string,
  defId: string,
  q: number,
  r: number,
  overrides: Partial<UnitState> = {},
): UnitState {
  return {
    id,
    defId,
    ownerId,
    coord: { q, r },
    hp: 100,
    maxHp: 100,
    movement: 4,
    maxMovement: 4,
    hasAttacked: false,
    fortified: false,
    xp: 0,
    level: 1,
    promotions: [],
    buildCharges: 0,
    isHero: false,
    embarked: false,
    ...overrides,
  }
}

describe('Fortificar (cura e defesa) & Sistema Naval de Terra Brasilis', () => {
  const data = loadGameData()

  it('Fortificar cura a unidade ferida no mesmo turno em que é ativado (+20 cidade, +10 território próprio, +5 neutro)', () => {
    let state = createGameFromScenario(
      data.scenarios.m1_duelo!,
      { seed: 'fortify-heal-test', playerTribeId: 'amazonas', aiTribeIds: ['rio_grande_do_sul'] },
      data,
    )
    const p0 = state.players[0]!
    const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!

    // Coloca guerreiro ferido na capital e ativa Fortificar no mesmo turno
    const garrison = makeUnit('u_test_fort', p0.id, 'guerreiro_borduna', cap.coord.q, cap.coord.r, {
      hp: 60,
      movement: 2,
      maxMovement: 2,
    })
    state.units[garrison.id] = garrison

    const fortRes = applyCommand(state, { type: 'FORTIFY_UNIT', playerId: p0.id, unitId: garrison.id }, data)
    expect(fortRes.error).toBeUndefined()
    expect(fortRes.state.units[garrison.id]!.fortified).toBe(true)
    expect(fortRes.state.units[garrison.id]!.movement).toBe(0)

    // Encerra turno e deixa IA jogar: na volta ao jogador 0, a unidade DEVE ter curado +20 HP (60 -> 80)
    const endRes = applyCommand(fortRes.state, { type: 'END_TURN', playerId: p0.id }, data)
    expect(endRes.error).toBeUndefined()
    const nextTurnState = runAllPendingAiTurns(endRes.state, data).state
    expect(nextTurnState.units[garrison.id]!.hp).toBe(80)
  })

  it('possui todas as unidades militares navais principais e valida o triângulo tático naval', () => {
    const requiredShips = [
      'canoa',
      'caravela',
      'nau',
      'galeao',
      'fragata',
      'canhoneira_fluvial',
      'couracado',
      'submarino',
      'corveta',
      'destroier',
      'porta_avioes',
    ]
    for (const id of requiredShips) {
      const def = data.units[id]
      expect(def, `Unidade naval ${id} deve existir`).toBeDefined()
      expect(def!.naval).toBe(true)
      expect(def!.navalRole).toBeDefined()
    }

    const state: GameState = createGameFromScenario(
      data.scenarios.m1_duelo!,
      { seed: 'naval-combat-rps' },
      data,
    )
    // Garante 2 hexágonos adjacentes de água aberta para o duelo naval
    const cA = { q: 2, r: 2 }
    const cB = { q: 3, r: 2 }
    state.tiles[coordKey(cA)]!.biome = 'agua'
    state.tiles[coordKey(cA)]!.navigableRiver = false
    state.tiles[coordKey(cB)]!.biome = 'agua'
    state.tiles[coordKey(cB)]!.navigableRiver = false

    // 1. Submarino vs Couraçado (+35% Torpedo anti-capital)
    const sub = makeUnit('u_sub', 'p0', 'submarino', cA.q, cA.r)
    const battleship = makeUnit('u_bb', 'p1', 'couracado', cB.q, cB.r)
    const subVsBb = previewUnitCombat(state, sub, battleship, data)
    expect(subVsBb.canAttack).toBe(true)
    expect(subVsBb.attackerModifiers.some(m => m.includes('Torpedo anti-capital +35%'))).toBe(true)

    // 2. Destróier vs Submarino (+35% Guerra antissubmarino e -20% defesa do Submarino)
    const dd = makeUnit('u_dd', 'p0', 'destroier', cA.q, cA.r)
    const enemySub = makeUnit('u_esub', 'p1', 'submarino', cB.q, cB.r)
    const ddVsSub = previewUnitCombat(state, dd, enemySub, data)
    expect(ddVsSub.attackerModifiers.some(m => m.includes('Guerra antissubmarino +35%'))).toBe(true)
    expect(ddVsSub.defenderModifiers.some(m => m.includes('Submarino exposto a escolta -20%'))).toBe(true)

    // 3. Couraçado vs Destróier (+25% Artilharia naval pesada)
    const ownBb = makeUnit('u_obb', 'p0', 'couracado', cA.q, cA.r)
    const enemyDd = makeUnit('u_edd', 'p1', 'destroier', cB.q, cB.r)
    const bbVsDd = previewUnitCombat(state, ownBb, enemyDd, data)
    expect(bbVsDd.attackerModifiers.some(m => m.includes('Artilharia naval pesada +25%'))).toBe(true)

    // 4. Navio vs tropa terrestre embarcada em água (-25% defesa embarcada)
    const embarkedInf = makeUnit('u_emb', 'p1', 'fuzileiro', cB.q, cB.r)
    const shipVsEmbarked = previewUnitCombat(state, dd, embarkedInf, data)
    expect(shipVsEmbarked.defenderModifiers.some(m => m.includes('Tropa embarcada vulnerável -25%'))).toBe(true)

    // 5. Fluvial em rio navegável ganha +20% Domínio fluvial
    state.tiles[coordKey(cA)]!.navigableRiver = true
    const gunboat = makeUnit('u_gb', 'p0', 'canhoneira_fluvial', cA.q, cA.r)
    const riverCombat = previewUnitCombat(state, gunboat, enemyDd, data)
    expect(riverCombat.attackerModifiers.some(m => m.includes('Domínio fluvial +20%'))).toBe(true)
  })

  it('Couraçados e Porta-Aviões podem bombardear Fortalezas Nível 4 e navios reparam ao lado de cidades costeiras próprias', () => {
    const state = createGameFromScenario(
      data.scenarios.m1_duelo!,
      { seed: 'naval-siege-and-repair' },
      data,
    )
    const p0 = state.players[0]!
    const p1 = state.players[1]!
    const enemyCity = Object.values(state.cities).find(c => c.ownerId === p1.id)!
    enemyCity.fortificationLevel = 4
    enemyCity.wallHp = 80
    // Limpa eventual guarnição sobre a cidade para testar o bombardeio direto à Fortaleza Nível 4
    for (const [uid, u] of Object.entries(state.units)) {
      if (u.ownerId === enemyCity.ownerId && coordKey(u.coord) === coordKey(enemyCity.coord)) {
        delete state.units[uid]
      }
    }

    const adjEnemy = hexNeighbors(enemyCity.coord).find(c => state.tiles[coordKey(c)])!
    state.tiles[coordKey(adjEnemy)]!.biome = 'agua'

    // Destróier (escolta) não rompe Fortaleza Nível 4
    const dd = makeUnit('u_dd_siege', p0.id, 'destroier', adjEnemy.q, adjEnemy.r)
    const ddCity = previewCityAttack(state, dd, enemyCity, data)
    expect(ddCity.canAttack).toBe(false)

    // Couraçado (capital) rompe Fortaleza Nível 4 com bônus +55%
    const bb = makeUnit('u_bb_siege', p0.id, 'couracado', adjEnemy.q, adjEnemy.r)
    const bbCity = previewCityAttack(state, bb, enemyCity, data)
    expect(bbCity.canAttack).toBe(true)
    expect(bbCity.attackerModifiers.some(m => m.includes('Bombardeio naval +55%'))).toBe(true)

    // Reparo naval ao lado da própria cidade costeira (+20 HP sem porto, +25 HP com porto)
    const ownCity = Object.values(state.cities).find(c => c.ownerId === p0.id)!
    const dockCoord = hexNeighbors(ownCity.coord).find(c => state.tiles[coordKey(c)])!
    state.tiles[coordKey(dockCoord)]!.biome = 'agua'
    ownCity.districts.push({ type: 'porto', coord: dockCoord })
    const woundedShip = makeUnit('u_ship_heal', p0.id, 'fragata', dockCoord.q, dockCoord.r, {
      hp: 50,
      movement: 5,
      maxMovement: 5,
    })
    state.units[woundedShip.id] = woundedShip

    const endRes = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
    const back = runAllPendingAiTurns(endRes.state, data).state
    expect(back.units[woundedShip.id]!.hp).toBe(75)
  })
})
