import { coordKey, hexDirectionIndex, hexDistance, hexNeighbors } from './hex'
import { nextFloat } from './rng'
import { SUL_COUNTER_ATTACK_FACTOR, playerHasDoctrine } from './regions'
import type {
  CityState,
  CombatPreview,
  GameData,
  GameState,
  HexTile,
  PlayerState,
  UnitClass,
  UnitState,
} from './types'

export interface PromotionDef {
  readonly id: string
  readonly name: string
  readonly branch: 'ofensiva' | 'defensiva'
  readonly description: string
}

export const UNIT_PROMOTIONS: Record<string, readonly PromotionDef[]> = {
  infantaria: [
    { id: 'disciplina', name: 'Disciplina de Linha', branch: 'defensiva', description: '+15% força em defesa e +12% força base.' },
    { id: 'assalto', name: 'Assalto Urbano', branch: 'ofensiva', description: '+20% força contra cidades e +12% força base.' },
    { id: 'guarda_mata', name: 'Guarda da Mata', branch: 'defensiva', description: '+25% de defesa em floresta em pé.' },
  ],
  distancia: [
    { id: 'tiro_preciso', name: 'Tiro Preciso', branch: 'ofensiva', description: '+15% força em ataques à distância.' },
    { id: 'saraivada', name: 'Saraivada', branch: 'ofensiva', description: 'O ataque atinge também 1 inimigo adjacente ao alvo com 40% do dano.' },
    { id: 'cobertura', name: 'Cobertura', branch: 'defensiva', description: '+20% defesa contra contra-ataques.' },
  ],
  cavalaria: [
    { id: 'carga', name: 'Carga Impetuosa', branch: 'ofensiva', description: '+15% força no ataque em campo aberto.' },
    { id: 'flanco', name: 'Manobra de Flanco', branch: 'ofensiva', description: 'Bônus de flanqueamento dobrado (+20% por aliado adjacente ao alvo).' },
    { id: 'resistencia', name: 'Resistência de Campanha', branch: 'defensiva', description: 'Cura +10 de vida por turno, mesmo em marcha.' },
  ],
  cerco: [
    { id: 'demolicao', name: 'Demolição', branch: 'ofensiva', description: '+25% dano contra muralhas e cidades.' },
    { id: 'artilheiro', name: 'Artilheiro Veterano', branch: 'ofensiva', description: '+1 de alcance.' },
    { id: 'trinchera', name: 'Trincheira', branch: 'defensiva', description: 'Fortificar dá +40% de defesa em vez de +20%.' },
  ],
  naval: [
    { id: 'abordagem', name: 'Abordagem', branch: 'ofensiva', description: '+15% força em combate naval.' },
    { id: 'bombardeio_costa', name: 'Bombardeio Costeiro', branch: 'ofensiva', description: '+20% dano contra cidades.' },
    { id: 'casco_reforcado', name: 'Casco Reforçado', branch: 'defensiva', description: '+20% defesa naval.' },
  ],
  apoio: [
    { id: 'batedor_nato', name: 'Batedor Nato', branch: 'defensiva', description: '+1 de visão e ignora o custo de movimento da floresta.' },
    { id: 'marcha_rapida', name: 'Marcha Rápida', branch: 'ofensiva', description: '+1 de movimento.' },
  ],
}

/** Promoções com efeito próprio: não somam o +12% genérico de força. */
export const OWN_EFFECT_PROMOTIONS: ReadonlySet<string> = new Set([
  'guarda_mata',
  'saraivada',
  'flanco',
  'resistencia',
  'artilheiro',
  'trinchera',
  'batedor_nato',
  'marcha_rapida',
])

export const CLASS_TRIANGLE = {
  infantryVsCavalry: 0.3,
  cavalryVsRangedSiege: 0.3,
  rangedVsInfantryOpen: 0.25,
  siegeVsUnits: -0.3,
} as const

/** Iniciativa: o contra-ataque do defensor usa 80% da força. */
export const COUNTER_ATTACK_FACTOR = 0.8
export const SARAIVADA_SPLASH = 0.4

export function getAvailablePromotionsForUnit(unit: UnitState, data: GameData): PromotionDef[] {
  if (unit.isHero) return []
  if (unit.level <= unit.promotions.length + 1) return []
  const def = data.units[unit.defId]
  const list = UNIT_PROMOTIONS[def?.unitClass ?? 'infantaria'] ?? UNIT_PROMOTIONS.infantaria!
  return list.filter(p => !unit.promotions.includes(p.id))
}

