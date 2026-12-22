import { coordKey, hexDistance, hexInRadius, hexNeighbors } from './hex'
import type { AxialCoord } from './hex'
import type { GameData, GameState, PlayerState } from './types'

/**
 * Recalcula a névoa de guerra (0 = desconhecido, 1 = explorado, 2 = visível)
 * para um jogador específico. Usado tanto para o jogador humano quanto para a IA.
 */
export function recomputeFogForPlayer(state: GameState, player: PlayerState, data: GameData): void {
  // Rebaixa hexágonos visíveis (2) para explorados (1)
  for (const key of Object.keys(player.fog)) {
    if (player.fog[key] === 2) {
      player.fog[key] = 1
    }
  }

  const tribe = data.tribes[player.tribeId]
  const leaderHero = tribe ? data.heroes[tribe.heroId] : undefined
  let visionBonus = 0
  if (player.completedTechs.includes('cartografia')) visionBonus += 1
  if (tribe?.bonus.kind === 'free_people_friendly_and_vision') visionBonus += tribe.bonus.value
  if (leaderHero?.strategyTrait?.kind === 'extra_vision') visionBonus += leaderHero.strategyTrait.value

  const revealFrom = (origin: AxialCoord, radius: number, elevated: boolean) => {
    const candidates = hexInRadius(origin, radius)
    for (const c of candidates) {
      const k = coordKey(c)
      const tile = state.tiles[k]
      if (!tile) continue
      const dist = hexDistance(origin, c)
      if (dist <= 1 || elevated) {
        player.fog[k] = 2
        continue
      }
      // Bloqueio simples de linha de visão por serra ou floresta densa intermediária
      if (dist === 2) {
        const blocked = isSightBlockedAtDist2(origin, c, state, data)
        if (!blocked) player.fog[k] = 2
      } else {
        player.fog[k] = 2
      }
    }
  }

  // Cidades e territórios
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== player.id) continue
    revealFrom(city.coord, 2 + visionBonus, true)
    for (const tk of city.territory) {
      const tile = state.tiles[tk]
      if (!tile) continue
      player.fog[tk] = 2
      for (const nb of hexNeighbors(tile)) {
        const nbk = coordKey(nb)
        if (state.tiles[nbk]) player.fog[nbk] = 2
      }
    }
  }

  // Unidades (incluindo heróis)
  for (const unit of Object.values(state.units)) {
    if (unit.ownerId !== player.id) continue
    const tile = state.tiles[coordKey(unit.coord)]
    const elevated = tile?.relief === 'colina' || tile?.relief === 'serra'
    let baseVision = 2
    if (unit.isHero && unit.heroId) {
      baseVision = data.heroes[unit.heroId]?.vision ?? 3
    } else {
      baseVision = data.units[unit.defId]?.vision ?? 2
      // Batedor Nato: +1 de visão
      if (unit.promotions.includes('batedor_nato')) baseVision += 1
    }
    revealFrom(unit.coord, baseVision + visionBonus + (elevated ? 1 : 0), elevated)
  }

  // Telégrafo: visão compartilhada com cidades aliadas (M3+)
  if (player.completedTechs.includes('telegrafo')) {
    for (const other of state.players) {
      if (other.id === player.id) continue
      if (player.diplomacy[other.id]?.status === 'alianca') {
        for (const city of Object.values(state.cities)) {
          if (city.ownerId === other.id) {
            revealFrom(city.coord, 2, true)
          }
        }
      }
    }
  }

  // Aldeias indígenas aliadas revelam raio de 3 ao redor
  for (const fp of Object.values(state.freePeoples)) {
    if (fp.allyId === player.id && !fp.defeated) {
      revealFrom(fp.coord, 3, true)
    }
  }

  // Saci capturado atua como espião revelando a capital inimiga mais próxima e arredores do Saci
  for (const enc of Object.values(state.enchanted)) {
    if (enc.defId === 'saci' && enc.capturedBy === player.id) {
      revealFrom(enc.coord, 2, true)
      const enemyCap = Object.values(state.cities).find(c => c.ownerId !== player.id && c.isCapital)
      if (enemyCap) revealFrom(enemyCap.coord, 2, true)
    }
    if (enc.active && enc.pactOwnerId === player.id) {
      revealFrom(enc.coord, 2, true)
    }
  }
}

function isSightBlockedAtDist2(
  origin: AxialCoord,
  target: AxialCoord,
  state: GameState,
  data: GameData,
): boolean {
  // Verifica os vizinhos em comum entre origin e target
  const originNeighbors = hexNeighbors(origin)
  const common = originNeighbors.filter(n => hexDistance(n, target) === 1)
  if (common.length === 0) return false
  let blockingCount = 0
  for (const mid of common) {
    const tile = state.tiles[coordKey(mid)]
    if (!tile) continue
    const biome = data.biomes[tile.biome]
    if (tile.relief === 'serra' || (biome?.blocksVision && tile.nativeForest)) {
      blockingCount += 1
    }
  }
  return blockingCount === common.length
}

export function recomputeAllFog(state: GameState, data: GameData): void {
  for (const player of state.players) {
    if (player.alive) {
      recomputeFogForPlayer(state, player, data)
    }
  }
}

export function isTileVisibleTo(state: GameState, playerId: string, coord: AxialCoord): boolean {
  const player = state.players.find(p => p.id === playerId)
  if (!player) return false
  return (player.fog[coordKey(coord)] ?? 0) === 2
}

export function countExploredTiles(player: PlayerState): number {
  let count = 0
  for (const level of Object.values(player.fog)) {
    if (level >= 1) count += 1
  }
  return count
}
