import type { AxialCoord, HexKey } from './hex'

export type ReliefType = 'agua' | 'plano' | 'colina' | 'serra'
export type RiverBasin = 'negro' | 'solimoes' | 'sao_francisco' | 'parana' | 'paraguai' | 'costa'
export type RoadLevel = 0 | 1 | 2 | 3 // 0 nenhum, 1 trilha, 2 estrada real, 3 ferrovia
export type FogLevel = 0 | 1 | 2 // 0 desconhecido, 1 explorado, 2 visível
export type EraNumber = 1 | 2 | 3 | 4 | 5 | 6
export type UnitClass = 'infantaria' | 'distancia' | 'cavalaria' | 'cerco' | 'naval' | 'apoio' | 'heroi'
export type HeroClass = 'general' | 'governador' | 'desbravador'
export type TechBranch = 'economia' | 'militar' | 'infraestrutura'
export type DifficultyLevel = 'facil' | 'normal' | 'dificil'
export type GameMode = 'padrao' | 'epico' | 'campanha' | 'e_se' | 'desafio_dia' | 'link_async'
export type VictoryType = 'dominacao' | 'economica' | 'pontuacao' | 'guardiao' | 'cenario'
export type DiplomacyStatus = 'paz' | 'guerra' | 'fronteiras_abertas' | 'acordo_comercial' | 'alianca'
export type FreePeopleType = 'aldeia' | 'quilombo' | 'missao'
export type MapGiftKind = 'bau_bandeirante' | 'oferenda_mata' | 'marco_navegador' | 'fardo_tropeiro'
export type MapGiftRewardKind =
  | 'gold'
  | 'science'
  | 'tech_impulse'
  | 'food'
  | 'reveal_map'
  | 'free_unit'
  | 'unit_boost'
export type ImprovementType =
  | 'roca'
  | 'fazenda'
  | 'curral'
  | 'engenho'
  | 'mina'
  | 'garimpo'
  | 'seringal'
  | 'serraria'
  | 'salina'
  | 'poco_petroleo'
  | 'forte_isolado'

export type DistrictType = 'centro' | 'engenho' | 'porto' | 'quartel' | 'oficina' | 'liceu'
export type RegionId = 'norte' | 'nordeste' | 'centro_oeste' | 'sudeste' | 'sul'
/** Foco da cidade: multiplica por 2,5 o peso do rendimento escolhido na escolha dos hexágonos trabalhados. */
export type CityFocus = 'equilibrado' | 'comida' | 'producao' | 'ouro' | 'ciencia'
/** Propostas que dependem do aceite do outro lado (guerra é unilateral). */
export type DiplomacyProposalAction = 'paz' | 'fronteiras' | 'comercio' | 'alianca'
/**
 * Dono das unidades neutras hostis (saqueadores e Invasão Estrangeira).
 * Não existe em `state.players`: não tem turno, névoa, cidades nem diplomacia. Age na virada do turno.
 */
export const NEUTRAL_OWNER_ID = 'neutros'

export interface Yields {
  food: number
  production: number
  gold: number
  science: number
}

// ============================================================
// Definições de Dados (JSON carregados e validados por schema)
// ============================================================

export interface BiomeDef {
  readonly id: string
  readonly name: string
  readonly enabled: boolean
  readonly expansion?: boolean
  readonly parentBiome?: string
  readonly baseYields: Yields
  readonly moveCost: number
  readonly defenseBonus: number
  readonly blocksVision: boolean
  readonly healPenaltyOutsideCity: number
  readonly cavalryBonus: number
  readonly seasonalMode?: 'caatinga' | 'pantanal'
  readonly floodedMoveCost?: number
  readonly typicalResources: readonly string[]
  readonly palette: {
    readonly primary: string
    readonly secondary: string
    readonly accent: string
    readonly seasonalAlt?: string
  }
  readonly architectureStyle: string
  readonly description: string
}

export interface ResourceDef {
  readonly id: string
  readonly name: string
  readonly category: 'basico' | 'luxo' | 'estrategico'
  readonly biomes: readonly string[]
  readonly relief?: readonly ReliefType[]
  readonly bonusYields: Yields
  readonly improvementRequired?: ImprovementType
  readonly cycleEra?: EraNumber
  readonly description: string
}

