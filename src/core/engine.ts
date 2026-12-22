import {
  computeReachableHexes,
  coordKey,
  hexDistance,
  hexInRadius,
  hexNeighbors,
} from './hex'
import type { AxialCoord, HexKey } from './hex'
import { hashSeed } from './rng'
import { nextInt } from './rng'
import {
  getAvailablePromotionsForUnit,
  getCityDefenseStrength,
  getCityGarrisonMilitaryUnit,
  grantUnitXp,
  isCitySurrounded,
  previewCityAttack,
  previewUnitCombat,
  resolveUnitCombat,
} from './combat'
import {
  FOOD_PER_POP,
  REVOLT_END_STABILITY,
  REVOLT_START_STABILITY,
  CYCLE_HANGOVER_TURNS,
  STARVATION_TURNS,
  canBuildImprovementAt,
  computeBuildingUpkeep,
  computeCityStability,
  computeDistrictAdjacency,
  computeCityYields,
  computeGuardianMetrics,
  computeMonopolies,
  computeSupplyStatus,
  emptyYields,
  CITY_FOCUS_LABELS,
  expandCityTerritory,
  getGrowthCost,
  getPlayerAvailableResources,
  playerHasResource,
} from './economy'
import { NORTE_DEFOREST_WRATH, SUDESTE_BUY_DISCOUNT, playerHasDoctrine } from './regions'
import { countExploredTiles, recomputeAllFog, recomputeFogForPlayer } from './fog'
import { generateMap } from './mapgen'
import { loadGameData } from './data/registry'
import {
  narrateCityCapture,
  narrateEnchanted,
  narrateFestival,
  narrateUnitBattle,
} from './chronicle'
import { evaluateScenarioObjectives, processScenarioDatedEvents } from './campaign'
import type {
  CityState,
  Command,
  DifficultyLevel,
  DistrictType,
  EraNumber,
  GameData,
  GameEvent,
  GameState,
  MapGiftKind,
  MapGiftRewardKind,
  MapGiftState,
  NaturalPhenomenon,
  PlayerState,
  ScenarioDef,
  UnitState,
} from './types'
import { NEUTRAL_OWNER_ID } from './types'
import type { DiplomacyProposal, DiplomacyProposalAction, DiplomacyStatus } from './types'
import { PROPOSAL_LABELS, RELATION, adjustRelation, describeRefusal, evaluateProposal } from './diplomacy'
import { processTensionOnNewTurn } from './tension'

export const MAP_GIFT_INFO: Record<
  MapGiftKind,
  { readonly name: string; readonly subtitle: string; readonly description: string }
> = {
  bau_bandeirante: {
    name: 'Baú de Expedição',
    subtitle: 'Presente de Exploração',
    description:
      'Relíquia deixada por antigas expedições. Mova qualquer unidade até esta casa para receber ouro, ciência, impulso tecnológico, suprimentos, mapas ou reforços.',
  },
  oferenda_mata: {
    name: 'Oferenda da Mata',
    subtitle: 'Presente de Exploração',
    description:
      'Cesto cerâmico e sementes raras preservados na floresta. Envie uma unidade até este hexágono para recolher a dádiva e impulsionar seu Estado.',
  },
  marco_navegador: {
    name: 'Marco de Desbravador',
    subtitle: 'Presente de Exploração',
    description:
      'Arca náutica com cartas e instrumentos de navegação. Leve qualquer unidade até aqui para coletar tesouros, ciência ou revelar o entorno.',
  },
  fardo_tropeiro: {
    name: 'Fardo de Tropeiro',
    subtitle: 'Presente de Exploração',
    description:
      'Provisões e mercadorias esquecidas nas trilhas do interior. Mova uma unidade sobre a casa para resgatar suprimentos, ouro ou batedores voluntários.',
  },
}

export function getMapGiftAt(state: GameState, coord: AxialCoord): MapGiftState | undefined {
  const gifts = state.mapGifts
  if (!gifts) return undefined
  const k = coordKey(coord)
  return Object.values(gifts).find(g => coordKey(g.coord) === k)
}

export interface CreateGameOptions {
  seed?: string
  playerTribeId?: string
  aiTribeIds?: string[]
  difficulty?: DifficultyLevel
  mapType?: ScenarioDef['mapType']
}

export interface CommandResult {
  readonly state: GameState
  readonly events: GameEvent[]
  readonly error?: string
}

const CYCLE_BY_ERA: Record<EraNumber, string[]> = {
  1: ['mandioca', 'peixe'],
  2: ['pau_brasil', 'acucar'],
  3: ['ouro', 'diamante'],
  4: ['cafe', 'algodao'],
  5: ['borracha', 'erva_mate', 'cacau'],
  6: ['petroleo', 'soja', 'niobio'],
}

/**
 * Cópia profunda de dados simples (objetos, vetores, números, textos, booleanos e null).
 * Mesmo resultado de `JSON.parse(JSON.stringify(x))` para o estado do jogo — propriedade `undefined` some,
 * posição `undefined` de vetor vira `null` — mas quase três vezes mais rápida, porque não passa por texto.
 */
function cloneJsonValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    const n = value.length
    const out = new Array<unknown>(n)
    for (let i = 0; i < n; i += 1) {
      const item: unknown = value[i]
      out[i] = item === undefined ? null : cloneJsonValue(item)
    }
    return out as unknown as T
  }
  const out: Record<string, unknown> = {}
  const src = value as Record<string, unknown>
  for (const key of Object.keys(src)) {
    const item = src[key]
    if (item !== undefined) out[key] = cloneJsonValue(item)
  }
  return out as T
}

export function cloneState(state: GameState): GameState {
  return cloneJsonValue(state)
}

export function createGameFromScenario(
  scenario: ScenarioDef,
  options: CreateGameOptions,
  data: GameData,
): GameState {
  const seed = options.seed ?? scenario.seed ?? `terra-brasilis-${scenario.id}`
  const seedInt = hashSeed(seed)
  const difficulty: DifficultyLevel = options.difficulty ?? 'normal'

  const playerTribeId = options.playerTribeId ?? scenario.playerTribeId ?? data.tribeList[0]!.id
  const aiTribeIds: string[] = []
  const configuredAis = options.aiTribeIds ?? (scenario.aiTribeIds ? [...scenario.aiTribeIds] : [])

  for (const tid of configuredAis) {
    if (tid !== playerTribeId && data.tribes[tid] && !aiTribeIds.includes(tid)) {
      aiTribeIds.push(tid)
    }
  }
  for (const tribe of data.tribeList) {
    if (aiTribeIds.length >= scenario.aiCount) break
    if (tribe.id !== playerTribeId && !aiTribeIds.includes(tribe.id)) {
      aiTribeIds.push(tribe.id)
    }
  }

  const allTribeIds = [playerTribeId, ...aiTribeIds]
  const effectiveScenario = options.mapType ? { ...scenario, mapType: options.mapType } : scenario
  const map = generateMap(effectiveScenario, allTribeIds.length, seedInt, data, allTribeIds)

  const players: PlayerState[] = allTribeIds.map((tribeId, idx) => {
    const tribe = data.tribes[tribeId]!
    const diplomacy: PlayerState['diplomacy'] = {}
    for (let j = 0; j < allTribeIds.length; j += 1) {
      if (j === idx) continue
      // Em M0, já começam em guerra para testar combate imediatamente; em M1+ começam em paz
      const initialStatus = scenario.id === 'm0_nucleo' || scenario.startAtWar ? 'guerra' : 'paz'
      diplomacy[`p${j}`] = { status: initialStatus, warTurns: 0, peaceCooldown: 0 }
    }
    const startEra = idx === 0 && scenario.startingEra ? scenario.startingEra : 1
    const startTechs = idx === 0 && scenario.startingTechs ? [...scenario.startingTechs] : []
    const firstAvailTech =
      data.techList.find(t => !startTechs.includes(t.id) && t.era <= scenario.maxEra && t.prerequisites.every(pr => startTechs.includes(pr)))?.id ?? null
    return {
      id: `p${idx}`,
      tribeId,
      name: tribe.name,
      isHuman: idx === 0,
      difficulty,
      alive: true,
      gold: idx === 0 && scenario.startingGold !== undefined ? scenario.startingGold : 40,
      scienceStored: 0,
      currentTechId: firstAvailTech,
      completedTechs: startTechs,
      techImpulses: [],
      era: startEra,
      score: 10,
      feats: {
        battlesWon: 0,
        citiesFounded: 1,
        citiesCaptured: 0,
        wondersBuilt: 0,
        monopoliesHeld: 0,
        pactsMade: 0,
      },
      jeitinhoCharges: 1,
      jeitinhoUsedEra: 0,
      jeitinhoFeatProgress: 0,
      discoveredRecipes: [],
      activeDishes: [],
      hegemonyTurns: 0,
      guardianTurns: 0,
      heroRespawnTurn: null,
      heroSpawned: false,
      fog: {},
      diplomacy,
      lastYields: emptyYields(),
    }
  })

  const state: GameState = {
    version: 1,
    seed,
    rngState: map.rngState,
    scenarioId: scenario.id,
    mode: scenario.kind,
    maxTurns: scenario.maxTurns,
    maxEra: scenario.maxEra,
    victoryTypes: [...scenario.victoryTypes],
    turn: 1,
    activePlayerIndex: 0,
    phase: 'playing',
    winnerId: null,
    victoryType: null,
    mapWidth: scenario.mapWidth,
    mapHeight: scenario.mapHeight,
    tiles: map.tiles,
    players,
    cities: {},
    units: {},
    tradeRoutes: [],
    freePeoples: map.freePeoples,
    enchanted: map.enchanted,
    raiderCamps: {},
    mapGifts: map.mapGifts,
    economicCycle: {
      activeEra: 1,
      activeResources: CYCLE_BY_ERA[1],
      nextEra: scenario.maxEra >= 2 ? 2 : null,
      nextResources: scenario.maxEra >= 2 ? CYCLE_BY_ERA[2] : [],
      nextShiftTurn: 20,
      announced: false,
    },
    phenomena: [],
    cucaActiveTurns: 0,
    completedObjectives: {},
    triggeredEvents: [],
    log: [{ turn: 1, kind: 'event', text: `Início da partida: ${scenario.name}.` }],
    replay: [],
    commandHistory: [],
    nextEntityId: 1,
  }

  // Funda capital e unidades iniciais para cada jogador
  players.forEach((player, idx) => {
    const start = map.starts[idx]
    if (!start) return
    const tribe = data.tribes[player.tribeId]!
    // Mato Grosso: Povos Livres começam amistosos (+50 relação)
    if (tribe.bonus.kind === 'free_people_friendly_and_vision') {
      for (const fp of Object.values(state.freePeoples)) {
        fp.relations[player.id] = 50
      }
    }
    const city = createCityInternal(state, player, start, tribe.capitalName, true, data)
    if (idx === 0 && scenario.capitalNameOverride) {
      city.name = scenario.capitalNameOverride
    }
    if (idx === 0 && scenario.startingFortLevel && scenario.startingFortLevel > 0) {
      city.fortificationLevel = scenario.startingFortLevel
      city.maxWallHp = scenario.startingFortLevel * 40
      city.wallHp = city.maxWallHp
      if (scenario.startingFortLevel >= 1 && !city.buildings.includes('palicada')) {
        city.buildings.push('palicada')
      }
    }
    // Garante condições de bioma para objetivos históricos específicos (ex: Cerrado para Brasília no Cap. 10)
    if (idx === 0 && scenario.id === 'camp_10_marcha_oeste') {
      const capTile = state.tiles[coordKey(start)]
      if (capTile) capTile.biome = 'cerrado'
    }
    if (idx === 0 && scenario.id === 'camp_09_borracha') {
      for (const tk of city.territory) {
        const t = state.tiles[tk]
        if (t && t.biome !== 'agua') {
          t.biome = 'amazonia'
          t.nativeForest = true
          t.deforested = false
        }
      }
    }
    // Define produção inicial padrão
    const warriorDef = data.units.guerreiro_borduna ?? data.unitList[0]!
    // A unidade única da tribo toma o lugar da unidade base na fila inicial
    const firstBuildDef = data.units[resolveUnitForTribe(player.tribeId, warriorDef.id, data)] ?? warriorDef
    city.currentProduction = {
      kind: 'unit',
      id: firstBuildDef.id,
      progress: 0,
      totalCost: firstBuildDef.cost,
    }

    // Unidade guerreiro na capital + batedor (ou segundo guerreiro) em vizinho livre
    spawnUnitInternal(state, player.id, warriorDef.id, start, data)
    const freeNeighbor = hexNeighbors(start).find(nb => {
      const t = state.tiles[coordKey(nb)]
      return t && t.biome !== 'agua' && t.relief !== 'serra' && !getMilitaryUnitAt(state, nb)
    })
    if (freeNeighbor) {
      const scoutId = data.units.batedor ? 'batedor' : warriorDef.id
      spawnUnitInternal(state, player.id, scoutId, freeNeighbor, data)
    }
    // Unidades extras e herói inicial configurados pelo capítulo da campanha
    if (idx === 0 && scenario.startingExtraUnits) {
      for (const uid of scenario.startingExtraUnits) {
        const uDef = data.units[uid]
        if (!uDef) continue
        const spot = uDef.naval
          ? hexInRadius(start, 3).find(c => {
              const t = state.tiles[coordKey(c)]
              return Boolean(t && (t.biome === 'agua' || t.navigableRiver) && !getMilitaryUnitAt(state, c))
            })
          : findNearbyLandTile(state, start, 1, 3)
        if (spot) {
          spawnUnitInternal(state, player.id, uid, spot, data)
        }
      }
    }
    if (idx === 0 && scenario.startingHero) {
      const heroSpot = findNearbyLandTile(state, start, 1, 2) ?? start
      spawnHeroInternal(state, player, heroSpot, data)
    }
    if (scenario.id === 'm0_nucleo' && idx === 0) {
      // No M0, coloca também um guerreiro inimigo próximo para testar combate desde o turno 1-2
      const enemyStart = map.starts[1]
      if (enemyStart) {
        const midCoord = findNearbyLandTile(state, start, 2, 3)
        if (midCoord) {
          spawnUnitInternal(state, players[1]!.id, warriorDef.id, midCoord, data)
        }
      }
    }
  })

  recomputeAllFog(state, data)
  recomputeAllScores(state, data)
  recordReplaySnapshot(state, 'Fundação das capitais')
  return state
}

function findNearbyLandTile(state: GameState, center: AxialCoord, minDist: number, maxDist: number): AxialCoord | null {
  const ring = hexInRadius(center, maxDist).filter(c => {
    const d = hexDistance(center, c)
    if (d < minDist || d > maxDist) return false
    const t = state.tiles[coordKey(c)]
    return Boolean(t && t.biome !== 'agua' && t.relief !== 'serra' && !getMilitaryUnitAt(state, c) && !getCityAt(state, c))
  })
  return ring[0] ?? null
}

export function getCityAt(state: GameState, coord: AxialCoord): CityState | undefined {
  const k = coordKey(coord)
  return Object.values(state.cities).find(c => coordKey(c.coord) === k)
}

export function getMilitaryUnitAt(state: GameState, coord: AxialCoord): UnitState | undefined {
  const k = coordKey(coord)
  return Object.values(state.units).find(u => !u.isHero && coordKey(u.coord) === k)
}

export function getUnitsAt(state: GameState, coord: AxialCoord): UnitState[] {
  const k = coordKey(coord)
  return Object.values(state.units).filter(u => coordKey(u.coord) === k)
}

export function createCityInternal(
  state: GameState,
  owner: PlayerState,
  coord: AxialCoord,
  name: string,
  isCapital: boolean,
  data: GameData,
): CityState {
  const id = `city_${state.nextEntityId++}`
  const centerTile = state.tiles[coordKey(coord)]!
  const biome = data.biomes[centerTile.biome]
  const tribe = data.tribes[owner.tribeId]
  const startPop = !isCapital && tribe?.bonus.kind === 'new_cities_pop_2' ? 2 : 1

  const territory: HexKey[] = []
  for (const c of hexInRadius(coord, 1)) {
    const k = coordKey(c)
    const t = state.tiles[k]
    if (!t) continue
    if (t.ownerId === null || k === coordKey(coord)) {
      t.ownerId = owner.id
      t.cityId = id
      territory.push(k)
    }
  }
  centerTile.district = 'centro'

  const city: CityState = {
    id,
    name,
    ownerId: owner.id,
    originalOwnerId: owner.id,
    coord: { q: coord.q, r: coord.r },
    isCapital,
    isVassal: false,
    population: startPop,
    foodStored: 0,
    foodNeeded: getGrowthCost(startPop),
    hp: 100,
    maxHp: 100,
    wallHp: 0,
    maxWallHp: 0,
    fortificationLevel: 0,
    hasBombardedThisTurn: false,
    stability: 4,
    buildings: [],
    districts: [{ type: 'centro', coord: { q: coord.q, r: coord.r } }],
    wonders: [],
    territory,
    workedTiles: [coordKey(coord)],
    currentProduction: null,
    festivalTurnsRemaining: 0,
    festivalUsedInEra: 0,
    borderProgress: 0,
    architectureStyle: biome?.architectureStyle ?? 'taipa',
  }

  state.cities[id] = city
  return city
}

export function spawnUnitInternal(
  state: GameState,
  ownerId: string,
  defId: string,
  coord: AxialCoord,
  data: GameData,
): UnitState {
  const def = data.units[defId]!
  const player = state.players.find(p => p.id === ownerId)
  const tribe = player ? data.tribes[player.tribeId] : undefined
  let maxMove = def.movement
  if (def.naval && tribe?.bonus.kind === 'naval_move_and_fishing') {
    maxMove += tribe.bonus.value
  }

  const unit: UnitState = {
    id: `unit_${state.nextEntityId++}`,
    defId,
    ownerId,
    coord: { q: coord.q, r: coord.r },
    hp: def.maxHp,
    maxHp: def.maxHp,
    movement: maxMove,
    maxMovement: maxMove,
    hasAttacked: false,
    fortified: false,
    embarked: false,
    xp: 0,
    level: 1,
    promotions: tribe?.bonus.kind === 'new_units_promotion' && def.strength > 0 ? ['disciplina'] : [],
    buildCharges: def.buildCharges ?? 0,
  }
  state.units[unit.id] = unit
  return unit
}

export function getMovementStepCost(
  state: GameState,
  unit: UnitState,
  from: AxialCoord,
  to: AxialCoord,
  data: GameData,
): number {
  const tile = state.tiles[coordKey(to)]
  if (!tile) return Infinity
  const def = unit.isHero ? null : data.units[unit.defId]
  const owner = state.players.find(p => p.id === unit.ownerId)
  const tribe = owner ? data.tribes[owner.tribeId] : undefined

  // Colisão com unidade na casa de destino (1 unidade militar por hexágono; herói não bloqueia)
  if (!unit.isHero) {
    const existing = getMilitaryUnitAt(state, to)
    if (existing && existing.id !== unit.id) return Infinity
  } else {
    const enemyHere = Object.values(state.units).some(u => u.ownerId !== unit.ownerId && coordKey(u.coord) === coordKey(to))
    if (enemyHere) return Infinity
  }

  // Cidade inimiga não pode ser atravessada por movimento simples (requer ataque)
  const cityHere = getCityAt(state, to)
  if (cityHere && cityHere.ownerId !== unit.ownerId) return Infinity

  // Fronteira fechada de outro jogador em paz (salvo fronteiras abertas, aliança ou jeitinho)
  if (tile.ownerId && tile.ownerId !== unit.ownerId && !unit.ignoreClosedBorders) {
    const rel = owner?.diplomacy[tile.ownerId]?.status
    if (rel === 'paz' || rel === 'acordo_comercial') return Infinity
  }

  // Regras navais vs terrestres
  if (def?.naval) {
    if (tile.biome !== 'agua' && !tile.navigableRiver) return Infinity
    return 1
  }
  if (tile.biome === 'agua') {
    // Embarque requer Navegação ou bônus de Santa Catarina
    const canEmbark =
      owner?.completedTechs.includes('navegacao') ||
      tribe?.bonus.kind === 'free_embark' ||
      Boolean(def?.canEmbarkFree)
    if (!canEmbark) return Infinity
    return tribe?.bonus.kind === 'free_embark' ? 1 : 2
  }

  if (tile.relief === 'serra') return Infinity

  // Estradas/trilhas/ferrovias reduzem custo
  if (tile.road === 3) return 0.34
  if (tile.road === 2) return 0.5
  if (tile.road === 1) return 0.75

  const biome = data.biomes[tile.biome]
  let cost = biome?.moveCost ?? 1
  if (tile.seasonalState === 'alagado' && biome?.floodedMoveCost) {
    cost = biome.floodedMoveCost
  }
  if (tile.relief === 'colina' && cost < 2) cost = 2

  // Bônus florestal (unidades de floresta ou Amazonas)
  if ((tile.biome === 'amazonia' || tile.biome === 'mata_atlantica') && (def?.forestMovement || unit.isHero)) {
    cost = 1
  }
  if (tribe?.bonus.kind === 'ignore_biome_move_cost' && tile.biome === tribe.bonus.target) {
    cost = 1
  }
  // Batedor Nato: ignora o custo de movimento da floresta
  if (unit.promotions.includes('batedor_nato') && tile.nativeForest && !tile.deforested && tile.relief !== 'colina') {
    cost = Math.min(cost, 1)
  }
  // RS: cavalaria +1 movimento no Pampa (traduzido como custo reduzido no Pampa)
  if (tribe?.bonus.kind === 'cavalry_biome_move' && def?.unitClass === 'cavalaria' && tile.biome === tribe.bonus.target) {
    cost = Math.max(0.67, cost * 0.67)
  }

  // Rio navegável funciona como estrada para unidades ribeirinhas / canoas
  const fromTile = state.tiles[coordKey(from)]
  if (fromTile?.navigableRiver && tile.navigableRiver && owner?.completedTechs.includes('pesca_canoagem')) {
    cost = Math.min(cost, 1)
  }

  return cost
}

