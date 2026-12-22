import { coordKey, hexDistance, hexInRadius, hexNeighbors } from './hex'
import type { AxialCoord } from './hex'
import { loadGameData } from './data/registry'
import {
  CENTRO_OESTE_EXTRA_FREE_CITIES,
  NORDESTE_STABILITY_BONUS_CAP,
  NORDESTE_STABILITY_BONUS_PER_POINT,
  NORTE_FOREST_FOOD,
  NORTE_FOREST_SCIENCE,
  playerHasDoctrine,
} from './regions'
import type {
  CityFocus,
  CityState,
  DistrictType,
  GameData,
  GameState,
  HexTile,
  ImprovementType,
  PlayerState,
  UnitState,
  Yields,
} from './types'

// ============================================================
// Números da economia (Reforma 4X, seção 3.1)
// ============================================================

/** Cada habitante come 1 de comida por turno. */
export const FOOD_PER_POP = 1
/**
 * Custo de crescimento: base + porPop × população + porPopAoQuadrado × população².
 * A curva é barata no começo (a capital chega a 4 habitantes por volta do turno 12) e cara no fim,
 * para a população do turno 60 ficar perto da de antes da reforma (D20).
 */
export const GROWTH_COST_BASE = 10
export const GROWTH_COST_PER_POP = 6
export const GROWTH_COST_PER_POP_SQUARED = 2
/** Turnos seguidos de saldo negativo com estoque zerado até a cidade perder 1 habitante. */
export const STARVATION_TURNS = 3
/** Peso do rendimento escolhido pelo foco da cidade na escolha dos hexágonos. */
export const CITY_FOCUS_WEIGHT = 2.5
/** Estabilidade acima de 4 rende +3% de produção e ouro por ponto, até +24%. */
export const STABILITY_BONUS_PER_POINT = 0.03
export const STABILITY_BONUS_CAP = 0.24
/** Ciclos do Brasil: no auge o recurso rende o triplo de ouro; na ressaca rende metade por 8 turnos. */
export const CYCLE_BOOM_GOLD_MULT = 3
export const CYCLE_HANGOVER_TURNS = 8
/** Cidade que trabalha 2 ou mais hexágonos do recurso em ressaca perde 2 de estabilidade. */
export const CYCLE_HANGOVER_STABILITY = 2
export const CYCLE_HANGOVER_DEPENDENCY_TILES = 2

/** Recursos em ressaca neste turno (vazio fora da ressaca). */
export function getHangoverResources(state: GameState): readonly string[] {
  const cycle = state.economicCycle
  if (!cycle.hangoverResources?.length || cycle.hangoverUntilTurn === undefined) return []
  return state.turn < cycle.hangoverUntilTurn ? cycle.hangoverResources : []
}

/** Quantos hexágonos trabalhados pela cidade têm recurso em ressaca. */
export function countCityHangoverTiles(city: CityState, state: GameState): number {
  const hangover = getHangoverResources(state)
  if (hangover.length === 0) return 0
  let n = 0
  for (const tk of city.workedTiles) {
    const res = state.tiles[tk]?.resource
    if (res && hangover.includes(res)) n += 1
  }
  return n
}

/** Revolta: começa com estabilidade ≤ -3 e termina quando volta a ≥ -2. */
export const REVOLT_START_STABILITY = -3
export const REVOLT_END_STABILITY = -2
/** Ouro que a Vitória Guardião pede: Partida Padrão (subiu de 450 na Reforma 4X, D20) e partidas de 120 turnos ou mais. */
export const GUARDIAN_GOLD_GOAL_STANDARD = 1300
export const GUARDIAN_GOLD_GOAL_LONG = 2600
/** Multiplicador de rendimento da IA por dificuldade (a diferença maior é de comportamento). */
export const AI_YIELD_MULTIPLIER = { facil: 0.9, normal: 1.0, dificil: 1.12 } as const

export const CITY_FOCUS_LABELS: Record<CityFocus, string> = {
  equilibrado: 'Equilibrado',
  comida: 'Comida',
  producao: 'Produção',
  ouro: 'Ouro',
  ciencia: 'Ciência',
}

export function getGrowthCost(population: number): number {
  return GROWTH_COST_BASE + GROWTH_COST_PER_POP * population + GROWTH_COST_PER_POP_SQUARED * population * population
}

export function emptyYields(): Yields {
  return { food: 0, production: 0, gold: 0, science: 0 }
}

export function addYields(a: Yields, b: Yields): Yields {
  return {
    food: a.food + b.food,
    production: a.production + b.production,
    gold: a.gold + b.gold,
    science: a.science + b.science,
  }
}