export function getUnitEffectiveBaseStrength(unit: UnitState, data: GameData, ranged: boolean): number {
  if (unit.isHero && unit.heroId) {
    const hero = data.heroes[unit.heroId]
    const base = hero?.strength ?? 20
    return base + (unit.level - 1) * 3
  }
  const def = data.units[unit.defId]
  if (!def) return 10
  const base = ranged && def.rangedStrength > 0 ? def.rangedStrength : def.strength
  // Cada promoção de combate dá +12% de força base; as de efeito próprio não somam força
  const genericCount = unit.promotions.filter(pid => !OWN_EFFECT_PROMOTIONS.has(pid)).length
  const promoMult = 1 + genericCount * 0.12
  return base * promoMult
}

/** Alcance de ataque efetivo (Artilheiro Veterano soma +1). Heróis lutam corpo a corpo. */
export function getUnitAttackRange(unit: UnitState, data: GameData): number {
  if (unit.isHero) return 1
  const base = data.units[unit.defId]?.range ?? 1
  if (base <= 0) return base
  return base + (unit.promotions.includes('artilheiro') ? 1 : 0)
}

/** Terreno aberto para o bônus de distância contra infantaria: sem floresta, colina/serra nem fortificação. */
export function isOpenTerrain(state: GameState, tile: HexTile): boolean {
  if (tile.nativeForest && !tile.deforested) return false
  if (tile.relief !== 'plano') return false
  if (tile.fortLevel > 0) return false
  const city = tile.cityId ? state.cities[tile.cityId] : undefined
  if (city && coordKey(city.coord) === coordKey(tile) && city.fortificationLevel > 0) return false
  return true
}

/**
 * Triângulo terrestre: infantaria > cavalaria > distância e cerco; distância > infantaria em terreno aberto;
 * cerco é fraco contra unidades. Vale para o atacante e para o defensor no contra-ataque.
 */
export function getClassMatchup(
  state: GameState,
  ownClass: UnitClass | undefined,
  otherClass: UnitClass | undefined,
  otherTile: HexTile,
): { bonus: number; label?: string } {
  if (!ownClass || !otherClass) return { bonus: 0 }
  let bonus = 0
  let label: string | undefined
  if (ownClass === 'infantaria' && otherClass === 'cavalaria') {
    bonus += CLASS_TRIANGLE.infantryVsCavalry
    label = `Infantaria contra cavalaria +${Math.round(CLASS_TRIANGLE.infantryVsCavalry * 100)}%`
  } else if (ownClass === 'cavalaria' && (otherClass === 'distancia' || otherClass === 'cerco')) {
    bonus += CLASS_TRIANGLE.cavalryVsRangedSiege
    label = `Cavalaria contra ${otherClass === 'cerco' ? 'cerco' : 'distância'} +${Math.round(CLASS_TRIANGLE.cavalryVsRangedSiege * 100)}%`
  } else if (ownClass === 'distancia' && otherClass === 'infantaria' && isOpenTerrain(state, otherTile)) {
    bonus += CLASS_TRIANGLE.rangedVsInfantryOpen
    label = `Distância contra infantaria em campo aberto +${Math.round(CLASS_TRIANGLE.rangedVsInfantryOpen * 100)}%`
  } else if (ownClass === 'cerco') {
    bonus += CLASS_TRIANGLE.siegeVsUnits
    label = `Cerco contra unidades ${Math.round(CLASS_TRIANGLE.siegeVsUnits * 100)}%`
  }
  return { bonus, label }
}

export function hasAdjacentGeneralHero(state: GameState, unit: UnitState, data: GameData): boolean {
  for (const other of Object.values(state.units)) {
    if (other.ownerId !== unit.ownerId || !other.isHero || !other.heroId) continue
    const hero = data.heroes[other.heroId]
    if (hero?.heroClass === 'general' && hexDistance(other.coord, unit.coord) <= 1) {
      return true
    }
  }
  return false
}

export function countFlankingAllies(state: GameState, attacker: UnitState, targetCoord: { q: number; r: number }): number {
  let count = 0
  for (const nb of hexNeighbors(targetCoord)) {
    const k = coordKey(nb)
    for (const u of Object.values(state.units)) {
      if (u.id !== attacker.id && u.ownerId === attacker.ownerId && !u.isHero && coordKey(u.coord) === k) {
        count += 1
      }
    }
  }
  return count
}

export function crossesRiver(fromTile: HexTile, toTile: HexTile): boolean {
  const dir = hexDirectionIndex(fromTile, toTile)
  if (dir < 0) return false
  return fromTile.riverEdges.includes(dir)
}

export function getPlayerById(state: GameState, id: string): PlayerState | undefined {
  return state.players.find(p => p.id === id)
}

export function getPlayerLeaderHero(player: PlayerState | undefined, data: GameData) {
  if (!player) return undefined
  const tribe = data.tribes[player.tribeId]
  return tribe ? data.heroes[tribe.heroId] : undefined
}