export function isInEnemyZoneOfControl(state: GameState, playerId: string, coord: AxialCoord): boolean {
  const player = state.players.find(p => p.id === playerId)
  if (!player) return false
  for (const nb of hexNeighbors(coord)) {
    const u = getMilitaryUnitAt(state, nb)
    if (!u || u.ownerId === playerId) continue
    if (isHostileTo(player, u.ownerId)) return true
  }
  return false
}

export function getUnitReachableMap(state: GameState, unit: UnitState, data: GameData) {
  return computeReachableHexes(
    unit.coord,
    unit.movement,
    unit.maxMovement,
    (from, to) => getMovementStepCost(state, unit, from, to, data),
    coord => isInEnemyZoneOfControl(state, unit.ownerId, coord),
  )
}

export function canFoundCityAt(state: GameState, coord: AxialCoord): { ok: boolean; reason?: string } {
  const tile = state.tiles[coordKey(coord)]
  if (!tile) return { ok: false, reason: 'Hexágono inválido.' }
  if (tile.biome === 'agua' || tile.relief === 'serra') {
    return { ok: false, reason: 'Não é possível fundar cidade em água ou serra.' }
  }
  if (tile.ownerId !== null) {
    return { ok: false, reason: 'Hexágono já pertence a outro território.' }
  }
  for (const fp of Object.values(state.freePeoples)) {
    if (!fp.defeated && hexDistance(fp.coord, coord) < 2) {
      return { ok: false, reason: 'Muito próximo de um Povo Livre.' }
    }
  }
  for (const city of Object.values(state.cities)) {
    if (hexDistance(city.coord, coord) < 3) {
      return { ok: false, reason: 'Distância mínima de 3 hexágonos entre cidades.' }
    }
  }
  return { ok: true }
}

export function getTechCostForPlayer(state: GameState, player: PlayerState, techId: string, data: GameData): number {
  const tech = data.technologies[techId]
  if (!tech) return 999
  const cityCount = Object.values(state.cities).filter(c => c.ownerId === player.id && !c.isVassal).length
  // Custo cresce com o número de cidades (como em Polytopia)
  let cost = tech.cost * (1 + Math.max(0, cityCount - 1) * 0.25)

  // Impulso corta o custo em 40%
  if (player.techImpulses.includes(techId)) {
    cost *= 0.6
  }

  // Afinidade de bioma da capital (-15%)
  const capital = Object.values(state.cities).find(c => c.ownerId === player.id && c.isCapital)
  const capBiome = capital ? state.tiles[coordKey(capital.coord)]?.biome : data.tribes[player.tribeId]?.primaryBiome
  if (capBiome && tech.affinityBiomes.includes(capBiome)) {
    cost *= 0.85
  }

  // Traço econômico do Herói Líder (desconto científico)
  const tribeDef = data.tribes[player.tribeId]
  const leaderHero = tribeDef ? data.heroes[tribeDef.heroId] : undefined
  if (leaderHero?.economyTrait?.kind === 'tech_discount_pct') {
    cost *= 1 - leaderHero.economyTrait.value / 100
  }

  return Math.max(8, Math.round(cost))
}

export function getAvailableTechsForPlayer(state: GameState, player: PlayerState, data: GameData): string[] {
  return data.techList
    .filter(tech => {
      if (tech.era > state.maxEra) return false
      if (player.completedTechs.includes(tech.id)) return false
      // Para entrar numa era nova precisa ter 4 das 6 tecnologias da era anterior
      if (tech.era > 1) {
        const prevEraCount = data.techList.filter(
          t => t.era === tech.era - 1 && player.completedTechs.includes(t.id),
        ).length
        if (prevEraCount < 4) return false
      }
      return tech.prerequisites.every(p => player.completedTechs.includes(p))
    })
    .map(t => t.id)
}

export interface EndTurnBlocker {
  readonly kind: 'producao' | 'pesquisa'
  readonly cityId?: string
  readonly coord?: AxialCoord
  readonly label: string
}

/**
 * Pendências que o selo de fim de turno deve mostrar antes de encerrar:
 * cidades próprias sem produção e pesquisa vazia quando ainda há tecnologia disponível.
 * Não bloqueia o comando `END_TURN`; a UI decide (Shift+Enter força).
 */
export function getEndTurnBlockers(
  state: GameState,
  playerId: string,
  data: GameData = loadGameData(),
): { citiesWithoutProduction: string[]; researchEmpty: boolean; blockers: EndTurnBlocker[] } {
  const player = state.players.find(p => p.id === playerId)
  if (!player || !player.alive) return { citiesWithoutProduction: [], researchEmpty: false, blockers: [] }
  const blockers: EndTurnBlocker[] = []
  const idle = Object.values(state.cities)
    .filter(c => c.ownerId === playerId && !c.isVassal && !c.currentProduction)
    .sort((a, b) => a.id.localeCompare(b.id))
  for (const c of idle) {
    blockers.push({ kind: 'producao', cityId: c.id, coord: { ...c.coord }, label: `Escolher produção em ${c.name}` })
  }
  const researchEmpty = !player.currentTechId && getAvailableTechsForPlayer(state, player, data).length > 0
  if (researchEmpty) blockers.push({ kind: 'pesquisa', label: 'Escolher pesquisa' })
  return { citiesWithoutProduction: idle.map(c => c.id), researchEmpty, blockers }
}

export function recomputeAllScores(state: GameState, data: GameData): void {
  const monopolies = computeMonopolies(state, data)
  for (const player of state.players) {
    const cities = Object.values(state.cities).filter(c => c.ownerId === player.id)
    const popSum = cities.reduce((s, c) => s + c.population, 0)
    const monoCount = monopolies[player.id]?.length ?? 0
    player.feats.monopoliesHeld = monoCount
    player.score =
      cities.length * 15 +
      popSum * 4 +
      player.completedTechs.length * 12 +
      player.feats.battlesWon * 5 +
      player.feats.wondersBuilt * 35 +
      monoCount * 20 +
      Math.floor(player.gold / 25)
  }
}

export function recordReplaySnapshot(state: GameState, highlight?: string): void {
  const owners: Record<HexKey, string> = {}
  for (const [k, tile] of Object.entries(state.tiles)) {
    if (tile.ownerId) owners[k] = tile.ownerId
  }
  const scores: Record<string, number> = {}
  for (const p of state.players) {
    scores[p.id] = p.score
  }
  state.replay.push({ turn: state.turn, owners, scores, highlight })
}

/**
 * Redutor determinístico puro: (estado, comando, dados) -> { state, events, error? }
 * Nunca muta o objeto `prevState` recebido.
 */
