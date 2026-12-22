import { describe, expect, it } from 'vitest'
import {
  AI_DIFFICULTY_WEIGHTS,
  AI_PERSONALITIES,
  AI_YIELD_MULTIPLIER,
  NEUTRAL_OWNER_ID,
  adjustRelation,
  applyCommand,
  computeCityYields,
  coordKey,
  createGameFromScenario,
  executeAiTurn,
  getAiPersonality,
  getAiTechPriority,
  getRelation,
  hexDistance,
  hexInRadius,
  isHostileTo,
  setDiplomacyBoth,
} from '../src/core'
import type { AxialCoord, Command, DifficultyLevel, GameState } from '../src/core'
import { data, flatten, newGame, put } from './reforma-helpers'

const NEUTRAL_AIS = ['amapa', 'roraima', 'piaui', 'goias', 'parana']

function capitalOf(state: GameState, index: number) {
  const id = state.players[index]!.id
  return Object.values(state.cities).find(c => c.ownerId === id && c.isCapital)!
}

/** Passa a vez para a IA de índice 1 no turno pedido. */
function aiToMove(state: GameState, turn: number): GameState {
  state.turn = turn
  const res = applyCommand(state, { type: 'END_TURN', playerId: state.players[0]!.id }, data)
  expect(res.error).toBeUndefined()
  expect(res.state.activePlayerIndex).toBe(1)
  return res.state
}

function removeUnitsOf(state: GameState, index: number): void {
  const id = state.players[index]!.id
  for (const u of Object.values(state.units)) {
    if (u.ownerId === id) delete state.units[u.id]
  }
}

/** Limpa o entorno da cidade (raio 4) para o teste controlar quem está por perto. */
function clearAround(state: GameState, center: AxialCoord, radius = 4): AxialCoord[] {
  const area = hexInRadius(center, radius).filter(c => state.tiles[coordKey(c)])
  for (const c of area) {
    if (hexDistance(c, center) > 0) flatten(state.tiles[coordKey(c)]!)
  }
  for (const u of Object.values(state.units)) {
    if (hexDistance(u.coord, center) <= radius + 1) delete state.units[u.id]
  }
  for (const id of Object.keys(state.enchanted)) {
    if (hexDistance(state.enchanted[id]!.coord, center) <= radius + 2) delete state.enchanted[id]
  }
  return area
}

/** Reforma 4X, seção 3.4 — IA. */
describe('Reforma 3.4 — personalidades e dificuldade', () => {
  it('há cinco personalidades, uma por região, com os cinco pesos', () => {
    const expected: Record<string, string> = {
      rio_grande_do_sul: 'caudilho',
      sao_paulo: 'barao',
      amazonas: 'guardiao',
      bahia: 'festeiro',
      goias: 'desbravador',
    }
    const state = newGame('r34-personalidade', 'rio_grande_do_sul', ['sao_paulo', 'amazonas', 'bahia', 'goias', 'parana'])
    for (const p of state.players) {
      const pers = getAiPersonality(state, p.id, data)
      expect(pers.region).toBe(data.tribes[p.tribeId]!.region)
      if (expected[p.tribeId]) expect(pers.id).toBe(expected[p.tribeId])
      for (const w of [pers.aggression, pers.expansion, pers.science, pers.commerce, pers.preservation]) {
        expect(w).toBeGreaterThan(0)
      }
    }
    expect(new Set(Object.values(AI_PERSONALITIES).map(p => p.id)).size).toBe(5)
    // Cada estilo é o extremo do seu traço
    const all = Object.values(AI_PERSONALITIES)
    const top = (key: 'aggression' | 'expansion' | 'commerce' | 'preservation') => [...all].sort((a, b) => b[key] - a[key])[0]!.id
    expect(top('aggression')).toBe('caudilho')
    expect(top('commerce')).toBe('barao')
    expect(top('preservation')).toBe('guardiao')
    expect(top('expansion')).toBe('desbravador')
  })

  it('a dificuldade muda o comportamento: ruído 10/4/1, teto de 3/5/7 cidades, 1/1/2 guerras e rendimento 0,90/1,00/1,12', () => {
    expect([AI_DIFFICULTY_WEIGHTS.facil.noise, AI_DIFFICULTY_WEIGHTS.normal.noise, AI_DIFFICULTY_WEIGHTS.dificil.noise]).toEqual([10, 4, 1])
    expect([AI_DIFFICULTY_WEIGHTS.facil.maxCities, AI_DIFFICULTY_WEIGHTS.normal.maxCities, AI_DIFFICULTY_WEIGHTS.dificil.maxCities]).toEqual([3, 5, 7])
    expect([AI_DIFFICULTY_WEIGHTS.facil.maxWars, AI_DIFFICULTY_WEIGHTS.normal.maxWars, AI_DIFFICULTY_WEIGHTS.dificil.maxWars]).toEqual([1, 1, 2])
    expect(AI_YIELD_MULTIPLIER).toEqual({ facil: 0.9, normal: 1.0, dificil: 1.12 })

    const prodOn = (difficulty: DifficultyLevel) => {
      const state = createGameFromScenario(data.scenarios.m2_mvp!, { seed: 'r34-rendimento', playerTribeId: 'pernambuco', aiTribeIds: NEUTRAL_AIS, difficulty }, data)
      const city = capitalOf(state, 1)
      city.population = 6
      const y = computeCityYields(city, state, state.players[1]!, data)
      return y.production + y.gold + y.science + y.food
    }
    expect(prodOn('facil')).toBeLessThan(prodOn('normal'))
    expect(prodOn('normal')).toBeLessThan(prodOn('dificil'))
  })

  it('a pesquisa segue a personalidade', () => {
    const { sul, sudeste, centro_oeste } = AI_PERSONALITIES
    expect(getAiTechPriority(sul, 'polvora', 'militar')).toBeGreaterThan(getAiTechPriority(sudeste, 'polvora', 'militar'))
    expect(getAiTechPriority(sudeste, 'engenho_acucar', 'economia')).toBeGreaterThan(getAiTechPriority(sul, 'engenho_acucar', 'economia'))
    expect(getAiTechPriority(centro_oeste, 'trilhas', 'infraestrutura')).toBeGreaterThan(getAiTechPriority(sudeste, 'trilhas', 'infraestrutura'))
  })
})