/**
 * Retorna a unidade militar (ou herói) guarnecida em cima da cidade.
 * Regra: enquanto houver unidade militar defendendo sobre a cidade, o combate ocorre
 * primeiro contra essa guarnição antes de reduzir o HP da cidade.
 */
export function getCityGarrisonMilitaryUnit(
  state: GameState,
  city: CityState,
  data: GameData,
): UnitState | undefined {
  const cityKey = coordKey(city.coord)
  const defenders = Object.values(state.units).filter(u => {
    if (u.ownerId !== city.ownerId || coordKey(u.coord) !== cityKey || u.hp <= 0) return false
    if (u.isHero) return true
    const def = data.units[u.defId]
    return Boolean(def && (def.strength > 0 || def.rangedStrength > 0))
  })
  // Prioriza tropa militar regular sobre herói quando ambos ocupam a cidade
  return defenders.find(u => !u.isHero) ?? defenders[0]
}

function getDishAttackBonus(player: PlayerState | undefined, unitClass: string, data: GameData): number {
  if (!player) return 0
  let bonus = 0
  for (const active of player.activeDishes) {
    const rec = data.recipes[active.recipeId]
    if (!rec) continue
    if (rec.effectType === 'cavalry_strength' && unitClass === 'cavalaria') {
      bonus += rec.effectValue > 1 ? rec.effectValue / 100 : rec.effectValue
    }
  }
  return bonus
}

function getDishDefenseBonus(player: PlayerState | undefined, inOwnTerritory: boolean, data: GameData): number {
  if (!player || !inOwnTerritory) return 0
  let bonus = 0
  for (const active of player.activeDishes) {
    const rec = data.recipes[active.recipeId]
    if (!rec) continue
    if (rec.effectType === 'defense') {
      bonus += rec.effectValue > 1 ? rec.effectValue / 100 : rec.effectValue
    }
  }
  return bonus
}

export function areHistoricalRivals(tribeAId: string, tribeBId: string, data: GameData): boolean {
  const ta = data.tribes[tribeAId]
  const tb = data.tribes[tribeBId]
  return Boolean(ta?.rivalTribeIds.includes(tribeBId) || tb?.rivalTribeIds.includes(tribeAId))
}