export function computeTileYields(
  tile: HexTile,
  state: GameState,
  owner: PlayerState | undefined,
  data: GameData,
): Yields {
  const biome = data.biomes[tile.biome]
  const y: Yields = biome
    ? { ...biome.baseYields }
    : { food: 1, production: 1, gold: 0, science: 0 }

  // Relevo
  if (tile.relief === 'colina') y.production += 1
  if (tile.relief === 'serra') {
    y.production += 2
    y.food = Math.max(0, y.food - 1)
  }

  // Rio nas bordas ou navegável
  if (tile.riverEdges.length > 0 || tile.navigableRiver) {
    y.food += 1
    if (tile.navigableRiver) y.gold += 1
  }

  // Recurso
  if (tile.resource) {
    const res = data.resources[tile.resource]
    if (res) {
      y.food += res.bonusYields.food
      y.production += res.bonusYields.production
      y.gold += res.bonusYields.gold
      y.science += res.bonusYields.science

      // Ciclos do Brasil: no auge o recurso rende o triplo de ouro (mínimo +2); na ressaca, metade (mínimo -1)
      if (state.economicCycle.activeResources.includes(res.id)) {
        y.gold += Math.max(2, res.bonusYields.gold * (CYCLE_BOOM_GOLD_MULT - 1))
      } else if (getHangoverResources(state).includes(res.id)) {
        y.gold = Math.max(0, y.gold - Math.max(1, Math.ceil(res.bonusYields.gold / 2)))
      }
    }
  }

  // Melhorias de terreno
  if (tile.improvement) {
    switch (tile.improvement) {
      case 'roca':
        y.food += 1
        break
      case 'fazenda':
        y.food += 2
        // GDD: Cerrado (2C 0P) vira 2C 2P com fazenda (e com Agronegócio +1 extra)
        if (tile.biome === 'cerrado') y.production += 2
        if (owner?.completedTechs.includes('agronegocio') && tile.biome === 'cerrado') y.food += 1
        break
      case 'curral':
        y.food += 1
        y.production += 1
        break
      case 'engenho':
        y.food += 1
        y.gold += 2
        break
      case 'mina':
        y.production += 2
        y.gold += 1
        break
      case 'garimpo':
        y.gold += 3
        break
      case 'seringal':
        y.production += 1
        y.gold += 2
        break
      case 'serraria':
        y.production += 2
        break
      case 'salina':
        y.gold += 2
        break
      case 'poco_petroleo':
        y.production += 2
        y.gold += 3
        break
      case 'forte_isolado':
        break
    }
  }

  // Floresta em pé rende ouro crescente nas eras avançadas (M5 Guardião)
  if (tile.nativeForest && !tile.deforested && owner && owner.era >= 3) {
    y.gold += owner.era - 2
  }
  // Doutrina do Norte (Mata em Pé): floresta nativa em pé alimenta e ensina
  if (tile.nativeForest && !tile.deforested && playerHasDoctrine(owner, data, 'norte')) {
    y.food += NORTE_FOREST_FOOD
    y.science += NORTE_FOREST_SCIENCE
  }

  // Fenômenos naturais sazonais
  if (tile.seasonalState === 'seca') {
    y.food = Math.max(0, y.food - 1)
  } else if (tile.seasonalState === 'chuva') {
    y.food += 1
  } else if (tile.seasonalState === 'geada') {
    y.food = Math.max(0, y.food - 1)
    y.gold = Math.max(0, y.gold - 1)
  }

  // Bônus específicos da tribo
  const tribe = owner ? data.tribes[owner.tribeId] : undefined
  const leaderHero = tribe ? data.heroes[tribe.heroId] : undefined
  if (leaderHero?.economyTrait?.kind === 'forest_gold' && tile.nativeForest && !tile.deforested) {
    y.gold += leaderHero.economyTrait.value
  }
  if (tribe) {
    const b = tribe.bonus
    if (b.kind === 'resource_gold_double' && tile.resource === b.target) y.gold *= 2
    if (b.kind === 'resource_food_gold' && tile.resource === b.target) {
      y.food += b.value
      y.gold += b.secondaryValue ?? 1
    }
    if (b.kind === 'fishing_bonus' && tile.resource === 'peixe') y.food += b.value
    if (b.kind === 'naval_move_and_fishing' && tile.resource === 'peixe') y.food += b.value
    if (b.kind === 'cotton_babacu_prod' && (tile.resource === 'algodao' || tile.resource === 'castanha')) {
      y.production += b.value
    }
    if (b.kind === 'sugar_gold_and_stability' && tile.resource === 'acucar') y.gold += b.value
    if (b.kind === 'salina_gold' && tile.improvement === 'salina') y.gold += b.value
    if (b.kind === 'cerrado_farm_food' && tile.biome === 'cerrado' && (tile.improvement === 'fazenda' || tile.improvement === 'roca')) {
      y.food += b.value
    }
    if (b.kind === 'mine_prod_gold' && (tile.improvement === 'mina' || tile.improvement === 'garimpo')) {
      y.production += b.value
      y.gold += b.secondaryValue ?? 1
    }
    if (b.kind === 'science_and_coffee' && tile.resource === 'cafe') y.gold += b.secondaryValue ?? 2
    if (b.kind === 'mate_wood_gold' && (tile.resource === 'erva_mate' || tile.resource === 'madeira')) {
      y.gold += b.value
    }
  }

  // Pesca e Canoagem (+1 comida em peixe)
  if (owner?.completedTechs.includes('pesca_canoagem') && tile.resource === 'peixe') {
    y.food += 1
  }

  // Encantados aliados/tributados (M5)
  if (owner) {
    for (const enc of Object.values(state.enchanted)) {
      if (enc.defId === 'boitata' && enc.pactOwnerId === owner.id && (tile.improvement === 'curral' || tile.improvement === 'fazenda')) {
        y.food += 1
        y.gold += 1
      }
      if (enc.defId === 'iara' && enc.pactOwnerId === owner.id && (tile.navigableRiver || tile.riverEdges.length > 0)) {
        y.food += 1
      }
      if (enc.defId === 'caipora' && enc.tributePaidBy.includes(owner.id) && (tile.resource === 'gado' || tile.resource === 'peixe')) {
        y.food *= 2
      }
    }
  }

  return y
}