export interface UnitDef {
  readonly id: string
  readonly name: string
  readonly unitClass: UnitClass
  readonly era: EraNumber
  readonly cost: number
  readonly upkeep: number
  readonly maxHp: number
  readonly strength: number
  readonly rangedStrength: number
  readonly range: number
  readonly movement: number
  readonly vision: number
  readonly forestMovement?: boolean
  readonly ignoresRiverPenalty?: boolean
  readonly siegeBonus?: number
  readonly naval?: boolean
  readonly navalRole?: 'fluvial' | 'escolta' | 'capital' | 'submarino' | 'porta_avioes'
  readonly coastalBombardBonus?: number
  readonly canEmbarkFree?: boolean
  readonly canFoundCity?: boolean
  readonly buildCharges?: number
  readonly tradeType?: 'terra' | 'agua'
  readonly requiredTech?: string
  readonly requiredResource?: string
  readonly uniqueToTribe?: string
  readonly replacesUnit?: string
  readonly upgradesTo?: string
  readonly assetId: string
  readonly description: string
}

export interface HeroDef {
  readonly id: string
  readonly name: string
  readonly tribeId: string
  readonly heroClass: HeroClass
  readonly leaderTitle?: string
  readonly portraitUrl?: string
  readonly economyTrait?: {
    readonly name: string
    readonly kind:
      | 'capital_gold'
      | 'city_production'
      | 'city_food'
      | 'city_science'
      | 'city_gold'
      | 'trade_gold_pct'
      | 'tech_discount_pct'
      | 'building_discount_pct'
      | 'forest_gold'
      | 'river_food_gold'
      | 'coastal_gold'
      | 'stability_bonus'
    readonly value: number
    readonly description: string
  }
  readonly strategyTrait?: {
    readonly name: string
    readonly kind:
      | 'forest_combat_pct'
      | 'home_defense_pct'
      | 'attack_bonus_pct'
      | 'cavalry_attack_pct'
      | 'ranged_attack_pct'
      | 'naval_combat_pct'
      | 'city_defense_flat'
      | 'siege_city_pct'
      | 'extra_vision'
      | 'fortify_heal_bonus'
      | 'xp_gain_pct'
    readonly value: number
    readonly description: string
  }
  readonly bio: string
  readonly abilityId: string
  readonly abilityName: string
  readonly abilityDescription: string
  readonly abilityCooldown: number
  readonly movement: number
  readonly vision: number
  readonly strength: number
  readonly assetId: string
}

export interface TribeBonusSpec {
  readonly kind: string
  readonly value: number
  readonly target?: string
  readonly secondaryValue?: number
  readonly description: string
}

export interface TribeDef {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly region: RegionId
  readonly capitalName: string
  readonly cityNames: readonly string[]
  readonly primaryColor: string
  readonly secondaryColor: string
  readonly emblem: string
  readonly primaryBiome: string
  readonly mvp: boolean
  readonly heroId: string
  readonly uniqueUnitId: string
  readonly uniqueBuildingId: string
  readonly festivalId: string
  readonly bonus: TribeBonusSpec
  readonly rivalTribeIds: readonly string[]
  readonly voiceLines: readonly string[]
  readonly historicalCapitalNorm: { readonly x: number; readonly y: number }
}

export interface TechDef {
  readonly id: string
  readonly name: string
  readonly era: EraNumber
  readonly branch: TechBranch
  readonly cost: number
  readonly prerequisites: readonly string[]
  readonly impulseId: string
  readonly impulseDescription: string
  readonly affinityBiomes: readonly string[]
  readonly unlocks: readonly string[]
  readonly effectDescription: string
}

export interface BuildingDef {
  readonly id: string
  readonly name: string
  readonly district: DistrictType
  readonly era: EraNumber
  readonly cost: number
  readonly upkeep: number
  readonly yields: Yields
  readonly defenseBonus?: number
  readonly stabilityBonus?: number
  readonly fortificationLevel?: 1 | 2 | 3 | 4
  readonly requiredTech?: string
  readonly uniqueToTribe?: string
  readonly assetId: string
  readonly description: string
}

export interface DistrictDef {
  readonly id: DistrictType
  readonly name: string
  readonly cost: number
  readonly requiredTech?: string
  readonly baseYields: Yields
  readonly adjacencyRules: ReadonlyArray<{
    readonly type: 'river' | 'coast' | 'biome' | 'relief' | 'resource_category' | 'district' | 'improvement'
    readonly target?: string
    readonly yieldType: keyof Yields
    readonly bonus: number
  }>
  readonly assetId: string
  readonly description: string
}