export function previewUnitCombat(
  state: GameState,
  attacker: UnitState,
  defender: UnitState,
  data: GameData,
): CombatPreview {
  const attDef = attacker.isHero ? null : data.units[attacker.defId]
  const dist = hexDistance(attacker.coord, defender.coord)
  const attackRange = getUnitAttackRange(attacker, data)
  const isRanged = attackRange > 1 && dist > 1

  if (attacker.hasAttacked && !attacker.extraAttackAvailable) {
    return {
      attackerStrength: 0,
      defenderStrength: 0,
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: [],
      canAttack: false,
      reason: 'Esta unidade já atacou neste turno.',
    }
  }
  if (dist > attackRange || dist === 0) {
    return {
      attackerStrength: 0,
      defenderStrength: 0,
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: [],
      canAttack: false,
      reason: 'Alvo fora do alcance.',
    }
  }
  if ((attDef && attDef.strength === 0 && attDef.rangedStrength === 0) && !attacker.isHero) {
    return {
      attackerStrength: 0,
      defenderStrength: 0,
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: [],
      canAttack: false,
      reason: 'Unidade de apoio não pode atacar.',
    }
  }

  const fromTile = state.tiles[coordKey(attacker.coord)]!
  const toTile = state.tiles[coordKey(defender.coord)]!
  const toBiome = data.biomes[toTile.biome]
  const defDef = defender.isHero ? null : data.units[defender.defId]
  const attPlayer = getPlayerById(state, attacker.ownerId)
  const defPlayer = getPlayerById(state, defender.ownerId)
  const defTribe = defPlayer ? data.tribes[defPlayer.tribeId] : undefined

  const attMods: string[] = []
  const defMods: string[] = []

  let attMult = 1
  let defMult = 1

  // Flanqueamento (+10% por aliado adjacente ao alvo)
  const flankers = countFlankingAllies(state, attacker, defender.coord)
  if (flankers > 0) {
    const perAlly = attacker.promotions.includes('flanco') ? 0.2 : 0.1
    attMult += flankers * perAlly
    attMods.push(
      `${perAlly > 0.1 ? 'Manobra de Flanco' : 'Flanqueamento'} +${Math.round(flankers * perAlly * 100)}%`,
    )
  }

  // Triângulo terrestre (multiplicador do atacante; o do defensor entra no contra-ataque)
  const attMatchup = getClassMatchup(state, attDef?.unitClass, defDef?.unitClass, toTile)
  if (attMatchup.bonus !== 0 && attMatchup.label) {
    attMult += attMatchup.bonus
    attMods.push(attMatchup.label)
  }

  // Atravessar rio (-25% corpo a corpo)
  if (!isRanged && dist === 1 && crossesRiver(fromTile, toTile) && !attDef?.ignoresRiverPenalty) {
    attMult -= 0.25
    attMods.push('Atravessando rio -25%')
  }

  // Pampa / Pantanal alagado para cavalaria
  if (attDef?.unitClass === 'cavalaria') {
    if (toTile.seasonalState === 'alagado') {
      attMult -= 0.15
      attMods.push('Terreno alagado -15%')
    } else if (toBiome && toBiome.cavalryBonus > 0) {
      attMult += toBiome.cavalryBonus
      attMods.push(`Carga no ${toBiome.name} +${Math.round(toBiome.cavalryBonus * 100)}%`)
    }
  }

  // Cozinha regional
  const attDish = getDishAttackBonus(attPlayer, attDef?.unitClass ?? 'infantaria', data)
  if (attDish > 0) {
    attMult += attDish
    attMods.push(`Cozinha regional +${Math.round(attDish * 100)}%`)
  }
  const defDish = getDishDefenseBonus(defPlayer, toTile.ownerId === defender.ownerId, data)
  if (defDish > 0) {
    defMult += defDish
    defMods.push(`Cozinha regional +${Math.round(defDish * 100)}%`)
  }

  // Aura de herói General (+15%)
  if (hasAdjacentGeneralHero(state, attacker, data)) {
    attMult += 0.15
    attMods.push('Herói General +15%')
  }
  if (hasAdjacentGeneralHero(state, defender, data)) {
    defMult += 0.15
    defMods.push('Herói General +15%')
  }

  // Terreno defensivo (+25% floresta/colina/serra)
  if (toBiome && toBiome.defenseBonus > 0 && (!toTile.deforested || toTile.relief === 'serra')) {
    defMult += toBiome.defenseBonus
    defMods.push(`${toBiome.name} +${Math.round(toBiome.defenseBonus * 100)}%`)
  }
  if (toTile.relief === 'colina' || toTile.relief === 'serra') {
    defMult += 0.25
    defMods.push(`${toTile.relief === 'serra' ? 'Serra' : 'Colina'} +25%`)
  }
  if (toTile.fortLevel > 0) {
    const fortBonus = toTile.fortLevel * 0.2
    defMult += fortBonus
    defMods.push(`Forte +${Math.round(fortBonus * 100)}%`)
  }
  if (defender.fortified) {
    const trench = defender.promotions.includes('trinchera')
    defMult += trench ? 0.4 : 0.2
    defMods.push(trench ? 'Trincheira +40%' : 'Fortificado +20%')
  }
  if (defender.promotions.includes('guarda_mata') && toTile.nativeForest && !toTile.deforested) {
    defMult += 0.25
    defMods.push('Guarda da Mata +25%')
  }
  // Cobertura de cidade quando a unidade está guarnecida protegendo a própria cidade
  const defCity = toTile.cityId ? state.cities[toTile.cityId] : undefined
  if (defCity && defCity.ownerId === defender.ownerId) {
    const cityCover = 0.15 + defCity.fortificationLevel * 0.1
    defMult += cityCover
    defMods.push(`Guarnição em ${defCity.name} +${Math.round(cityCover * 100)}%`)
  }
  if (attacker.promotions.includes('carga') && toTile.relief === 'plano') {
    attMult += 0.15
    attMods.push('Carga Impetuosa +15%')
  }
  if (attacker.promotions.includes('tiro_preciso') && isRanged) {
    attMult += 0.15
    attMods.push('Tiro Preciso +15%')
  }
  if (attacker.promotions.includes('abordagem') && attDef?.naval) {
    attMult += 0.15
    attMods.push('Abordagem +15%')
  }
  if (defender.promotions.includes('disciplina') || defender.promotions.includes('cobertura') || defender.promotions.includes('casco_reforcado')) {
    defMult += 0.15
    defMods.push('Promoção defensiva +15%')
  }

  // === Sistema de Batalha & Balanceamento Naval ===
  const attRole = attDef?.navalRole
  const defRole = defDef?.navalRole
  const isOpenOceanTile = (tile: HexTile): boolean =>
    tile.biome === 'agua' &&
    !tile.navigableRiver &&
    hexNeighbors(tile).every(nb => {
      const nt = state.tiles[coordKey(nb)]
      return !nt || nt.biome === 'agua'
    })

  if (attDef?.naval) {
    // Triângulo Tático Naval (Submarino > Capital/Porta-Aviões > Escolta > Submarino)
    if (defDef?.naval) {
      if (attRole === 'submarino' && (defRole === 'capital' || defRole === 'porta_avioes')) {
        attMult += 0.35
        attMods.push('Torpedo anti-capital +35%')
      } else if (attRole === 'escolta' && defRole === 'submarino') {
        attMult += 0.35
        attMods.push('Guerra antissubmarino +35%')
      } else if (attRole === 'capital' && (defRole === 'escolta' || defRole === 'fluvial')) {
        attMult += 0.25
        attMods.push('Artilharia naval pesada +25%')
      } else if (attRole === 'porta_avioes' && defRole !== 'submarino' && isRanged) {
        attMult += 0.2
        attMods.push('Ataque aeronaval +20%')
      }

      // Vulnerabilidades táticas em defesa naval
      if (defRole === 'submarino' && attRole === 'escolta') {
        defMult -= 0.2
        defMods.push('Submarino exposto a escolta -20%')
      }
      if (defRole === 'porta_avioes' && dist === 1) {
        defMult -= 0.15
        defMods.push('Porta-Aviões em combate direto -15%')
      }
      // Vantagem de alto-mar contra embarcações fluviais rasas
      if (defRole === 'fluvial' && attRole !== 'fluvial' && isOpenOceanTile(toTile)) {
        attMult += 0.15
        attMods.push('Vantagem em alto-mar +15%')
      }
    } else {
      // Navio contra unidade terrestre
      if (toTile.biome === 'agua' && !toTile.navigableRiver) {
        defMult -= 0.25
        defMods.push('Tropa embarcada vulnerável -25%')
      } else if (toTile.nativeForest && !toTile.deforested && isRanged) {
        attMult -= 0.1
        attMods.push('Cobertura costeira de mata -10%')
      }
    }

    // Domínio fluvial (+20% em rios navegáveis)
    if (attRole === 'fluvial' && (fromTile.navigableRiver || toTile.navigableRiver)) {
      attMult += 0.2
      attMods.push('Domínio fluvial +20%')
    }
  }
  if (defDef?.naval && defRole === 'fluvial' && toTile.navigableRiver) {
    defMult += 0.2
    defMods.push('Defesa fluvial +20%')
  }

  // Bônus defensivo de tribo (Alagoas em serra, Sergipe em território próprio)
  if (defTribe?.bonus.kind === 'serra_defense_and_quilombo' && toTile.relief === 'serra') {
    defMult += defTribe.bonus.value
    defMods.push(`${defTribe.name} na Serra +${Math.round(defTribe.bonus.value * 100)}%`)
  }
  if (defTribe?.bonus.kind === 'home_territory_defense' && toTile.ownerId === defender.ownerId) {
    defMult += defTribe.bonus.value
    defMods.push(`Território próprio +${Math.round(defTribe.bonus.value * 100)}%`)
  }

  // Traço Estratégico do Herói Líder da tribo (atacante e defensor)
  const attLeader = getPlayerLeaderHero(attPlayer, data)
  const attStrat = attLeader?.strategyTrait
  if (attStrat) {
    if (attStrat.kind === 'attack_bonus_pct') {
      attMult += attStrat.value
      attMods.push(`${attStrat.name} +${Math.round(attStrat.value * 100)}%`)
    } else if (attStrat.kind === 'cavalry_attack_pct' && attDef?.unitClass === 'cavalaria') {
      attMult += attStrat.value
      attMods.push(`${attStrat.name} +${Math.round(attStrat.value * 100)}%`)
    } else if (attStrat.kind === 'ranged_attack_pct' && (attDef?.unitClass === 'distancia' || isRanged)) {
      attMult += attStrat.value
      attMods.push(`${attStrat.name} +${Math.round(attStrat.value * 100)}%`)
    } else if (attStrat.kind === 'naval_combat_pct' && attDef?.naval) {
      attMult += attStrat.value
      attMods.push(`${attStrat.name} +${Math.round(attStrat.value * 100)}%`)
    } else if (
      attStrat.kind === 'forest_combat_pct' &&
      ((fromTile.nativeForest && !fromTile.deforested) || (toTile.nativeForest && !toTile.deforested))
    ) {
      attMult += attStrat.value
      attMods.push(`${attStrat.name} +${Math.round(attStrat.value * 100)}%`)
    }
  }
  const defLeader = getPlayerLeaderHero(defPlayer, data)
  const defStrat = defLeader?.strategyTrait
  if (defStrat) {
    if (defStrat.kind === 'home_defense_pct' && toTile.ownerId === defender.ownerId) {
      defMult += defStrat.value
      defMods.push(`${defStrat.name} +${Math.round(defStrat.value * 100)}%`)
    } else if (defStrat.kind === 'naval_combat_pct' && defDef?.naval) {
      defMult += defStrat.value
      defMods.push(`${defStrat.name} +${Math.round(defStrat.value * 100)}%`)
    } else if (defStrat.kind === 'forest_combat_pct' && toTile.nativeForest && !toTile.deforested) {
      defMult += defStrat.value
      defMods.push(`${defStrat.name} +${Math.round(defStrat.value * 100)}%`)
    }
  }

  // Curupira: floresta preservada dá defesa extra
  for (const enc of Object.values(state.enchanted)) {
    if (enc.active && enc.defId === 'curupira' && hexDistance(enc.coord, defender.coord) <= 2 && toTile.nativeForest && !toTile.deforested) {
      defMult += 0.15
      defMods.push('Proteção do Curupira +15%')
      break
    }
    if (enc.defId === 'curupira' && enc.pactOwnerId === defender.ownerId && toTile.nativeForest && !toTile.deforested) {
      defMult += 0.2
      defMods.push('Pacto do Curupira +20%')
      break
    }
  }
  // Iara aliada protege unidades da tribo em rios
  for (const enc of Object.values(state.enchanted)) {
    if (enc.defId === 'iara' && enc.pactOwnerId === defender.ownerId && (toTile.navigableRiver || toTile.riverEdges.length > 0)) {
      defMult += 0.2
      defMods.push('Proteção da Iara +20%')
      break
    }
  }

  const attBase = getUnitEffectiveBaseStrength(attacker, data, isRanged)
  const defBase = Math.max(4, getUnitEffectiveBaseStrength(defender, data, false))

  const attHpFactor = 0.5 + 0.5 * (attacker.hp / attacker.maxHp)
  const defHpFactor = 0.5 + 0.5 * (defender.hp / defender.maxHp)

  const attStrength = Math.max(1, attBase * Math.max(0.4, attMult) * attHpFactor)
  const defStrength = Math.max(1, defBase * Math.max(0.4, defMult) * defHpFactor)

  // Contra-ataque: 80% da força do defensor, com o triângulo de classes a favor ou contra ele
  const counterMatchup = getClassMatchup(state, defDef?.unitClass, attDef?.unitClass, fromTile)
  if (!isRanged && counterMatchup.bonus !== 0 && counterMatchup.label) {
    defMods.push(`No contra-ataque: ${counterMatchup.label}`)
  }
  // Doutrina do Sul (Fronteira Armada): o defensor contra-ataca com a força inteira
  const fronteiraArmada = playerHasDoctrine(getPlayerById(state, defender.ownerId), data, 'sul')
  if (!isRanged && fronteiraArmada) defMods.push('Fronteira Armada: contra-ataque com 100% da força')
  const counterFactor = fronteiraArmada ? SUL_COUNTER_ATTACK_FACTOR : COUNTER_ATTACK_FACTOR
  const counterStrength = Math.max(1, defStrength * counterFactor * Math.max(0.4, 1 + counterMatchup.bonus))

  const expectedDefenderDamage = Math.max(5, Math.round(30 * Math.exp(0.04 * (attStrength - defStrength))))
  const expectedAttackerDamage = isRanged
    ? 0
    : Math.max(3, Math.round(30 * Math.exp(0.04 * (counterStrength - attStrength))))

  return {
    attackerStrength: Math.round(attStrength * 10) / 10,
    defenderStrength: Math.round(defStrength * 10) / 10,
    expectedAttackerDamage,
    expectedDefenderDamage,
    attackerModifiers: attMods,
    defenderModifiers: defMods,
    canAttack: true,
    defenderCounterStrength: Math.round(counterStrength * 10) / 10,
  }
}