export function applyCommand(prevState: GameState, cmd: Command, data: GameData): CommandResult {
  if (prevState.phase === 'ended') {
    return { state: prevState, events: [], error: 'A partida já terminou.' }
  }

  const activePlayer = prevState.players[prevState.activePlayerIndex]
  if (!activePlayer || activePlayer.id !== cmd.playerId) {
    return { state: prevState, events: [], error: 'Não é o turno deste jogador.' }
  }

  const state = cloneState(prevState)
  if (!state.mapGifts) state.mapGifts = {}
  const player = state.players[state.activePlayerIndex]!
  const events: GameEvent[] = []

  // Salva snapshot para o Jeitinho "Desfazer" antes de ações mutáveis do turno humano
  if (player.isHuman && cmd.type !== 'USE_JEITINHO' && cmd.type !== 'END_TURN') {
    const snapCopy = cloneState(prevState)
    delete snapCopy.undoSnapshotJson
    snapCopy.replay = []
    snapCopy.commandHistory = []
    state.undoSnapshotJson = JSON.stringify(snapCopy)
  }

  switch (cmd.type) {
    case 'MOVE_UNIT': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Unidade inválida.' }
      }
      if (unit.immobilizedTurns && unit.immobilizedTurns > 0) {
        return { state: prevState, events: [], error: 'Unidade imobilizada neste turno.' }
      }
      const reachable = getUnitReachableMap(state, unit, data)
      let actualCoord = { q: cmd.to.q, r: cmd.to.r }
      let targetKey = coordKey(actualCoord)
      let reach = reachable.get(targetKey)
      if (!reach) {
        return { state: prevState, events: [], error: 'Hexágono fora do alcance de movimento.' }
      }
      // Curupira: unidade desorientada segue para vizinho aleatório determinístico
      if (unit.confusedTurns && unit.confusedTurns > 0) {
        const keys = [...reachable.keys()]
        if (keys.length > 0) {
          const pick = nextInt(state.rngState, 0, keys.length - 1)
          state.rngState = pick.nextState
          targetKey = keys[pick.value]!
          reach = reachable.get(targetKey)!
          const t = state.tiles[targetKey]
          if (t) actualCoord = { q: t.q, r: t.r }
        }
      }
      unit.coord = actualCoord
      unit.movement = Math.max(0, Math.round((unit.movement - reach.cost) * 100) / 100)
      unit.fortified = false
      const destTile = state.tiles[targetKey]
      unit.embarked = Boolean(destTile?.biome === 'agua' && !data.units[unit.defId]?.naval)

      // Limpar acampamento de saqueadores ao entrar no hexágono com unidade militar
      const campHere = Object.values(state.raiderCamps).find(rc => coordKey(rc.coord) === targetKey)
      if (campHere && (unit.isHero || (data.units[unit.defId]?.strength ?? 0) > 0)) {
        delete state.raiderCamps[campHere.id]
        player.gold += 30
        player.feats.battlesWon += 1
        grantUnitXp(unit, 15)
        const msg = `${getUnitName(unit, data)} destruiu um acampamento de ${campHere.kind === 'pirata' ? 'piratas' : 'contrabandistas'} (+30 ouro)!`
        events.push({ type: 'COMBAT_RESOLVED', message: msg, coord: actualCoord })
        state.log.push({ turn: state.turn, kind: 'battle', text: msg, playerId: player.id, coord: actualCoord })
      }

      recomputeFogForPlayer(state, player, data)
      collectMapGiftInternal(state, player, unit, targetKey, data, events)
      checkTechImpulses(state, player, data)
      events.push({
        type: 'UNIT_MOVED',
        message:
          unit.confusedTurns && unit.confusedTurns > 0
            ? `${getUnitName(unit, data)} desorientou-se na mata pelo Curupira e foi para (${actualCoord.q}, ${actualCoord.r})!`
            : `${getUnitName(unit, data)} moveu-se para (${actualCoord.q}, ${actualCoord.r}).`,
        coord: actualCoord,
        payload: { unitId: unit.id, to: actualCoord },
      })
      break
    }

    case 'ATTACK_UNIT': {
      const attacker = state.units[cmd.attackerId]
      const defender = state.units[cmd.defenderId]
      if (!attacker || attacker.ownerId !== player.id || !defender || defender.ownerId === player.id) {
        return { state: prevState, events: [], error: 'Alvo de combate inválido.' }
      }
      // Trégua vale: não se ataca quem está sob tratado de paz recém-firmado
      const truceUnit = getTruceError(state, player, defender.ownerId)
      if (truceUnit) {
        return { state: prevState, events: [], error: truceUnit }
      }
      // Garante estado de guerra ao atacar
      declareWarInternal(state, player.id, defender.ownerId, events)

      const preview = previewUnitCombat(state, attacker, defender, data)
      if (!preview.canAttack) {
        return { state: prevState, events: [], error: preview.reason ?? 'Ataque não permitido.' }
      }

      const defCoord = { ...defender.coord }
      const wasAdjacent = hexDistance(attacker.coord, defender.coord) === 1
      const res = resolveUnitCombat(state, attacker, defender, data)

      if (attacker.extraAttackAvailable && attacker.hasAttacked) {
        attacker.extraAttackAvailable = false
      } else {
        attacker.hasAttacked = true
      }
      if (!attacker.moveAfterAttack) {
        attacker.movement = 0
      } else {
        attacker.moveAfterAttack = false
      }
      attacker.fortified = false

      const attName = getUnitName(attacker, data)
      const defName = getUnitName(defender, data)
      let msg = `${attName} atacou ${defName} (dano: ${res.defenderDamage}, contra-ataque: ${res.attackerDamage}).`

      if (res.defenderKilled) {
        handleUnitDeath(state, defender, data)
        player.feats.battlesWon += 1
        addJeitinhoFeatProgress(player, 1)
        // Avança para o hexágono se combate corpo a corpo e atacante sobreviveu
        const attDef = attacker.isHero ? null : data.units[attacker.defId]
        if (!res.attackerKilled && wasAdjacent && (attacker.isHero || (attDef?.range ?? 1) === 1)) {
          const destTile = state.tiles[coordKey(defCoord)]
          const cityAtDest = getCityAt(state, defCoord)
          const blockedByEnemyCity = Boolean(cityAtDest && cityAtDest.ownerId !== player.id)
          const canAdvance =
            destTile &&
            destTile.biome !== 'agua' &&
            !blockedByEnemyCity &&
            !getMilitaryUnitAt(state, defCoord)
          if (canAdvance) {
            attacker.coord = defCoord
            collectMapGiftInternal(state, player, attacker, coordKey(defCoord), data, events)
          }
        }
        msg = `${attName} derrotou ${defName}!`
      }
      if (res.attackerKilled) {
        handleUnitDeath(state, attacker, data)
        msg += ` ${attName} caiu em combate.`
      }
      // Saraivada: dano de 40% em 1 inimigo adjacente ao alvo
      if (res.splash) {
        const splashUnit = state.units[res.splash.unitId]
        if (splashUnit) {
          msg += ` A saraivada atingiu também ${getUnitName(splashUnit, data)} (dano: ${res.splash.damage}).`
          if (res.splash.killed) {
            handleUnitDeath(state, splashUnit, data)
            player.feats.battlesWon += 1
          }
        }
      }

      checkTechImpulses(state, player, data)
      recomputeFogForPlayer(state, player, data)
      const defPlayer = state.players.find(p => p.id === defender.ownerId)
      if (defPlayer) recomputeFogForPlayer(state, defPlayer, data)

      const narratorText =
        res.defenderKilled || res.isRivalBattle
          ? narrateUnitBattle({
              attackerTribe: player.name,
              defenderTribe: defPlayer?.name ?? 'adversário',
              attackerUnit: attName,
              defenderUnit: defName,
              defenderKilled: res.defenderKilled,
              isRival: res.isRivalBattle,
              turn: state.turn,
            })
          : undefined

      const evt: GameEvent = {
        type: 'COMBAT_RESOLVED',
        message: msg,
        narratorText,
        coord: defCoord,
        payload: {
          attackerId: attacker.id,
          defenderId: defender.id,
          attackerDamage: res.attackerDamage,
          defenderDamage: res.defenderDamage,
          defenderKilled: res.defenderKilled,
          attackerKilled: res.attackerKilled,
          isRivalBattle: res.isRivalBattle,
          splash: res.splash,
        },
      }
      events.push(evt)
      state.log.push({ turn: state.turn, kind: 'battle', text: msg, narratorText, playerId: player.id, coord: defCoord })
      break
    }

    case 'ATTACK_CITY': {
      const attacker = state.units[cmd.attackerId]
      const city = state.cities[cmd.cityId]
      if (!attacker || attacker.ownerId !== player.id || !city || city.ownerId === player.id) {
        return { state: prevState, events: [], error: 'Cidade alvo inválida.' }
      }
      // Regra de guarnição: se houver unidade militar defendendo em cima da cidade,
      // a batalha ocorre primeiro contra essa guarnição antes de reduzir o HP da cidade.
      const garrison = getCityGarrisonMilitaryUnit(state, city, data)
      if (garrison) {
        return applyCommand(
          prevState,
          {
            type: 'ATTACK_UNIT',
            playerId: cmd.playerId,
            attackerId: cmd.attackerId,
            defenderId: garrison.id,
          },
          data,
        )
      }
      const truceCity = getTruceError(state, player, city.ownerId)
      if (truceCity) {
        return { state: prevState, events: [], error: truceCity }
      }
      declareWarInternal(state, player.id, city.ownerId, events)

      const preview = previewCityAttack(state, attacker, city, data)
      if (!preview.canAttack) {
        return { state: prevState, events: [], error: preview.reason ?? 'Ataque à cidade não permitido.' }
      }

      let remainingDmg = preview.expectedDefenderDamage
      if (city.wallHp > 0) {
        const wallDmg = Math.min(city.wallHp, remainingDmg)
        city.wallHp -= wallDmg
        remainingDmg = Math.max(0, remainingDmg - Math.round(wallDmg * 0.6))
      }
      city.hp = Math.max(0, city.hp - remainingDmg)
      attacker.hp = Math.max(0, attacker.hp - preview.expectedAttackerDamage)
      attacker.hasAttacked = true
      attacker.movement = 0

      if (attacker.hp <= 0) {
        // Impulso de Artilharia: perder unidade para cidade murada
        if (city.fortificationLevel >= 1 && !player.techImpulses.includes('artilharia')) {
          player.techImpulses.push('artilharia')
        }
        handleUnitDeath(state, attacker, data)
      }

      const attDef = attacker.isHero ? null : data.units[attacker.defId]
      const isMeleeCapture = attacker.hp > 0 && (attacker.isHero || attDef?.unitClass === 'infantaria' || attDef?.unitClass === 'cavalaria')

      if (city.hp <= 0 && isMeleeCapture) {
        captureCityInternal(state, city, player, attacker, data, events)
      } else {
        if (city.hp <= 0) city.hp = 1 // Unidades à distância/cerco reduzem a 1 HP; infantaria/cavalaria entra para tomar
        events.push({
          type: 'COMBAT_RESOLVED',
          message: `${getUnitName(attacker, data)} atacou ${city.name} (HP restante: ${city.hp}).`,
          coord: city.coord,
        })
      }

      recomputeAllFog(state, data)
      break
    }

    case 'CITY_BOMBARD': {
      const city = state.cities[cmd.cityId]
      const target = state.units[cmd.targetUnitId]
      if (!city || city.ownerId !== player.id || !target || target.ownerId === player.id) {
        return { state: prevState, events: [], error: 'Bombardeio inválido.' }
      }
      if (city.fortificationLevel < 1) {
        return { state: prevState, events: [], error: 'A cidade precisa de Paliçada ou fortificação superior para bombardear.' }
      }
      if (city.hasBombardedThisTurn) {
        return { state: prevState, events: [], error: 'Esta cidade já bombardeou neste turno.' }
      }
      const range = city.fortificationLevel >= 2 ? 2 : 1
      if (hexDistance(city.coord, target.coord) > range) {
        return { state: prevState, events: [], error: 'Alvo fora do alcance da cidade.' }
      }
      if (!isHostileTo(player, target.ownerId)) {
        return { state: prevState, events: [], error: 'A cidade só bombardeia unidades de quem está em guerra com você.' }
      }
      const cityStr = getCityDefenseStrength(state, city, data)
      const defStr = data.units[target.defId]?.strength ?? 15
      const dmg = Math.max(8, Math.round(24 * Math.exp(0.03 * (cityStr - defStr))))
      target.hp = Math.max(0, target.hp - dmg)
      city.hasBombardedThisTurn = true
      if (target.hp <= 0) {
        handleUnitDeath(state, target, data)
      }
      events.push({
        type: 'COMBAT_RESOLVED',
        message: `${city.name} bombardeou ${getUnitName(target, data)} causando ${dmg} de dano.`,
        coord: target.coord,
      })
      break
    }

    case 'FOUND_CITY': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Colono inválido.' }
      }
      const def = data.units[unit.defId]
      if (!def?.canFoundCity) {
        return { state: prevState, events: [], error: 'Apenas Colonos podem fundar cidades.' }
      }
      const check = canFoundCityAt(state, unit.coord)
      if (!check.ok) {
        return { state: prevState, events: [], error: check.reason }
      }
      const tribe = data.tribes[player.tribeId]!
      const usedNames = new Set(Object.values(state.cities).map(c => c.name))
      const cityName =
        cmd.name ??
        tribe.cityNames.find(n => !usedNames.has(n)) ??
        `${tribe.name} ${player.feats.citiesFounded + 1}`

      const city = createCityInternal(state, player, unit.coord, cityName, false, data)
      delete state.units[unit.id]
      player.feats.citiesFounded += 1
      recomputeFogForPlayer(state, player, data)
      checkTechImpulses(state, player, data)

      const msg = `${player.name} fundou a cidade de ${city.name}!`
      events.push({ type: 'CITY_FOUNDED', message: msg, coord: city.coord, payload: { cityId: city.id } })
      state.log.push({ turn: state.turn, kind: 'city', text: msg, playerId: player.id, coord: city.coord })
      break
    }

    case 'FORTIFY_UNIT': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Unidade inválida.' }
      }
      unit.fortified = true
      unit.movement = 0
      events.push({
        type: 'UNIT_MOVED',
        message: `${getUnitName(unit, data)} fortificou posição (+${unit.promotions.includes('trinchera') ? 40 : 20}% defesa e recupera HP ao fim do turno).`,
        coord: unit.coord,
      })
      break
    }

    case 'BUILD_IMPROVEMENT': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id || unit.buildCharges <= 0) {
        return { state: prevState, events: [], error: 'Trabalhador sem cargas disponíveis.' }
      }
      const tile = state.tiles[coordKey(unit.coord)]
      // Hexágono próprio, tecnologia pesquisada e bioma ou recurso compatível
      const impCheck = canBuildImprovementAt(state, player, unit.coord, cmd.improvement, data, unit)
      if (!tile || !impCheck.ok) {
        return { state: prevState, events: [], error: impCheck.reason ?? 'Terreno inválido para melhoria.' }
      }
      if (cmd.improvement === 'forte_isolado') {
        tile.fortLevel = 2
      } else if (tile.improvement === 'forte_isolado') {
        tile.fortLevel = 0
      }
      tile.improvement = cmd.improvement
      unit.buildCharges -= 1
      unit.movement = 0
      if (unit.buildCharges <= 0) {
        delete state.units[unit.id]
      }
      checkTechImpulses(state, player, data)
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: `Melhoria "${cmd.improvement}" construída em (${tile.q}, ${tile.r}).`,
        coord: tile,
      })
      break
    }

    case 'BUILD_ROAD': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id || unit.buildCharges <= 0) {
        return { state: prevState, events: [], error: 'Trabalhador sem cargas.' }
      }
      const tile = state.tiles[coordKey(unit.coord)]
      if (!tile || tile.biome === 'agua' || tile.relief === 'serra') {
        return { state: prevState, events: [], error: 'Terreno inválido para via.' }
      }
      const targetRoad = player.completedTechs.includes('ferrovia')
        ? 3
        : player.completedTechs.includes('estrada_real')
          ? 2
          : 1
      tile.road = Math.max(tile.road, targetRoad) as 0 | 1 | 2 | 3
      // Rondônia: vias e ferrovias custam metade (não consome carga se ainda houver >1 carga e for ferrovia)
      const roTribe = data.tribes[player.tribeId]
      if (!(roTribe?.bonus.kind === 'railroad_half_cost' && targetRoad >= 2 && unit.buildCharges > 1)) {
        unit.buildCharges -= 1
      }
      unit.movement = 0
      if (unit.buildCharges <= 0) delete state.units[unit.id]
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: 'Via de transporte construída.',
        coord: tile,
      })
      break
    }

    case 'PROMOTE_UNIT': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Unidade inválida para promoção.' }
      }
      const availPromos = getAvailablePromotionsForUnit(unit, data)
      const chosen = availPromos.find(p => p.id === cmd.promotionId)
      if (!chosen) {
        return { state: prevState, events: [], error: 'Promoção indisponível para esta unidade.' }
      }
      unit.promotions.push(chosen.id)
      if (chosen.id === 'marcha_rapida') {
        unit.maxMovement += 1
      }
      if (chosen.id === 'batedor_nato') {
        recomputeFogForPlayer(state, player, data)
      }
      unit.hp = Math.min(unit.maxHp, unit.hp + 20)
      events.push({
        type: 'UNIT_MOVED',
        message: `${getUnitName(unit, data)} recebeu a promoção "${chosen.name}" (+20 HP)!`,
        coord: unit.coord,
      })
      break
    }

    case 'UPGRADE_UNIT': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id || unit.isHero) {
        return { state: prevState, events: [], error: 'Unidade inválida para modernização.' }
      }
      const def = data.units[unit.defId]
      if (!def?.upgradesTo) {
        return { state: prevState, events: [], error: 'Esta unidade já está no nível máximo.' }
      }
      const nextDef = data.units[def.upgradesTo]
      if (!nextDef || (nextDef.requiredTech && !player.completedTechs.includes(nextDef.requiredTech))) {
        return { state: prevState, events: [], error: 'Tecnologia necessária para modernizar ainda não pesquisada.' }
      }
      if (nextDef.requiredResource && !playerHasResource(state, player.id, nextDef.requiredResource)) {
        const resName = data.resources[nextDef.requiredResource]?.name ?? nextDef.requiredResource
        return { state: prevState, events: [], error: `${nextDef.name} requer o recurso ${resName} (território, rota ou acordo comercial).` }
      }
      const tile = state.tiles[coordKey(unit.coord)]
      if (tile?.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Modernize unidades dentro do próprio território.' }
      }
      const goldCost = Math.max(20, Math.round((nextDef.cost - def.cost) * 1.8))
      if (player.gold < goldCost) {
        return { state: prevState, events: [], error: `Ouro insuficiente para modernizar (${goldCost} ouro).` }
      }
      player.gold -= goldCost
      unit.defId = nextDef.id
      unit.maxMovement = nextDef.movement + (unit.promotions.includes('marcha_rapida') ? 1 : 0)
      unit.movement = 0
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: `${def.name} modernizado para ${nextDef.name} (-${goldCost} ouro)!`,
        coord: unit.coord,
      })
      break
    }

    case 'ANNEX_OR_VASSAL': {
      const city = state.cities[cmd.cityId]
      if (!city || city.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Cidade inválida.' }
      }
      if (city.originalOwnerId === player.id) {
        return { state: prevState, events: [], error: 'Apenas cidades conquistadas podem ser tornadas vassalas.' }
      }
      city.isVassal = cmd.mode === 'vassala'
      if (city.isVassal) {
        city.currentProduction = null
      }
      const msg = city.isVassal
        ? `${city.name} passou ao estatuto de cidade vassala (paga tributo sem reduzir estabilidade).`
        : `${city.name} foi anexada diretamente a ${player.name}.`
      events.push({ type: 'CITY_CAPTURED', message: msg, coord: city.coord })
      state.log.push({ turn: state.turn, kind: 'city', text: msg, playerId: player.id, coord: city.coord })
      break
    }

    case 'SET_PRODUCTION': {
      const city = state.cities[cmd.cityId]
      if (!city || city.ownerId !== player.id || city.isVassal) {
        return { state: prevState, events: [], error: 'Cidade inválida para produção.' }
      }
      const cost = getProductionCost(player, cmd.kind, cmd.itemId, data)
      if (cost === null) {
        return { state: prevState, events: [], error: 'Item de produção inválido ou não desbloqueado.' }
      }
      if (cmd.kind === 'unit') {
        const blocker = getUnitProductionBlocker(state, player, cmd.itemId, data)
        if (blocker) return { state: prevState, events: [], error: blocker }
      }
      let targetCoord = cmd.targetCoord
      if (cmd.kind === 'district') {
        const dType = cmd.itemId as DistrictType
        if (dType === 'centro' || city.districts.some(d => d.type === dType)) {
          return { state: prevState, events: [], error: 'Esta cidade já possui este distrito.' }
        }
        if (!targetCoord) {
          const bestTile = findBestDistrictTile(state, city, dType, data)
          if (!bestTile) {
            return { state: prevState, events: [], error: 'Nenhum hexágono elegível no território da cidade para este distrito.' }
          }
          targetCoord = bestTile
        } else if (!isValidDistrictTile(state, city, dType, targetCoord)) {
          return { state: prevState, events: [], error: 'Hexágono escolhido não atende aos requisitos deste distrito.' }
        }
      } else if (cmd.kind === 'wonder') {
        const wCheck = canBuildWonderInCity(state, city, cmd.itemId, data)
        if (!wCheck.ok) {
          return { state: prevState, events: [], error: wCheck.reason }
        }
      } else if (cmd.kind === 'building') {
        if (city.buildings.includes(cmd.itemId)) {
          return { state: prevState, events: [], error: 'Construção já erguida nesta cidade.' }
        }
      }
      const sameItem =
        city.currentProduction?.kind === cmd.kind &&
        city.currentProduction?.id === cmd.itemId
      city.currentProduction = {
        kind: cmd.kind,
        id: cmd.itemId,
        targetCoord,
        progress: sameItem ? city.currentProduction!.progress : 0,
        totalCost: cost,
      }
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: `${city.name} iniciou produção de ${getProductionName(cmd.kind, cmd.itemId, data)}.`,
        coord: city.coord,
      })
      break
    }

    case 'BUY_PRODUCTION': {
      const city = state.cities[cmd.cityId]
      if (!city || city.ownerId !== player.id || !city.currentProduction) {
        return { state: prevState, events: [], error: 'Nada na fila de produção para comprar.' }
      }
      const remaining = Math.max(1, city.currentProduction.totalCost - city.currentProduction.progress)
      const goldCost = getBuyProductionCost(player, remaining, data)
      if (player.gold < goldCost) {
        return { state: prevState, events: [], error: `Ouro insuficiente (necessário: ${goldCost}).` }
      }
      player.gold -= goldCost
      completeCityProduction(state, city, player, data, events)
      break
    }

    case 'BUY_TILE': {
      const city = state.cities[cmd.cityId]
      if (!city || city.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Cidade inválida.' }
      }
      const k = coordKey(cmd.coord)
      const tile = state.tiles[k]
      if (!tile || tile.ownerId !== null) {
        return { state: prevState, events: [], error: 'Hexágono indisponível para compra.' }
      }
      const dist = hexDistance(city.coord, cmd.coord)
      if (dist > 3) {
        return { state: prevState, events: [], error: 'Hexágono além do raio máximo da cidade (3).' }
      }
      const cost = 30 + dist * 10
      if (player.gold < cost) {
        return { state: prevState, events: [], error: `Ouro insuficiente (${cost}).` }
      }
      player.gold -= cost
      tile.ownerId = player.id
      tile.cityId = city.id
      city.territory.push(k)
      recomputeFogForPlayer(state, player, data)
      break
    }

    case 'SELECT_TECH': {
      const available = getAvailableTechsForPlayer(state, player, data)
      if (!available.includes(cmd.techId)) {
        return { state: prevState, events: [], error: 'Tecnologia indisponível no momento.' }
      }
      player.currentTechId = cmd.techId
      events.push({
        type: 'TECH_COMPLETED',
        message: `Pesquisa alterada para ${data.technologies[cmd.techId]!.name}.`,
      })
      break
    }

    case 'DIPLOMACY_ACTION': {
      const target = state.players.find(p => p.id === cmd.targetPlayerId && p.alive)
      if (!target || target.id === player.id) {
        return { state: prevState, events: [], error: 'Tribo alvo inválida.' }
      }
      const curStatus = player.diplomacy[target.id]?.status ?? 'paz'
      if (cmd.action === 'guerra') {
        const rel = player.diplomacy[target.id]
        if (rel?.status === 'guerra') {
          return { state: prevState, events: [], error: `Vocês já estão em guerra com ${target.name}.` }
        }
        if (rel?.status === 'paz' && rel.peaceCooldown > 0) {
          return { state: prevState, events: [], error: `Trégua de paz ativa por mais ${rel.peaceCooldown} turnos.` }
        }
        declareWarInternal(state, player.id, target.id, events)
        break
      }
      // Paz, comércio, fronteiras e aliança dependem do aceite do outro lado
      if (cmd.action === 'paz' && curStatus !== 'guerra') {
        return { state: prevState, events: [], error: `Não há guerra em curso com ${target.name}.` }
      }
      if (cmd.action !== 'paz' && curStatus === 'guerra') {
        return { state: prevState, events: [], error: `Em guerra com ${target.name}: proponha a paz primeiro.` }
      }
      const sameStatus =
        (cmd.action === 'comercio' && curStatus === 'acordo_comercial') ||
        (cmd.action === 'fronteiras' && curStatus === 'fronteiras_abertas') ||
        (cmd.action === 'alianca' && curStatus === 'alianca')
      if (sameStatus) {
        return { state: prevState, events: [], error: `Esse acordo com ${target.name} já está em vigor.` }
      }
      if (target.isHuman) {
        // O jogador humano decide: a proposta fica pendente até ele responder (RESPOND_PROPOSAL)
        const pending = state.pendingProposals ?? []
        if (pending.some(pr => pr.fromId === player.id && pr.toId === target.id && pr.action === cmd.action)) {
          return { state: prevState, events: [], error: 'Esta proposta já foi enviada e aguarda resposta.' }
        }
        const proposal: DiplomacyProposal = {
          id: `prop_${state.nextEntityId++}`,
          fromId: player.id,
          toId: target.id,
          action: cmd.action,
          turn: state.turn,
          expiresTurn: state.turn + PROPOSAL_LIFETIME_TURNS,
        }
        state.pendingProposals = [...pending, proposal]
        const msg = `${player.name} propõe ${PROPOSAL_LABELS[cmd.action]} a ${target.name}.`
        events.push({ type: 'PROPOSAL_RECEIVED', message: msg, payload: { proposal } })
        state.log.push({ turn: state.turn, kind: 'diplomacy', tag: 'proposta', text: msg, playerId: player.id })
        break
      }
      const evaluation = evaluateProposal(state, player.id, target.id, cmd.action, data)
      if (!evaluation.accepted) {
        return { state: prevState, events: [], error: describeRefusal(target.name, evaluation) }
      }
      applyAgreement(state, player, target, cmd.action, events)
      break
    }

    case 'RESPOND_PROPOSAL': {
      const pending = state.pendingProposals ?? []
      const proposal = pending.find(pr => pr.id === cmd.proposalId && pr.toId === player.id)
      if (!proposal) {
        return { state: prevState, events: [], error: 'Proposta inexistente ou já expirada.' }
      }
      state.pendingProposals = pending.filter(pr => pr.id !== proposal.id)
      const proposer = state.players.find(p => p.id === proposal.fromId && p.alive)
      if (!proposer) {
        return { state: prevState, events: [], error: 'Quem fez a proposta não está mais em jogo.' }
      }
      if (!cmd.accept) {
        const msg = `${player.name} recusou ${PROPOSAL_LABELS[proposal.action]} de ${proposer.name}.`
        events.push({ type: 'DIPLOMACY_CHANGED', message: msg })
        state.log.push({ turn: state.turn, kind: 'diplomacy', tag: 'proposta', text: msg, playerId: player.id })
        break
      }
      const statusNow = player.diplomacy[proposer.id]?.status ?? 'paz'
      if ((proposal.action === 'paz') !== (statusNow === 'guerra')) {
        return { state: prevState, events: [], error: 'A situação mudou e a proposta perdeu o sentido.' }
      }
      applyAgreement(state, proposer, player, proposal.action, events)
      break
    }

    case 'START_TRADE_ROUTE': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Unidade comercial inválida.' }
      }
      const def = data.units[unit.defId]
      if (!def?.tradeType) {
        return { state: prevState, events: [], error: 'Apenas Tropa de Mulas ou Barcaça podem criar rotas comerciais.' }
      }
      const fromCity = state.cities[cmd.fromCityId]
      const toCity = state.cities[cmd.toCityId]
      if (!fromCity || fromCity.ownerId !== player.id || !toCity || fromCity.id === toCity.id) {
        return { state: prevState, events: [], error: 'Cidades de origem ou destino inválidas.' }
      }
      if (toCity.ownerId !== player.id && player.diplomacy[toCity.ownerId]?.status === 'guerra') {
        return { state: prevState, events: [], error: 'Não é possível abrir rota comercial com tribo em guerra.' }
      }
      const myRoutes = state.tradeRoutes.filter(r => r.ownerId === player.id)
      const myCitiesCount = Object.values(state.cities).filter(c => c.ownerId === player.id && !c.isVassal).length
      const pTribe = data.tribes[player.tribeId]
      const riverCityBonus =
        pTribe?.bonus.kind === 'river_city_extra_route'
          ? Object.values(state.cities).filter(c => c.ownerId === player.id && state.tiles[coordKey(c.coord)]?.navigableRiver).length
          : 0
      const portRouteBonus =
        pTribe?.bonus.kind === 'capital_gold_and_port_route'
          ? Object.values(state.cities).filter(c => c.ownerId === player.id && c.districts.some(d => d.type === 'porto')).length
          : 0
      const hasPortoSantos = Object.values(state.cities).some(c => c.ownerId === player.id && c.wonders.includes('porto_santos'))
      const hasEstradaRealWonder = Object.values(state.cities).some(c => c.ownerId === player.id && c.wonders.includes('estrada_real_maravilha'))
      const maxRoutes = Math.max(2, myCitiesCount + 1 + riverCityBonus + portRouteBonus + (hasPortoSantos ? 1 : 0))
      if (myRoutes.length >= maxRoutes) {
        return { state: prevState, events: [], error: `Limite de ${maxRoutes} rotas comerciais atingido.` }
      }

      const dist = hexDistance(fromCity.coord, toCity.coord)
      const isDomestic = toCity.ownerId === player.id
      const waterBonus = def.tradeType === 'agua' ? 3 : 0
      const wonderTradeBonus =
        (def.tradeType === 'terra' && hasEstradaRealWonder ? 2 : 0) +
        (def.tradeType === 'agua' && hasPortoSantos ? 3 : 0)
      const luxuryCount = toCity.territory.filter(k => {
        const rId = state.tiles[k]?.resource
        return Boolean(rId && data.resources[rId]?.category === 'luxo')
      }).length

      const goldPerTurn =
        (isDomestic ? 2 + waterBonus : Math.max(4, 4 + Math.min(4, Math.floor(dist / 2)) + luxuryCount + waterBonus)) +
        wonderTradeBonus
      const foodPerTurn = isDomestic ? 3 : 1
      const productionPerTurn = isDomestic ? 2 : 0

      const routePath: HexKey[] = [coordKey(fromCity.coord), coordKey(toCity.coord)]
      state.tradeRoutes.push({
        id: `trade_${state.nextEntityId++}`,
        ownerId: player.id,
        fromCityId: fromCity.id,
        toCityId: toCity.id,
        toOwnerId: toCity.ownerId,
        unitType: def.tradeType,
        goldPerTurn,
        foodPerTurn,
        productionPerTurn,
        blocked: false,
        turnsRemaining: 15,
        path: routePath,
      })
      delete state.units[unit.id]
      checkTechImpulses(state, player, data)
      const msg = `Rota comercial (${def.tradeType}) aberta de ${fromCity.name} até ${toCity.name} (+${goldPerTurn} ouro/turno).`
      events.push({ type: 'TRADE_STARTED', message: msg, coord: toCity.coord })
      state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id, coord: toCity.coord })
      break
    }

    case 'INTERACT_FREE_PEOPLE': {
      const fp = state.freePeoples[cmd.freePeopleId]
      if (!fp || fp.defeated) {
        return { state: prevState, events: [], error: 'Povo Livre inválido ou já derrotado.' }
      }
      const nearUnit = cmd.unitId
        ? state.units[cmd.unitId]
        : Object.values(state.units).find(u => u.ownerId === player.id && hexDistance(u.coord, fp.coord) <= 2)
      if (!nearUnit || nearUnit.ownerId !== player.id || hexDistance(nearUnit.coord, fp.coord) > 2) {
        return { state: prevState, events: [], error: 'Aproxime uma unidade (distância até 2) para interagir com este Povo Livre.' }
      }

      const currentRel = fp.relations[player.id] ?? 0
      if (cmd.action === 'comerciar') {
        if (player.gold < 15) {
          return { state: prevState, events: [], error: 'Ouro insuficiente (15 ouro) para comerciar e presentear.' }
        }
        player.gold -= 15
        fp.relations[player.id] = Math.min(100, currentRel + 35)
        if (fp.type === 'missao') {
          player.scienceStored += 12
        } else {
          nearUnit.hp = Math.min(nearUnit.maxHp, nearUnit.hp + 20)
        }
        events.push({
          type: 'DIPLOMACY_CHANGED',
          message: `${player.name} comerciou com ${fp.name} (relação: ${fp.relations[player.id]}).`,
          coord: fp.coord,
        })
      } else if (cmd.action === 'aliar') {
        if (fp.allyId === player.id) {
          return { state: prevState, events: [], error: `${fp.name} já é seu aliado.` }
        }
        const pTribe = data.tribes[player.tribeId]
        const freeQuilombo = fp.type === 'quilombo' && pTribe?.bonus.kind === 'serra_defense_and_quilombo'
        const allianceCost = freeQuilombo ? 0 : (currentRel >= 30 ? 20 : 35)
        if (player.gold < allianceCost) {
          return { state: prevState, events: [], error: `Ouro insuficiente (${allianceCost} ouro) para selar aliança.` }
        }
        player.gold -= allianceCost
        fp.relations[player.id] = 100
        fp.allyId = player.id
        if (fp.type === 'aldeia') {
          if (!player.techImpulses.includes('roca_mandioca')) player.techImpulses.push('roca_mandioca')
        } else if (fp.type === 'missao') {
          player.scienceStored += 24
        } else if (fp.type === 'quilombo') {
          const spawnSpot = hexNeighbors(fp.coord).find(nb => {
            const t = state.tiles[coordKey(nb)]
            return t && t.biome !== 'agua' && t.relief !== 'serra' && !getMilitaryUnitAt(state, nb)
          })
          if (spawnSpot) {
            const unitId = player.completedTechs.includes('metalurgia') && data.units.lanceiro ? 'lanceiro' : 'guerreiro_borduna'
            spawnUnitInternal(state, player.id, unitId, spawnSpot, data)
          }
        }
        recomputeFogForPlayer(state, player, data)
        const msg = `${player.name} selou aliança com ${fp.name}!`
        events.push({ type: 'DIPLOMACY_CHANGED', message: msg, coord: fp.coord })
        state.log.push({ turn: state.turn, kind: 'diplomacy', text: msg, playerId: player.id, coord: fp.coord })
      } else if (cmd.action === 'atacar') {
        if (hexDistance(nearUnit.coord, fp.coord) > 1 || nearUnit.hasAttacked) {
          return { state: prevState, events: [], error: 'Unidade precisa estar adjacente e pronta para atacar.' }
        }
        const def = nearUnit.isHero ? null : data.units[nearUnit.defId]
        const str = nearUnit.isHero ? 26 : (def?.strength ?? 14)
        const dmg = Math.max(15, Math.round(str * 1.4))
        fp.hp = Math.max(0, fp.hp - dmg)
        fp.relations[player.id] = -100
        if (fp.allyId === player.id) fp.allyId = null
        nearUnit.hp = Math.max(1, nearUnit.hp - 12)
        nearUnit.hasAttacked = true
        nearUnit.movement = 0
        if (fp.hp <= 0) {
          fp.defeated = true
          player.gold += 35
          player.feats.battlesWon += 1
        }
        events.push({
          type: 'COMBAT_RESOLVED',
          message: fp.defeated
            ? `${player.name} dominou ${fp.name} (+35 ouro).`
            : `${getUnitName(nearUnit, data)} atacou ${fp.name} (HP restante: ${fp.hp}).`,
          coord: fp.coord,
        })
      }
      break
    }

    case 'USE_HERO_ABILITY': {
      const heroUnit = state.units[cmd.heroUnitId]
      if (!heroUnit || heroUnit.ownerId !== player.id || !heroUnit.isHero || !heroUnit.heroId) {
        return { state: prevState, events: [], error: 'Herói inválido.' }
      }
      const heroDef = data.heroes[heroUnit.heroId]
      if (!heroDef) {
        return { state: prevState, events: [], error: 'Definição do herói não encontrada.' }
      }
      if (heroUnit.level < 3) {
        return { state: prevState, events: [], error: `Habilidade "${heroDef.abilityName}" desbloqueada no nível 3 (atual: nv.${heroUnit.level}).` }
      }
      if ((heroUnit.abilityCooldownRemaining ?? 0) > 0) {
        return { state: prevState, events: [], error: `Recarga em andamento (${heroUnit.abilityCooldownRemaining} turnos).` }
      }

      const alliesNear1 = Object.values(state.units).filter(u => u.ownerId === player.id && hexDistance(u.coord, heroUnit.coord) <= 1)
      const alliesNear2 = Object.values(state.units).filter(u => u.ownerId === player.id && hexDistance(u.coord, heroUnit.coord) <= 2)

      switch (heroDef.abilityId) {
        case 'emboscada_fluvial':
        case 'marcha_acreana':
        case 'insurreicao_balaia':
        case 'guarda_guanabara':
          for (const a of alliesNear1) {
            a.hp = Math.min(a.maxHp, a.hp + 25)
            a.movement += 1
          }
          break
        case 'manifesto_equador':
        case 'trilhos_guapore':
        case 'cinquenta_anos_em_cinco': {
          const nearest = Object.values(state.cities)
            .filter(c => c.ownerId === player.id)
            .sort((a, b) => hexDistance(a.coord, heroUnit.coord) - hexDistance(b.coord, heroUnit.coord))[0]
          if (nearest) {
            nearest.stability = Math.min(12, nearest.stability + 3)
            if (nearest.currentProduction) nearest.currentProduction.progress += 30
          }
          if (heroDef.abilityId === 'trilhos_guapore') player.gold += 20
          if (heroDef.abilityId === 'cinquenta_anos_em_cinco') player.scienceStored += 15
          break
        }
        case 'vaquejada_lavrado':
        case 'nova_capital': {
          const nearest = Object.values(state.cities)
            .filter(c => c.ownerId === player.id)
            .sort((a, b) => hexDistance(a.coord, heroUnit.coord) - hexDistance(b.coord, heroUnit.coord))[0]
          if (nearest) {
            nearest.foodStored += 25
            if (heroDef.abilityId === 'nova_capital' && nearest.currentProduction) {
              nearest.currentProduction.progress += 25
            }
          }
          if (heroDef.abilityId === 'vaquejada_lavrado') player.gold += 20
          break
        }
        case 'autonomia_tocantins':
        case 'patriarca_ciencia': {
          player.scienceStored += heroDef.abilityId === 'patriarca_ciencia' ? 35 : 15
          const nearest = Object.values(state.cities)
            .filter(c => c.ownerId === player.id)
            .sort((a, b) => hexDistance(a.coord, heroUnit.coord) - hexDistance(b.coord, heroUnit.coord))[0]
          if (nearest) {
            nearest.stability = Math.min(12, nearest.stability + 2)
            if (heroDef.abilityId === 'autonomia_tocantins' && nearest.currentProduction) {
              nearest.currentProduction.progress += 25
            }
          }
          break
        }
        case 'tropeiros_pinhais': {
          player.gold += 40
          const nearest = Object.values(state.cities)
            .filter(c => c.ownerId === player.id)
            .sort((a, b) => hexDistance(a.coord, heroUnit.coord) - hexDistance(b.coord, heroUnit.coord))[0]
          if (nearest && nearest.currentProduction) nearest.currentProduction.progress += 20
          break
        }
        case 'resistencia_sertao':
          for (const a of alliesNear1) {
            a.hp = Math.min(a.maxHp, a.hp + 30)
          }
          break
        case 'grito_liberdade':
        case 'linhas_rondon':
          player.scienceStored += 25
          for (const a of alliesNear2) {
            a.movement += heroDef.abilityId === 'linhas_rondon' ? 2 : 1
          }
          break
        case 'mar_libertador':
          player.gold += 25
          for (const a of alliesNear2) a.movement += 2
          break
        case 'cabanagem_fluvial':
        case 'flechas_potiguares':
          for (const a of alliesNear2) {
            a.hp = Math.min(a.maxHp, a.hp + 20)
            a.movement += 1
          }
          break
        case 'heroina_dois_mundos':
          for (const a of alliesNear1) {
            a.hp = Math.min(a.maxHp, a.hp + 20)
            a.movement += 2
          }
          break
        case 'retomada_holandesa':
          for (const a of alliesNear1) {
            a.hp = Math.min(a.maxHp, a.hp + 25)
            a.xp += 15
          }
          break
        case 'defesa_vitoria': {
          const nearest = Object.values(state.cities)
            .filter(c => c.ownerId === player.id)
            .sort((a, b) => hexDistance(a.coord, heroUnit.coord) - hexDistance(b.coord, heroUnit.coord))[0]
          if (nearest) {
            nearest.hp = Math.min(nearest.maxHp, nearest.hp + 30)
            nearest.wallHp = Math.min(nearest.maxWallHp, nearest.wallHp + 30)
          }
          for (const a of alliesNear1) a.hp = Math.min(a.maxHp, a.hp + 20)
          break
        }
        case 'defesa_dourados':
        case 'defesa_macapa':
        case 'grito_palmares':
        case 'resistencia_serigy':
          for (const a of alliesNear1) {
            a.fortified = true
            a.hp = Math.min(a.maxHp, a.hp + 25)
          }
          break
        case 'carga_periquitos':
          for (const a of alliesNear1) {
            a.hp = Math.min(a.maxHp, a.hp + 20)
            a.extraAttackAvailable = true
          }
          break
        case 'carga_farroupilha':
          for (const a of alliesNear1) {
            const d = data.units[a.defId]
            if (d?.unitClass === 'cavalaria' || a.isHero) {
              a.extraAttackAvailable = true
            }
          }
          break
        default:
          for (const a of alliesNear1) {
            a.hp = Math.min(a.maxHp, a.hp + 20)
            a.movement += 1
          }
      }

      heroUnit.abilityCooldownRemaining = heroDef.abilityCooldown
      const msg = `${heroDef.name} ativou "${heroDef.abilityName}"!`
      events.push({ type: 'HERO_ABILITY', message: msg, coord: heroUnit.coord })
      state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id, coord: heroUnit.coord })
      break
    }

    case 'DEFOREST': {
      const unit = state.units[cmd.unitId]
      if (!unit || unit.ownerId !== player.id || unit.buildCharges <= 0) {
        return { state: prevState, events: [], error: 'Só um Trabalhador com cargas pode derrubar a mata.' }
      }
      const tile = state.tiles[coordKey(unit.coord)]
      if (!tile || !tile.nativeForest || tile.deforested) {
        return { state: prevState, events: [], error: 'Não há floresta nativa preservada neste hexágono.' }
      }
      if (tile.ownerId !== null && tile.ownerId !== player.id) {
        return { state: prevState, events: [], error: 'Não é possível desmatar o território de outro Estado.' }
      }
      const defCoord = { q: tile.q, r: tile.r }
      // A floresta continua contando como nativa (perdida) para a Vitória Guardião
      tile.deforested = true
      unit.buildCharges -= 1
      unit.movement = 0
      if (unit.buildCharges <= 0) delete state.units[unit.id]

      // Produção imediata na cidade dona do hexágono ou na mais próxima
      const targetCity =
        (tile.cityId ? state.cities[tile.cityId] : undefined) ??
        Object.values(state.cities)
          .filter(c => c.ownerId === player.id)
          .sort((a, b) => hexDistance(a.coord, defCoord) - hexDistance(b.coord, defCoord) || a.id.localeCompare(b.id))[0]
      if (targetCity && targetCity.ownerId === player.id && targetCity.currentProduction) {
        targetCity.currentProduction.progress += DEFOREST_PRODUCTION
        if (targetCity.currentProduction.progress >= targetCity.currentProduction.totalCost) {
          completeCityProduction(state, targetCity, player, data, events)
        }
      }
      let msg = `${player.name} desmatou (${defCoord.q}, ${defCoord.r}) para +${DEFOREST_PRODUCTION} de produção imediata.`

      // Reação imediata do Curupira e do Boitatá que estejam por perto
      for (const enc of Object.values(state.enchanted)) {
        if (!enc.active) continue
        if (enc.defId === 'curupira' && hexDistance(enc.coord, defCoord) <= 4) {
          if (enc.pactOwnerId === player.id) enc.pactOwnerId = null
          for (const u of Object.values(state.units)) {
            if (u.ownerId === player.id && hexDistance(u.coord, defCoord) <= 2) {
              u.confusedTurns = 2
            }
          }
          const cMsg = 'Curupira enfurecido! Tropas próximas ao desmatamento ficaram desorientadas por 2 turnos!'
          events.push({ type: 'ENCHANTED_TRIGGERED', message: cMsg, coord: enc.coord })
          state.log.push({ turn: state.turn, kind: 'enchanted', text: cMsg, playerId: player.id, coord: enc.coord })
          msg += ' O Curupira desorientou as unidades próximas!'
        }
        if (enc.defId === 'boitata' && hexDistance(enc.coord, defCoord) <= 4) {
          if (enc.pactOwnerId === player.id) enc.pactOwnerId = null
          const burned = Object.values(state.tiles)
            .filter(t => t.ownerId === player.id && t.improvement && hexDistance(t, defCoord) <= 3)
            .sort((a, b) => hexDistance(a, defCoord) - hexDistance(b, defCoord) || coordKey(a).localeCompare(coordKey(b)))[0]
          if (burned) {
            burnImprovement(burned)
            const bMsg = `Boitatá protegeu os campos e queimou a melhoria em (${burned.q}, ${burned.r})!`
            events.push({ type: 'ENCHANTED_TRIGGERED', message: bMsg, coord: burned })
            state.log.push({ turn: state.turn, kind: 'enchanted', text: bMsg, playerId: player.id, coord: burned })
          }
        }
      }
      events.push({ type: 'SCENARIO_EVENT', message: msg, coord: defCoord })
      state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id, coord: defCoord })

      // A Mata Responde: a cada 3 pontos de Ira um Encantado age contra o jogador
      // Doutrina do Norte (Mata em Pé): quem vive da floresta paga em dobro por derrubá-la
      const wrathBefore = player.forestWrath ?? 0
      player.forestWrath = wrathBefore + (playerHasDoctrine(player, data, 'norte') ? NORTE_DEFOREST_WRATH : 1)
      if (Math.floor(player.forestWrath / FOREST_WRATH_STEP) > Math.floor(wrathBefore / FOREST_WRATH_STEP)) {
        applyForestWrath(state, player, defCoord, data, events)
      }
      recomputeFogForPlayer(state, player, data)
      break
    }

    case 'SET_CITY_FOCUS': {
      const city = state.cities[cmd.cityId]
      if (!city || city.ownerId !== player.id || city.isVassal) {
        return { state: prevState, events: [], error: 'Cidade inválida para definir o foco.' }
      }
      if (!(cmd.focus in CITY_FOCUS_LABELS)) {
        return { state: prevState, events: [], error: 'Foco de cidade desconhecido.' }
      }
      city.focus = cmd.focus
      computeCityYields(city, state, player, data)
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: `${city.name} agora tem foco em ${CITY_FOCUS_LABELS[cmd.focus]}.`,
        coord: city.coord,
        payload: { cityId: city.id, focus: cmd.focus },
      })
      break
    }

    case 'START_FESTIVAL': {
      const city = state.cities[cmd.cityId]
      if (!city || city.ownerId !== player.id || city.isVassal) {
        return { state: prevState, events: [], error: 'Cidade inválida para convocar festa.' }
      }
      if (city.festivalUsedInEra >= player.era) {
        return { state: prevState, events: [], error: `Esta cidade já celebrou uma festa na Era ${player.era}.` }
      }
      const tribe = data.tribes[player.tribeId]
      const fest = tribe ? data.festivals[tribe.festivalId] : undefined
      if (!fest) {
        return { state: prevState, events: [], error: 'Festa regional não encontrada.' }
      }
      city.festivalTurnsRemaining = fest.duration
      city.festivalUsedInEra = player.era
      addJeitinhoFeatProgress(player, 1)
      const narratorText = narrateFestival(player.name, fest.name, city.name)
      const msg = `${city.name} iniciou ${fest.name} (${fest.duration} turnos: +${fest.stabilityBonus} estabilidade, +${fest.goldBonus} ouro/t)!`
      events.push({ type: 'FESTIVAL_STARTED', message: msg, narratorText, coord: city.coord, payload: { cityId: city.id, festivalId: fest.id } })
      state.log.push({ turn: state.turn, kind: 'festival', text: msg, narratorText, playerId: player.id, coord: city.coord })
      break
    }

    case 'INTERACT_ENCHANTED': {
      const enc = state.enchanted[cmd.enchantedId]
      if (!enc || !enc.active) {
        return { state: prevState, events: [], error: 'Encantado não está ativo no mapa.' }
      }
      const encDef = data.enchanted[enc.defId]
      if (!encDef) {
        return { state: prevState, events: [], error: 'Definição do Encantado inválida.' }
      }
      const unit = cmd.unitId ? state.units[cmd.unitId] : Object.values(state.units).find(u => u.ownerId === player.id && hexDistance(u.coord, enc.coord) <= 2)
      if (!unit || unit.ownerId !== player.id || hexDistance(unit.coord, enc.coord) > 2) {
        return { state: prevState, events: [], error: 'Aproxime uma unidade (distância até 2) para interagir com o Encantado.' }
      }

      if (cmd.action === 'atacar') {
        if (unit.hasAttacked) {
          return { state: prevState, events: [], error: 'Esta unidade já atacou neste turno.' }
        }
        const unitStr = unit.isHero ? (data.heroes[unit.heroId ?? '']?.strength ?? 20) + (unit.level - 1) * 3 : (data.units[unit.defId]?.strength ?? 12)
        const dmgToEnc = Math.max(10, Math.round(28 * Math.exp(0.04 * (unitStr - encDef.strength))))
        const dmgToUnit = Math.max(6, Math.round(22 * Math.exp(0.04 * (encDef.strength - unitStr))))
        enc.hp = Math.max(0, enc.hp - dmgToEnc)
        unit.hp = Math.max(0, unit.hp - dmgToUnit)
        unit.hasAttacked = true
        unit.movement = 0
        let msg = `${getUnitName(unit, data)} enfrentou ${encDef.name} (dano: ${dmgToEnc}, revide: ${dmgToUnit}).`
        if (unit.hp <= 0) handleUnitDeath(state, unit, data)
        if (enc.hp <= 0) {
          enc.active = false
          player.gold += encDef.isBoss ? 80 : 35
          player.scienceStored += encDef.isBoss ? 40 : 15
          player.feats.battlesWon += 1
          addJeitinhoFeatProgress(player, 2)
          if (unit.hp > 0) grantUnitXp(unit, 25)
          msg = `${player.name} derrotou ${encDef.name}! (+${encDef.isBoss ? '80 ouro e +40 ciência' : '35 ouro e +15 ciência'})`
        }
        const narratorText = enc.hp <= 0 ? narrateEnchanted(encDef.name, player.name, 'venceu o desafio') : undefined
        events.push({ type: 'ENCHANTED_TRIGGERED', message: msg, narratorText, coord: enc.coord })
        state.log.push({ turn: state.turn, kind: 'enchanted', text: msg, narratorText, playerId: player.id, coord: enc.coord })
      } else if (cmd.action === 'capturar') {
        if (enc.defId !== 'saci') {
          return { state: prevState, events: [], error: 'Apenas o Saci-Pererê pode ser capturado na peneira como espião.' }
        }
        if (enc.capturedBy) {
          return { state: prevState, events: [], error: 'O Saci já foi capturado.' }
        }
        enc.capturedBy = player.id
        enc.active = false
        player.feats.pactsMade += 1
        addJeitinhoFeatProgress(player, 1)
        recomputeFogForPlayer(state, player, data)
        const msg = `${player.name} capturou o Saci-Pererê! Agora ele espiona rivais e rende +5 ouro/turno.`
        const narratorText = narrateEnchanted(encDef.name, player.name, 'capturou o redemoinho')
        events.push({ type: 'ENCHANTED_TRIGGERED', message: msg, narratorText, coord: enc.coord })
        state.log.push({ turn: state.turn, kind: 'enchanted', text: msg, narratorText, playerId: player.id, coord: enc.coord })
      } else if (cmd.action === 'tributo') {
        if (enc.defId !== 'caipora') {
          return { state: prevState, events: [], error: 'Tributo de caça se aplica à Caipora.' }
        }
        const cap = Object.values(state.cities).find(c => c.ownerId === player.id)
        if (player.gold < 15 && (!cap || cap.foodStored < 10)) {
          return { state: prevState, events: [], error: 'Requer 10 comida estocada ou 15 ouro de oferenda.' }
        }
        if (cap && cap.foodStored >= 10) cap.foodStored -= 10
        else player.gold -= 15
        if (!enc.tributePaidBy.includes(player.id)) enc.tributePaidBy.push(player.id)
        enc.pactOwnerId = player.id
        enc.turnsRemaining = 8
        player.feats.pactsMade += 1
        addJeitinhoFeatProgress(player, 1)
        const msg = `${player.name} ofereceu tributo à Caipora! Caça (gado/peixe) dobrada por 8 turnos.`
        events.push({ type: 'ENCHANTED_TRIGGERED', message: msg, coord: enc.coord })
        state.log.push({ turn: state.turn, kind: 'enchanted', text: msg, playerId: player.id, coord: enc.coord })
      } else if (cmd.action === 'pacto') {
        if (encDef.isBoss) {
          return { state: prevState, events: [], error: 'Mapinguari não aceita pactos — enfrente-o com força combinada.' }
        }
        if ((enc.defId === 'curupira' || enc.defId === 'boitata') && Object.values(state.tiles).some(t => t.ownerId === player.id && t.deforested)) {
          return { state: prevState, events: [], error: `${encDef.name} recusa pacto com quem desmatou território próprio.` }
        }
        enc.pactOwnerId = player.id
        player.feats.pactsMade += 1
        addJeitinhoFeatProgress(player, 1)
        let extraMsg = ''
        // Boto: converte uma unidade inimiga adjacente a rio uma vez por era!
        if (enc.defId === 'boto' && enc.usedEraEffect < player.era) {
          const victim = Object.values(state.units).find(u => {
            if (u.ownerId === player.id || u.isHero) return false
            const ut = state.tiles[coordKey(u.coord)]
            return Boolean(ut && (ut.navigableRiver || ut.riverEdges.length > 0))
          })
          if (victim) {
            victim.ownerId = player.id
            enc.usedEraEffect = player.era
            extraMsg = ` O Boto encantou ${getUnitName(victim, data)} à beira do rio para o seu lado!`
          }
        }
        recomputeFogForPlayer(state, player, data)
        const msg = `${player.name} firmou pacto de respeito com ${encDef.name}!${extraMsg}`
        const narratorText = narrateEnchanted(encDef.name, player.name, 'selou pacto')
        events.push({ type: 'ENCHANTED_TRIGGERED', message: msg, narratorText, coord: enc.coord })
        state.log.push({ turn: state.turn, kind: 'enchanted', text: msg, narratorText, playerId: player.id, coord: enc.coord })
      }
      break
    }

    case 'COOK_RECIPE': {
      const [ingA, ingB] = cmd.ingredients
      const avail = getPlayerAvailableResources(state, player.id)
      if (!avail.includes(ingA) || !avail.includes(ingB)) {
        return { state: prevState, events: [], error: 'Sua tribo precisa ter acesso aos dois ingredientes (no território ou via rota comercial).' }
      }
      const recipe = data.recipeList.find(
        r =>
          (r.ingredients[0] === ingA && r.ingredients[1] === ingB) ||
          (r.ingredients[0] === ingB && r.ingredients[1] === ingA),
      )
      if (!recipe) {
        return { state: prevState, events: [], error: 'Essa combinação ainda não forma um prato regional conhecido — experimente outros dois recursos!' }
      }
      const isNew = !player.discoveredRecipes.includes(recipe.id)
      if (isNew) {
        player.discoveredRecipes.push(recipe.id)
        addJeitinhoFeatProgress(player, 1)
      }
      // Ativa ou renova o prato (máx. 2 pratos simultâneos)
      player.activeDishes = player.activeDishes.filter(d => d.recipeId !== recipe.id)
      if (player.activeDishes.length >= 2) player.activeDishes.shift()
      player.activeDishes.push({ recipeId: recipe.id, turnsRemaining: recipe.duration })
      const msg = isNew
        ? `Receita descoberta! ${player.name} preparou ${recipe.name} (${recipe.duration} turnos): ${recipe.description}`
        : `${player.name} serviu ${recipe.name} (${recipe.duration} turnos): ${recipe.description}`
      events.push({ type: 'DISH_COOKED', message: msg, payload: { recipeId: recipe.id, isNew } })
      state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id })
      break
    }

    case 'USE_JEITINHO': {
      if (player.jeitinhoCharges <= 0) {
        return { state: prevState, events: [], error: 'Sem cargas de Jeitinho disponíveis (recarrega com feitos ou ao avançar de Era).' }
      }
      if (cmd.kind === 'desfazer') {
        if (!prevState.undoSnapshotJson) {
          return { state: prevState, events: [], error: 'Nenhuma jogada recente neste turno para desfazer.' }
        }
        const restored = JSON.parse(prevState.undoSnapshotJson) as GameState
        const rPlayer = restored.players[restored.activePlayerIndex]!
        rPlayer.jeitinhoCharges = Math.max(0, player.jeitinhoCharges - 1)
        rPlayer.jeitinhoUsedEra = rPlayer.era
        const msg = `${rPlayer.name} usou Jeitinho Brasileiro: desfez a última jogada!`
        events.push({ type: 'JEITINHO_USED', message: msg, payload: { kind: cmd.kind } })
        restored.log.push({ turn: restored.turn, kind: 'event', text: msg, playerId: rPlayer.id })
        restored.replay = prevState.replay
        restored.commandHistory = [...prevState.commandHistory, cmd]
        return { state: restored, events }
      }
      if (cmd.kind === 'mover_apos_ataque') {
        const unit = cmd.targetId ? state.units[cmd.targetId] : Object.values(state.units).find(u => u.ownerId === player.id)
        if (!unit || unit.ownerId !== player.id) {
          return { state: prevState, events: [], error: 'Selecione uma unidade sua para o Jeitinho.' }
        }
        unit.moveAfterAttack = true
        unit.movement = Math.max(unit.movement, 2)
        player.jeitinhoCharges -= 1
        player.jeitinhoUsedEra = player.era
        const msg = `Jeitinho Brasileiro! ${getUnitName(unit, data)} ganhou mobilidade extra após ataque.`
        events.push({ type: 'JEITINHO_USED', message: msg, coord: unit.coord, payload: { kind: cmd.kind } })
        state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id, coord: unit.coord })
      } else if (cmd.kind === 'concluir_producao') {
        const city = cmd.targetId
          ? state.cities[cmd.targetId]
          : Object.values(state.cities).find(c => c.ownerId === player.id && c.currentProduction)
        if (!city || city.ownerId !== player.id || !city.currentProduction) {
          return { state: prevState, events: [], error: 'Selecione uma cidade com obra em andamento.' }
        }
        if (city.currentProduction.kind === 'wonder') {
          city.currentProduction.progress += 60
        } else {
          city.currentProduction.progress = city.currentProduction.totalCost
        }
        if (city.currentProduction.progress >= city.currentProduction.totalCost) {
          completeCityProduction(state, city, player, data, events)
        }
        player.jeitinhoCharges -= 1
        player.jeitinhoUsedEra = player.era
        const msg = `Jeitinho Brasileiro! Obra acelerada imediatamente em ${city.name}!`
        events.push({ type: 'JEITINHO_USED', message: msg, coord: city.coord, payload: { kind: cmd.kind } })
        state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id, coord: city.coord })
      } else if (cmd.kind === 'atravessar_fronteira') {
        for (const u of Object.values(state.units)) {
          if (u.ownerId === player.id) u.ignoreClosedBorders = true
        }
        player.jeitinhoCharges -= 1
        player.jeitinhoUsedEra = player.era
        const msg = `Jeitinho Brasileiro! Suas unidades podem atravessar fronteiras fechadas neste turno.`
        events.push({ type: 'JEITINHO_USED', message: msg, payload: { kind: cmd.kind } })
        state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id })
      }
      break
    }

    case 'END_TURN': {
      advanceEndOfPlayerTurn(state, player, data, events)
      break
    }

    default: {
      const _exhaustive: never = cmd
      return { state: prevState, events: [], error: `Comando desconhecido: ${String((_exhaustive as { type?: string }).type)}` }
    }
  }

  recomputeAllScores(state, data)
  checkVictoryConditions(state, data, events)
  state.commandHistory.push(cmd)

  return { state, events }
}