export function computeDistrictAdjacency(
  districtType: DistrictType,
  coord: { q: number; r: number },
  state: GameState,
  data: GameData,
): Yields {
  const def = data.districts[districtType]
  if (!def) return emptyYields()
  const y: Yields = { ...def.baseYields }
  const tile = state.tiles[coordKey(coord)]
  if (!tile) return y
  const neighbors = hexNeighbors(coord)
    .map(nb => state.tiles[coordKey(nb)])
    .filter((t): t is HexTile => Boolean(t))

  for (const rule of def.adjacencyRules) {
    let matches = 0
    if (rule.type === 'river' && (tile.riverEdges.length > 0 || tile.navigableRiver)) {
      matches = 1
    } else if (rule.type === 'coast' && neighbors.some(n => n.biome === 'agua')) {
      matches = 1
    } else if (rule.type === 'biome') {
      matches = neighbors.filter(n => n.biome === rule.target).length
    } else if (rule.type === 'relief') {
      matches = neighbors.filter(n => n.relief === rule.target).length + (tile.relief === rule.target ? 1 : 0)
    } else if (rule.type === 'resource_category') {
      matches = neighbors.filter(n => n.resource && data.resources[n.resource]?.category === rule.target).length
    } else if (rule.type === 'district') {
      matches = neighbors.filter(n => Boolean(n.district)).length
    } else if (rule.type === 'improvement') {
      matches = neighbors.filter(n => n.improvement === rule.target).length
    }
    y[rule.yieldType] += matches * rule.bonus
  }
  return y
}

const BASE_TILE_WEIGHTS: Yields = { food: 2.2, production: 2.0, gold: 1.1, science: 1.5 }
const FOCUS_YIELD: Record<CityFocus, keyof Yields | null> = {
  equilibrado: null,
  comida: 'food',
  producao: 'production',
  ouro: 'gold',
  ciencia: 'science',
}

/** Pesos usados na escolha dos hexágonos trabalhados: o foco multiplica por 2,5 o rendimento escolhido. */
export function getCityTileWeights(focus: CityFocus | undefined): Yields {
  const w: Yields = { ...BASE_TILE_WEIGHTS }
  const key = FOCUS_YIELD[focus ?? 'equilibrado']
  if (key) w[key] *= CITY_FOCUS_WEIGHT
  return w
}

export function autoAssignWorkedTiles(
  city: CityState,
  state: GameState,
  owner: PlayerState,
  data: GameData,
  focusOverride?: CityFocus,
): void {
  const centerKey = coordKey(city.coord)
  const w = getCityTileWeights(focusOverride ?? city.focus)
  const candidates = city.territory
    .filter(k => k !== centerKey)
    .map(k => {
      const tile = state.tiles[k]
      if (!tile) return null
      const y = computeTileYields(tile, state, owner, data)
      const score = y.food * w.food + y.production * w.production + y.gold * w.gold + y.science * w.science
      return { key: k, score }
    })
    .filter((x): x is { key: string; score: number } => x !== null)
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))

  city.workedTiles = [centerKey, ...candidates.slice(0, city.population).map(c => c.key)]
}

