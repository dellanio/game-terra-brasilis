import type {
  BiomeDef,
  BuildingDef,
  DistrictDef,
  EnchantedDef,
  FestivalDef,
  GameData,
  HeroDef,
  RecipeDef,
  ResourceDef,
  ScenarioDef,
  TechDef,
  TribeDef,
  UnitDef,
  WonderDef,
  Yields,
} from '../types'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`[Schema] ${msg}`)
}

function assertObject(val: unknown, ctx: string): Record<string, unknown> {
  assert(val !== null && typeof val === 'object' && !Array.isArray(val), `${ctx} deve ser um objeto`)
  return val as Record<string, unknown>
}

function assertString(val: unknown, ctx: string): string {
  assert(typeof val === 'string' && val.length > 0, `${ctx} deve ser string não vazia`)
  return val
}

function assertNumber(val: unknown, ctx: string): number {
  assert(typeof val === 'number' && Number.isFinite(val), `${ctx} deve ser número finito`)
  return val
}

function assertYields(val: unknown, ctx: string): Yields {
  const o = assertObject(val, ctx)
  return {
    food: assertNumber(o.food, `${ctx}.food`),
    production: assertNumber(o.production, `${ctx}.production`),
    gold: assertNumber(o.gold, `${ctx}.gold`),
    science: assertNumber(o.science, `${ctx}.science`),
  }
}

function indexById<T extends { readonly id: string }>(
  items: readonly T[],
  label: string,
): Record<string, T> {
  const map: Record<string, T> = {}
  for (const item of items) {
    assertString(item.id, `${label}.id`)
    assert(!map[item.id], `${label}: id duplicado "${item.id}"`)
    map[item.id] = item
  }
  return map
}

export interface RawGameDataInput {
  biomes: unknown
  resources: unknown
  units: unknown
  heroes: unknown
  tribes: unknown
  technologies: unknown
  buildings: unknown
  districts: unknown
  wonders: unknown
  enchanted: unknown
  festivals: unknown
  recipes: unknown
  scenarios: unknown
  strings: unknown
}