export interface WonderDef {
  readonly id: string
  readonly name: string
  readonly era: EraNumber
  readonly cost: number
  readonly requiredTech?: string
  readonly requiredBiome?: string
  readonly requiredResource?: string
  readonly requiresRiver?: boolean
  readonly requiresCoast?: boolean
  readonly yields: Yields
  readonly victoryPoints: number
  readonly globalEffect: string
  readonly assetId: string
  readonly description: string
}

export interface EnchantedDef {
  readonly id: string
  readonly name: string
  readonly biomes: readonly string[]
  readonly requiresRiver?: boolean
  readonly isBoss?: boolean
  readonly isGlobalEvent?: boolean
  readonly maxHp: number
  readonly strength: number
  readonly assetId: string
  readonly mechanicDescription: string
  readonly folkloreNote: string
}

export interface FestivalDef {
  readonly id: string
  readonly name: string
  readonly duration: number
  readonly stabilityBonus: number
  readonly goldBonus: number
  readonly attractPopChance: number
  readonly musicTheme: string
  readonly description: string
}

export interface RecipeDef {
  readonly id: string
  readonly name: string
  readonly ingredients: readonly [string, string]
  readonly duration: number
  readonly effectType: 'heal_forest' | 'cavalry_strength' | 'city_growth' | 'port_gold' | 'production' | 'science' | 'defense' | 'movement' | 'stability' | 'trade_gold'
  readonly effectValue: number
  readonly region: RegionId
  readonly description: string
}

export interface ScenarioObjective {
  readonly id: string
  readonly description: string
  readonly primary: boolean
  readonly kind:
    | 'found_cities'
    | 'ally_free_people'
    | 'pact_enchanted'
    | 'capture_city'
    | 'defeat_tribe'
    | 'survive_turns'
    | 'accumulate_gold'
    | 'build_improvement'
    | 'build_building'
    | 'build_district'
    | 'build_wonder'
    | 'connect_trade'
    | 'research_tech'
    | 'preserve_forest'
    | 'win_battles'
  readonly targetCount: number
  readonly targetId?: string
}

export interface ScenarioDatedEvent {
  readonly turn: number
  readonly id: string
  readonly title: string
  readonly description: string
  readonly effect: 'gold_delta' | 'stability_delta' | 'spawn_raiders' | 'unlock_tech' | 'cycle_shift' | 'diplomacy_war' | 'diplomacy_peace' | 'message_only'
  readonly value?: number
  readonly targetId?: string
}

export interface ScenarioDef {
  readonly id: string
  readonly name: string
  readonly kind: GameMode
  readonly chapterNumber?: number
  readonly period?: string
  readonly description: string
  readonly openingCordel?: readonly string[]
  readonly historicalSheet?: {
    readonly date: string
    readonly figures: readonly string[]
    readonly whatHappened: string
  }
  readonly whatIfVariantId?: string
  readonly mapType:
    | 'pequeno_m0'
    | 'duelo_m1'
    | 'aleatorio'
    | 'brasil_historico'
    | 'campanha'
    | 'continente'
    | 'ilhas'
    | 'dois_continentes'
    | 'bacia_amazonica'
    | 'sertao_cerrado'
    | 'peninsulas_sul'
  readonly mapWidth: number
  readonly mapHeight: number
  readonly allowedBiomes?: readonly string[]
  readonly maxTurns: number
  readonly maxEra: EraNumber
  readonly startingEra?: EraNumber
  readonly startingGold?: number
  readonly startingTechs?: readonly string[]
  readonly startingExtraUnits?: readonly string[]
  readonly startingHero?: boolean
  readonly startingFortLevel?: 0 | 1 | 2 | 3 | 4
  readonly startAtWar?: boolean
  readonly capitalNameOverride?: string
  readonly systemTaught?: string
  readonly playerTribeId?: string
  readonly playerChoices?: readonly string[]
  readonly aiTribeIds?: readonly string[]
  readonly aiCount: number
  readonly seed?: string
  readonly tutorialSteps?: readonly string[]
  readonly objectives?: readonly ScenarioObjective[]
  readonly datedEvents?: readonly ScenarioDatedEvent[]
  readonly victoryTypes: readonly VictoryType[]
}