export function resolveUnitCombat(
  state: GameState,
  attacker: UnitState,
  defender: UnitState,
  data: GameData,
): {
  preview: CombatPreview
  attackerDamage: number
  defenderDamage: number
  defenderKilled: boolean
  attackerKilled: boolean
  isRivalBattle: boolean
  splash?: { unitId: string; damage: number; killed: boolean }
} {
  const preview = previewUnitCombat(state, attacker, defender, data)
  const roll1 = nextFloat(state.rngState, 0.9, 1.1)
  state.rngState = roll1.nextState
  const roll2 = nextFloat(state.rngState, 0.9, 1.1)
  state.rngState = roll2.nextState

  const defenderDamage = Math.max(4, Math.round(preview.expectedDefenderDamage * roll1.value))
  const attackerDamage = preview.expectedAttackerDamage > 0
    ? Math.max(2, Math.round(preview.expectedAttackerDamage * roll2.value))
    : 0

  defender.hp = Math.max(0, defender.hp - defenderDamage)
  if (defender.hp > 0 && attackerDamage > 0) {
    attacker.hp = Math.max(0, attacker.hp - attackerDamage)
  } else if (defender.hp === 0 && attackerDamage > 0) {
    // Contra-ataque reduzido ao cair
    attacker.hp = Math.max(1, attacker.hp - Math.round(attackerDamage * 0.5))
  }

  // Experiência (em dobro em rivalidade histórica)
  const attPlayer = getPlayerById(state, attacker.ownerId)
  const defPlayer = getPlayerById(state, defender.ownerId)
  const isRivalBattle = Boolean(attPlayer && defPlayer && areHistoricalRivals(attPlayer.tribeId, defPlayer.tribeId, data))
  const xpMult = isRivalBattle ? 2 : 1

  const defenderKilled = defender.hp <= 0
  const attackerKilled = attacker.hp <= 0
  const attXpBonus = getPlayerLeaderHero(attPlayer, data)?.strategyTrait?.kind === 'xp_gain_pct'
    ? 1 + (getPlayerLeaderHero(attPlayer, data)?.strategyTrait?.value ?? 0)
    : 1
  const defXpBonus = getPlayerLeaderHero(defPlayer, data)?.strategyTrait?.kind === 'xp_gain_pct'
    ? 1 + (getPlayerLeaderHero(defPlayer, data)?.strategyTrait?.value ?? 0)
    : 1

  if (!attackerKilled) {
    grantUnitXp(attacker, Math.round((defenderKilled ? 15 : 8) * xpMult * attXpBonus))
  }
  if (!defenderKilled) {
    grantUnitXp(defender, Math.round(6 * xpMult * defXpBonus))
  }

  // Saraivada: o ataque atinge também 1 inimigo adjacente ao alvo com 40% do dano
  let splash: { unitId: string; damage: number; killed: boolean } | undefined
  if (attacker.promotions.includes('saraivada')) {
    const victim = Object.values(state.units)
      .filter(
        u =>
          u.id !== defender.id &&
          !u.isHero &&
          u.ownerId === defender.ownerId &&
          u.hp > 0 &&
          hexDistance(u.coord, defender.coord) === 1,
      )
      .sort((a, b) => a.hp - b.hp || a.id.localeCompare(b.id))[0]
    if (victim) {
      const dmg = Math.max(1, Math.round(defenderDamage * SARAIVADA_SPLASH))
      victim.hp = Math.max(0, victim.hp - dmg)
      splash = { unitId: victim.id, damage: dmg, killed: victim.hp <= 0 }
    }
  }

  return { preview, attackerDamage, defenderDamage, defenderKilled, attackerKilled, isRivalBattle, splash }
}

