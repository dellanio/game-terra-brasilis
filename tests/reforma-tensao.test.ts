import { describe, expect, it } from 'vitest'
import {
  NEUTRAL_OWNER_ID,
  TENSION,
  applyCommand,
  cloneState,
  coordKey,
  createGameFromScenario,
  executeAiTurn,
  exportReplayPayload,
  getCoalitionStartTurn,
  getInvasionLandTurn,
  getStoredRelation,
  hexDistance,
  hexNeighbors,
  isTensionEnabled,
  processTensionOnNewTurn,
  replayFromPayload,
  setDiplomacyBoth,
} from '../src/core'
import type { GameEvent, GameState } from '../src/core'
import { data, makeArena, newGame, put, tileAt } from './reforma-helpers'

function capitalOf(state: GameState, index: number) {
  const id = state.players[index]!.id
  return Object.values(state.cities).find(c => c.ownerId === id && c.isCapital)!
}

function setScores(state: GameState, leaderIndex: number, leaderScore: number, others: number): void {
  state.players.forEach((p, i) => {
    p.score = i === leaderIndex ? leaderScore : others - Math.max(0, i - 1)
  })
}

function neutrals(state: GameState) {
  return Object.values(state.units).filter(u => u.ownerId === NEUTRAL_OWNER_ID)
}

/** Reforma 4X, seção 3.5 — Tensão e anti-snowball. */
describe('Reforma 3.5 — coalizão contra o líder', () => {
  it('só se forma a partir de 40% dos turnos e com o líder em 1,35× o segundo', () => {
    const state = newGame('r35-coalizao')
    expect(isTensionEnabled(state)).toBe(true)
    expect(getCoalitionStartTurn(state)).toBe(Math.ceil(state.maxTurns * 0.4))
    const events: GameEvent[] = []

    setScores(state, 0, 400, 100)
    state.turn = getCoalitionStartTurn(state) - 1
    processTensionOnNewTurn(state, data, events)
    expect(state.coalition ?? null).toBeNull()

    state.turn = getCoalitionStartTurn(state)
    setScores(state, 0, 134, 100)
    processTensionOnNewTurn(state, data, events)
    expect(state.coalition ?? null).toBeNull()
    expect(events.some(e => e.type === 'COALITION_FORMED')).toBe(false)
  })

  it('as IAs perdem 30 de relação com o líder, ganham 20 entre si e fazem as pazes entre si', () => {
    const state = newGame('r35-coalizao-efeito')
    const [leader, a, b, c] = [state.players[0]!, state.players[1]!, state.players[2]!, state.players[3]!]
    setDiplomacyBoth(state, a.id, b.id, 'guerra')
    setScores(state, 0, 135, 100)
    state.turn = getCoalitionStartTurn(state)
    const events: GameEvent[] = []
    processTensionOnNewTurn(state, data, events)

    expect(state.coalition?.leaderId).toBe(leader.id)
    expect(state.coalition?.memberIds.sort()).toEqual(state.players.slice(1).map(p => p.id).sort())
    expect(getStoredRelation(state, a.id, leader.id)).toBe(-30)
    expect(getStoredRelation(state, c.id, leader.id)).toBe(-30)
    expect(getStoredRelation(state, a.id, b.id)).toBe(20)
    expect(getStoredRelation(state, b.id, c.id)).toBe(20)
    expect(state.players[1]!.diplomacy[b.id]!.status).toBe('paz')
    const formed = events.filter(e => e.type === 'COALITION_FORMED')
    expect(formed.length).toBe(1)
    expect(formed[0]!.message).toContain('Coalizão')
    expect(state.log.some(l => l.tag === 'coalizao' && l.kind === 'diplomacy' && l.text.includes('Coalizão'))).toBe(true)

    // No turno seguinte nada se repete
    state.turn += 1
    const again: GameEvent[] = []
    processTensionOnNewTurn(state, data, again)
    expect(again.some(e => e.type === 'COALITION_FORMED')).toBe(false)
    expect(getStoredRelation(state, a.id, leader.id)).toBe(-29)

    // Com a disputa equilibrada de novo a coalizão se desfaz
    setScores(state, 0, 105, 100)
    state.turn += 1
    processTensionOnNewTurn(state, data, again)
    expect(state.coalition ?? null).toBeNull()
  })

  it('não vale para duelos nem para capítulos com objetivo roteirizado', () => {
    const duel = createGameFromScenario(data.scenarios.m1_duelo!, { seed: 'r35-duelo' }, data)
    expect(isTensionEnabled(duel)).toBe(false)
    setScores(duel, 0, 900, 10)
    duel.turn = duel.maxTurns - 1
    const events: GameEvent[] = []
    processTensionOnNewTurn(duel, data, events)
    expect(duel.coalition ?? null).toBeNull()
    expect(duel.invasion ?? null).toBeNull()
  })
})