export function getUnitName(unit: UnitState, data: GameData): string {
  if (unit.isHero && unit.heroId) return data.heroes[unit.heroId]?.name ?? 'Herói'
  return data.units[unit.defId]?.name ?? unit.defId
}

export function getProductionName(kind: string, id: string, data: GameData): string {
  if (kind === 'unit') return data.units[id]?.name ?? id
  if (kind === 'building') return data.buildings[id]?.name ?? id
  if (kind === 'district') return data.districts[id as keyof GameData['districts']]?.name ?? id
  if (kind === 'wonder') return data.wonders[id]?.name ?? id
  return id
}

export function getProductionCost(
  player: PlayerState,
  kind: 'unit' | 'building' | 'district' | 'wonder',
  id: string,
  data: GameData,
): number | null {
  const tribe = data.tribes[player.tribeId]
  if (kind === 'unit') {
    const def = data.units[id]
    if (!def) return null
    if (def.uniqueToTribe && def.uniqueToTribe !== player.tribeId) return null
    // A unidade base some da lista de quem já pode treinar a unidade única que a substitui
    // (enquanto a tecnologia da única não chega, a base continua disponível: ninguém fica sem a classe)
    const uniqueId = resolveUnitForTribe(player.tribeId, def.id, data)
    if (uniqueId !== def.id) {
      const uniqueTech = data.units[uniqueId]?.requiredTech
      if (!uniqueTech || player.completedTechs.includes(uniqueTech)) return null
    }
    if (def.requiredTech && !player.completedTechs.includes(def.requiredTech)) return null
    let cost = def.cost
    if (def.unitClass === 'cavalaria' && tribe?.bonus.kind === 'cavalry_cost_discount') {
      cost = Math.round(cost * (1 - tribe.bonus.value))
    }
    return cost
  }
  if (kind === 'building') {
    const def = data.buildings[id]
    if (!def) return null
    if (def.uniqueToTribe && def.uniqueToTribe !== player.tribeId) return null
    if (def.requiredTech && !player.completedTechs.includes(def.requiredTech)) return null
    let cost = def.cost
    if (def.fortificationLevel && tribe?.bonus.kind === 'fortification_cost_discount') {
      cost = Math.round(cost * (1 - tribe.bonus.value))
    }
    if (tribe?.bonus.kind === 'building_cost_discount') {
      cost = Math.round(cost * (1 - tribe.bonus.value))
    }
    const leaderHero = tribe ? data.heroes[tribe.heroId] : undefined
    if (leaderHero?.economyTrait?.kind === 'building_discount_pct') {
      const pct = leaderHero.economyTrait.value > 1 ? leaderHero.economyTrait.value / 100 : leaderHero.economyTrait.value
      cost = Math.max(8, Math.round(cost * (1 - pct)))
    }
    return cost
  }
  if (kind === 'district') {
    const def = data.districts[id as keyof GameData['districts']]
    if (!def) return null
    if (def.requiredTech && !player.completedTechs.includes(def.requiredTech)) return null
    return def.cost
  }
  if (kind === 'wonder') {
    const def = data.wonders[id]
    if (!def) return null
    if (def.requiredTech && !player.completedTechs.includes(def.requiredTech)) return null
    return def.cost
  }
  return null
}

