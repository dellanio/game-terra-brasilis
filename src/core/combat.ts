import { coordKey, hexDirectionIndex, hexDistance, hexNeighbors } from './hex'
import { nextFloat } from './rng'
import type {
  CityState,
  CombatPreview,
  GameData,
  GameState,
  HexTile,
  PlayerState,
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
    { id: 'guarda_mata', name: 'Guarda da Mata', branch: 'defensiva', description: '+15% defesa em florestas e colinas.' },
  ],
  distancia: [
    { id: 'tiro_preciso', name: 'Tiro Preciso', branch: 'ofensiva', description: '+15% força em ataques à distância.' },
    { id: 'saraivada', name: 'Saraivada', branch: 'ofensiva', description: '+20% contra unidades fortificadas ou em cidades.' },
    { id: 'cobertura', name: 'Cobertura', branch: 'defensiva', description: '+20% defesa contra contra-ataques.' },
  ],
  cavalaria: [
    { id: 'carga', name: 'Carga Impetuosa', branch: 'ofensiva', description: '+15% força no ataque em campo aberto.' },
    { id: 'flanco', name: 'Manobra de Flanco', branch: 'ofensiva', description: '+15% bônus de flanqueamento.' },
    { id: 'resistencia', name: 'Resistência de Campanha', branch: 'defensiva', description: '+15% defesa em terreno próprio.' },
  ],
  cerco: [
    { id: 'demolicao', name: 'Demolição', branch: 'ofensiva', description: '+25% dano contra muralhas e cidades.' },
    { id: 'artilheiro', name: 'Artilheiro Veterano', branch: 'ofensiva', description: '+15% força geral em bombardeios.' },
    { id: 'trinchera', name: 'Trincheira', branch: 'defensiva', description: '+20% defesa contra ataques inimigos.' },
  ],
  naval: [
    { id: 'abordagem', name: 'Abordagem', branch: 'ofensiva', description: '+15% força em combate naval.' },
    { id: 'bombardeio_costa', name: 'Bombardeio Costeiro', branch: 'ofensiva', description: '+20% dano contra cidades.' },
    { id: 'casco_reforcado', name: 'Casco Reforçado', branch: 'defensiva', description: '+20% defesa naval.' },
  ],
  apoio: [
    { id: 'batedor_nato', name: 'Batedor Nato', branch: 'defensiva', description: '+15% defesa em terrenos difíceis.' },
    { id: 'marcha_rapida', name: 'Marcha Rápida', branch: 'ofensiva', description: '+12% força base.' },
  ],
}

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
  // Cada promoção dá +12% ou bônus específico
  const promoMult = 1 + unit.promotions.length * 0.12
  return base * promoMult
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
  const attackRange = attacker.isHero ? 1 : (attDef?.range ?? 1)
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
    attMult += flankers * 0.1
    attMods.push(`Flanqueamento +${flankers * 10}%`)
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
    defMult += 0.2
    defMods.push('Fortificado +20%')
  }
  if (attacker.promotions.includes('carga') && toTile.relief === 'plano') {
    attMult += 0.15
    attMods.push('Carga Impetuosa +15%')
  }
  if (attacker.promotions.includes('tiro_preciso') && isRanged) {
    attMult += 0.15
    attMods.push('Tiro Preciso +15%')
  }
  if (defender.promotions.includes('disciplina') || defender.promotions.includes('cobertura') || defender.promotions.includes('casco_reforcado')) {
    defMult += 0.15
    defMods.push('Promoção defensiva +15%')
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

  const expectedDefenderDamage = Math.max(5, Math.round(30 * Math.exp(0.04 * (attStrength - defStrength))))
  const expectedAttackerDamage = isRanged
    ? 0
    : Math.max(3, Math.round(30 * Math.exp(0.04 * (defStrength - attStrength))))

  return {
    attackerStrength: Math.round(attStrength * 10) / 10,
    defenderStrength: Math.round(defStrength * 10) / 10,
    expectedAttackerDamage,
    expectedDefenderDamage,
    attackerModifiers: attMods,
    defenderModifiers: defMods,
    canAttack: true,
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

  if (!attackerKilled) {
    grantUnitXp(attacker, (defenderKilled ? 15 : 8) * xpMult)
  }
  if (!defenderKilled) {
    grantUnitXp(defender, 6 * xpMult)
  }

  return { preview, attackerDamage, defenderDamage, defenderKilled, attackerKilled, isRivalBattle }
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
  const attackRange = attacker.isHero ? 1 : (attDef?.range ?? 1)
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
  // Fortaleza nível 4: imune a ataque sem unidade de cerco enquanto tiver muralha
  if (city.fortificationLevel === 4 && city.wallHp > 0 && attDef?.unitClass !== 'cerco') {
    return {
      attackerStrength: 0,
      defenderStrength: getCityDefenseStrength(state, city, data),
      expectedAttackerDamage: 0,
      expectedDefenderDamage: 0,
      attackerModifiers: [],
      defenderModifiers: ['Fortaleza Abaluartada: requer unidade de cerco'],
      canAttack: false,
      reason: 'Fortaleza abaluartada é imune sem unidade de cerco.',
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
  if (attacker.promotions.includes('demolicao') || attacker.promotions.includes('assalto') || attacker.promotions.includes('bombardeio_costa')) {
    attStrength *= 1.2
    attMods.push('Promoção anti-cidade +20%')
  }
  if (hasAdjacentGeneralHero(state, attacker, data)) {
    attStrength *= 1.15
    attMods.push('Herói General +15%')
  }
  if (!attacker.ignoreCityPenaltyTurns && attDef?.unitClass !== 'cerco' && city.wallHp > 0) {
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