export interface GameData {
  readonly biomes: Readonly<Record<string, BiomeDef>>
  readonly biomeList: readonly BiomeDef[]
  readonly resources: Readonly<Record<string, ResourceDef>>
  readonly resourceList: readonly ResourceDef[]
  readonly units: Readonly<Record<string, UnitDef>>
  readonly unitList: readonly UnitDef[]
  readonly heroes: Readonly<Record<string, HeroDef>>
  readonly heroList: readonly HeroDef[]
  readonly tribes: Readonly<Record<string, TribeDef>>
  readonly tribeList: readonly TribeDef[]
  readonly technologies: Readonly<Record<string, TechDef>>
  readonly techList: readonly TechDef[]
  readonly buildings: Readonly<Record<string, BuildingDef>>
  readonly buildingList: readonly BuildingDef[]
  readonly districts: Readonly<Record<DistrictType, DistrictDef>>
  readonly districtList: readonly DistrictDef[]
  readonly wonders: Readonly<Record<string, WonderDef>>
  readonly wonderList: readonly WonderDef[]
  readonly enchanted: Readonly<Record<string, EnchantedDef>>
  readonly enchantedList: readonly EnchantedDef[]
  readonly festivals: Readonly<Record<string, FestivalDef>>
  readonly festivalList: readonly FestivalDef[]
  readonly recipes: Readonly<Record<string, RecipeDef>>
  readonly recipeList: readonly RecipeDef[]
  readonly scenarios: Readonly<Record<string, ScenarioDef>>
  readonly scenarioList: readonly ScenarioDef[]
  readonly strings: Readonly<Record<string, string>>
}

// ============================================================
// Estado Serializável da Partida (JSON puro)
// ============================================================

export interface HexTile {
  readonly q: number
  readonly r: number
  biome: string
  relief: ReliefType
  elevation: number
  /** Arestas 0..5 com rio */
  riverEdges: number[]
  /** Rio navegável corta este hexágono */
  navigableRiver: boolean
  riverBasin?: RiverBasin
  resource?: string
  improvement?: ImprovementType
  road: RoadLevel
  ownerId: string | null
  cityId: string | null
  district?: DistrictType
  wonderId?: string
  fortLevel: number
  /** Floresta nativa preservada (relevante para Vitória Guardião e Curupira) */
  nativeForest: boolean
  deforested: boolean
  /** Estado sazonal ativo (ex: alagado no Pantanal, seca/chuva na Caatinga) */
  seasonalState: 'normal' | 'alagado' | 'seca' | 'chuva' | 'geada'
}

export interface UnitState {
  readonly id: string
  defId: string
  ownerId: string
  coord: AxialCoord
  hp: number
  maxHp: number
  movement: number
  maxMovement: number
  hasAttacked: boolean
  fortified: boolean
  embarked: boolean
  xp: number
  level: number
  promotions: string[]
  buildCharges: number
  /** Para heróis */
  isHero?: boolean
  heroId?: string
  abilityCooldownRemaining?: number
  respawnTurns?: number
  /** Efeitos temporários (Curupira desorientação, Iara imobilização, etc.) */
  confusedTurns?: number
  immobilizedTurns?: number
  extraAttackAvailable?: boolean
  ignoreCityPenaltyTurns?: number
  moveAfterAttack?: boolean
  ignoreClosedBorders?: boolean
  /** Unidade neutra gerada por um acampamento de saqueadores (id do acampamento). */
  campId?: string
  /** Unidade neutra da Invasão Estrangeira: mira a cidade alvo e a saqueia. */
  invader?: boolean
  /** Cidade alvo da Invasão Estrangeira. */
  invasionTargetCityId?: string
}

export interface ProductionItem {
  readonly kind: 'unit' | 'building' | 'district' | 'wonder'
  readonly id: string
  readonly targetCoord?: AxialCoord
  progress: number
  totalCost: number
}

export interface CityState {
  readonly id: string
  name: string
  ownerId: string
  originalOwnerId: string
  coord: AxialCoord
  isCapital: boolean
  isVassal: boolean
  population: number
  foodStored: number
  foodNeeded: number
  hp: number
  maxHp: number
  wallHp: number
  maxWallHp: number
  fortificationLevel: 0 | 1 | 2 | 3 | 4
  hasBombardedThisTurn: boolean
  stability: number
  buildings: string[]
  districts: Array<{ type: DistrictType; coord: AxialCoord }>
  wonders: string[]
  territory: HexKey[]
  workedTiles: HexKey[]
  currentProduction: ProductionItem | null
  festivalTurnsRemaining: number
  festivalUsedInEra: number
  borderProgress: number
  architectureStyle: string
  /** Foco da cidade (padrão: equilibrado). */
  focus?: CityFocus
  /** Turnos seguidos com saldo de comida negativo e estoque zerado (3 = perde 1 habitante). */
  starvingTurns?: number
  /** Cidade em revolta: produção 0 até a estabilidade voltar a -2 ou mais. */
  inRevolt?: boolean
}