export function computeCityStability(city: CityState, state: GameState, owner: PlayerState, data: GameData): number {
  const ownedCities = Object.values(state.cities).filter(c => c.ownerId === owner.id && !c.isVassal)
  const luxuries = new Set<string>()
  for (const c of ownedCities) {
    for (const tk of c.territory) {
      const resId = state.tiles[tk]?.resource
      if (resId && data.resources[resId]?.category === 'luxo') {
        luxuries.add(resId)
      }
    }
  }

  // Doutrina do Centro-Oeste (Marcha para o Oeste): 2 cidades a mais antes de a expansão pesar
  const freeCities = 2 + (playerHasDoctrine(owner, data, 'centro_oeste') ? CENTRO_OESTE_EXTRA_FREE_CITIES : 0)
  let stability = 4 + luxuries.size * 2 - Math.max(0, ownedCities.length - freeCities) * 2

  for (const bId of city.buildings) {
    stability += data.buildings[bId]?.stabilityBonus ?? 0
  }
  if (city.wonders.includes('elevador_lacerda')) stability += 3
  if (Object.values(state.cities).some(c => c.ownerId === owner.id && c.wonders.includes('plano_piloto'))) {
    stability += 2
  }
  if (owner.completedTechs.includes('sanitarismo') && city.population >= 5) {
    stability += 2
  }

  // Guerra prolongada reduz estabilidade (Pernambuco atenua)
  const tribe = data.tribes[owner.tribeId]
  let warTurns = 0
  for (const rel of Object.values(owner.diplomacy)) {
    if (rel.status === 'guerra') warTurns += rel.warTurns
  }
  const warPenalty = Math.floor(warTurns / 6)
  stability -= tribe?.bonus.kind === 'sugar_gold_and_stability' ? Math.floor(warPenalty * 0.5) : warPenalty

  // Festa ativa dá grande estabilidade
  if (city.festivalTurnsRemaining > 0) {
    const fest = tribe ? data.festivals[tribe.festivalId] : undefined
    stability += fest?.stabilityBonus ?? 4
  }

  // Cozinha regional estabilidade
  for (const dish of owner.activeDishes) {
    const rec = data.recipes[dish.recipeId]
    if (rec?.effectType === 'stability') stability += rec.effectValue
  }
  // Traço econômico de estabilidade do Herói Líder
  const leaderEcoStab = tribe ? data.heroes[tribe.heroId]?.economyTrait : undefined
  if (leaderEcoStab?.kind === 'stability_bonus') {
    stability += leaderEcoStab.value
  }

  // Ressaca do ciclo: quem dependia do recurso que saiu de moda sente o baque
  if (countCityHangoverTiles(city, state) >= CYCLE_HANGOVER_DEPENDENCY_TILES) stability -= CYCLE_HANGOVER_STABILITY

  return Math.max(-5, Math.min(12, stability))
}

/**
 * Rendimento bruto da cidade (a comida ainda não desconta o consumo; veja `getCityFoodBalance`).
 * Se o foco escolhido deixaria a cidade passando fome, os hexágonos são redistribuídos para comida.
 */
export function computeCityYields(city: CityState, state: GameState, owner: PlayerState, data: GameData): Yields {
  // Cidade vassala entrega apenas ouro (60% do ouro base) e não exige gestão
  if (city.isVassal) {
    return { food: 0, production: 0, gold: 4 + city.population * 2, science: 1 }
  }

  autoAssignWorkedTiles(city, state, owner, data)
  let total = computeCityYieldsForAssignment(city, state, owner, data)
  if (total.food < city.population * FOOD_PER_POP && (city.focus ?? 'equilibrado') !== 'comida') {
    // Ninguém escolhe morrer de fome: a cidade troca hexágonos por comida até fechar a conta
    autoAssignWorkedTiles(city, state, owner, data, 'comida')
    total = computeCityYieldsForAssignment(city, state, owner, data)
  }
  return total
}

/** Saldo de comida da cidade: bruto, consumo (1 por habitante) e líquido. */
export function getCityFoodBalance(
  city: CityState,
  state: GameState,
  owner: PlayerState,
  data: GameData,
): { gross: number; consumption: number; net: number } {
  if (city.isVassal) return { gross: 0, consumption: 0, net: 0 }
  const gross = computeCityYields(city, state, owner, data).food
  const consumption = city.population * FOOD_PER_POP
  return { gross, consumption, net: gross - consumption }
}