export function validateGameData(raw: RawGameDataInput): GameData {
  assert(Array.isArray(raw.biomes), 'biomes deve ser array')
  for (const [i, item] of raw.biomes.entries()) {
    const o = assertObject(item, `biomes[${i}]`)
    assertString(o.id, `biomes[${i}].id`)
    assertString(o.name, `biomes[${i}].name`)
    assert(typeof o.enabled === 'boolean', `biomes[${i}].enabled deve ser boolean`)
    assertYields(o.baseYields, `biomes[${i}].baseYields`)
    assertNumber(o.moveCost, `biomes[${i}].moveCost`)
    assertNumber(o.defenseBonus, `biomes[${i}].defenseBonus`)
    assertObject(o.palette, `biomes[${i}].palette`)
  }
  const biomeList = raw.biomes as BiomeDef[]
  const biomes = indexById(biomeList, 'biomes')

  assert(Array.isArray(raw.resources), 'resources deve ser array')
  for (const [i, item] of raw.resources.entries()) {
    const o = assertObject(item, `resources[${i}]`)
    assertString(o.id, `resources[${i}].id`)
    assertString(o.name, `resources[${i}].name`)
    assert(
      o.category === 'basico' || o.category === 'luxo' || o.category === 'estrategico',
      `resources[${i}].category inválido`,
    )
    assertYields(o.bonusYields, `resources[${i}].bonusYields`)
  }
  const resourceList = raw.resources as ResourceDef[]
  const resources = indexById(resourceList, 'resources')

  assert(Array.isArray(raw.technologies), 'technologies deve ser array')
  for (const [i, item] of raw.technologies.entries()) {
    const o = assertObject(item, `technologies[${i}]`)
    assertString(o.id, `technologies[${i}].id`)
    assertString(o.name, `technologies[${i}].name`)
    assertNumber(o.era, `technologies[${i}].era`)
    assertNumber(o.cost, `technologies[${i}].cost`)
  }
  const techList = raw.technologies as TechDef[]
  const technologies = indexById(techList, 'technologies')

  assert(Array.isArray(raw.units), 'units deve ser array')
  for (const [i, item] of raw.units.entries()) {
    const o = assertObject(item, `units[${i}]`)
    assertString(o.id, `units[${i}].id`)
    assertString(o.name, `units[${i}].name`)
    assertNumber(o.cost, `units[${i}].cost`)
    assertNumber(o.maxHp, `units[${i}].maxHp`)
    assertNumber(o.movement, `units[${i}].movement`)
    assertNumber(o.vision, `units[${i}].vision`)
    if (o.requiredTech !== undefined) {
      assert(technologies[String(o.requiredTech)], `units[${i}].requiredTech "${String(o.requiredTech)}" inexistente`)
    }
  }
  const unitList = raw.units as UnitDef[]
  const units = indexById(unitList, 'units')

  assert(Array.isArray(raw.heroes), 'heroes deve ser array')
  for (const [i, item] of raw.heroes.entries()) {
    const o = assertObject(item, `heroes[${i}]`)
    assertString(o.id, `heroes[${i}].id`)
    assertString(o.name, `heroes[${i}].name`)
    assertString(o.tribeId, `heroes[${i}].tribeId`)
    assert(
      o.heroClass === 'general' || o.heroClass === 'governador' || o.heroClass === 'desbravador',
      `heroes[${i}].heroClass inválido`,
    )
  }
  const heroList = raw.heroes as HeroDef[]
  const heroes = indexById(heroList, 'heroes')

  assert(Array.isArray(raw.buildings), 'buildings deve ser array')
  for (const [i, item] of raw.buildings.entries()) {
    const o = assertObject(item, `buildings[${i}]`)
    assertString(o.id, `buildings[${i}].id`)
    assertString(o.name, `buildings[${i}].name`)
    assertNumber(o.cost, `buildings[${i}].cost`)
    assertYields(o.yields, `buildings[${i}].yields`)
  }
  const buildingList = raw.buildings as BuildingDef[]
  const buildings = indexById(buildingList, 'buildings')

  assert(Array.isArray(raw.districts), 'districts deve ser array')
  for (const [i, item] of raw.districts.entries()) {
    const o = assertObject(item, `districts[${i}]`)
    assertString(o.id, `districts[${i}].id`)
    assertYields(o.baseYields, `districts[${i}].baseYields`)
  }
  const districtList = raw.districts as DistrictDef[]
  const districts = indexById(districtList, 'districts') as Record<DistrictDef['id'], DistrictDef>

  assert(Array.isArray(raw.wonders), 'wonders deve ser array')
  const wonderList = raw.wonders as WonderDef[]
  const wonders = indexById(wonderList, 'wonders')

  assert(Array.isArray(raw.enchanted), 'enchanted deve ser array')
  for (const [i, item] of raw.enchanted.entries()) {
    const o = assertObject(item, `enchanted[${i}]`)
    assertString(o.id, `enchanted[${i}].id`)
    assertString(o.name, `enchanted[${i}].name`)
    assertNumber(o.maxHp, `enchanted[${i}].maxHp`)
    assertNumber(o.strength, `enchanted[${i}].strength`)
  }
  const enchantedList = raw.enchanted as EnchantedDef[]
  const enchanted = indexById(enchantedList, 'enchanted')

  assert(Array.isArray(raw.festivals), 'festivals deve ser array')
  const festivalList = raw.festivals as FestivalDef[]
  const festivals = indexById(festivalList, 'festivals')

  assert(Array.isArray(raw.recipes), 'recipes deve ser array')
  for (const [i, item] of raw.recipes.entries()) {
    const o = assertObject(item, `recipes[${i}]`)
    assertString(o.id, `recipes[${i}].id`)
    assertString(o.name, `recipes[${i}].name`)
    assert(Array.isArray(o.ingredients) && o.ingredients.length === 2, `recipes[${i}].ingredients deve ter 2 recursos`)
    const ing = o.ingredients as string[]
    assert(resources[ing[0]!], `recipes[${i}].ingredients[0] "${ing[0]}" inexistente`)
    assert(resources[ing[1]!], `recipes[${i}].ingredients[1] "${ing[1]}" inexistente`)
  }
  const recipeList = raw.recipes as RecipeDef[]
  const recipes = indexById(recipeList, 'recipes')

  assert(Array.isArray(raw.tribes), 'tribes deve ser array')
  for (const [i, item] of raw.tribes.entries()) {
    const o = assertObject(item, `tribes[${i}]`)
    assertString(o.id, `tribes[${i}].id`)
    assertString(o.name, `tribes[${i}].name`)
    assertString(o.capitalName, `tribes[${i}].capitalName`)
    assert(biomes[String(o.primaryBiome)], `tribes[${i}].primaryBiome "${String(o.primaryBiome)}" inexistente`)
    assert(heroes[String(o.heroId)], `tribes[${i}].heroId "${String(o.heroId)}" inexistente`)
    assert(units[String(o.uniqueUnitId)], `tribes[${i}].uniqueUnitId "${String(o.uniqueUnitId)}" inexistente`)
    assert(buildings[String(o.uniqueBuildingId)], `tribes[${i}].uniqueBuildingId "${String(o.uniqueBuildingId)}" inexistente`)
    assert(festivals[String(o.festivalId)], `tribes[${i}].festivalId "${String(o.festivalId)}" inexistente`)
  }
  const tribeList = raw.tribes as TribeDef[]
  const tribes = indexById(tribeList, 'tribes')

  assert(Array.isArray(raw.scenarios), 'scenarios deve ser array')
  for (const [i, item] of raw.scenarios.entries()) {
    const o = assertObject(item, `scenarios[${i}]`)
    assertString(o.id, `scenarios[${i}].id`)
    assertString(o.name, `scenarios[${i}].name`)
    assertNumber(o.maxTurns, `scenarios[${i}].maxTurns`)
    if (Array.isArray(o.startingTechs)) {
      for (const tid of o.startingTechs as string[]) {
        assert(technologies[tid], `scenarios[${i}].startingTechs "${tid}" inexistente`)
      }
    }
    if (Array.isArray(o.startingExtraUnits)) {
      for (const uid of o.startingExtraUnits as string[]) {
        assert(units[uid], `scenarios[${i}].startingExtraUnits "${uid}" inexistente`)
      }
    }
  }
  const scenarioList = raw.scenarios as ScenarioDef[]
  const scenarios = indexById(scenarioList, 'scenarios')
  for (const sc of scenarioList) {
    if (sc.whatIfVariantId) {
      assert(scenarios[sc.whatIfVariantId], `scenario "${sc.id}".whatIfVariantId "${sc.whatIfVariantId}" inexistente`)
    }
  }

  const stringsObj = assertObject(raw.strings, 'strings')
  const strings: Record<string, string> = {}
  for (const [k, v] of Object.entries(stringsObj)) {
    strings[k] = assertString(v, `strings.${k}`)
  }

  return {
    biomes,
    biomeList,
    resources,
    resourceList,
    units,
    unitList,
    heroes,
    heroList,
    tribes,
    tribeList,
    technologies,
    techList,
    buildings,
    buildingList,
    districts,
    districtList,
    wonders,
    wonderList,
    enchanted,
    enchantedList,
    festivals,
    festivalList,
    recipes,
    recipeList,
    scenarios,
    scenarioList,
    strings,
  }
}