export interface TradeRouteState {
  readonly id: string
  ownerId: string
  fromCityId: string
  toCityId: string
  toOwnerId: string
  unitType: 'terra' | 'agua'
  goldPerTurn: number
  foodPerTurn: number
  productionPerTurn: number
  blocked: boolean
  turnsRemaining: number
  path: HexKey[]
}

export interface FreePeopleState {
  readonly id: string
  name: string
  type: FreePeopleType
  coord: AxialCoord
  hp: number
  maxHp: number
  relations: Record<string, number> // -100..100
  allyId: string | null
  defeated: boolean
}

export interface EnchantedState {
  readonly id: string
  readonly defId: string
  coord: AxialCoord
  hp: number
  maxHp: number
  active: boolean
  pactOwnerId: string | null
  capturedBy: string | null
  tributePaidBy: string[]
  usedEraEffect: number
  turnsRemaining?: number
}

export interface RaiderCampState {
  readonly id: string
  coord: AxialCoord
  hp: number
  maxHp: number
  kind: 'pirata' | 'contrabandista'
  /** Turno em que o acampamento surgiu ou gerou a última unidade (saqueadores vivos). */
  lastSpawnTurn?: number
}

export interface MapGiftState {
  readonly id: string
  readonly kind: MapGiftKind
  readonly coord: AxialCoord
}

export interface ActiveDish {
  readonly recipeId: string
  turnsRemaining: number
}

export interface PlayerState {
  readonly id: string
  readonly tribeId: string
  readonly name: string
  readonly isHuman: boolean
  readonly difficulty: DifficultyLevel
  alive: boolean
  gold: number
  scienceStored: number
  currentTechId: string | null
  completedTechs: string[]
  techImpulses: string[]
  era: EraNumber
  score: number
  feats: {
    battlesWon: number
    citiesFounded: number
    citiesCaptured: number
    wondersBuilt: number
    monopoliesHeld: number
    pactsMade: number
  }
  jeitinhoCharges: number
  jeitinhoUsedEra: number
  jeitinhoFeatProgress: number
  discoveredRecipes: string[]
  activeDishes: ActiveDish[]
  hegemonyTurns: number
  guardianTurns: number
  heroRespawnTurn: number | null
  heroSpawned: boolean
  /** Névoa de guerra por HexKey */
  fog: Record<HexKey, FogLevel>
  /** Relações diplomáticas com outros players */
  diplomacy: Record<string, DiplomacyEntry>
  lastYields: Yields
  /** Ira da Mata: sobe 1 a cada desmatamento; a cada 3 pontos um Encantado age contra o jogador. */
  forestWrath?: number
}

export interface DiplomacyEntry {
  status: DiplomacyStatus
  warTurns: number
  peaceCooldown: number
  /** Turnos acumulados de acordo comercial com este jogador (a cada 10, +10 de relação). */
  dealTurns?: number
  /** Verdadeiro se este jogador foi quem declarou a guerra em curso. */
  aggressor?: boolean
  /** Turno da última proposta recusada por este jogador (a IA espera antes de insistir). */
  lastRefusalTurn?: number
}

export interface DiplomacyProposal {
  readonly id: string
  readonly fromId: string
  readonly toId: string
  readonly action: DiplomacyProposalAction
  readonly turn: number
  readonly expiresTurn: number
}

export interface CoalitionState {
  leaderId: string
  formedTurn: number
  memberIds: string[]
}

export interface InvasionState {
  warnTurn: number
  landTurn: number
  warned: boolean
  landed: boolean
  targetPlayerId: string | null
  targetCityId: string | null
}

export interface NaturalPhenomenon {
  readonly id: string
  readonly kind: 'seca_caatinga' | 'cheia_pantanal' | 'cheia_amazonia' | 'geada_sul'
  readonly targetBiome: string
  startsAtTurn: number
  endsAtTurn: number
  announcedAtTurn: number
  active: boolean
}