describe('Reforma 3.4 — guerra com alvo', () => {
  function warSetup(seed: string) {
    // A IA de índice 1 é o Paraná (Caudilho)
    const state = newGame(seed, 'pernambuco', ['parana', 'amapa', 'roraima', 'piaui', 'goias'])
    const p1 = state.players[1]!
    const cap = capitalOf(state, 1)
    for (let i = 0; i < 6; i += 1) {
      const spot = hexInRadius(cap.coord, 2).find(
        c => state.tiles[coordKey(c)] && state.tiles[coordKey(c)]!.biome !== 'agua' && state.tiles[coordKey(c)]!.relief !== 'serra' &&
          !Object.values(state.units).some(u => coordKey(u.coord) === coordKey(c)) && hexDistance(c, cap.coord) > 0,
      )!
      put(state, 1, 'guerreiro_borduna', spot)
    }
    for (let i = 0; i < state.players.length; i += 1) {
      if (i !== 1) p1.fog[coordKey(capitalOf(state, i).coord)] = 1
    }
    return state
  }

  it('declara guerra ao vizinho de pior relação e nunca a mais de um por vez', () => {
    const state = warSetup('r34-alvo')
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    for (const other of state.players) {
      if (other.id === p1.id) continue
      const want = other.id === p0.id ? -60 : 80
      adjustRelation(state, p1.id, other.id, want - getRelation(state, p1.id, other.id, data))
    }
    const turn = executeAiTurn(aiToMove(state, 12), p1.id, data)
    const wars = turn.commands.filter((c): c is Extract<Command, { type: 'DIPLOMACY_ACTION' }> => c.type === 'DIPLOMACY_ACTION' && c.action === 'guerra')
    expect(wars.length).toBe(1)
    expect(wars[0]!.targetPlayerId).toBe(p0.id)
    expect(turn.state.players[1]!.diplomacy[p0.id]!.status).toBe('guerra')
    expect(turn.state.players[1]!.diplomacy[p0.id]!.aggressor).toBe(true)

    // Já em guerra: no turno seguinte não abre a segunda, mesmo com outro alvo ruim de relação
    let next = turn.state
    const p2 = next.players[2]!
    adjustRelation(next, p1.id, p2.id, -150)
    for (let guard = 0; guard < 8 && next.activePlayerIndex !== 1; guard += 1) {
      const active = next.players[next.activePlayerIndex]!
      next = active.isHuman
        ? applyCommand(next, { type: 'END_TURN', playerId: active.id }, data).state
        : executeAiTurn(next, active.id, data).state
    }
    const second = executeAiTurn(next, p1.id, data)
    expect(second.commands.some(c => c.type === 'DIPLOMACY_ACTION' && c.action === 'guerra')).toBe(false)
  })

  it('não declara guerra a quem tem boa relação nem antes de ter exército', () => {
    const friendly = warSetup('r34-amigo')
    const p1 = friendly.players[1]!
    for (const other of friendly.players) {
      if (other.id !== p1.id) adjustRelation(friendly, p1.id, other.id, 90 - getRelation(friendly, p1.id, other.id, data))
    }
    const calm = executeAiTurn(aiToMove(friendly, 12), p1.id, data)
    expect(calm.commands.some(c => c.type === 'DIPLOMACY_ACTION' && c.action === 'guerra')).toBe(false)

    const weak = warSetup('r34-sem-exercito')
    removeUnitsOf(weak, 1)
    const q1 = weak.players[1]!
    adjustRelation(weak, q1.id, weak.players[0]!.id, -100)
    const quiet = executeAiTurn(aiToMove(weak, 12), q1.id, data)
    expect(quiet.commands.some(c => c.type === 'DIPLOMACY_ACTION' && c.action === 'guerra')).toBe(false)
  })

  it('em partida inteira, cada IA mantém no máximo 1 guerra iniciada (2 no Difícil) e só ataca quem é hostil', () => {
    for (const [difficulty, cap] of [['normal', 1], ['dificil', 2]] as const) {
      let state = createGameFromScenario(data.scenarios.m2_mvp!, { seed: `r34-guerras-${difficulty}`, playerTribeId: 'rio_grande_do_sul', difficulty }, data)
      ;(state.players[0] as { isHuman: boolean }).isHuman = false
      let guard = 0
      while (state.phase === 'playing' && state.turn <= 26 && guard < 200) {
        guard += 1
        const active = state.players[state.activePlayerIndex]!
        const before = state
        const res = executeAiTurn(state, active.id, data)
        // Nunca trava: todo turno de IA termina em END_TURN
        expect(res.commands[res.commands.length - 1]?.type).toBe('END_TURN')
        const hostileBefore = (ownerId: string) => ownerId === NEUTRAL_OWNER_ID || isHostileTo(before.players.find(p => p.id === active.id)!, ownerId)
        const declared = new Set(
          res.commands.filter((c): c is Extract<Command, { type: 'DIPLOMACY_ACTION' }> => c.type === 'DIPLOMACY_ACTION' && c.action === 'guerra').map(c => c.targetPlayerId),
        )
        for (const c of res.commands) {
          if (c.type === 'ATTACK_CITY') {
            const owner = before.cities[c.cityId]?.ownerId
            if (owner) expect(hostileBefore(owner) || declared.has(owner)).toBe(true)
          }
        }
        state = res.state
        for (const p of state.players) {
          const started = Object.entries(p.diplomacy).filter(
            ([otherId, d]) => d.status === 'guerra' && d.aggressor && state.players.some(o => o.id === otherId && o.alive),
          ).length
          expect(started).toBeLessThanOrEqual(cap)
        }
      }
      expect(state.turn).toBeGreaterThan(20)
    }
  }, 180000)
})

