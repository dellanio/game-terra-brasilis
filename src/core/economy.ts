import { coordKey, hexDistance, hexInRadius, hexNeighbors } from './hex'
import type {
  CityState,
  DistrictType,
  GameData,
  GameState,
  HexTile,
  PlayerState,
  Yields,
} from './types'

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

      // Ciclo econômico em alta: ouro em dobro para o recurso ativo!
      if (state.economicCycle.activeResources.includes(res.id)) {
        y.gold += Math.max(2, res.bonusYields.gold)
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

export function autoAssignWorkedTiles(city: CityState, state: GameState, owner: PlayerState, data: GameData): void {
  const centerKey = coordKey(city.coord)
  const candidates = city.territory
    .filter(k => k !== centerKey)
    .map(k => {
      const tile = state.tiles[k]
      if (!tile) return null
      const y = computeTileYields(tile, state, owner, data)
      const score = y.food * 2.2 + y.production * 2.0 + y.gold * 1.1 + y.science * 1.5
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

  let stability = 4 + luxuries.size * 2 - Math.max(0, ownedCities.length - 2) * 2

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

  return Math.max(-5, Math.min(12, stability))
}

export function computeCityYields(city: CityState, state: GameState, owner: PlayerState, data: GameData): Yields {
  // Cidade vassala entrega apenas ouro (60% do ouro base) e não exige gestão
  if (city.isVassal) {
    return { food: 0, production: 0, gold: 4 + city.population * 2, science: 1 }
  }

  autoAssignWorkedTiles(city, state, owner, data)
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
    const aiMult = owner.difficulty === 'dificil' ? 1.22 : owner.difficulty === 'facil' ? 0.85 : 1.0
    total.food = Math.max(1, Math.round(total.food * aiMult))
    total.production = Math.max(1, Math.round(total.production * aiMult))
    total.gold = Math.max(1, Math.round(total.gold * aiMult))
    total.science = Math.max(1, Math.round(total.science * aiMult))
  }

  // Penalidade de estabilidade negativa
  city.stability = computeCityStability(city, state, owner, data)
  if (city.stability < 0) {
    const penalty = Math.max(0.5, 1 + city.stability * 0.12)
    total.production = Math.max(1, Math.floor(total.production * penalty))
    total.gold = Math.max(0, Math.floor(total.gold * penalty))
  }

  return total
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
  return [...resSet].sort()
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
  const goldGoal = state.maxTurns >= 120 ? 900 : 450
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