/** Unidade que a tribo realmente treina no lugar de `unitId` (a única substitui a base). */
export function resolveUnitForTribe(tribeId: string, unitId: string, data: GameData): string {
  const replacement = data.unitList.find(u => u.uniqueToTribe === tribeId && u.replacesUnit === unitId)
  return replacement?.id ?? unitId
}

/**
 * Motivo que impede a unidade de entrar em produção, ou `null` se está liberada.
 * Recurso estratégico: precisa estar no território, vir por rota comercial ou por acordo comercial.
 */
export function getUnitProductionBlocker(
  state: GameState,
  player: PlayerState,
  unitId: string,
  data: GameData,
): string | null {
  const def = data.units[unitId]
  if (!def) return 'Unidade desconhecida.'
  if (def.requiredResource && !playerHasResource(state, player.id, def.requiredResource)) {
    const resName = data.resources[def.requiredResource]?.name ?? def.requiredResource
    return `${def.name} requer o recurso ${resName} (no território, por rota ou por acordo comercial).`
  }
  return null
}

export const DEFOREST_PRODUCTION = 20
export const FOREST_WRATH_STEP = 3

/** Ouro para comprar o que falta da produção: ×3 (×2,2 com Banco); a doutrina do Sudeste dá 25% de desconto. */
export function getBuyProductionCost(player: PlayerState, remaining: number, data: GameData): number {
  const bankMult = player.completedTechs.includes('banco') ? 2.2 : 3.0
  const discount = playerHasDoctrine(player, data, 'sudeste') ? 1 - SUDESTE_BUY_DISCOUNT : 1
  return Math.ceil(Math.max(1, remaining) * bankMult * discount)
}

export function burnImprovement(tile: GameState['tiles'][string]): void {
  if (tile.improvement === 'forte_isolado') tile.fortLevel = 0
  tile.improvement = undefined
}

/** Ira da Mata: um Encantado age contra quem desmatou (Curupira desorienta, Boitatá queima melhoria). */
function applyForestWrath(
  state: GameState,
  player: PlayerState,
  origin: AxialCoord,
  data: GameData,
  events: GameEvent[],
): void {
  const myUnits = Object.values(state.units)
    .filter(u => u.ownerId === player.id)
    .sort((a, b) => hexDistance(a.coord, origin) - hexDistance(b.coord, origin) || a.id.localeCompare(b.id))
  const myImprovements = Object.values(state.tiles)
    .filter(t => t.ownerId === player.id && t.improvement)
    .sort((a, b) => hexDistance(a, origin) - hexDistance(b, origin) || coordKey(a).localeCompare(coordKey(b)))
  const roll = nextInt(state.rngState, 0, 1)
  state.rngState = roll.nextState
  let action: 'curupira' | 'boitata' | null = roll.value === 0 ? 'curupira' : 'boitata'
  if (action === 'boitata' && myImprovements.length === 0) action = myUnits.length > 0 ? 'curupira' : null
  if (action === 'curupira' && myUnits.length === 0) action = myImprovements.length > 0 ? 'boitata' : null
  const wrath = player.forestWrath ?? 0
  let msg: string
  let coord: AxialCoord = origin
  if (action === 'curupira') {
    let victims = myUnits.filter(u => hexDistance(u.coord, origin) <= 3)
    if (victims.length === 0) victims = myUnits.slice(0, 1)
    for (const u of victims) u.confusedTurns = Math.max(u.confusedTurns ?? 0, 2)
    coord = { ...victims[0]!.coord }
    const curupiraName = data.enchanted.curupira?.name ?? 'Curupira'
    msg = `Ira da Mata (${wrath}): o ${curupiraName} desorientou ${victims.length} unidade(s) de ${player.name} por 2 turnos!`
  } else if (action === 'boitata') {
    const burned = myImprovements[0]!
    burnImprovement(burned)
    coord = { q: burned.q, r: burned.r }
    const boitataName = data.enchanted.boitata?.name ?? 'Boitatá'
    msg = `Ira da Mata (${wrath}): o ${boitataName} queimou a melhoria de ${player.name} em (${burned.q}, ${burned.r})!`
  } else {
    msg = `Ira da Mata (${wrath}): a floresta se agita contra ${player.name}, mas não encontrou o que castigar.`
  }
  events.push({ type: 'FOREST_WRATH', message: msg, coord, payload: { playerId: player.id, wrath, action } })
  state.log.push({ turn: state.turn, kind: 'enchanted', tag: 'ira_mata', text: msg, playerId: player.id, coord })
}

/** Revolta: com estabilidade ≤ -3, a cidade mais distante da capital para de produzir até voltar a ≥ -2. */
function updateCityRevolts(state: GameState, player: PlayerState, data: GameData, events: GameEvent[]): void {
  const cities = Object.values(state.cities).filter(c => c.ownerId === player.id && !c.isVassal)
  if (cities.length === 0) return
  for (const c of cities) c.stability = computeCityStability(c, state, player, data)
  for (const c of cities) {
    if (c.inRevolt && c.stability >= REVOLT_END_STABILITY) {
      c.inRevolt = false
      const msg = `A revolta em ${c.name} terminou: a cidade voltou a produzir.`
      events.push({ type: 'CITY_REVOLT', message: msg, coord: c.coord, payload: { cityId: c.id, inRevolt: false } })
      state.log.push({ turn: state.turn, kind: 'city', tag: 'revolta', text: msg, playerId: player.id, coord: c.coord })
    }
  }
  if (cities.some(c => c.inRevolt)) return
  const unstable = cities.filter(c => c.stability <= REVOLT_START_STABILITY)
  if (unstable.length === 0) return
  const capital = cities.find(c => c.isCapital) ?? cities[0]!
  const target = [...unstable].sort(
    (a, b) => hexDistance(b.coord, capital.coord) - hexDistance(a.coord, capital.coord) || a.id.localeCompare(b.id),
  )[0]!
  target.inRevolt = true
  const msg = `${target.name} entrou em revolta (estabilidade ${target.stability}): produção zerada até a estabilidade voltar a ${REVOLT_END_STABILITY}.`
  events.push({ type: 'CITY_REVOLT', message: msg, coord: target.coord, payload: { cityId: target.id, inRevolt: true } })
  state.log.push({ turn: state.turn, kind: 'city', tag: 'revolta', text: msg, playerId: player.id, coord: target.coord })
}

export function handleUnitDeath(state: GameState, unit: UnitState, data: GameData): void {
  if (unit.isHero) {
    const owner = state.players.find(p => p.id === unit.ownerId)
    if (owner) {
      owner.heroRespawnTurn = state.turn + 8
    }
  }
  delete state.units[unit.id]
  const owner = state.players.find(p => p.id === unit.ownerId)
  if (owner) recomputeFogForPlayer(state, owner, data)
}

export function spawnHeroInternal(
  state: GameState,
  owner: PlayerState,
  coord: AxialCoord,
  data: GameData,
): UnitState | null {
  const tribe = data.tribes[owner.tribeId]
  const heroDef = tribe ? data.heroes[tribe.heroId] : undefined
  if (!heroDef) return null
  const unit: UnitState = {
    id: `hero_${state.nextEntityId++}`,
    defId: heroDef.id,
    ownerId: owner.id,
    coord: { q: coord.q, r: coord.r },
    hp: 120,
    maxHp: 120,
    movement: heroDef.movement,
    maxMovement: heroDef.movement,
    hasAttacked: false,
    fortified: false,
    embarked: false,
    xp: 0,
    level: 1,
    promotions: [],
    buildCharges: 0,
    isHero: true,
    heroId: heroDef.id,
    abilityCooldownRemaining: 0,
  }
  state.units[unit.id] = unit
  owner.heroSpawned = true
  owner.heroRespawnTurn = null
  return unit
}