function computeCityYieldsForAssignment(city: CityState, state: GameState, owner: PlayerState, data: GameData): Yields {
  let total = emptyYields()
  // Rendimento base do centro urbano
  total.food += 2
  total.production += 2
  total.gold += 1
  total.science += 1 + Math.floor(city.population * 0.7)

  for (const tk of city.workedTiles) {
    const tile = state.tiles[tk]
    if (!tile) continue
    total = addYields(total, computeTileYields(tile, state, owner, data))
  }

  // Distritos
  for (const dist of city.districts) {
    total = addYields(total, computeDistrictAdjacency(dist.type, dist.coord, state, data))
  }

  // Construções
  for (const bId of city.buildings) {
    const b = data.buildings[bId]
    if (b) total = addYields(total, b.yields)
  }

  // Maravilhas
  for (const wId of city.wonders) {
    const w = data.wonders[wId]
    if (w) total = addYields(total, w.yields)
  }
  // Efeitos globais de Maravilhas Nacionais possuídas pelo jogador
  const playerHasWonder = (wId: string) =>
    Object.values(state.cities).some(c => c.ownerId === owner.id && c.wonders.includes(wId))
  if (playerHasWonder('usina_itaipu')) total.production += 3
  if (playerHasWonder('plano_piloto')) total.science += 2
  if (city.wonders.includes('elevador_lacerda')) total.gold += 2

  // Herói Governador estacionado na cidade (+25% em todos os rendimentos)
  const stationedGov = Object.values(state.units).find(u => {
    if (u.ownerId !== owner.id || !u.isHero || !u.heroId) return false
    const hero = data.heroes[u.heroId]
    return hero?.heroClass === 'governador' && hexDistance(u.coord, city.coord) === 0
  })
  if (stationedGov) {
    total.food = Math.round(total.food * 1.2)
    total.production = Math.round(total.production * 1.25)
    total.gold = Math.round(total.gold * 1.25)
    total.science = Math.round(total.science * 1.25)
  }

  // Bônus da tribo (Rio de Janeiro capital +3 ouro, Bahia +1 ouro por luxo, São Paulo +15% ciência)
  const tribe = data.tribes[owner.tribeId]
  if (tribe?.bonus.kind === 'capital_gold_and_port_route' && city.isCapital) {
    total.gold += tribe.bonus.value
  }
  if (tribe?.bonus.kind === 'luxury_gold_bonus') {
    const luxSet = new Set<string>()
    for (const c of Object.values(state.cities)) {
      if (c.ownerId !== owner.id || c.isVassal) continue
      for (const tk of c.territory) {
        const rid = state.tiles[tk]?.resource
        if (rid && data.resources[rid]?.category === 'luxo') luxSet.add(rid)
      }
    }
    total.gold += luxSet.size * tribe.bonus.value
  }
  if (tribe?.bonus.kind === 'science_and_coffee') {
    total.science = Math.ceil(total.science * (1 + tribe.bonus.value))
  }

  // Traço econômico do Herói Líder da tribo
  const leaderEco = tribe ? data.heroes[tribe.heroId]?.economyTrait : undefined
  if (leaderEco) {
    if (leaderEco.kind === 'capital_gold' && city.isCapital) {
      total.gold += leaderEco.value
    } else if (leaderEco.kind === 'city_production') {
      total.production += leaderEco.value
    } else if (leaderEco.kind === 'city_food') {
      total.food += leaderEco.value
    } else if (leaderEco.kind === 'city_science') {
      total.science += leaderEco.value
    } else if (leaderEco.kind === 'city_gold') {
      total.gold += leaderEco.value
    } else if (leaderEco.kind === 'river_food_gold') {
      const ct = state.tiles[coordKey(city.coord)]
      const isRiverCity = Boolean(
        ct?.navigableRiver ||
          (ct?.riverEdges.length ?? 0) > 0 ||
          hexNeighbors(city.coord).some(nb => {
            const nt = state.tiles[coordKey(nb)]
            return Boolean(nt && (nt.navigableRiver || nt.riverEdges.length > 0))
          }),
      )
      if (isRiverCity) {
        total.food += leaderEco.value
        total.gold += leaderEco.value
      }
    } else if (leaderEco.kind === 'coastal_gold') {
      const isCoastal =
        city.districts.some(d => d.type === 'porto') ||
        hexNeighbors(city.coord).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua')
      if (isCoastal) {
        total.gold += leaderEco.value
      }
    }
  }

  // Tecnologias multiplicadoras (Casa de Fundição +15% ouro, Imprensa +15% ciência)
  if (owner.completedTechs.includes('casa_fundicao')) {
    total.gold = Math.ceil(total.gold * 1.15)
  }
  if (owner.completedTechs.includes('imprensa')) {
    total.science = Math.ceil(total.science * 1.15)
  }

  // Festa ativa gera ouro extra
  if (city.festivalTurnsRemaining > 0) {
    const fest = tribe ? data.festivals[tribe.festivalId] : undefined
    const festGold = fest?.goldBonus ?? 6
    total.gold += playerHasWonder('teatro_amazonas') ? festGold * 3 : festGold
  }

  // Pratos da cozinha regional
  for (const dish of owner.activeDishes) {
    const rec = data.recipes[dish.recipeId]
    if (!rec) continue
    if (rec.effectType === 'city_growth') total.food += Math.round(rec.effectValue)
    if (rec.effectType === 'production') total.production += Math.round(rec.effectValue)
    if (rec.effectType === 'science') total.science += Math.round(rec.effectValue)
    if (rec.effectType === 'port_gold') {
      const isCoastal =
        city.districts.some(d => d.type === 'porto') ||
        hexNeighbors(city.coord).some(nb => {
          const nt = state.tiles[coordKey(nb)]
          return Boolean(nt && (nt.biome === 'agua' || nt.navigableRiver))
        })
      if (isCoastal) total.gold += Math.round(rec.effectValue)
    }
  }

  // Dificuldade da IA (apenas bônus de rendimento, nunca trapaça de visão)
  if (!owner.isHuman) {
    const aiMult = AI_YIELD_MULTIPLIER[owner.difficulty] ?? 1.0
    total.food = Math.max(1, Math.round(total.food * aiMult))
    total.production = Math.max(1, Math.round(total.production * aiMult))
    total.gold = Math.max(1, Math.round(total.gold * aiMult))
    total.science = Math.max(1, Math.round(total.science * aiMult))
  }

  // Estabilidade: negativa multa, acima de 4 rende +3% de produção e ouro por ponto (teto +24%)
  city.stability = computeCityStability(city, state, owner, data)
  if (city.stability < 0) {
    const penalty = Math.max(0.5, 1 + city.stability * 0.12)
    total.production = Math.max(1, Math.floor(total.production * penalty))
    total.gold = Math.max(0, Math.floor(total.gold * penalty))
  } else {
    const bonus = getStabilityYieldBonus(city.stability, playerHasDoctrine(owner, data, 'nordeste'))
    if (bonus > 0) {
      total.production = Math.round(total.production * (1 + bonus))
      total.gold = Math.round(total.gold * (1 + bonus))
    }
  }

  // Cidade em revolta não produz nada
  if (city.inRevolt) total.production = 0

  // A doutrina do Norte rende meio ponto de ciência por hexágono de mata: a cidade arredonda para baixo
  total.science = Math.floor(total.science)

  return total
}

