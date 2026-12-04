import { coordKey, hexDirectionIndex, hexDistance, hexInRadius, hexNeighbors, offsetToAxial } from './hex'
import type { AxialCoord, HexKey } from './hex'
import { nextInt, nextRandom } from './rng'
import type { GameData, HexTile, ReliefType, RiverBasin, ScenarioDef } from './types'

export interface GeneratedMapResult {
  tiles: Record<HexKey, HexTile>
  starts: AxialCoord[]
  rngState: number
}

function deterministicNoise(q: number, r: number, seedInt: number): number {
  let n = Math.imul(q, 374761393) + Math.imul(r, 668265263) + Math.imul(seedInt, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function pickBiomeByLatitude(
  normRow: number,
  normCol: number,
  noise: number,
  allowedBiomes: readonly string[],
): string {
  const has = (id: string) => allowedBiomes.includes(id)
  if (allowedBiomes.length <= 3) {
    // Distribuição limpa de 3 biomas (M0: Amazônia ao norte, Cerrado no centro, Pampa ao sul)
    if (normRow < 0.36 + (noise - 0.5) * 0.14 && has('amazonia')) return 'amazonia'
    if (normRow < 0.68 + (noise - 0.5) * 0.14 && has('cerrado')) return 'cerrado'
    if (has('pampa')) return 'pampa'
    return allowedBiomes[0] ?? 'cerrado'
  }

  // Distribuição completa inspirada na latitude e longitude reais do Brasil
  if (normRow < 0.34) {
    if (normCol > 0.64 && has('caatinga')) return 'caatinga'
    if (normCol > 0.80 && has('mata_atlantica')) return 'mata_atlantica'
    if (has('amazonia')) return 'amazonia'
  } else if (normRow < 0.58) {
    if (normCol > 0.68 && noise > 0.25 && has('caatinga')) return 'caatinga'
    if (normCol > 0.80 && has('mata_atlantica')) return 'mata_atlantica'
    if (normCol < 0.34 && has('pantanal')) return 'pantanal'
    if (has('cerrado')) return 'cerrado'
  } else if (normRow < 0.78) {
    if (normCol < 0.36 && has('pantanal')) return 'pantanal'
    if (normCol > 0.66 && has('mata_atlantica')) return 'mata_atlantica'
    if (has('cerrado')) return 'cerrado'
  } else {
    if (normCol > 0.72 && has('mata_atlantica')) return 'mata_atlantica'
    if (has('pampa')) return 'pampa'
  }
  return allowedBiomes[Math.floor(noise * allowedBiomes.length) % allowedBiomes.length] ?? 'cerrado'
}

export function generateMap(
  scenario: ScenarioDef,
  playerCount: number,
  seedInt: number,
  data: GameData,
): GeneratedMapResult {
  let rng = seedInt
  const width = scenario.mapWidth
  const height = scenario.mapHeight
  const allowedBiomes = scenario.allowedBiomes?.length
    ? scenario.allowedBiomes
    : data.biomeList.filter(b => b.enabled && b.id !== 'agua').map(b => b.id)

  const tiles: Record<HexKey, HexTile> = {}
  const landCoords: AxialCoord[] = []

  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const coord = offsetToAxial(col, row)
      const normCol = width > 1 ? col / (width - 1) : 0.5
      const normRow = height > 1 ? row / (height - 1) : 0.5
      const n1 = deterministicNoise(coord.q, coord.r, seedInt)
      const n2 = deterministicNoise(coord.q + 17, coord.r - 11, seedInt ^ 0x55aa)

      // Margem costeira elegante (formato continental)
      const dx = (normCol - 0.5) * 2
      const dy = (normRow - 0.5) * 2
      const distEdge = Math.hypot(dx * 0.95, dy * 0.95)
      const isBorderWater =
        col === 0 || col === width - 1 || row === 0 || row === height - 1 || distEdge > 0.92 + (n1 - 0.5) * 0.16

      if (isBorderWater) {
        tiles[coordKey(coord)] = {
          q: coord.q,
          r: coord.r,
          biome: 'agua',
          relief: 'agua',
          elevation: 0,
          riverEdges: [],
          navigableRiver: false,
          riverBasin: 'costa',
          road: 0,
          ownerId: null,
          cityId: null,
          fortLevel: 0,
          nativeForest: false,
          deforested: false,
          seasonalState: 'normal',
        }
        continue
      }

      const biome = pickBiomeByLatitude(normRow, normCol, n1, allowedBiomes)
      let relief: ReliefType = 'plano'
      let elevation = 1
      if (n2 > 0.84) {
        relief = 'serra'
        elevation = 3
      } else if (n2 > 0.64) {
        relief = 'colina'
        elevation = 2
      }

      const isForest = biome === 'amazonia' || biome === 'mata_atlantica'
      const tile: HexTile = {
        q: coord.q,
        r: coord.r,
        biome,
        relief,
        elevation,
        riverEdges: [],
        navigableRiver: false,
        road: 0,
        ownerId: null,
        cityId: null,
        fortLevel: 0,
        nativeForest: isForest,
        deforested: false,
        seasonalState: 'normal',
      }
      tiles[coordKey(coord)] = tile
      landCoords.push(coord)
    }
  }

  // Rios navegáveis (1 a 2 cursos d'água atravessando o continente)
  const riverCount = width >= 20 ? 3 : 1
  for (let rIdx = 0; rIdx < riverCount; rIdx += 1) {
    const startRow = Math.max(1, Math.min(height - 2, Math.floor(((rIdx + 1) / (riverCount + 1)) * height)))
    let col = 1
    let row = startRow
    const basin: RiverBasin = rIdx === 0 ? 'solimoes' : rIdx === 1 ? 'sao_francisco' : 'parana'
    let prevCoord: AxialCoord | null = null
    while (col < width - 1) {
      const cur = offsetToAxial(col, row)
      const tile = tiles[coordKey(cur)]
      if (tile && tile.biome !== 'agua') {
        tile.navigableRiver = true
        tile.riverBasin = basin
        if (tile.relief === 'serra') {
          tile.relief = 'plano'
          tile.elevation = 1
        }
        if (prevCoord) {
          const dir = hexDirectionIndex(prevCoord, cur)
          if (dir >= 0) {
            const prevTile = tiles[coordKey(prevCoord)]
            if (prevTile && !prevTile.riverEdges.includes(dir)) prevTile.riverEdges.push(dir)
            const opp = (dir + 3) % 6
            if (!tile.riverEdges.includes(opp)) tile.riverEdges.push(opp)
          }
        }
      }
      prevCoord = cur
      col += 1
      const step = nextInt(rng, -1, 1)
      rng = step.nextState
      if (step.value !== 0) {
        row = Math.max(1, Math.min(height - 2, row + step.value))
      }
    }
  }

  // Distribuição de recursos conforme bioma e relevo
  for (const coord of landCoords) {
    const tile = tiles[coordKey(coord)]!
    const roll = nextRandom(rng)
    rng = roll.nextState
    if (roll.value > 0.24) continue
    const matching = data.resourceList.filter(res => {
      if (!res.biomes.includes(tile.biome)) return false
      if (res.relief && !res.relief.includes(tile.relief)) return false
      return true
    })
    if (matching.length > 0) {
      const pick = nextInt(rng, 0, matching.length - 1)
      rng = pick.nextState
      tile.resource = matching[pick.value]!.id
    }
  }

  // Peixe em algumas casas costeiras
  for (const tile of Object.values(tiles)) {
    if (tile.biome !== 'agua') continue
    const nearLand = hexNeighbors(tile).some(nb => {
      const t = tiles[coordKey(nb)]
      return t && t.biome !== 'agua'
    })
    if (!nearLand) continue
    const roll = nextRandom(rng)
    rng = roll.nextState
    if (roll.value < 0.14 && data.resources.peixe) {
      tile.resource = 'peixe'
    }
  }

  // Escolha de posições iniciais bem espaçadas para os jogadores
  const validStarts = landCoords.filter(c => {
    const t = tiles[coordKey(c)]!
    if (t.relief === 'serra') return false
    const landAround = hexInRadius(c, 1).filter(n => {
      const nt = tiles[coordKey(n)]
      return nt && nt.biome !== 'agua'
    })
    return landAround.length >= 5
  })

  const starts: AxialCoord[] = []
  const pool = validStarts.length > 0 ? validStarts : landCoords
  const minDist = Math.max(4, Math.floor(Math.min(width, height) / Math.max(2, Math.ceil(Math.sqrt(playerCount)))))

  if (pool.length > 0) {
    // Primeiro jogador próximo ao topo/norte (ou aleatório determinístico)
    const firstIdx = nextInt(rng, 0, Math.max(0, Math.floor(pool.length * 0.25)))
    rng = firstIdx.nextState
    starts.push(pool[firstIdx.value]!)

    while (starts.length < playerCount && starts.length < pool.length) {
      let bestCoord: AxialCoord | null = null
      let bestMinD = -1
      for (const candidate of pool) {
        if (starts.some(s => coordKey(s) === coordKey(candidate))) continue
        let nearest = Infinity
        for (const s of starts) {
          const d = hexDistance(candidate, s)
          if (d < nearest) nearest = d
        }
        if (nearest > bestMinD) {
          bestMinD = nearest
          bestCoord = candidate
        }
      }
      if (!bestCoord || (bestMinD < 3 && starts.length >= 2 && bestMinD < minDist / 2)) break
      starts.push(bestCoord)
    }
  }

  // Garante que casas iniciais sejam planas ou colinas fáceis e com recurso básico próximo
  for (const s of starts) {
    const st = tiles[coordKey(s)]
    if (st) {
      st.relief = 'plano'
      st.elevation = 1
    }
    const nbs = hexNeighbors(s)
      .map(n => tiles[coordKey(n)])
      .filter((t): t is HexTile => Boolean(t && t.biome !== 'agua'))
    if (nbs.length > 0 && !nbs.some(t => t.resource)) {
      nbs[0]!.resource = data.resources.mandioca ? 'mandioca' : data.resourceList[0]?.id
    }
  }

  return { tiles, starts, rngState: rng }
}