function captureCityInternal(
  state: GameState,
  city: CityState,
  newOwner: PlayerState,
  capturer: UnitState,
  data: GameData,
  events: GameEvent[],
): void {
  const prevOwnerId = city.ownerId
  city.ownerId = newOwner.id
  city.hp = 50
  city.wallHp = 0
  city.population = Math.max(1, city.population - 1)
  for (const tk of city.territory) {
    const t = state.tiles[tk]
    if (t) t.ownerId = newOwner.id
  }
  // Remove guarnição anterior na casa da cidade
  for (const u of Object.values(state.units)) {
    if (u.ownerId === prevOwnerId && coordKey(u.coord) === coordKey(city.coord)) {
      handleUnitDeath(state, u, data)
    }
  }
  capturer.coord = { ...city.coord }
  newOwner.feats.citiesCaptured += 1
  addJeitinhoFeatProgress(newOwner, 2)

  // Verifica se o antigo dono perdeu todas as cidades
  const prevOwner = state.players.find(p => p.id === prevOwnerId)
  if (prevOwner) {
    const remaining = Object.values(state.cities).filter(c => c.ownerId === prevOwner.id)
    if (remaining.length === 0) {
      prevOwner.alive = false
    }
  }

  const msg = `${newOwner.name} conquistou ${city.name}!`
  const narratorText = narrateCityCapture({
    capturerTribe: newOwner.name,
    cityName: city.name,
    formerOwner: prevOwner?.name ?? 'adversário',
    isCapital: city.isCapital,
    turn: state.turn,
  })
  events.push({ type: 'CITY_CAPTURED', message: msg, narratorText, coord: city.coord, payload: { cityId: city.id } })
  state.log.push({ turn: state.turn, kind: 'city', text: msg, narratorText, playerId: newOwner.id, coord: city.coord })
}

/** Jogador ou facção neutra contra quem se pode lutar sem declarar nada: guerra aberta ou unidade neutra. */
export function isHostileTo(player: PlayerState, otherOwnerId: string): boolean {
  if (otherOwnerId === NEUTRAL_OWNER_ID) return true
  return player.diplomacy[otherOwnerId]?.status === 'guerra'
}

function getTruceError(state: GameState, player: PlayerState, otherOwnerId: string): string | null {
  const rel = player.diplomacy[otherOwnerId]
  if (rel && rel.status === 'paz' && rel.peaceCooldown > 0) {
    const other = state.players.find(p => p.id === otherOwnerId)
    return `Trégua em vigor com ${other?.name ?? 'esta tribo'} por mais ${rel.peaceCooldown} turnos: o ataque foi recusado.`
  }
  return null
}

/** Turnos que uma proposta de IA espera pela resposta do jogador humano. */
export const PROPOSAL_LIFETIME_TURNS = 3

const AGREEMENT_STATUS: Record<DiplomacyProposalAction, DiplomacyStatus> = {
  paz: 'paz',
  fronteiras: 'fronteiras_abertas',
  comercio: 'acordo_comercial',
  alianca: 'alianca',
}

/** Firma um acordo já aceito pelos dois lados. */
function applyAgreement(
  state: GameState,
  proposer: PlayerState,
  accepter: PlayerState,
  action: DiplomacyProposalAction,
  events: GameEvent[],
): void {
  setDiplomacyBoth(state, proposer.id, accepter.id, AGREEMENT_STATUS[action])
  const msg =
    action === 'paz'
      ? `Tratado de paz firmado entre ${proposer.name} e ${accepter.name}.`
      : action === 'fronteiras'
        ? `${proposer.name} e ${accepter.name} abriram as fronteiras entre si.`
        : action === 'comercio'
          ? `Acordo comercial firmado entre ${proposer.name} e ${accepter.name}.`
          : `Aliança defensiva formada entre ${proposer.name} e ${accepter.name}!`
  events.push({ type: 'DIPLOMACY_CHANGED', message: msg, payload: { fromId: proposer.id, toId: accepter.id, action } })
  state.log.push({ turn: state.turn, kind: 'diplomacy', text: msg, playerId: proposer.id })
}

function declareWarInternal(state: GameState, aId: string, bId: string, events: GameEvent[]): void {
  const a = state.players.find(p => p.id === aId)
  const b = state.players.find(p => p.id === bId)
  if (!a || !b) return
  if (a.diplomacy[bId]?.status === 'guerra') return
  const previous = a.diplomacy[bId]?.status
  setDiplomacyBoth(state, aId, bId, 'guerra')
  if (a.diplomacy[bId]) a.diplomacy[bId]!.aggressor = true
  // Guerra declarada pesa na relação; romper um pacto pesa mais ainda
  adjustRelation(state, aId, bId, RELATION.warDeclared)
  if (previous === 'alianca' || previous === 'acordo_comercial' || previous === 'fronteiras_abertas') {
    adjustRelation(state, aId, bId, RELATION.pactBroken)
  }
  const msg = `Guerra declarada entre ${a.name} e ${b.name}!`
  events.push({ type: 'DIPLOMACY_CHANGED', message: msg, payload: { fromId: aId, toId: bId, action: 'guerra' } })
  state.log.push({ turn: state.turn, kind: 'diplomacy', text: msg, playerId: aId })

  // Pacto de Aliança Defensiva: aliados de B entram em guerra contra o agressor A
  for (const ally of state.players) {
    if (!ally.alive || ally.id === aId || ally.id === bId) continue
    if (ally.diplomacy[bId]?.status === 'alianca' && ally.diplomacy[aId]?.status !== 'guerra') {
      setDiplomacyBoth(state, ally.id, aId, 'guerra')
      adjustRelation(state, ally.id, aId, RELATION.warDeclared)
      const allyMsg = `${ally.name} honrou a Aliança Defensiva com ${b.name} e declarou guerra a ${a.name}!`
      events.push({ type: 'DIPLOMACY_CHANGED', message: allyMsg })
      state.log.push({ turn: state.turn, kind: 'diplomacy', text: allyMsg, playerId: ally.id })
    }
  }
}

export function setDiplomacyBoth(
  state: GameState,
  aId: string,
  bId: string,
  status: DiplomacyStatus,
): void {
  const a = state.players.find(p => p.id === aId)
  const b = state.players.find(p => p.id === bId)
  if (a) a.diplomacy[bId] = { status, warTurns: 0, peaceCooldown: status === 'paz' ? 5 : 0 }
  if (b) b.diplomacy[aId] = { status, warTurns: 0, peaceCooldown: status === 'paz' ? 5 : 0 }
}

function completeCityProduction(
  state: GameState,
  city: CityState,
  owner: PlayerState,
  data: GameData,
  events: GameEvent[],
): void {
  const item = city.currentProduction
  if (!item) return

  if (item.kind === 'unit') {
    const def = data.units[item.id]
    if (def) {
      // Encontra casa livre na cidade ou adjacente
      let spawnCoord: AxialCoord | null = null
      if (!def.naval && !getMilitaryUnitAt(state, city.coord)) {
        spawnCoord = city.coord
      } else {
        for (const nb of hexNeighbors(city.coord)) {
          const t = state.tiles[coordKey(nb)]
          if (!t) continue
          const tileOk = def.naval ? (t.biome === 'agua' || t.navigableRiver) : (t.biome !== 'agua' && t.relief !== 'serra')
          if (tileOk && !getMilitaryUnitAt(state, nb)) {
            spawnCoord = nb
            break
          }
        }
      }
      if (!spawnCoord) {
        // Adia 1 turno se todas as casas ao redor estiverem ocupadas
        item.progress = item.totalCost
        return
      }
      spawnUnitInternal(state, owner.id, def.id, spawnCoord, data)
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: `${city.name} treinou ${def.name}.`,
        coord: spawnCoord,
      })
    }
  } else if (item.kind === 'building') {
    const b = data.buildings[item.id]
    if (b && !city.buildings.includes(b.id)) {
      city.buildings.push(b.id)
      if (b.fortificationLevel && b.fortificationLevel > city.fortificationLevel) {
        city.fortificationLevel = b.fortificationLevel
        city.maxWallHp = b.fortificationLevel * 40
        city.wallHp = city.maxWallHp
      }
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: `${city.name} concluiu ${b.name}.`,
        coord: city.coord,
      })
    }
  } else if (item.kind === 'district' && item.targetCoord) {
    const tile = state.tiles[coordKey(item.targetCoord)]
    if (tile) {
      tile.district = item.id as CityState['districts'][number]['type']
      city.districts.push({ type: tile.district, coord: item.targetCoord })
      events.push({
        type: 'PRODUCTION_COMPLETED',
        message: `${city.name} construiu o distrito ${item.id}.`,
        coord: item.targetCoord,
      })
    }
  } else if (item.kind === 'wonder') {
    const w = data.wonders[item.id]
    if (w) {
      const alreadyBuiltAnywhere = Object.values(state.cities).some(c => c.wonders.includes(w.id))
      if (!alreadyBuiltAnywhere) {
        city.wonders.push(w.id)
        const centerTile = state.tiles[coordKey(city.coord)]
        if (centerTile) centerTile.wonderId = w.id
        owner.feats.wondersBuilt += 1
        // Cancela e devolve 50% em ouro nas demais cidades que construíam a mesma maravilha
        for (const otherCity of Object.values(state.cities)) {
          if (otherCity.id !== city.id && otherCity.currentProduction?.kind === 'wonder' && otherCity.currentProduction.id === w.id) {
            const refund = Math.round(otherCity.currentProduction.progress * 0.5)
            const otherOwner = state.players.find(p => p.id === otherCity.ownerId)
            if (otherOwner) otherOwner.gold += refund
            otherCity.currentProduction = null
          }
        }
        const msg = `${city.name} ergueu a Maravilha Nacional ${w.name}!`
        events.push({
          type: 'PRODUCTION_COMPLETED',
          message: msg,
          coord: city.coord,
        })
        state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: owner.id, coord: city.coord })
      }
    }
  }

  city.currentProduction = null
}