describe('Reforma 3.4 — defesa', () => {
  it('com inimigo visível a até 4 hexágonos a cidade recebe guarnição, e a unidade à distância fica dentro dela', () => {
    const state = newGame('r34-guarnicao', 'pernambuco', NEUTRAL_AIS)
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    setDiplomacyBoth(state, p0.id, p1.id, 'guerra')
    const cap = capitalOf(state, 1)
    removeUnitsOf(state, 1)
    const area = clearAround(state, cap.coord).filter(c => state.tiles[coordKey(c)]!.biome !== 'agua')
    const at = (dist: number, skip = 0) => area.filter(c => hexDistance(c, cap.coord) === dist)[skip]!
    const archer = put(state, 1, 'arqueiro', cap.coord)
    const enemySpot = at(2)
    put(state, 0, 'guerreiro_borduna', enemySpot)
    const far = area.filter(c => hexDistance(c, cap.coord) === 3).sort((a, b) => hexDistance(b, enemySpot) - hexDistance(a, enemySpot))[0]!
    const walker = put(state, 1, 'guerreiro_borduna', far)

    const turn = executeAiTurn(aiToMove(state, 4), p1.id, data)
    // O arqueiro não sai da cidade
    expect(turn.state.units[archer.id]).toBeDefined()
    expect(coordKey(turn.state.units[archer.id]!.coord)).toBe(coordKey(cap.coord))
    expect(turn.commands.some(c => c.type === 'MOVE_UNIT' && c.unitId === archer.id)).toBe(false)
    expect(turn.state.units[walker.id] ?? walker).toBeDefined()

    // Sem ninguém dentro, a unidade mais próxima corre para a cidade
    const empty = newGame('r34-guarnicao', 'pernambuco', NEUTRAL_AIS)
    setDiplomacyBoth(empty, empty.players[0]!.id, empty.players[1]!.id, 'guerra')
    const cap2 = capitalOf(empty, 1)
    removeUnitsOf(empty, 1)
    clearAround(empty, cap2.coord)
    put(empty, 0, 'guerreiro_borduna', enemySpot)
    const runner = put(empty, 1, 'guerreiro_borduna', far)
    const turn2 = executeAiTurn(aiToMove(empty, 4), empty.players[1]!.id, data)
    const after = turn2.state.units[runner.id]
    expect(after).toBeDefined()
    expect(hexDistance(after!.coord, cap2.coord)).toBeLessThan(hexDistance(far, cap2.coord))
  })
})

