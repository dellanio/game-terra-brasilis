import {
  coordKey,
  createGameFromScenario,
  hexDistance,
  hexInRadius,
  loadGameData,
  recomputeFogForPlayer,
  setDiplomacyBoth,
  spawnUnitInternal,
} from '../src/core'
import type { AxialCoord, GameState, HexTile, UnitState } from '../src/core'

export const data = loadGameData()

export interface Arena {
  state: GameState
  center: AxialCoord
  /** Vizinhos do centro, em ordem fixa. */
  ring: AxialCoord[]
}

/** Partida real (cenário padrão de 6 tribos) com tribos escolhidas. */
export function newGame(seed: string, playerTribeId = 'pernambuco', aiTribeIds?: string[]): GameState {
  return createGameFromScenario(
    data.scenarios.m2_mvp!,
    { seed, playerTribeId, ...(aiTribeIds ? { aiTribeIds } : {}), difficulty: 'normal' },
    data,
  )
}

export function flatten(tile: HexTile): void {
  tile.biome = 'cerrado'
  tile.relief = 'plano'
  tile.riverEdges = []
  tile.navigableRiver = false
  tile.nativeForest = false
  tile.deforested = false
  tile.fortLevel = 0
  tile.seasonalState = 'normal'
  delete tile.improvement
  delete tile.resource
  delete tile.district
}

/**
 * Abre um campo de testes: raio 3 de cerrado plano, sem dono, sem unidades, longe de qualquer cidade.
 * Os dois primeiros jogadores ficam em guerra (a menos que `atWar` seja falso).
 */
export function makeArena(seed: string, opts: { atWar?: boolean; playerTribeId?: string; aiTribeIds?: string[] } = {}): Arena {
  const state = newGame(seed, opts.playerTribeId ?? 'pernambuco', opts.aiTribeIds)
  const cities = Object.values(state.cities)
  const minCityDist = (t: HexTile) => Math.min(...cities.map(c => hexDistance(c.coord, t)))
  const center = Object.values(state.tiles)
    .filter(t => hexInRadius(t, 3).every(c => state.tiles[coordKey(c)]))
    .sort((a, b) => minCityDist(b) - minCityDist(a) || coordKey(a).localeCompare(coordKey(b)))[0]
  if (!center || minCityDist(center) < 5) throw new Error('sem espaço para o campo de testes')
  for (const c of hexInRadius(center, 3)) {
    const tile = state.tiles[coordKey(c)]!
    flatten(tile)
    tile.ownerId = null
    tile.cityId = null
  }
  for (const u of Object.values(state.units)) {
    if (hexDistance(u.coord, center) <= 4) delete state.units[u.id]
  }
  for (const id of Object.keys(state.raiderCamps)) {
    if (hexDistance(state.raiderCamps[id]!.coord, center) <= 4) delete state.raiderCamps[id]
  }
  for (const id of Object.keys(state.enchanted)) {
    if (hexDistance(state.enchanted[id]!.coord, center) <= 5) delete state.enchanted[id]
  }
  if (opts.atWar !== false) setDiplomacyBoth(state, state.players[0]!.id, state.players[1]!.id, 'guerra')
  const c = { q: center.q, r: center.r }
  const ring = hexInRadius(c, 1).filter(x => hexDistance(x, c) === 1)
  return { state, center: c, ring }
}

export function put(state: GameState, ownerIndex: number, defId: string, coord: AxialCoord): UnitState {
  const owner = state.players[ownerIndex]!
  const unit = spawnUnitInternal(state, owner.id, defId, coord, data)
  recomputeFogForPlayer(state, owner, data)
  return unit
}

export function tileAt(state: GameState, coord: AxialCoord): HexTile {
  return state.tiles[coordKey(coord)]!
}

/** Hexágono a `dist` do centro, em linha reta pelo primeiro vizinho. */
export function away(arena: Arena, dist: number): AxialCoord {
  const d = { q: arena.ring[0]!.q - arena.center.q, r: arena.ring[0]!.r - arena.center.r }
  return { q: arena.center.q + d.q * dist, r: arena.center.r + d.r * dist }
}
