import biomesJson from '../../data/biomes.json'
import resourcesJson from '../../data/resources.json'
import unitsJson from '../../data/units.json'
import heroesJson from '../../data/heroes.json'
import tribesJson from '../../data/tribes.json'
import technologiesJson from '../../data/technologies.json'
import buildingsJson from '../../data/buildings.json'
import districtsJson from '../../data/districts.json'
import wondersJson from '../../data/wonders.json'
import enchantedJson from '../../data/enchanted.json'
import festivalsJson from '../../data/festivals.json'
import recipesJson from '../../data/recipes.json'
import scenariosJson from '../../data/scenarios.json'
import campaignJson from '../../data/campaign.json'
import stringsJson from '../../data/strings.pt-BR.json'
import type { GameData } from '../types'
import { validateGameData } from './schema'

let cachedData: GameData | null = null

export function loadGameData(): GameData {
  if (cachedData) return cachedData
  cachedData = validateGameData({
    biomes: biomesJson,
    resources: resourcesJson,
    units: unitsJson,
    heroes: heroesJson,
    tribes: tribesJson,
    technologies: technologiesJson,
    buildings: buildingsJson,
    districts: districtsJson,
    wonders: wondersJson,
    enchanted: enchantedJson,
    festivals: festivalsJson,
    recipes: recipesJson,
    scenarios: [...scenariosJson, ...campaignJson],
    strings: stringsJson,
  })
  return cachedData
}

export function resetGameDataCache(): void {
  cachedData = null
}

export function t(data: GameData, key: string, vars?: Record<string, string | number>): string {
  let out = data.strings[key] ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v))
    }
  }
  return out
}
