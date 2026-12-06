import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  collectMapGiftInternal,
  coordKey,
  createGameFromScenario,
  getMapGiftAt,
  hexDistance,
  hexNeighbors,
  loadGameData,
  MAP_GIFT_INFO,
} from '../src/core'
import type { GameEvent, GameState, MapGiftRewardKind } from '../src/core'

describe('Presentes de exploração espalhados pelo mapa (mapGifts)', () => {
  const data = loadGameData()

  function createTestMatch(seed = 'terra-gifts-seed-1'): GameState {
    const scenario = data.scenarios.epico_padrao ?? data.scenarioList[0]!
    return createGameFromScenario(
      scenario,
      {
        seed,
        playerTribeId: 'acre',
      },
      data,
    )
  }

  it('gera presentes determinísticos em terrenos caminháveis e garante ao menos um perto da capital', () => {
    const s1 = createTestMatch('seed-deterministica-42')
    const s2 = createTestMatch('seed-deterministica-42')

    const gifts1 = Object.values(s1.mapGifts)
    const gifts2 = Object.values(s2.mapGifts)

    expect(gifts1.length).toBeGreaterThanOrEqual(5)
    expect(gifts1).toEqual(gifts2)

    const cityKeys = new Set(Object.values(s1.cities).map(c => coordKey(c.coord)))
    const fpKeys = new Set(Object.values(s1.freePeoples).map(fp => coordKey(fp.coord)))
    const encKeys = new Set(Object.values(s1.enchanted).map(e => coordKey(e.coord)))

    for (const g of gifts1) {
      const k = coordKey(g.coord)
      const tile = s1.tiles[k]
      expect(tile).toBeDefined()
      expect(tile!.biome).not.toBe('agua')
      expect(tile!.relief).not.toBe('serra')
      expect(cityKeys.has(k)).toBe(false)
      expect(fpKeys.has(k)).toBe(false)
      expect(encKeys.has(k)).toBe(false)
      expect(MAP_GIFT_INFO[g.kind]).toBeDefined()
    }

    const humanCap = Object.values(s1.cities).find(c => c.ownerId === s1.players[0]!.id && c.isCapital)!
    const nearCap = gifts1.some(g => {
      const d = hexDistance(humanCap.coord, g.coord)
      return d >= 2 && d <= 3
    })
    expect(nearCap).toBe(true)
  })

  it('coleta automaticamente um presente ao mover uma unidade sobre o hexágono', () => {
    const state = createTestMatch('seed-move-gift')
    const player = state.players[0]!
    const unit = Object.values(state.units).find(u => u.ownerId === player.id && u.movement > 0)!
    expect(unit).toBeDefined()

    // Encontra um vizinho caminhável livre e coloca um presente lá
    const dest = hexNeighbors(unit.coord).find(nb => {
      const t = state.tiles[coordKey(nb)]
      if (!t || t.biome === 'agua' || t.relief === 'serra') return false
      return !Object.values(state.units).some(u => coordKey(u.coord) === coordKey(nb))
    })!
    expect(dest).toBeDefined()

    // Limpa qualquer presente já existente nessa casa e posiciona um conhecido
    for (const [gid, g] of Object.entries(state.mapGifts)) {
      if (coordKey(g.coord) === coordKey(dest)) delete state.mapGifts[gid]
    }
    state.mapGifts.gift_test_move = {
      id: 'gift_test_move',
      kind: 'bau_bandeirante',
      coord: { q: dest.q, r: dest.r },
    }

    const res = applyCommand(
      state,
      { type: 'MOVE_UNIT', playerId: player.id, unitId: unit.id, to: dest },
      data,
    )
    expect(res.error).toBeUndefined()
    expect(getMapGiftAt(res.state, dest)).toBeUndefined()
    const giftEvent = res.events.find(e => e.type === 'GIFT_COLLECTED')
    expect(giftEvent).toBeDefined()
    expect(giftEvent!.payload?.playerId).toBe(player.id)
    expect(giftEvent!.payload?.giftKind).toBe('bau_bandeirante')
    expect(typeof giftEvent!.payload?.floatingLabel).toBe('string')
  })

  it('aplica corretamente todas as 7 recompensas de exploração', () => {
    const rewards: MapGiftRewardKind[] = [
      'gold',
      'science',
      'tech_impulse',
      'food',
      'reveal_map',
      'free_unit',
      'unit_boost',
    ]

    for (const reward of rewards) {
      const state = createTestMatch(`seed-reward-${reward}`)
      const player = state.players[0]!
      const unit = Object.values(state.units).find(u => u.ownerId === player.id && (data.units[u.defId]?.strength ?? 0) > 0)!
      const coord = { q: unit.coord.q, r: unit.coord.r }
      const key = coordKey(coord)

      state.mapGifts.gift_forced = {
        id: 'gift_forced',
        kind: 'oferenda_mata',
        coord,
      }

      const prevGold = player.gold
      const prevSci = player.scienceStored
      const prevImpulses = player.techImpulses.length
      const cap = Object.values(state.cities).find(c => c.ownerId === player.id)!
      const prevFood = cap.foodStored
      const prevPop = cap.population
      const prevUnitCount = Object.values(state.units).filter(u => u.ownerId === player.id).length

      if (reward === 'unit_boost') {
        unit.hp = Math.max(1, unit.maxHp - 40)
      }
      if (reward === 'reveal_map') {
        // Garante hexes desconhecidos por perto para validar revelação
        for (const t of Object.values(state.tiles)) {
          if (hexDistance(coord, t) >= 2 && hexDistance(coord, t) <= 4) {
            player.fog[coordKey(t)] = 0
          }
        }
      }
      if (reward === 'science') {
        player.currentTechId = 'roca_mandioca'
      }
      if (reward === 'food') {
        cap.foodStored = cap.foodNeeded - 5
      }

      const events: GameEvent[] = []
      const applied = collectMapGiftInternal(state, player, unit, key, data, events, reward)
      expect(applied).toBe(reward)
      expect(state.mapGifts.gift_forced).toBeUndefined()
      expect(events.some(e => e.type === 'GIFT_COLLECTED')).toBe(true)

      if (reward === 'gold') {
        expect(player.gold).toBeGreaterThan(prevGold)
      } else if (reward === 'science') {
        expect(player.scienceStored > prevSci || player.completedTechs.includes('roca_mandioca')).toBe(true)
      } else if (reward === 'tech_impulse') {
        expect(player.techImpulses.length).toBeGreaterThan(prevImpulses)
      } else if (reward === 'food') {
        expect(cap.population > prevPop || cap.foodStored > prevFood).toBe(true)
      } else if (reward === 'reveal_map') {
        const exploredAround = Object.values(state.tiles).filter(
          t => hexDistance(coord, t) <= 4 && (player.fog[coordKey(t)] ?? 0) > 0,
        ).length
        expect(exploredAround).toBeGreaterThan(5)
        expect(player.gold).toBeGreaterThan(prevGold)
      } else if (reward === 'free_unit') {
        const nextUnitCount = Object.values(state.units).filter(u => u.ownerId === player.id).length
        expect(nextUnitCount).toBe(prevUnitCount + 1)
      } else if (reward === 'unit_boost') {
        expect(unit.hp).toBeGreaterThan(Math.max(1, unit.maxHp - 40))
        expect(unit.xp).toBeGreaterThanOrEqual(20)
        expect(unit.movement).toBeGreaterThan(unit.maxMovement)
      }
    }
  })

  it('mantém retrocompatibilidade segura com saves antigos sem o campo mapGifts', () => {
    const state = createTestMatch('seed-legacy-save')
    const legacyState = { ...state } as Partial<GameState>
    delete legacyState.mapGifts

    const player = state.players[0]!
    const res = applyCommand(
      legacyState as GameState,
      { type: 'SELECT_TECH', playerId: player.id, techId: 'roca_mandioca' },
      data,
    )
    expect(res.error).toBeUndefined()
    expect(res.state.mapGifts).toEqual({})
  })
})