describe('Reforma 3.5 — saqueadores vivos', () => {
  function withCamp(seed: string) {
    const a = makeArena(seed, { atWar: false })
    for (const id of Object.keys(a.state.raiderCamps)) delete a.state.raiderCamps[id]
    a.state.turn = 10
    a.state.raiderCamps.camp_t = { id: 'camp_t', coord: { ...a.center }, hp: 40, maxHp: 40, kind: 'contrabandista', lastSpawnTurn: 10 }
    return a
  }

  it('cada acampamento gera 1 unidade neutra a cada 8 turnos, no máximo 2 vivas', () => {
    const a = withCamp('r35-saque-spawn')
    const events: GameEvent[] = []
    for (let t = 11; t <= 17; t += 1) {
      a.state.turn = t
      processTensionOnNewTurn(a.state, data, events)
      expect(neutrals(a.state).length).toBe(0)
    }
    a.state.turn = 18
    processTensionOnNewTurn(a.state, data, events)
    expect(neutrals(a.state).length).toBe(1)
    const first = neutrals(a.state)[0]!
    expect(first.campId).toBe('camp_t')
    expect(hexDistance(first.coord, a.center)).toBeLessThanOrEqual(TENSION.raiderLeash)
    expect(a.state.players.some(p => p.id === NEUTRAL_OWNER_ID)).toBe(false)
    expect(events.some(e => e.type === 'RAIDERS_ACTED')).toBe(true)
    expect(a.state.log.some(l => l.tag === 'saqueadores' && l.text.includes('Saqueadores'))).toBe(true)

    for (let t = 19; t <= 26; t += 1) {
      a.state.turn = t
      processTensionOnNewTurn(a.state, data, events)
    }
    expect(neutrals(a.state).length).toBe(2)
    for (let t = 27; t <= 50; t += 1) {
      a.state.turn = t
      processTensionOnNewTurn(a.state, data, events)
    }
    expect(neutrals(a.state).length).toBe(2)
  })

  it('o saqueador ataca a unidade mais próxima e o jogador pode revidar sem declarar guerra a ninguém', () => {
    const a = withCamp('r35-saque-ataque')
    const p0 = a.state.players[0]!
    const raider = put(a.state, 0, 'guerreiro_borduna', a.ring[0]!)
    raider.ownerId = NEUTRAL_OWNER_ID
    raider.campId = 'camp_t'
    const victim = put(a.state, 0, 'trabalhador', a.ring[1]!)
    const guard = put(a.state, 0, 'guerreiro_borduna', { q: a.center.q * 2 - a.ring[0]!.q, r: a.center.r * 2 - a.ring[0]!.r })
    expect(hexDistance(raider.coord, victim.coord)).toBe(1)
    const events: GameEvent[] = []
    a.state.turn = 11
    processTensionOnNewTurn(a.state, data, events)
    const attack = events.find(e => e.type === 'RAIDERS_ACTED' && e.payload?.action === 'attack')
    expect(attack).toBeDefined()
    const hurt = !a.state.units[victim.id] || a.state.units[victim.id]!.hp < victim.maxHp || a.state.units[guard.id]!.hp < guard.maxHp
    expect(hurt).toBe(true)

    // O jogador revida com o mesmo comando de ataque
    const target = neutrals(a.state)[0]!
    const avenger = put(a.state, 0, 'guerreiro_borduna', hexNeighbors(target.coord).find(c => !Object.values(a.state.units).some(u => coordKey(u.coord) === coordKey(c)) && a.state.tiles[coordKey(c)])!)
    const before = JSON.stringify(a.state.players.map(p => p.diplomacy))
    const res = applyCommand(a.state, { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: avenger.id, defenderId: target.id }, data)
    expect(res.error).toBeUndefined()
    expect(JSON.stringify(res.state.players.map(p => p.diplomacy))).toBe(before)
    const after = res.state.units[target.id]
    expect(!after || after.hp < target.hp).toBe(true)
  })

  it('sem unidade por perto, o saqueador vai até a melhoria e a destrói', () => {
    const a = withCamp('r35-saque-melhoria')
    const p0 = a.state.players[0]!
    const raider = put(a.state, 0, 'guerreiro_borduna', a.ring[0]!)
    raider.ownerId = NEUTRAL_OWNER_ID
    raider.campId = 'camp_t'
    const farm = tileAt(a.state, a.ring[3]!)
    farm.ownerId = p0.id
    farm.improvement = 'roca'
    const events: GameEvent[] = []
    for (let t = 11; t <= 14 && farm.improvement; t += 1) {
      a.state.turn = t
      processTensionOnNewTurn(a.state, data, events)
    }
    expect(farm.improvement).toBeUndefined()
    expect(events.some(e => e.type === 'RAIDERS_ACTED' && e.payload?.action === 'pillage')).toBe(true)
  })

  it('destruir o acampamento continua rendendo ouro', () => {
    const a = withCamp('r35-saque-ouro')
    const p0 = a.state.players[0]!
    const unit = put(a.state, 0, 'guerreiro_borduna', a.ring[0]!)
    const gold = p0.gold
    const res = applyCommand(a.state, { type: 'MOVE_UNIT', playerId: p0.id, unitId: unit.id, to: a.center }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.raiderCamps.camp_t).toBeUndefined()
    expect(res.state.players[0]!.gold).toBeGreaterThan(gold)
  })
})