export function getCityDefenseStrength(state: GameState, city: CityState, data: GameData): number {
  let defense = 14 + city.population * 2
  const fortBonusMap: Record<number, number> = { 0: 0, 1: 5, 2: 10, 3: 20, 4: 30 }
  defense += fortBonusMap[city.fortificationLevel] ?? 0

  const owner = getPlayerById(state, city.ownerId)
  const tribe = owner ? data.tribes[owner.tribeId] : undefined
  // Espírito Santo: cidades costeiras +5 força defensiva
  if (tribe?.bonus.kind === 'coastal_city_defense') {
    const isCoastal = hexNeighbors(city.coord).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua')
    if (isCoastal) defense += tribe.bonus.value
  }
  const leaderStrat = getPlayerLeaderHero(owner, data)?.strategyTrait
  if (leaderStrat?.kind === 'city_defense_flat') {
    defense += leaderStrat.value
  }
  // Unidade guarnecida na cidade reforça defesa
  const garrison = Object.values(state.units).find(
    u => u.ownerId === city.ownerId && !u.isHero && coordKey(u.coord) === coordKey(city.coord),
  )
  if (garrison) {
    defense += Math.round(getUnitEffectiveBaseStrength(garrison, data, false) * 0.35)
  }
  return defense
}

export function isCitySurrounded(state: GameState, city: CityState): boolean {
  const landNeighbors = hexNeighbors(city.coord).filter(nb => {
    const t = state.tiles[coordKey(nb)]
    return t && t.biome !== 'agua'
  })
  if (landNeighbors.length === 0) return false
  let enemyControlled = 0
  for (const nb of landNeighbors) {
    const nbKey = coordKey(nb)
    const hasHostileNearby = Object.values(state.units).some(u => {
      if (u.ownerId === city.ownerId || u.isHero) return false
      return coordKey(u.coord) === nbKey || hexDistance(u.coord, nb) === 1
    })
    if (hasHostileNearby) enemyControlled += 1
  }
  return enemyControlled >= Math.ceil(landNeighbors.length * 0.6)
}