export interface EconomicCycleState {
  activeEra: EraNumber
  activeResources: string[]
  nextEra: EraNumber | null
  nextResources: string[]
  nextShiftTurn: number
  announced: boolean
  /** Ressaca: recursos do ciclo que acabou de virar; rendem menos ouro e derrubam a estabilidade de quem dependia deles */
  hangoverResources?: string[]
  /** Primeiro turno já sem ressaca */
  hangoverUntilTurn?: number
}

export interface ReplaySnapshot {
  readonly turn: number
  readonly owners: Record<HexKey, string>
  readonly scores: Record<string, number>
  readonly highlight?: string
}

export interface MatchLogEntry {
  readonly turn: number
  readonly kind: 'battle' | 'city' | 'tech' | 'cycle' | 'phenomenon' | 'enchanted' | 'festival' | 'diplomacy' | 'event' | 'victory'
  /** Marcador dos avisos de tensão para a Gazeta (a `kind` continua sendo uma das antigas). */
  readonly tag?: 'coalizao' | 'invasao_aviso' | 'invasao' | 'saqueadores' | 'ira_mata' | 'revolta' | 'fome' | 'proposta'
  readonly text: string
  readonly narratorText?: string
  readonly playerId?: string
  readonly coord?: AxialCoord
}

export interface GameState {
  readonly version: number
  readonly seed: string
  rngState: number
  readonly scenarioId: string
  readonly mode: GameMode
  readonly maxTurns: number
  readonly maxEra: EraNumber
  readonly victoryTypes: readonly VictoryType[]
  turn: number
  activePlayerIndex: number
  phase: 'playing' | 'ended'
  winnerId: string | null
  victoryType: VictoryType | null
  mapWidth: number
  mapHeight: number
  tiles: Record<HexKey, HexTile>
  players: PlayerState[]
  cities: Record<string, CityState>
  units: Record<string, UnitState>
  tradeRoutes: TradeRouteState[]
  freePeoples: Record<string, FreePeopleState>
  enchanted: Record<string, EnchantedState>
  raiderCamps: Record<string, RaiderCampState>
  mapGifts: Record<string, MapGiftState>
  economicCycle: EconomicCycleState
  phenomena: NaturalPhenomenon[]
  cucaActiveTurns: number
  completedObjectives: Record<string, boolean>
  triggeredEvents: string[]
  log: MatchLogEntry[]
  replay: ReplaySnapshot[]
  commandHistory: Command[]
  nextEntityId: number
  /** Snapshot anterior do mesmo turno para o Jeitinho "Desfazer" */
  undoSnapshotJson?: string
  /** Parcela acumulada da relação por par de jogadores (chave `pA|pB`, ids em ordem). Ausente = 0. */
  relations?: Record<string, number>
  /** Coalizão ativa contra o líder isolado. */
  coalition?: CoalitionState | null
  /** Invasão Estrangeira agendada para 55% dos turnos. */
  invasion?: InvasionState
  /** Propostas de IA aguardando resposta do jogador humano. */
  pendingProposals?: DiplomacyProposal[]
}

// ============================================================
// Comandos Determinísticos & Eventos
// ============================================================