describe('Reforma 3.5 — Invasão Estrangeira', () => {
  function coastalLeader(seed: string, difficulty: 'normal' | 'dificil' = 'normal') {
    const state = createGameFromScenario(data.scenarios.m2_mvp!, { seed, playerTribeId: 'pernambuco', difficulty }, data)
    const city = capitalOf(state, 0)
    const ring = hexNeighbors(city.coord).filter(c => state.tiles[coordKey(c)])
    state.tiles[coordKey(ring[0]!)]!.biome = 'agua'
    setScores(state, 0, 120, 100)
    for (const id of Object.keys(state.raiderCamps)) delete state.raiderCamps[id]
    return { state, city }
  }

  it('avisa 3 turnos antes e desembarca em 55% dos turnos junto à cidade costeira mais rica do líder', () => {
    const { state, city } = coastalLeader('r35-invasao')
    const land = getInvasionLandTurn(state)
    expect(land).toBe(Math.round(state.maxTurns * 0.55))
    const events: GameEvent[] = []

    state.turn = land - 4
    processTensionOnNewTurn(state, data, events)
    expect(events.some(e => e.type === 'INVASION_WARNING')).toBe(false)

    state.turn = land - 3
    processTensionOnNewTurn(state, data, events)
    const warning = events.find(e => e.type === 'INVASION_WARNING')!
    expect(warning).toBeDefined()
    expect(warning.message).toContain('Invasão Estrangeira')
    expect(warning.payload?.targetCityId).toBe(city.id)
    expect(warning.payload?.targetPlayerId).toBe(state.players[0]!.id)
    expect(state.log.some(l => l.tag === 'invasao_aviso')).toBe(true)
    expect(neutrals(state).length).toBe(0)

    state.turn = land - 1
    processTensionOnNewTurn(state, data, events)
    expect(events.filter(e => e.type === 'INVASION_WARNING').length).toBe(1)
    expect(neutrals(state).length).toBe(0)

    state.turn = land
    processTensionOnNewTurn(state, data, events)
    const landed = events.find(e => e.type === 'INVASION_LANDED')!
    expect(landed).toBeDefined()
    expect(landed.payload?.units).toBe(3)
    expect(state.log.some(l => l.tag === 'invasao' && l.text.includes('Invasão Estrangeira'))).toBe(true)
    expect(state.invasion?.landed).toBe(true)

    // Só acontece uma vez
    state.turn = land + 1
    const later: GameEvent[] = []
    processTensionOnNewTurn(state, data, later)
    expect(later.some(e => e.type === 'INVASION_LANDED' || e.type === 'INVASION_WARNING')).toBe(false)
  })

  it('são 3 unidades neutras da era do alvo (4 no Difícil), marcadas como invasoras', () => {
    for (const [difficulty, count] of [['normal', 3], ['dificil', 4]] as const) {
      const { state, city } = coastalLeader(`r35-invasao-${difficulty}`, difficulty)
      state.players[0]!.era = 2
      // Sem ninguém por perto para lutar: as unidades ficam como desembarcaram
      for (const u of Object.values(state.units)) {
        if (hexDistance(u.coord, city.coord) <= 5) delete state.units[u.id]
      }
      city.hp = 100000
      city.wallHp = 0
      const events: GameEvent[] = []
      state.turn = getInvasionLandTurn(state) - 3
      processTensionOnNewTurn(state, data, events)
      state.turn = getInvasionLandTurn(state)
      processTensionOnNewTurn(state, data, events)
      expect(events.find(e => e.type === 'INVASION_LANDED')!.payload?.units).toBe(count)
      const invaders = neutrals(state).filter(u => u.invader)
      expect(invaders.length).toBeGreaterThan(0)
      for (const u of invaders) {
        expect(u.invasionTargetCityId).toBe(city.id)
        expect(data.units[u.defId]!.era).toBeLessThanOrEqual(2)
        expect(hexDistance(u.coord, city.coord)).toBeLessThanOrEqual(2)
      }
      expect(Math.max(...invaders.map(u => data.units[u.defId]!.era))).toBe(2)
    }
  })

  it('os invasores atacam a cidade alvo; se ela cai é saqueada (ouro e 1 habitante) e a esquadra vai embora', () => {
    const { state, city } = coastalLeader('r35-invasao-saque')
    const p0 = state.players[0]!
    for (const u of Object.values(state.units)) {
      if (hexDistance(u.coord, city.coord) <= 5) delete state.units[u.id]
    }
    city.population = 5
    city.hp = 5
    city.wallHp = 0
    p0.gold = 200
    const events: GameEvent[] = []
    state.turn = getInvasionLandTurn(state) - 3
    processTensionOnNewTurn(state, data, events)
    for (let t = getInvasionLandTurn(state); t < getInvasionLandTurn(state) + 4; t += 1) {
      state.turn = t
      processTensionOnNewTurn(state, data, events)
      if (events.some(e => e.payload?.action === 'sack')) break
    }
    const sack = events.find(e => e.type === 'RAIDERS_ACTED' && e.payload?.action === 'sack')
    expect(sack).toBeDefined()
    expect(state.cities[city.id]!.ownerId).toBe(p0.id)
    expect(state.cities[city.id]!.population).toBe(4)
    expect(p0.gold).toBe(200 - (Math.round(200 * TENSION.sackGoldFraction) + TENSION.sackGoldFlat))
    expect(neutrals(state).filter(u => u.invader).length).toBe(0)
  })

  it('sem cidade costeira no mapa a invasão é cancelada com aviso', () => {
    const state = newGame('r35-invasao-sem-costa')
    for (const c of Object.values(state.cities)) {
      for (const nb of hexNeighbors(c.coord)) {
        const t = state.tiles[coordKey(nb)]
        if (t && t.biome === 'agua') t.biome = 'cerrado'
      }
    }
    const events: GameEvent[] = []
    state.turn = getInvasionLandTurn(state) - 3
    processTensionOnNewTurn(state, data, events)
    expect(events.find(e => e.type === 'INVASION_WARNING')?.payload?.cancelled).toBe(true)
    state.turn = getInvasionLandTurn(state)
    processTensionOnNewTurn(state, data, events)
    expect(events.some(e => e.type === 'INVASION_LANDED')).toBe(false)
  })
})