function advanceEndOfPlayerTurn(
  state: GameState,
  player: PlayerState,
  data: GameData,
  events: GameEvent[],
): void {
  // 1. Processa rendimentos de todas as cidades do jogador
  let totalFood = 0
  let totalProd = 0
  let totalGold = 0
  let totalSci = 0

  // Revoltas entram e saem antes dos rendimentos do turno
  updateCityRevolts(state, player, data, events)

  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== player.id) continue
    const y = computeCityYields(city, state, player, data)
    totalProd += y.production
    totalGold += y.gold
    totalSci += y.science

    // Comida: cada habitante come 1 por turno; o saldo cresce a cidade ou a leva à fome
    if (!city.isVassal) {
      const netFood = y.food - city.population * FOOD_PER_POP
      totalFood += netFood
      city.foodStored += netFood
      if (city.foodStored < 0) city.foodStored = 0
      if (netFood < 0 && city.foodStored === 0) {
        city.starvingTurns = (city.starvingTurns ?? 0) + 1
        if (city.starvingTurns >= STARVATION_TURNS) {
          city.starvingTurns = 0
          if (city.population > 1) {
            city.population -= 1
            city.foodNeeded = getGrowthCost(city.population)
            const msg = `${city.name} passou fome por ${STARVATION_TURNS} turnos seguidos e perdeu 1 habitante.`
            events.push({ type: 'CITY_STARVED', message: msg, coord: city.coord, payload: { cityId: city.id } })
            state.log.push({ turn: state.turn, kind: 'city', tag: 'fome', text: msg, playerId: player.id, coord: city.coord })
          }
        }
      } else {
        city.starvingTurns = 0
      }
      if (city.foodStored >= city.foodNeeded) {
        city.foodStored -= city.foodNeeded
        city.population += 1
        city.foodNeeded = getGrowthCost(city.population)
      }

      // Expansão natural de fronteira
      city.borderProgress += 2 + Math.floor(city.population * 0.5)
      const borderThreshold = 12 + city.territory.length * 3
      if (city.borderProgress >= borderThreshold) {
        city.borderProgress -= borderThreshold
        expandCityTerritory(city, state)
      }

      // Produção
      if (city.currentProduction) {
        // Durante Festa Regional a cidade pausa treinamento de unidades, mas mantém obras civis
        const pausedByFestival = city.festivalTurnsRemaining > 0 && city.currentProduction.kind === 'unit'
        if (!pausedByFestival) {
          city.currentProduction.progress += y.production
          if (city.currentProduction.progress >= city.currentProduction.totalCost) {
            completeCityProduction(state, city, player, data, events)
          }
        }
      }

      if (city.festivalTurnsRemaining > 0) {
        // Festa atrai população das cidades vizinhas (inclusive inimigas!)
        city.foodStored += 6
        for (const neighborCity of Object.values(state.cities)) {
          if (neighborCity.id === city.id || neighborCity.isVassal) continue
          if (hexDistance(neighborCity.coord, city.coord) <= 6) {
            neighborCity.foodStored = Math.max(0, neighborCity.foodStored - 2)
          }
        }
        city.festivalTurnsRemaining -= 1
      }
    }

    // Cura da cidade (cortada se cercada!)
    city.hasBombardedThisTurn = false
    if (!isCitySurrounded(state, city)) {
      city.hp = Math.min(city.maxHp, city.hp + 10)
      if (city.wallHp < city.maxWallHp) {
        city.wallHp = Math.min(city.maxWallHp, city.wallHp + 8)
      }
    }
  }

  // 2. Ouro líquido (menos manutenção / suprimento)
  const supply = computeSupplyStatus(state, player.id, data)
  // Processa rotas comerciais ativas (com bloqueio em guerra ou inimigo no caminho)
  let tradeGold = 0
  const survivingRoutes = []
  for (const route of state.tradeRoutes) {
    if (route.ownerId !== player.id) {
      survivingRoutes.push(route)
      continue
    }
    const fromCity = state.cities[route.fromCityId]
    const toCity = state.cities[route.toCityId]
    if (!fromCity || !toCity || fromCity.ownerId !== player.id) continue
    const atWar = toCity.ownerId !== player.id && player.diplomacy[toCity.ownerId]?.status === 'guerra'
    const enemyNearFrom = Object.values(state.units).some(
      u => u.ownerId !== player.id && isHostileTo(player, u.ownerId) && hexDistance(u.coord, fromCity.coord) <= 1,
    )
    route.blocked = atWar || enemyNearFrom
    if (!route.blocked) {
      tradeGold += route.goldPerTurn
      // Prato da cozinha regional com bônus de comércio (Moqueca / Feijão Tropeiro)
      for (const dish of player.activeDishes) {
        const rec = data.recipes[dish.recipeId]
        if (rec?.effectType === 'trade_gold') tradeGold += Math.round(rec.effectValue)
      }
      if (route.foodPerTurn > 0 && !fromCity.isVassal) fromCity.foodStored += route.foodPerTurn
      if (route.productionPerTurn > 0 && fromCity.currentProduction) {
        fromCity.currentProduction.progress += route.productionPerTurn
      }
    }
    route.turnsRemaining -= 1
    if (route.turnsRemaining > 0) survivingRoutes.push(route)
  }
  state.tradeRoutes = survivingRoutes

  // Traço econômico do Herói Líder em rotas comerciais
  const playerTribeForTrade = data.tribes[player.tribeId]
  const leaderHeroForTurn = playerTribeForTrade ? data.heroes[playerTribeForTrade.heroId] : undefined
  if (tradeGold > 0 && leaderHeroForTurn?.economyTrait?.kind === 'trade_gold_pct') {
    tradeGold = Math.round(tradeGold * (1 + leaderHeroForTurn.economyTrait.value / 100))
  }

  // Povos livres aliados concedem bônus passivos por turno
  for (const fp of Object.values(state.freePeoples)) {
    if (fp.defeated || fp.allyId !== player.id) continue
    if (fp.type === 'missao') totalSci += 2
    if (fp.type === 'quilombo') totalProd += 2
    if (fp.type === 'aldeia') totalFood += 1
  }

  // Monopólios de luxo (+5 ouro por monopólio) e acordos comerciais (+2 ouro por parceiro)
  const monopoliesMap = computeMonopolies(state, data)
  const monopolyGold = (monopoliesMap[player.id]?.length ?? 0) * 5
  let pactGold = 0
  for (const [otherId, rel] of Object.entries(player.diplomacy)) {
    if (rel.status === 'acordo_comercial' && state.players.some(p => p.id === otherId && p.alive)) {
      pactGold += 2
    }
  }

  // Manutenção das construções (antes só as unidades custavam ouro)
  const buildingUpkeep = computeBuildingUpkeep(state, player.id, data)
  const netGold = totalGold + tradeGold + monopolyGold + pactGold - supply.upkeep - buildingUpkeep
  // Saci capturado rende +5 ouro/turno de espionagem
  const saciBonusGold = Object.values(state.enchanted).some(e => e.defId === 'saci' && e.capturedBy === player.id) ? 5 : 0
  const finalNetGold = netGold + saciBonusGold
  player.gold = Math.max(0, player.gold + finalNetGold)
  player.lastYields = { food: totalFood, production: totalProd, gold: finalNetGold, science: totalSci }

  // 3. Ciência e pesquisa de tecnologia
  if (player.currentTechId) {
    player.scienceStored += totalSci
    const techCost = getTechCostForPlayer(state, player, player.currentTechId, data)
    if (player.scienceStored >= techCost) {
      player.scienceStored -= techCost
      const doneId = player.currentTechId
      if (!player.completedTechs.includes(doneId)) {
        player.completedTechs.push(doneId)
      }
      const techName = data.technologies[doneId]?.name ?? doneId
      events.push({ type: 'TECH_COMPLETED', message: `${player.name} pesquisou ${techName}!` })
      state.log.push({ turn: state.turn, kind: 'tech', text: `${player.name} pesquisou ${techName}.`, playerId: player.id })

      // Avança era se atingiu 4 tecnologias da era atual
      const inCurrentEra = data.techList.filter(t => t.era === player.era && player.completedTechs.includes(t.id)).length
      if (inCurrentEra >= 4 && player.era < state.maxEra) {
        player.era = (player.era + 1) as EraNumber
        player.jeitinhoCharges = Math.min(2, player.jeitinhoCharges + 1)
      }
      const nextAvail = getAvailableTechsForPlayer(state, player, data)
      player.currentTechId = nextAvail[0] ?? null
    }
  }

  // 4. Recupera movimento e cura de unidades
  for (const unit of Object.values(state.units)) {
    if (unit.ownerId !== player.id) continue
    // Heróis ganham pequena experiência de liderança a cada turno ativo
    if (unit.isHero && unit.level < 5) {
      unit.xp += 8
      while (unit.level < 5 && unit.xp >= unit.level * 25) {
        unit.xp -= unit.level * 25
        unit.level += 1
      }
    }
    // Cura se não atacou e não se moveu (ou fortificada)
    const rested = !unit.hasAttacked && (unit.movement >= unit.maxMovement || unit.fortified)
    if (rested && unit.hp < unit.maxHp) {
      const tile = state.tiles[coordKey(unit.coord)]
      const uDef = unit.isHero ? null : data.units[unit.defId]
      const inOwnCity = Boolean(getCityAt(state, unit.coord)?.ownerId === player.id)
      const inOwnTerr = tile?.ownerId === player.id
      // Navios atracados ao lado de cidade costeira própria (ou porto) reparam como em cidade
      const adjacentOwnCity = uDef?.naval
        ? Object.values(state.cities).find(
            c => c.ownerId === player.id && hexDistance(c.coord, unit.coord) <= 1,
          )
        : undefined
      const hasOwnPort = Boolean(adjacentOwnCity?.districts.some(d => d.type === 'porto'))
      let heal = inOwnCity ? 20 : adjacentOwnCity ? (hasOwnPort ? 25 : 20) : inOwnTerr ? 10 : 5
      // Forte de pedra nível 3: guarnição cura o dobro
      const cityHere = getCityAt(state, unit.coord)
      if (cityHere && cityHere.ownerId === player.id && cityHere.fortificationLevel >= 3) {
        heal *= 2
      }
      // Penalidade de cura na Caatinga fora de cidade (exceto Piauí)
      const biome = tile ? data.biomes[tile.biome] : undefined
      const tribe = data.tribes[player.tribeId]
      if (!inOwnCity && biome && biome.healPenaltyOutsideCity > 0 && tribe?.bonus.kind !== 'no_caatinga_heal_penalty') {
        heal = Math.max(0, heal - Math.round(unit.maxHp * biome.healPenaltyOutsideCity))
      }
      // Sanitarismo: +10 cura em florestas
      if (player.completedTechs.includes('sanitarismo') && tile?.nativeForest && !tile.deforested) {
        heal += 10
      }
      // Traço estratégico do Herói Líder: cura bônus ao fortificar
      if (unit.fortified && leaderHeroForTurn?.strategyTrait?.kind === 'fortify_heal_bonus') {
        heal += leaderHeroForTurn.strategyTrait.value
      }
      unit.hp = Math.min(unit.maxHp, unit.hp + heal)
    }
    // Resistência de Campanha: cura +10 por turno, mesmo em marcha
    if (unit.hp < unit.maxHp && unit.promotions.includes('resistencia')) {
      unit.hp = Math.min(unit.maxHp, unit.hp + 10)
    }
    // Trem de Suprimentos cura unidades aliadas adjacentes (+10 HP/turno)
    if (unit.hp < unit.maxHp) {
      const hasSupplyTrainNear = Object.values(state.units).some(
        other => other.ownerId === player.id && other.defId === 'trem_suprimentos' && hexDistance(other.coord, unit.coord) <= 1,
      )
      if (hasSupplyTrainNear) {
        unit.hp = Math.min(unit.maxHp, unit.hp + 10)
      }
      // Prato regional de cura em floresta (Tacacá / Tereré)
      const uTile = state.tiles[coordKey(unit.coord)]
      if (uTile?.nativeForest && !uTile.deforested) {
        for (const dish of player.activeDishes) {
          const rec = data.recipes[dish.recipeId]
          if (rec?.effectType === 'heal_forest') {
            unit.hp = Math.min(unit.maxHp, unit.hp + Math.round(rec.effectValue))
          }
        }
      }
    }

    // Prato regional de movimento extra (Carne de Sol / Carreteiro)
    const dishMoveBonus = player.activeDishes.reduce((sum, d) => {
      const rec = data.recipes[d.recipeId]
      return sum + (rec?.effectType === 'movement' ? Math.round(rec.effectValue) : 0)
    }, 0)
    unit.movement = unit.maxMovement + (data.units[unit.defId]?.naval ? 0 : dishMoveBonus)
    unit.hasAttacked = false
    unit.extraAttackAvailable = false
    unit.moveAfterAttack = false
    unit.ignoreClosedBorders = false
    if (unit.abilityCooldownRemaining && unit.abilityCooldownRemaining > 0) unit.abilityCooldownRemaining -= 1
    if (unit.confusedTurns && unit.confusedTurns > 0) unit.confusedTurns -= 1
    if (unit.immobilizedTurns && unit.immobilizedTurns > 0) unit.immobilizedTurns -= 1
    if (unit.ignoreCityPenaltyTurns && unit.ignoreCityPenaltyTurns > 0) unit.ignoreCityPenaltyTurns -= 1
  }

  // Atualiza contagem de turnos de guerra
  for (const rel of Object.values(player.diplomacy)) {
    if (rel.status === 'guerra') rel.warTurns += 1
    if (rel.peaceCooldown > 0) rel.peaceCooldown -= 1
  }

  // Decrementa duração dos pratos ativos da Cozinha Regional
  player.activeDishes = player.activeDishes
    .map(d => ({ ...d, turnsRemaining: d.turnsRemaining - 1 }))
    .filter(d => d.turnsRemaining > 0)

  // Cuca ativa: cidades sem guarnição militar correm risco de perder 1 pop
  if (state.cucaActiveTurns > 0) {
    for (const city of Object.values(state.cities)) {
      if (city.ownerId !== player.id || city.population <= 1) continue
      const garrisoned = Object.values(state.units).some(
        u => u.ownerId === player.id && coordKey(u.coord) === coordKey(city.coord),
      )
      if (!garrisoned) {
        city.population = Math.max(1, city.population - 1)
        const msg = `A Cuca rondou ${city.name} sem guarnição! A cidade perdeu 1 de população.`
        events.push({ type: 'ENCHANTED_TRIGGERED', message: msg, coord: city.coord })
        state.log.push({ turn: state.turn, kind: 'enchanted', text: msg, playerId: player.id, coord: city.coord })
      }
    }
  }

  // Saci solto e Iara livre: efeitos passivos de mapa
  for (const enc of Object.values(state.enchanted)) {
    if (!enc.active) continue
    if (enc.defId === 'saci' && !enc.capturedBy) {
      const nearCity = Object.values(state.cities).find(
        c => c.ownerId === player.id && hexDistance(c.coord, enc.coord) <= 3,
      )
      if (nearCity && player.gold >= 4) {
        player.gold -= 4
        if (nearCity.currentProduction && nearCity.currentProduction.progress > 2) {
          nearCity.currentProduction.progress -= 2
        }
      }
    }
    if (enc.defId === 'iara' && enc.pactOwnerId !== player.id) {
      for (const u of Object.values(state.units)) {
        if (u.ownerId === player.id && data.units[u.defId]?.naval && hexDistance(u.coord, enc.coord) <= 1) {
          u.immobilizedTurns = 1
          const msg = `O canto da Iara imobilizou ${getUnitName(u, data)} neste turno!`
          events.push({ type: 'ENCHANTED_TRIGGERED', message: msg, coord: u.coord })
        }
      }
    }
    if (enc.defId === 'caipora' && enc.turnsRemaining !== undefined && enc.turnsRemaining > 0) {
      enc.turnsRemaining -= 1
      if (enc.turnsRemaining === 0) {
        enc.tributePaidBy = []
      }
    }
  }

  // Surgimento ou retorno (8 turnos) do Herói na capital
  const playerCapital = Object.values(state.cities).find(c => c.ownerId === player.id && c.isCapital)
    ?? Object.values(state.cities).find(c => c.ownerId === player.id)
  const hasActiveHero = Object.values(state.units).some(u => u.ownerId === player.id && u.isHero)
  if (playerCapital && !hasActiveHero) {
    const shouldFirstSpawn = !player.heroSpawned && (player.era >= 2 || playerCapital.population >= 4 || (state.maxEra >= 2 && state.turn >= 8))
    const shouldRespawn = player.heroSpawned && player.heroRespawnTurn !== null && state.turn >= player.heroRespawnTurn
    if (shouldFirstSpawn || shouldRespawn) {
      const spawned = spawnHeroInternal(state, player, playerCapital.coord, data)
      if (spawned) {
        const hName = data.heroes[spawned.heroId ?? '']?.name ?? 'Herói'
        const msg = shouldRespawn
          ? `${hName} retornou à capital ${playerCapital.name}!`
          : `${hName} surgiu em ${playerCapital.name} para liderar ${player.name}!`
        events.push({ type: 'HERO_SPAWNED', message: msg, coord: playerCapital.coord })
        state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id, coord: playerCapital.coord })
      }
    }
  }

  checkTechImpulses(state, player, data)

  // Avança para próximo jogador vivo
  let nextIdx = state.activePlayerIndex
  let wrapped = false
  for (let i = 0; i < state.players.length; i += 1) {
    nextIdx = (nextIdx + 1) % state.players.length
    if (nextIdx === 0) wrapped = true
    if (state.players[nextIdx]!.alive) break
  }
  state.activePlayerIndex = nextIdx

  if (wrapped) {
    state.turn += 1
    // Variação sazonal de Caatinga e Pantanal + virada de Ciclo Econômico
    const seasonPhase = Math.floor((state.turn - 1) / 8) % 3
    for (const tile of Object.values(state.tiles)) {
      if (tile.biome === 'pantanal') {
        tile.seasonalState = seasonPhase === 1 ? 'alagado' : 'normal'
      } else if (tile.biome === 'caatinga') {
        tile.seasonalState = seasonPhase === 1 ? 'seca' : seasonPhase === 2 ? 'chuva' : 'normal'
      } else if (tile.seasonalState === 'geada' || tile.seasonalState === 'alagado') {
        tile.seasonalState = 'normal'
      }
    }

    // Fenômenos naturais anunciados com 3 turnos de antecedência (M3+)
    updateNaturalPhenomena(state, events)

    // Aviso antecipado de 5 turnos antes da virada do Ciclo Econômico
    if (
      state.economicCycle.nextEra !== null &&
      !state.economicCycle.announced &&
      state.turn >= state.economicCycle.nextShiftTurn - 5
    ) {
      state.economicCycle.announced = true
      const turnsLeft = Math.max(1, state.economicCycle.nextShiftTurn - state.turn)
      const fading = state.economicCycle.activeResources.filter(r => !state.economicCycle.nextResources.includes(r))
      const warnMsg = `Aviso de Ciclo Econômico: em ${turnsLeft} turnos entra a Era ${state.economicCycle.nextEra} (${state.economicCycle.nextResources.join(', ')} em alta)!${fading.length ? ` ${fading.join(', ')} entram em ressaca por ${CYCLE_HANGOVER_TURNS} turnos.` : ''}`
      events.push({ type: 'PHENOMENON_ANNOUNCED', message: warnMsg })
      state.log.push({ turn: state.turn, kind: 'cycle', text: warnMsg })
    }
    if (state.turn >= state.economicCycle.nextShiftTurn && state.economicCycle.nextEra !== null) {
      const newEra = state.economicCycle.nextEra
      const previousResources = state.economicCycle.activeResources
      state.economicCycle.activeEra = newEra
      state.economicCycle.activeResources = CYCLE_BY_ERA[newEra] ?? []
      // Ressaca: o que estava em alta passa a render metade do ouro e pesa na estabilidade de quem dependia
      state.economicCycle.hangoverResources = previousResources.filter(r => !state.economicCycle.activeResources.includes(r))
      state.economicCycle.hangoverUntilTurn = state.turn + CYCLE_HANGOVER_TURNS
      const upcoming = newEra < state.maxEra ? ((newEra + 1) as EraNumber) : null
      state.economicCycle.nextEra = upcoming
      state.economicCycle.nextResources = upcoming ? (CYCLE_BY_ERA[upcoming] ?? []) : []
      state.economicCycle.nextShiftTurn = state.turn + 20
      state.economicCycle.announced = false
      const hangoverList = state.economicCycle.hangoverResources
      const msg = `Novo Ciclo Econômico (Era ${newEra}): ${state.economicCycle.activeResources.join(', ')} em alta!${hangoverList.length ? ` Ressaca de ${hangoverList.join(', ')} até o turno ${state.economicCycle.hangoverUntilTurn}.` : ''}`
      events.push({ type: 'CYCLE_SHIFTED', message: msg })
      state.log.push({ turn: state.turn, kind: 'cycle', text: msg })
    } else if (
      state.economicCycle.hangoverUntilTurn !== undefined &&
      state.turn >= state.economicCycle.hangoverUntilTurn &&
      state.economicCycle.hangoverResources?.length
    ) {
      const overMsg = `Fim da ressaca de ${state.economicCycle.hangoverResources.join(', ')}: os preços voltaram ao normal.`
      state.economicCycle.hangoverResources = []
      events.push({ type: 'CYCLE_SHIFTED', message: overMsg })
      state.log.push({ turn: state.turn, kind: 'cycle', text: overMsg })
    }

    // Acampamentos de saqueadores (piratas/contrabandistas) na névoa em partidas M3+
    maybeSpawnRaiderCamp(state)
    // Tensão: relações, coalizão contra o líder, saqueadores vivos e Invasão Estrangeira
    processTensionOnNewTurn(state, data, events)

    // Progresso da Vitória por Hegemonia Econômica
    updateEconomicHegemonyProgress(state, data, events)
    // Progresso da Vitória Guardião (Floresta em Pé)
    updateGuardianVictoryProgress(state, events)
    // Eventos datados de campanha/cenário
    processScenarioDatedEvents(state, data.scenarios[state.scenarioId], data, events)
    // Evento global da Cuca (a cada 18 turnos, dura 3 turnos)
    if (state.cucaActiveTurns > 0) {
      state.cucaActiveTurns -= 1
    } else if (state.maxEra >= 2 && state.turn >= 18 && state.turn % 18 === 0) {
      state.cucaActiveTurns = 3
      const cucaMsg = 'A Cuca chegou na calada da noite! Por 3 turnos, mantenha guarnição nas cidades para não perder população!'
      events.push({ type: 'ENCHANTED_TRIGGERED', message: cucaMsg })
      state.log.push({ turn: state.turn, kind: 'enchanted', text: cucaMsg })
    }

    recordReplaySnapshot(state)
    events.push({ type: 'TURN_STARTED', message: `Turno ${state.turn} iniciado.` })
  }

  recomputeAllFog(state, data)
}