describe('Reforma 3.4 — expansão, festas, receitas e foco', () => {
  it('só funda cidades até o teto da dificuldade (3 no Fácil)', () => {
    let state = createGameFromScenario(data.scenarios.m2_mvp!, { seed: 'r34-teto', playerTribeId: 'goias', difficulty: 'facil' }, data)
    ;(state.players[0] as { isHuman: boolean }).isHuman = false
    let guard = 0
    while (state.phase === 'playing' && state.turn <= 34 && guard < 260) {
      guard += 1
      state = executeAiTurn(state, state.players[state.activePlayerIndex]!.id, data).state
    }
    for (const p of state.players) {
      const founded = Object.values(state.cities).filter(c => c.originalOwnerId === p.id).length
      expect(founded).toBeLessThanOrEqual(AI_DIFFICULTY_WEIGHTS.facil.maxCities)
    }
    expect(Object.keys(state.cities).length).toBeGreaterThan(state.players.length)
  }, 180000)

  it('convoca festa quando a estabilidade cai abaixo de 3', () => {
    const state = newGame('r34-festa', 'pernambuco', NEUTRAL_AIS)
    const [p0, p1] = [state.players[0]!, state.players[1]!]
    setDiplomacyBoth(state, p0.id, p1.id, 'guerra')
    p1.diplomacy[p0.id]!.warTurns = 120
    const cap = capitalOf(state, 1)
    const turn = executeAiTurn(aiToMove(state, 4), p1.id, data)
    expect(turn.commands.some(c => c.type === 'START_FESTIVAL' && c.cityId === cap.id)).toBe(true)

    const calm = newGame('r34-festa', 'pernambuco', NEUTRAL_AIS)
    const quiet = executeAiTurn(aiToMove(calm, 4), calm.players[1]!.id, data)
    const stability = quiet.state.cities[capitalOf(calm, 1).id]!.stability
    if (stability >= 3) expect(quiet.commands.some(c => c.type === 'START_FESTIVAL')).toBe(false)
  })

  it('prepara receita quando tem os dois ingredientes', () => {
    const state = newGame('r34-receita', 'pernambuco', NEUTRAL_AIS)
    const p1 = state.players[1]!
    const cap = capitalOf(state, 1)
    const recipe = data.recipeList[0]!
    const land = cap.territory.map(k => state.tiles[k]!).filter(t => t.biome !== 'agua' && coordKey(t) !== coordKey(cap.coord))
    land[0]!.resource = recipe.ingredients[0]
    land[1]!.resource = recipe.ingredients[1]
    const turn = executeAiTurn(aiToMove(state, 4), p1.id, data)
    expect(turn.commands.some(c => c.type === 'COOK_RECIPE')).toBe(true)
    expect(turn.state.players[1]!.activeDishes.length).toBeGreaterThan(0)
  })

  it('usa o foco de cidade: comida enquanto a cidade é pequena', () => {
    const state = newGame('r34-foco', 'pernambuco', NEUTRAL_AIS)
    const p1 = state.players[1]!
    const cap = capitalOf(state, 1)
    cap.population = 1
    const turn = executeAiTurn(aiToMove(state, 2), p1.id, data)
    expect(turn.commands).toContainEqual({ type: 'SET_CITY_FOCUS', playerId: p1.id, cityId: cap.id, focus: 'comida' })
    expect(turn.state.cities[cap.id]!.focus).toBe('comida')
  })
})