/** Bônus de produção e ouro da estabilidade positiva: 3% por ponto acima de 4, teto de 24%. */
export function getStabilityYieldBonus(stability: number, festaEResistencia = false): number {
  if (stability <= 4) return 0
  // Doutrina do Nordeste (Festa e Resistência): taxa e teto próprios (constantes em regions.ts)
  const perPoint = festaEResistencia ? NORDESTE_STABILITY_BONUS_PER_POINT : STABILITY_BONUS_PER_POINT
  const cap = festaEResistencia ? NORDESTE_STABILITY_BONUS_CAP : STABILITY_BONUS_CAP
  return Math.min(cap, Math.round((stability - 4) * perPoint * 100) / 100)
}

/** Manutenção em ouro das construções de todas as cidades do jogador. */
export function computeBuildingUpkeep(state: GameState, playerId: string, data: GameData): number {
  let upkeep = 0
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== playerId || city.isVassal) continue
    for (const bId of city.buildings) upkeep += data.buildings[bId]?.upkeep ?? 0
  }
  return upkeep
}

/**
 * Rendimento de um hexágono do ponto de vista de um jogador, para a lente de rendimentos.
 * Respeita a névoa: devolve `null` para hexágono que o jogador nunca viu.
 * Usa as regras do dono do hexágono quando ele tem dono, senão as do próprio jogador.
 */
export function getTileYieldsForPlayer(
  state: GameState,
  playerId: string,
  coord: AxialCoord,
  data: GameData = loadGameData(),
): Yields | null {
  const k = coordKey(coord)
  const tile = state.tiles[k]
  const viewer = state.players.find(p => p.id === playerId)
  if (!tile || !viewer) return null
  if ((viewer.fog[k] ?? 0) === 0) return null
  const owner = tile.ownerId ? (state.players.find(p => p.id === tile.ownerId) ?? viewer) : viewer
  return computeTileYields(tile, state, owner, data)
}

// ============================================================
// Melhorias de terreno: hexágono próprio, tecnologia e bioma ou recurso compatível
// ============================================================

export interface ImprovementRule {
  readonly name: string
  readonly requiredTech?: string
  /** Biomas onde a melhoria cabe mesmo sem recurso. Vazio = só com recurso ou relevo. */
  readonly biomes: readonly string[]
  /** Recursos que aceitam a melhoria (além dos que a pedem em `improvementRequired`). */
  readonly resources: readonly string[]
  readonly allowHills?: boolean
  readonly requiresCoast?: boolean
}

const LAND_BIOMES = ['amazonia', 'mata_atlantica', 'cerrado', 'caatinga', 'pantanal', 'pampa'] as const

export const IMPROVEMENT_RULES: Record<ImprovementType, ImprovementRule> = {
  roca: { name: 'Roça', requiredTech: 'roca_mandioca', biomes: LAND_BIOMES, resources: ['mandioca', 'milho', 'feijao'] },
  fazenda: {
    name: 'Fazenda',
    requiredTech: 'engenho_acucar',
    biomes: ['cerrado', 'pampa', 'mata_atlantica'],
    resources: ['milho', 'feijao', 'soja'],
  },
  curral: { name: 'Curral', biomes: ['pampa', 'cerrado', 'caatinga', 'pantanal'], resources: ['gado', 'cavalos'] },
  engenho: { name: 'Engenho', requiredTech: 'engenho_acucar', biomes: [], resources: ['acucar'] },
  mina: { name: 'Mina', requiredTech: 'mineracao', biomes: [], resources: ['ouro', 'ferro', 'salitre', 'carvao', 'niobio'], allowHills: true },
  garimpo: { name: 'Garimpo', requiredTech: 'mineracao', biomes: [], resources: ['ouro', 'diamante'] },
  seringal: { name: 'Seringal', requiredTech: 'extrativismo', biomes: ['amazonia'], resources: ['borracha'] },
  serraria: {
    name: 'Serraria',
    requiredTech: 'extrativismo',
    biomes: ['amazonia', 'mata_atlantica'],
    resources: ['madeira', 'pau_brasil'],
  },
  salina: { name: 'Salina', biomes: [], resources: ['sal'], requiresCoast: true },
  poco_petroleo: { name: 'Poço de Petróleo', requiredTech: 'petroleo_tech', biomes: [], resources: ['petroleo'] },
  forte_isolado: { name: 'Forte Isolado', requiredTech: 'fortificacao_pedra', biomes: LAND_BIOMES, resources: [] },
}