function checkTechImpulses(state: GameState, player: PlayerState, data: GameData): void {
  const grant = (techId: string) => {
    if (data.technologies[techId] && !player.techImpulses.includes(techId)) {
      player.techImpulses.push(techId)
    }
  }
  const myCities = Object.values(state.cities).filter(c => c.ownerId === player.id)
  if (myCities.length >= 2) grant('palicada_tech')
  if (myCities.some(c => c.population >= 3)) grant('ceramica')
  if (myCities.some(c => {
    const t = state.tiles[coordKey(c.coord)]
    return Boolean(t?.navigableRiver || hexNeighbors(c.coord).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua'))
  })) {
    grant('pesca_canoagem')
    grant('navegacao')
  }
  if (player.feats.battlesWon >= 1) grant('arco_borduna')
  if (player.feats.battlesWon >= 3) grant('metalurgia')
  if (countExploredTiles(player) >= 25) grant('trilhas')
  if (countExploredTiles(player) >= 45) grant('cartografia')
  if (myCities.length >= 3) grant('estrada_real')
  if (myCities.some(c => c.fortificationLevel >= 1)) grant('polvora')
  if (myCities.some(c => c.fortificationLevel >= 2)) grant('fortificacao_pedra')
  if (player.gold >= 150) grant('casa_fundicao')
  if (state.tradeRoutes.some(r => r.ownerId === player.id)) grant('tropeirismo')
  let improvedCount = 0
  for (const tile of Object.values(state.tiles)) {
    if (tile.ownerId !== player.id) continue
    if (tile.improvement) improvedCount += 1
    if (tile.resource && data.resources[tile.resource]?.category === 'luxo') grant('engenho_acucar')
    if ((tile.relief === 'colina' || tile.relief === 'serra') && tile.resource) grant('mineracao')
  }
  if (improvedCount >= 2) grant('extrativismo')
  if (improvedCount >= 5) grant('agronegocio')

  // Impulsos das Eras 4-6 (M3)
  if (player.gold >= 300) grant('banco')
  if (player.feats.battlesWon >= 6) grant('exercito_regular')
  if (player.feats.battlesWon >= 10) grant('artilharia_moderna')
  if (myCities.some(c => c.population >= 6)) grant('jardim_botanico')
  if (myCities.some(c => c.population >= 8)) grant('sanitarismo')
  if (myCities.some(c => c.districts.some(d => d.type === 'porto'))) grant('marinha_guerra')
  if (myCities.some(c => c.districts.some(d => d.type === 'liceu') || c.buildings.includes('escola'))) grant('imprensa')
  if (myCities.some(c => c.districts.some(d => d.type === 'oficina'))) grant('industrializacao')
  const totalDistricts = myCities.reduce((sum, c) => sum + Math.max(0, c.districts.length - 1), 0)
  if (totalDistricts >= 3) grant('motorizacao')
  if (state.tradeRoutes.filter(r => r.ownerId === player.id).length >= 2) grant('ferrovia')
  if (myCities.length >= 4 || Object.values(player.diplomacy).some(d => d.status === 'alianca')) grant('telegrafo')
  if (player.feats.monopoliesHeld >= 1) grant('petroleo_tech')
  if (player.completedTechs.length >= 20) grant('pesquisa_cientifica')
  if (myCities.some(c => state.tiles[coordKey(c.coord)]?.navigableRiver)) grant('hidreletrica')

  const ownedLux = new Set<string>()
  let preservedForests = 0
  for (const tile of Object.values(state.tiles)) {
    if (tile.ownerId !== player.id) continue
    if (tile.biome === 'amazonia' || tile.improvement === 'seringal') grant('borracha_tech')
    if (tile.resource === 'cafe') grant('cafeicultura')
    if (tile.resource && data.resources[tile.resource]?.category === 'luxo') ownedLux.add(tile.resource)
    if (tile.nativeForest && !tile.deforested) preservedForests += 1
  }
  if (ownedLux.size >= 2) grant('cafeicultura')
  if (preservedForests >= 6) grant('guerra_selva')
}

export function isValidDistrictTile(
  state: GameState,
  city: CityState,
  districtType: DistrictType,
  coord: AxialCoord,
): boolean {
  const k = coordKey(coord)
  if (!city.territory.includes(k)) return false
  if (k === coordKey(city.coord)) return false
  const tile = state.tiles[k]
  if (!tile || tile.district || tile.relief === 'serra') return false
  if (districtType === 'porto') {
    const isWaterAdj =
      tile.biome === 'agua' ||
      tile.navigableRiver ||
      hexNeighbors(coord).some(nb => {
        const nt = state.tiles[coordKey(nb)]
        return Boolean(nt && (nt.biome === 'agua' || nt.navigableRiver))
      })
    return isWaterAdj
  }
  return tile.biome !== 'agua'
}

export function findBestDistrictTile(
  state: GameState,
  city: CityState,
  districtType: DistrictType,
  data: GameData,
): AxialCoord | null {
  let best: { coord: AxialCoord; score: number } | null = null
  for (const k of city.territory) {
    const tile = state.tiles[k]
    if (!tile) continue
    if (!isValidDistrictTile(state, city, districtType, tile)) continue
    const adj = computeDistrictAdjacency(districtType, tile, state, data)
    const score = adj.food * 2 + adj.production * 2.5 + adj.gold * 1.5 + adj.science * 2.5
    if (!best || score > best.score) {
      best = { coord: { q: tile.q, r: tile.r }, score }
    }
  }
  return best?.coord ?? null
}

export function canBuildWonderInCity(
  state: GameState,
  city: CityState,
  wonderId: string,
  data: GameData,
): { ok: boolean; reason?: string } {
  const w = data.wonders[wonderId]
  if (!w) return { ok: false, reason: 'Maravilha desconhecida.' }
  const owner = state.players.find(p => p.id === city.ownerId)
  if (!owner) return { ok: false, reason: 'Dono inválido.' }
  if (w.requiredTech && !owner.completedTechs.includes(w.requiredTech)) {
    return { ok: false, reason: `Requer tecnologia ${data.technologies[w.requiredTech]?.name ?? w.requiredTech}.` }
  }
  if (Object.values(state.cities).some(c => c.wonders.includes(wonderId))) {
    return { ok: false, reason: `${w.name} já foi construída por outro Estado.` }
  }
  const cityTiles = city.territory.map(k => state.tiles[k]).filter((t): t is NonNullable<typeof t> => Boolean(t))
  if (w.requiredBiome && !cityTiles.some(t => t.biome === w.requiredBiome)) {
    return { ok: false, reason: `Requer território no bioma ${data.biomes[w.requiredBiome]?.name ?? w.requiredBiome}.` }
  }
  if (w.requiresRiver && !cityTiles.some(t => t.navigableRiver || t.riverEdges.length > 0)) {
    return { ok: false, reason: 'Requer rio no território da cidade.' }
  }
  if (w.requiresCoast) {
    const coastal = cityTiles.some(
      t => t.biome === 'agua' || hexNeighbors(t).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua'),
    )
    if (!coastal) return { ok: false, reason: 'Requer acesso ao litoral.' }
  }
  return { ok: true }
}

function updateNaturalPhenomena(state: GameState, events: GameEvent[]): void {
  // Atualiza fenômenos já agendados
  for (const phen of state.phenomena) {
    if (state.turn >= phen.startsAtTurn && state.turn < phen.endsAtTurn) {
      phen.active = true
      for (const tile of Object.values(state.tiles)) {
        if (tile.biome !== phen.targetBiome) continue
        if (phen.kind === 'seca_caatinga') tile.seasonalState = 'seca'
        else if (phen.kind === 'cheia_pantanal' || phen.kind === 'cheia_amazonia') tile.seasonalState = 'alagado'
        else if (phen.kind === 'geada_sul') tile.seasonalState = 'geada'
      }
    } else if (state.turn >= phen.endsAtTurn && phen.active) {
      phen.active = false
    }
  }
  state.phenomena = state.phenomena.filter(p => state.turn <= p.endsAtTurn)

  // Agenda um novo fenômeno a cada 14 turnos (com 3 turnos de aviso prévio!)
  if (state.maxEra >= 2 && state.turn >= 10 && (state.turn - 10) % 14 === 0) {
    const templates: Array<{ kind: NaturalPhenomenon['kind']; biome: string; label: string }> = [
      { kind: 'seca_caatinga', biome: 'caatinga', label: 'Grande Seca na Caatinga' },
      { kind: 'cheia_pantanal', biome: 'pantanal', label: 'Cheia Histórica do Pantanal' },
      { kind: 'cheia_amazonia', biome: 'amazonia', label: 'Cheia dos Rios Amazônicos' },
      { kind: 'geada_sul', biome: 'pampa', label: 'Geada Negra no Pampa' },
    ]
    const present = templates.filter(tpl => Object.values(state.tiles).some(t => t.biome === tpl.biome))
    if (present.length > 0) {
      const picked = present[Math.floor((state.turn - 10) / 14) % present.length]!
      const phen: NaturalPhenomenon = {
        id: `phen_${state.nextEntityId++}`,
        kind: picked.kind,
        targetBiome: picked.biome,
        announcedAtTurn: state.turn,
        startsAtTurn: state.turn + 3,
        endsAtTurn: state.turn + 8,
        active: false,
      }
      state.phenomena.push(phen)
      const msg = `Previsão climática: ${picked.label} começará em 3 turnos (turno ${phen.startsAtTurn}).`
      events.push({ type: 'PHENOMENON_ANNOUNCED', message: msg })
      state.log.push({ turn: state.turn, kind: 'phenomenon', text: msg })
    }
  }
}

function maybeSpawnRaiderCamp(state: GameState): void {
  if (state.maxEra < 2) return
  if (state.turn < 8 || state.turn % 10 !== 0) return
  if (Object.keys(state.raiderCamps).length >= 2) return

  const candidates = Object.values(state.tiles).filter(tile => {
    if (tile.biome === 'agua' || tile.relief === 'serra' || tile.ownerId !== null) return false
    if (getMilitaryUnitAt(state, tile) || getCityAt(state, tile)) return false
    if (getMapGiftAt(state, tile)) return false
    if (Object.values(state.freePeoples).some(fp => !fp.defeated && hexDistance(fp.coord, tile) <= 2)) return false
    if (Object.values(state.cities).some(c => hexDistance(c.coord, tile) <= 3)) return false
    return true
  })
  if (candidates.length === 0) return
  const picked = candidates[state.turn % candidates.length]!
  const coastal = hexNeighbors(picked).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua')
  const id = `raider_${state.nextEntityId++}`
  state.raiderCamps[id] = {
    id,
    coord: { q: picked.q, r: picked.r },
    hp: 40,
    maxHp: 40,
    kind: coastal ? 'pirata' : 'contrabandista',
    lastSpawnTurn: state.turn,
  }
}

export function collectMapGiftInternal(
  state: GameState,
  player: PlayerState,
  unit: UnitState,
  targetKey: HexKey,
  data: GameData,
  events: GameEvent[],
  forcedReward?: MapGiftRewardKind,
): MapGiftRewardKind | null {
  const gifts = state.mapGifts
  if (!gifts) return null
  const gift = Object.values(gifts).find(g => coordKey(g.coord) === targetKey)
  if (!gift) return null

  delete gifts[gift.id]

  const giftInfo = MAP_GIFT_INFO[gift.kind]
  const unitName = getUnitName(unit, data)
  const coord = { q: gift.coord.q, r: gift.coord.r }

  // Candidatos elegíveis de recompensa para nunca desperdiçar o achado
  const playerCities = Object.values(state.cities).filter(c => c.ownerId === player.id)
  const impulseCandidates = data.techList.filter(
    tech =>
      tech.era <= Math.min(state.maxEra, player.era + 1) &&
      !player.completedTechs.includes(tech.id) &&
      !player.techImpulses.includes(tech.id),
  )
  const unknownNearby = hexInRadius(coord, 4).filter(c => {
    const k = coordKey(c)
    return Boolean(state.tiles[k]) && (player.fog[k] ?? 0) === 0
  })
  const freeAdjCoord = hexNeighbors(coord).find(nb => {
    const t = state.tiles[coordKey(nb)]
    if (!t || t.biome === 'agua' || t.relief === 'serra') return false
    const cityHere = getCityAt(state, nb)
    if (cityHere && cityHere.ownerId !== player.id) return false
    if (getMilitaryUnitAt(state, nb)) return false
    if (Object.values(state.units).some(u => u.ownerId !== player.id && coordKey(u.coord) === coordKey(nb))) return false
    return true
  })
  const playerUnitCount = Object.values(state.units).filter(u => u.ownerId === player.id).length

  const rewardPool: MapGiftRewardKind[] = ['gold', 'gold', 'science', 'science', 'unit_boost']
  if (impulseCandidates.length > 0) rewardPool.push('tech_impulse', 'tech_impulse')
  if (playerCities.length > 0) rewardPool.push('food', 'food')
  if (unknownNearby.length >= 4) rewardPool.push('reveal_map', 'reveal_map')
  if (freeAdjCoord && playerUnitCount < 14) rewardPool.push('free_unit')

  let rewardKind: MapGiftRewardKind
  if (forcedReward) {
    rewardKind = forcedReward
  } else {
    const pick = nextInt(state.rngState, 0, rewardPool.length - 1)
    state.rngState = pick.nextState
    rewardKind = rewardPool[pick.value] ?? 'gold'
  }

  let msg = ''
  let floatingLabel = ''
  let accentColor = '#ffe07a'

  switch (rewardKind) {
    case 'science': {
      const sciGain = 18 + player.era * 8
      player.scienceStored += sciGain
      floatingLabel = `+${sciGain} Ciência!`
      accentColor = '#70c4ff'
      msg = `${unitName} encontrou ${giftInfo.name}: +${sciGain} Ciência para a pesquisa!`

      if (player.currentTechId) {
        const techCost = getTechCostForPlayer(state, player, player.currentTechId, data)
        if (player.scienceStored >= techCost) {
          player.scienceStored -= techCost
          const doneId = player.currentTechId
          if (!player.completedTechs.includes(doneId)) {
            player.completedTechs.push(doneId)
          }
          const techName = data.technologies[doneId]?.name ?? doneId
          events.push({ type: 'TECH_COMPLETED', message: `${player.name} pesquisou ${techName}!`, coord })
          state.log.push({ turn: state.turn, kind: 'tech', text: `${player.name} pesquisou ${techName}.`, playerId: player.id, coord })
          const inCurrentEra = data.techList.filter(t => t.era === player.era && player.completedTechs.includes(t.id)).length
          if (inCurrentEra >= 4 && player.era < state.maxEra) {
            player.era = (player.era + 1) as EraNumber
            player.jeitinhoCharges = Math.min(2, player.jeitinhoCharges + 1)
          }
          const nextAvail = getAvailableTechsForPlayer(state, player, data)
          player.currentTechId = nextAvail[0] ?? null
        }
      }
      break
    }

    case 'tech_impulse': {
      if (impulseCandidates.length > 0) {
        const pick = nextInt(state.rngState, 0, impulseCandidates.length - 1)
        state.rngState = pick.nextState
        const chosenTech = impulseCandidates[pick.value]!
        player.techImpulses.push(chosenTech.id)
        floatingLabel = 'Impulso -40%!'
        accentColor = '#7ee0ff'
        msg = `${unitName} encontrou ${giftInfo.name}: Impulso (-40% custo) em ${chosenTech.name}!`
      } else {
        const sciGain = 20 + player.era * 6
        player.scienceStored += sciGain
        floatingLabel = `+${sciGain} Ciência!`
        accentColor = '#70c4ff'
        msg = `${unitName} encontrou ${giftInfo.name}: +${sciGain} Ciência!`
      }
      break
    }

    case 'food': {
      const targetCity = [...playerCities].sort(
        (a, b) => hexDistance(a.coord, coord) - hexDistance(b.coord, coord),
      )[0]
      if (targetCity) {
        const foodGain = 18 + player.era * 6
        targetCity.foodStored += foodGain
        let grew = false
        if (targetCity.foodStored >= targetCity.foodNeeded) {
          targetCity.foodStored -= targetCity.foodNeeded
          targetCity.population += 1
          targetCity.foodNeeded = getGrowthCost(targetCity.population)
          grew = true
        }
        floatingLabel = grew ? '+1 População!' : `+${foodGain} Comida!`
        accentColor = '#7cf09a'
        msg = grew
          ? `${unitName} recolheu ${giftInfo.name}: ${targetCity.name} recebeu suprimentos e cresceu para população ${targetCity.population}!`
          : `${unitName} recolheu ${giftInfo.name}: +${foodGain} Comida enviados para ${targetCity.name}!`
      } else {
        const goldGain = 25 + player.era * 10
        player.gold += goldGain
        floatingLabel = `+${goldGain} Ouro!`
        accentColor = '#ffe07a'
        msg = `${unitName} encontrou ${giftInfo.name}: +${goldGain} Ouro para o tesouro!`
      }
      break
    }

    case 'reveal_map': {
      let revealed = 0
      for (const c of hexInRadius(coord, 4)) {
        const k = coordKey(c)
        if (!state.tiles[k]) continue
        if ((player.fog[k] ?? 0) === 0) {
          player.fog[k] = 1
          revealed += 1
        }
      }
      const goldBonus = 15
      player.gold += goldBonus
      floatingLabel = revealed > 0 ? `Mapa +${revealed} hexes!` : `+${goldBonus} Ouro!`
      accentColor = '#8ce8d8'
      msg =
        revealed > 0
          ? `${unitName} encontrou cartas em ${giftInfo.name}: ${revealed} hexágonos revelados no mapa (+${goldBonus} Ouro)!`
          : `${unitName} encontrou ${giftInfo.name}: +${goldBonus} Ouro!`
      break
    }

    case 'free_unit': {
      const scoutId =
        player.era >= 2 && data.units.batedor_montado
          ? 'batedor_montado'
          : data.units.batedor
            ? 'batedor'
            : data.units.guerreiro_borduna
              ? 'guerreiro_borduna'
              : null
      if (freeAdjCoord && scoutId) {
        const spawned = spawnUnitInternal(state, player.id, scoutId, freeAdjCoord, data)
        const spawnedName = getUnitName(spawned, data)
        recomputeFogForPlayer(state, player, data)
        floatingLabel = `+1 ${spawnedName}!`
        accentColor = '#93f2a8'
        msg = `${unitName} encontrou aliados em ${giftInfo.name}: um ${spawnedName} voluntário juntou-se à sua expedição!`
      } else {
        const goldGain = 30 + player.era * 10
        player.gold += goldGain
        floatingLabel = `+${goldGain} Ouro!`
        accentColor = '#ffe07a'
        msg = `${unitName} encontrou ${giftInfo.name}: +${goldGain} Ouro para o tesouro!`
      }
      break
    }

    case 'unit_boost': {
      const isCombat = unit.isHero || (data.units[unit.defId]?.strength ?? 0) > 0
      unit.movement = Math.round((unit.movement + 1) * 100) / 100
      if (isCombat) {
        const healed = Math.min(35, Math.max(0, unit.maxHp - unit.hp))
        unit.hp = Math.min(unit.maxHp, unit.hp + 35)
        grantUnitXp(unit, 20)
        floatingLabel = healed > 0 ? `+${healed} HP · +20 XP!` : '+20 XP · +1 Mov!'
        accentColor = '#a6f082'
        msg = `${unitName} encontrou provisões em ${giftInfo.name}: +20 XP${healed > 0 ? `, +${healed} vida` : ''} e +1 movimento neste turno!`
      } else {
        const goldBonus = 20
        player.gold += goldBonus
        floatingLabel = `+1 Mov · +${goldBonus} Ouro!`
        accentColor = '#ffe07a'
        msg = `${unitName} recolheu provisões em ${giftInfo.name}: +1 movimento neste turno e +${goldBonus} Ouro!`
      }
      break
    }

    case 'gold':
    default: {
      const goldGain = 25 + player.era * 10
      player.gold += goldGain
      floatingLabel = `+${goldGain} Ouro!`
      accentColor = '#ffe07a'
      msg = `${unitName} encontrou ${giftInfo.name}: +${goldGain} Ouro para o tesouro!`
      break
    }
  }

  events.push({
    type: 'GIFT_COLLECTED',
    message: msg,
    coord,
    payload: {
      playerId: player.id,
      giftId: gift.id,
      giftKind: gift.kind,
      giftName: giftInfo.name,
      rewardKind,
      floatingLabel,
      accentColor,
    },
  })
  state.log.push({
    turn: state.turn,
    kind: 'event',
    text: msg,
    playerId: player.id,
    coord,
  })
  return rewardKind
}

/** Domínio de rotas para a Hegemonia: pelo menos 3 rotas ativas próprias e metade das rotas do mapa (D-reforma). */
export const HEGEMONY_MIN_ROUTES = 3
/** Renda de ouro mínima do líder para a Hegemonia contar (era 15 antes da Reforma 4X; a renda média subiu, D20). */
export const HEGEMONY_MIN_GOLD_INCOME = 30

/** Turnos seguidos de domínio econômico para vencer por Hegemonia (5 na Partida Padrão, 8 nas longas). */
export function getRequiredHegemonyTurns(state: GameState): number {
  return state.maxTurns >= 120 ? 8 : 5
}
/** Turnos seguidos como guardião da floresta (com a meta de ouro) para a Vitória Guardião. */
export const GUARDIAN_REQUIRED_TURNS = 3

/** Aviso público de vitória iminente: todo mundo fica sabendo a tempo de reagir. */
function warnImminentVictory(state: GameState, player: PlayerState, text: string, events: GameEvent[]): void {
  events.push({ type: 'VICTORY_WARNING', message: text, narratorText: text, payload: { playerId: player.id } })
  state.log.push({ turn: state.turn, kind: 'event', text, playerId: player.id })
}

function updateEconomicHegemonyProgress(state: GameState, data: GameData, events: GameEvent[]): void {
  if (!state.victoryTypes.includes('economica')) return
  const required = getRequiredHegemonyTurns(state)
  const alive = state.players.filter(p => p.alive)
  const monopolies = computeMonopolies(state, data)
  const totalActiveRoutes = state.tradeRoutes.filter(r => !r.blocked).length
  const maxNetGold = Math.max(1, ...alive.map(p => p.lastYields.gold))

  for (const p of alive) {
    const myMonos = monopolies[p.id]?.length ?? 0
    const myRoutes = state.tradeRoutes.filter(r => r.ownerId === p.id && !r.blocked).length
    const routeDominance = myRoutes >= HEGEMONY_MIN_ROUTES && myRoutes / totalActiveRoutes >= 0.5
    const goldLeader = p.lastYields.gold >= maxNetGold && p.lastYields.gold >= HEGEMONY_MIN_GOLD_INCOME
    const qualifies = (myMonos >= 2 || routeDominance) && goldLeader
    if (qualifies) {
      p.hegemonyTurns += 1
      const left = required - p.hegemonyTurns
      // Avisa no 2º turno de domínio e de novo no penúltimo
      if (left > 0 && (p.hegemonyTurns === 2 || left === 1)) {
        warnImminentVictory(
          state,
          p,
          `Hegemonia à vista: ${p.name} domina o comércio (${p.hegemonyTurns}/${required}) e vence em ${left} turno${left > 1 ? 's' : ''}. Bloqueie as rotas ou supere a renda de ouro para impedir.`,
          events,
        )
      }
    } else if (p.hegemonyTurns > 0) {
      p.hegemonyTurns -= 1
    }
  }
}

function checkVictoryConditions(state: GameState, data: GameData, events: GameEvent[]): void {
  if (state.phase === 'ended') return

  // Objetivos de campanha / cenário (vitória imediata ao concluir objetivos principais)
  const scenario = data.scenarios[state.scenarioId]
  if (scenario?.objectives && scenario.objectives.length > 0) {
    const evals = evaluateScenarioObjectives(state, scenario, data)
    const primaries = evals.filter(e => e.primary)
    if (
      state.victoryTypes.includes('cenario') &&
      primaries.length > 0 &&
      primaries.every(e => e.completed) &&
      state.players[0]?.alive
    ) {
      finishGame(state, state.players[0]!.id, 'cenario', data, events)
      return
    }
  }

  const alivePlayers = state.players.filter(p => p.alive)
  // Dominação: só um jogador vivo ou um jogador controla todas as capitais originais
  if (state.victoryTypes.includes('dominacao')) {
    if (alivePlayers.length === 1) {
      finishGame(state, alivePlayers[0]!.id, 'dominacao', data, events)
      return
    }
    const allCapitals = Object.values(state.cities).filter(c => c.isCapital)
    for (const p of alivePlayers) {
      if (allCapitals.length >= 2 && allCapitals.every(c => c.ownerId === p.id)) {
        finishGame(state, p.id, 'dominacao', data, events)
        return
      }
    }
  }

  // Hegemonia Econômica (5 turnos consecutivos no modo padrão, 8 no épico)
  if (state.victoryTypes.includes('economica')) {
    const requiredHegemonyTurns = getRequiredHegemonyTurns(state)
    const hegemon = alivePlayers.find(p => p.hegemonyTurns >= requiredHegemonyTurns)
    if (hegemon) {
      finishGame(state, hegemon.id, 'economica', data, events)
      return
    }
  }

  // Vitória Guardião — Floresta em Pé (3 turnos consecutivos como líder de floresta preservada + meta de ouro)
  if (state.victoryTypes.includes('guardiao')) {
    const guardian = alivePlayers.find(p => p.guardianTurns >= GUARDIAN_REQUIRED_TURNS)
    if (guardian) {
      finishGame(state, guardian.id, 'guardiao', data, events)
      return
    }
  }

  // Pontuação ao atingir o limite de turnos
  if (state.victoryTypes.includes('pontuacao') && state.turn > state.maxTurns) {
    const sorted = [...alivePlayers].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    const winner = sorted[0] ?? state.players[0]!
    finishGame(state, winner.id, 'pontuacao', data, events)
  }
}

function finishGame(
  state: GameState,
  winnerId: string,
  victoryType: GameState['victoryType'],
  _data: GameData,
  events: GameEvent[],
): void {
  state.phase = 'ended'
  state.winnerId = winnerId
  state.victoryType = victoryType
  const winner = state.players.find(p => p.id === winnerId)
  const msg = `${winner?.name ?? winnerId} venceu por ${victoryType}!`
  events.push({ type: 'GAME_ENDED', message: msg, payload: { winnerId, victoryType } })
  state.log.push({ turn: state.turn, kind: 'victory', text: msg, playerId: winnerId })
  recordReplaySnapshot(state, msg)
}

function addJeitinhoFeatProgress(player: PlayerState, delta: number): void {
  player.jeitinhoFeatProgress += delta
  while (player.jeitinhoFeatProgress >= 3) {
    player.jeitinhoFeatProgress -= 3
    player.jeitinhoCharges = Math.min(2, player.jeitinhoCharges + 1)
  }
}

function updateGuardianVictoryProgress(state: GameState, events: GameEvent[]): void {
  if (!state.victoryTypes.includes('guardiao')) return
  for (const p of state.players) {
    if (!p.alive) continue
    const metrics = computeGuardianMetrics(state, p.id)
    if (metrics.qualifies) {
      p.guardianTurns += 1
      const left = GUARDIAN_REQUIRED_TURNS - p.guardianTurns
      if (left > 0) {
        warnImminentVictory(
          state,
          p,
          `Guardião à vista: ${p.name} lidera a floresta em pé com a meta de ouro (${p.guardianTurns}/${GUARDIAN_REQUIRED_TURNS}) e vence em ${left} turno${left > 1 ? 's' : ''}. Tome o ouro ou a mata para impedir.`,
          events,
        )
      }
    } else if (p.guardianTurns > 0) {
      p.guardianTurns -= 1
    }
  }
}