describe('Reforma — determinismo e saves antigos', () => {
  function playAi(seed: string, turns: number): GameState {
    let state = newGame(seed)
    let guard = 0
    while (state.phase === 'playing' && state.turn <= turns && guard < turns * 8) {
      const active = state.players[state.activePlayerIndex]!
      state = executeAiTurn(state, active.id, data).state
      guard += 1
    }
    return state
  }

  it('a mesma semente gera a mesma partida e o replay dos comandos reproduz o estado', () => {
    const a = playAi('r35-determinismo', 38)
    const b = playAi('r35-determinismo', 38)
    expect(JSON.stringify(b)).toBe(JSON.stringify(a))
    // A partida passou pelos sistemas novos
    expect(a.turn).toBeGreaterThan(getInvasionLandTurn(a))
    expect(a.invasion).toBeDefined()

    const replay = replayFromPayload(exportReplayPayload(a), data)
    expect(replay.errors).toEqual([])
    expect(replay.appliedCount).toBe(a.commandHistory.length)
    expect(replay.state.turn).toBe(a.turn)
    expect(replay.state.rngState).toBe(a.rngState)
    expect(JSON.stringify(replay.state.units)).toBe(JSON.stringify(a.units))
    expect(JSON.stringify(replay.state.players.map(p => [p.score, p.gold, p.diplomacy]))).toBe(
      JSON.stringify(a.players.map(p => [p.score, p.gold, p.diplomacy])),
    )
    expect(JSON.stringify(replay.state.relations)).toBe(JSON.stringify(a.relations))
  }, 120000)

  it('save antigo, sem os campos novos, segue jogando com valores padrão', () => {
    const fresh = playAi('r35-save-antigo', 6)
    const old = cloneState(fresh) as GameState
    delete old.relations
    delete old.coalition
    delete old.invasion
    delete old.pendingProposals
    for (const c of Object.values(old.cities)) {
      delete c.focus
      delete c.starvingTurns
      delete c.inRevolt
    }
    for (const camp of Object.values(old.raiderCamps)) delete camp.lastSpawnTurn
    for (const p of old.players) {
      delete p.forestWrath
      for (const rel of Object.values(p.diplomacy)) {
        delete rel.dealTurns
        delete rel.aggressor
      }
    }
    for (const l of old.log) delete (l as { tag?: string }).tag
    old.raiderCamps.velho = { id: 'velho', coord: { ...Object.values(old.cities)[0]!.coord }, hp: 40, maxHp: 40, kind: 'pirata' }

    let state = old
    let guard = 0
    while (state.phase === 'playing' && state.turn <= 40 && guard < 400) {
      state = executeAiTurn(state, state.players[state.activePlayerIndex]!.id, data).state
      guard += 1
    }
    expect(state.turn).toBeGreaterThan(30)
    expect(state.invasion).toBeDefined()
    expect(old.raiderCamps.velho!.lastSpawnTurn === undefined || typeof old.raiderCamps.velho!.lastSpawnTurn === 'number').toBe(true)
  }, 120000)
})