/**
 * Valida uma melhoria: hexágono do próprio jogador, tecnologia pesquisada e bioma ou recurso compatível.
 * O Engenheiro dispensa a tecnologia do Forte Isolado.
 */
export function canBuildImprovementAt(
  state: GameState,
  player: PlayerState,
  coord: AxialCoord,
  improvement: ImprovementType,
  data: GameData,
  unit?: UnitState,
): { ok: boolean; reason?: string } {
  const rule = IMPROVEMENT_RULES[improvement]
  const tile = state.tiles[coordKey(coord)]
  if (!rule) return { ok: false, reason: 'Melhoria desconhecida.' }
  if (!tile || tile.biome === 'agua' || tile.relief === 'serra') {
    return { ok: false, reason: 'Terreno inválido para melhoria.' }
  }
  if (tile.ownerId !== player.id) {
    return { ok: false, reason: 'Melhorias só podem ser feitas em hexágono do seu território.' }
  }
  if (tile.district) {
    return { ok: false, reason: 'Este hexágono já abriga um distrito.' }
  }
  if (tile.improvement === improvement) {
    return { ok: false, reason: `Este hexágono já tem ${rule.name}.` }
  }
  const techWaived = improvement === 'forte_isolado' && unit?.defId === 'engenheiro'
  if (rule.requiredTech && !techWaived && !player.completedTechs.includes(rule.requiredTech)) {
    const techName = data.technologies[rule.requiredTech]?.name ?? rule.requiredTech
    return {
      ok: false,
      reason:
        improvement === 'forte_isolado'
          ? `Forte isolado requer ${techName} ou Engenheiro.`
          : `${rule.name} requer a tecnologia ${techName}.`,
    }
  }
  const res = tile.resource ? data.resources[tile.resource] : undefined
  const resourceOk = Boolean(res && (res.improvementRequired === improvement || rule.resources.includes(res.id)))
  const biomeOk = rule.biomes.includes(tile.biome)
  const hillOk = Boolean(rule.allowHills && tile.relief === 'colina')
  const coastOk = Boolean(
    rule.requiresCoast && hexNeighbors(tile).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua'),
  )
  if (!resourceOk && !biomeOk && !hillOk && !coastOk) {
    return { ok: false, reason: `${rule.name} não combina com o bioma nem com o recurso deste hexágono.` }
  }
  return { ok: true }
}

/** Melhorias válidas para um hexágono (para a UI montar a lista do Trabalhador). */
export function getValidImprovementsAt(
  state: GameState,
  playerId: string,
  coord: AxialCoord,
  data: GameData = loadGameData(),
  unit?: UnitState,
): ImprovementType[] {
  const player = state.players.find(p => p.id === playerId)
  if (!player) return []
  return (Object.keys(IMPROVEMENT_RULES) as ImprovementType[]).filter(
    imp => canBuildImprovementAt(state, player, coord, imp, data, unit).ok,
  )
}

export function computeSupplyStatus(state: GameState, playerId: string, data: GameData): {
  used: number
  limit: number
  upkeep: number
  overLimit: boolean
} {
  const cities = Object.values(state.cities).filter(c => c.ownerId === playerId)
  const units = Object.values(state.units).filter(u => u.ownerId === playerId && !u.isHero)
  const supplyTrains = units.filter(u => u.defId === 'trem_suprimentos').length
  const limit = 4 + cities.length * 3 + supplyTrains * 2
  const used = units.length
  let upkeep = 0
  for (const u of units) {
    upkeep += data.units[u.defId]?.upkeep ?? 0
  }
  const overLimit = used > limit
  if (overLimit) upkeep *= 2
  return { used, limit, upkeep, overLimit }
}