export function previewCityAttack(
  state: GameState,
  attacker: UnitState,
  city: CityState,
  data: GameData,
): CombatPreview {
  const attDef = attacker.isHero ? null : data.units[attacker.defId]
  const dist = hexDistance(attacker.coord, city.coord)
  const attackRange = getUnitAttackRange(attacker, data)
  const isRanged = attackRange > 1 && dist > 1

  if (attacker.hasAttacked && !attacker.extraAttackAvailable) {
    return {
      attackerStrength: 0,
      defenderStrength: 0,
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: [],
      canAttack: false,
      reason: 'Esta unidade já atacou neste turno.',
    }
  }
  if (dist > attackRange || dist === 0) {
    return {
      attackerStrength: 0,
      defenderStrength: 0,
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: [],
      canAttack: false,
      reason: 'Cidade fora do alcance.',
    }
  }
  // Regra de Guarnição: se existe uma unidade militar sobre a cidade, a batalha é primeiro com ela!
  const garrison = getCityGarrisonMilitaryUnit(state, city, data)
  if (garrison) {
    const garrisonName = garrison.isHero
      ? (data.heroes[garrison.heroId ?? '']?.name ?? 'Herói')
      : (data.units[garrison.defId]?.name ?? garrison.defId)
    return {
      attackerStrength: 0,
      defenderStrength: getCityDefenseStrength(state, city, data),
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: [`Protegida por guarnição: ${garrisonName}`],
      canAttack: false,
      reason: `Derrote primeiro ${garrisonName} guarnecido sobre ${city.name} antes de atacar a cidade.`,
    }
  }
  // Fortaleza nível 4: imune a ataque sem unidade de cerco ou navio capital/porta-aviões enquanto tiver muralha
  const canBreachLevel4 =
    attDef?.unitClass === 'cerco' ||
    attDef?.navalRole === 'capital' ||
    attDef?.navalRole === 'porta_avioes'
  if (city.fortificationLevel === 4 && city.wallHp > 0 && !canBreachLevel4) {
    return {
      attackerStrength: 0,
      defenderStrength: getCityDefenseStrength(state, city, data),
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: ['Fortaleza Abaluartada: requer cerco ou navio capital'],
      canAttack: false,
      reason: 'Fortaleza abaluartada é imune sem unidade de cerco ou navio capital.',
    }
  }

  let attStrength = getUnitEffectiveBaseStrength(attacker, data, isRanged)
  const attMods: string[] = []
  const defMods: string[] = []
  if (attDef?.unitClass === 'cerco') {
    const siegeMult = 1 + (attDef.siegeBonus ?? 0.6)
    attStrength *= siegeMult
    attMods.push(`Cerco +${Math.round((siegeMult - 1) * 100)}%`)
  }
  if (attDef?.naval && (attDef.coastalBombardBonus ?? 0) > 0) {
    const bonus = attDef.coastalBombardBonus ?? 0
    attStrength *= 1 + bonus
    attMods.push(`Bombardeio naval +${Math.round(bonus * 100)}%`)
  }
  if (attacker.promotions.includes('demolicao') || attacker.promotions.includes('assalto') || attacker.promotions.includes('bombardeio_costa')) {
    attStrength *= 1.2
    attMods.push('Promoção anti-cidade +20%')
  }
  if (hasAdjacentGeneralHero(state, attacker, data)) {
    attStrength *= 1.15
    attMods.push('Herói General +15%')
  }
  const attPlayer = getPlayerById(state, attacker.ownerId)
  const attLeaderStrat = getPlayerLeaderHero(attPlayer, data)?.strategyTrait
  if (attLeaderStrat?.kind === 'siege_city_pct') {
    attStrength *= 1 + attLeaderStrat.value
    attMods.push(`${attLeaderStrat.name} +${Math.round(attLeaderStrat.value * 100)}%`)
  } else if (attLeaderStrat?.kind === 'attack_bonus_pct') {
    attStrength *= 1 + attLeaderStrat.value
    attMods.push(`${attLeaderStrat.name} +${Math.round(attLeaderStrat.value * 100)}%`)
  }
  if (!attacker.ignoreCityPenaltyTurns && !canBreachLevel4 && city.wallHp > 0) {
    attStrength *= 0.8
    attMods.push('Muralha da cidade -20%')
  }

  const cityDefense = getCityDefenseStrength(state, city, data)
  if (city.fortificationLevel > 0) {
    defMods.push(`Fortificação Nível ${city.fortificationLevel}`)
  }

  const expectedDefenderDamage = Math.max(5, Math.round(28 * Math.exp(0.035 * (attStrength - cityDefense))))
  const expectedAttackerDamage = isRanged
    ? 0
    : Math.max(4, Math.round(26 * Math.exp(0.035 * (cityDefense - attStrength))))

  return {
    attackerStrength: Math.round(attStrength * 10) / 10,
    defenderStrength: cityDefense,
    expectedAttackerDamage,
    expectedDefenderDamage,
    attackerModifiers: attMods,
    defenderModifiers: defMods,
    canAttack: true,
  }
}

export function grantUnitXp(unit: UnitState, xpGain: number): void {
  unit.xp += xpGain
  const maxLevel = unit.isHero ? 5 : 4
  while (unit.level < maxLevel && unit.xp >= unit.level * 25) {
    unit.xp -= unit.level * 25
    unit.level += 1
  }
}