export type Command =
  | { readonly type: 'MOVE_UNIT'; readonly playerId: string; readonly unitId: string; readonly to: AxialCoord }
  | { readonly type: 'ATTACK_UNIT'; readonly playerId: string; readonly attackerId: string; readonly defenderId: string }
  | { readonly type: 'ATTACK_CITY'; readonly playerId: string; readonly attackerId: string; readonly cityId: string }
  | { readonly type: 'CITY_BOMBARD'; readonly playerId: string; readonly cityId: string; readonly targetUnitId: string }
  | { readonly type: 'FOUND_CITY'; readonly playerId: string; readonly unitId: string; readonly name?: string }
  | { readonly type: 'FORTIFY_UNIT'; readonly playerId: string; readonly unitId: string }
  | { readonly type: 'BUILD_IMPROVEMENT'; readonly playerId: string; readonly unitId: string; readonly improvement: ImprovementType }
  | { readonly type: 'DEFOREST'; readonly playerId: string; readonly unitId: string }
  | { readonly type: 'BUILD_ROAD'; readonly playerId: string; readonly unitId: string }
  | { readonly type: 'PROMOTE_UNIT'; readonly playerId: string; readonly unitId: string; readonly promotionId: string }
  | { readonly type: 'UPGRADE_UNIT'; readonly playerId: string; readonly unitId: string }
  | { readonly type: 'SET_PRODUCTION'; readonly playerId: string; readonly cityId: string; readonly kind: ProductionItem['kind']; readonly itemId: string; readonly targetCoord?: AxialCoord }
  | { readonly type: 'BUY_PRODUCTION'; readonly playerId: string; readonly cityId: string }
  | { readonly type: 'BUY_TILE'; readonly playerId: string; readonly cityId: string; readonly coord: AxialCoord }
  | { readonly type: 'ANNEX_OR_VASSAL'; readonly playerId: string; readonly cityId: string; readonly mode: 'anexar' | 'vassala' }
  | { readonly type: 'START_FESTIVAL'; readonly playerId: string; readonly cityId: string }
  | { readonly type: 'SELECT_TECH'; readonly playerId: string; readonly techId: string }
  | { readonly type: 'USE_HERO_ABILITY'; readonly playerId: string; readonly heroUnitId: string; readonly targetCoord?: AxialCoord }
  | { readonly type: 'START_TRADE_ROUTE'; readonly playerId: string; readonly unitId: string; readonly fromCityId: string; readonly toCityId: string }
  | { readonly type: 'DIPLOMACY_ACTION'; readonly playerId: string; readonly targetPlayerId: string; readonly action: 'guerra' | 'paz' | 'fronteiras' | 'comercio' | 'alianca' }
  | { readonly type: 'INTERACT_FREE_PEOPLE'; readonly playerId: string; readonly freePeopleId: string; readonly action: 'comerciar' | 'aliar' | 'atacar'; readonly unitId?: string }
  | { readonly type: 'INTERACT_ENCHANTED'; readonly playerId: string; readonly enchantedId: string; readonly action: 'pacto' | 'tributo' | 'capturar' | 'atacar'; readonly unitId?: string }
  | { readonly type: 'COOK_RECIPE'; readonly playerId: string; readonly ingredients: readonly [string, string] }
  | { readonly type: 'USE_JEITINHO'; readonly playerId: string; readonly kind: 'mover_apos_ataque' | 'concluir_producao' | 'atravessar_fronteira' | 'desfazer'; readonly targetId?: string }
  | { readonly type: 'SET_CITY_FOCUS'; readonly playerId: string; readonly cityId: string; readonly focus: CityFocus }
  | { readonly type: 'RESPOND_PROPOSAL'; readonly playerId: string; readonly proposalId: string; readonly accept: boolean }
  | { readonly type: 'END_TURN'; readonly playerId: string }

export interface GameEvent {
  readonly type:
    | 'UNIT_MOVED'
    | 'COMBAT_RESOLVED'
    | 'CITY_FOUNDED'
    | 'CITY_CAPTURED'
    | 'PRODUCTION_COMPLETED'
    | 'TECH_COMPLETED'
    | 'HERO_SPAWNED'
    | 'HERO_ABILITY'
    | 'TRADE_STARTED'
    | 'FESTIVAL_STARTED'
    | 'DISH_COOKED'
    | 'JEITINHO_USED'
    | 'ENCHANTED_TRIGGERED'
    | 'GIFT_COLLECTED'
    | 'PHENOMENON_ANNOUNCED'
    | 'CYCLE_SHIFTED'
    | 'DIPLOMACY_CHANGED'
    | 'SCENARIO_EVENT'
    | 'TURN_STARTED'
    | 'GAME_ENDED'
    | 'COALITION_FORMED'
    | 'INVASION_WARNING'
    | 'INVASION_LANDED'
    | 'RAIDERS_ACTED'
    | 'FOREST_WRATH'
    | 'CITY_REVOLT'
    | 'CITY_STARVED'
    | 'PROPOSAL_RECEIVED'
    | 'VICTORY_WARNING'
  readonly message: string
  readonly narratorText?: string
  readonly coord?: AxialCoord
  readonly payload?: Record<string, unknown>
}

export interface CombatPreview {
  readonly attackerStrength: number
  readonly defenderStrength: number
  readonly expectedAttackerDamage: number
  readonly expectedDefenderDamage: number
  readonly attackerModifiers: readonly string[]
  readonly defenderModifiers: readonly string[]
  readonly canAttack: boolean
  readonly reason?: string
  /** Força usada pelo defensor no contra-ataque (80% da força, com o triângulo de classes). */
  readonly defenderCounterStrength?: number
}