export function computeMonopolies(state: GameState, data: GameData): Record<string, string[]> {
  const totals: Record<string, number> = {}
  const byOwner: Record<string, Record<string, number>> = {}

  for (const tile of Object.values(state.tiles)) {
    if (!tile.resource) continue
    const res = data.resources[tile.resource]
    if (!res || res.category !== 'luxo') continue
    totals[res.id] = (totals[res.id] ?? 0) + 1
    if (tile.ownerId) {
      byOwner[tile.ownerId] ??= {}
      byOwner[tile.ownerId]![res.id] = (byOwner[tile.ownerId]![res.id] ?? 0) + 1
    }
  }

  const result: Record<string, string[]> = {}
  for (const [ownerId, counts] of Object.entries(byOwner)) {
    const held: string[] = []
    for (const [resId, count] of Object.entries(counts)) {
      const total = totals[resId] ?? 0
      if (total >= 2 && count > total / 2) {
        held.push(resId)
      }
    }
    if (held.length > 0) result[ownerId] = held
  }
  return result
}

export function expandCityTerritory(city: CityState, state: GameState): HexTile | null {
  const candidates = hexInRadius(city.coord, 3)
    .map(c => state.tiles[coordKey(c)])
    .filter((t): t is HexTile => Boolean(t && t.ownerId === null && t.biome !== 'agua'))
    .sort((a, b) => {
      const da = hexDistance(city.coord, a)
      const db = hexDistance(city.coord, b)
      if (da !== db) return da - db
      const ra = a.resource ? 1 : 0
      const rb = b.resource ? 1 : 0
      if (ra !== rb) return rb - ra
      return coordKey(a).localeCompare(coordKey(b))
    })

  const chosen = candidates[0]
  if (!chosen) return null
  chosen.ownerId = city.ownerId
  chosen.cityId = city.id
  city.territory.push(coordKey(chosen))
  return chosen
}

export function getPlayerAvailableResources(state: GameState, playerId: string): string[] {
  const resSet = new Set<string>()
  for (const tile of Object.values(state.tiles)) {
    if (tile.ownerId === playerId && tile.resource) {
      resSet.add(tile.resource)
    }
  }
  // Recursos também acessíveis na cidade parceira de rotas comerciais ativas
  for (const route of state.tradeRoutes) {
    if (route.ownerId !== playerId || route.blocked) continue
    const partnerCity = state.cities[route.toCityId]
    if (!partnerCity) continue
    for (const tk of partnerCity.territory) {
      const r = state.tiles[tk]?.resource
      if (r) resSet.add(r)
    }
  }
  // Acordo comercial ou aliança: acesso aos recursos do território do parceiro
  const player = state.players.find(p => p.id === playerId)
  if (player) {
    const partners = new Set<string>()
    for (const [otherId, rel] of Object.entries(player.diplomacy)) {
      if ((rel.status === 'acordo_comercial' || rel.status === 'alianca') && state.players.some(p => p.id === otherId && p.alive)) {
        partners.add(otherId)
      }
    }
    if (partners.size > 0) {
      for (const tile of Object.values(state.tiles)) {
        if (tile.ownerId && tile.resource && partners.has(tile.ownerId)) resSet.add(tile.resource)
      }
    }
  }
  return [...resSet].sort()
}

/** O jogador tem o recurso no território, por rota comercial ativa ou por acordo comercial? */
export function playerHasResource(state: GameState, playerId: string, resourceId: string): boolean {
  return getPlayerAvailableResources(state, playerId).includes(resourceId)
}

export interface GuardianMetrics {
  readonly preservedNativeTiles: number
  readonly totalNativeTiles: number
  readonly preservedRatio: number
  readonly gold: number
  readonly goldGoal: number
  readonly minEra: number
  readonly currentEra: number
  readonly isLeader: boolean
  readonly qualifies: boolean
}

export function computeGuardianMetrics(state: GameState, playerId: string): GuardianMetrics {
  const countPreserved = (pid: string) => {
    let preserved = 0
    let totalNative = 0
    for (const tile of Object.values(state.tiles)) {
      if (tile.ownerId !== pid) continue
      if (tile.nativeForest) {
        totalNative += 1
        if (!tile.deforested) preserved += 1
      }
    }
    return { preserved, totalNative }
  }

  const mine = countPreserved(playerId)
  let maxPreserved = mine.preserved
  for (const p of state.players) {
    if (!p.alive) continue
    const c = countPreserved(p.id).preserved
    if (c > maxPreserved) maxPreserved = c
  }
  const player = state.players.find(p => p.id === playerId)
  const gold = player?.gold ?? 0
  const currentEra = player?.era ?? 1
  const minEra = 3
  const goldGoal = state.maxTurns >= 120 ? GUARDIAN_GOLD_GOAL_LONG : GUARDIAN_GOLD_GOAL_STANDARD
  const preservedRatio = mine.totalNative > 0 ? mine.preserved / mine.totalNative : 0
  const isLeader = mine.preserved > 0 && mine.preserved >= maxPreserved
  const qualifies = currentEra >= minEra && mine.preserved >= 5 && preservedRatio >= 0.6 && isLeader && gold >= goldGoal
  return {
    preservedNativeTiles: mine.preserved,
    totalNativeTiles: mine.totalNative,
    preservedRatio,
    gold,
    goldGoal,
    minEra,
    currentEra,
    isLeader,
    qualifies,
  }
}
