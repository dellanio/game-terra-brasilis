import brazilGeoRaw from '../data/brazilGeo.json'
import { coordKey, hexDirectionIndex, hexDistance, hexInRadius, hexNeighbors, offsetToAxial } from './hex'
import type { AxialCoord, HexKey } from './hex'
import { nextInt, nextRandom } from './rng'
import type {
  EnchantedState,
  FreePeopleState,
  FreePeopleType,
  GameData,
  HexTile,
  MapGiftKind,
  MapGiftState,
  ReliefType,
  RiverBasin,
  ScenarioDef,
} from './types'

export interface GeneratedMapResult {
  tiles: Record<HexKey, HexTile>
  starts: AxialCoord[]
  freePeoples: Record<string, FreePeopleState>
  enchanted: Record<string, EnchantedState>
  mapGifts: Record<string, MapGiftState>
  rngState: number
}

export interface MapPresetInfo {
  readonly id: ScenarioDef['mapType']
  readonly name: string
  readonly tag: string
  readonly description: string
  readonly biomesLabel: string
}

export const SELECTABLE_MAPS: readonly MapPresetInfo[] = [
  {
    id: 'continente',
    name: 'Continente Terra Brasilis',
    tag: 'Equilibrado',
    description: 'Grande massa continental com todos os 6 biomas brasileiros, serras centrais e grandes rios navegáveis.',
    biomesLabel: 'Todos os 6 Biomas',
  },
  {
    id: 'ilhas',
    name: 'Arquipélago & Ilhas Tropicais',
    tag: 'Naval',
    description: 'Múltiplas ilhas cercadas por mar aberto — domínio de portos, frotas de guerra e desembarques anfíbios.',
    biomesLabel: 'Mata Atlântica · Amazônia · Mares',
  },
  {
    id: 'dois_continentes',
    name: 'Dois Continentes',
    tag: 'Expansão',
    description: 'Duas grandes massas de terra separadas por um canal oceânico estratégico — conquiste sua margem e cruze o mar.',
    biomesLabel: 'Norte/Sul · Canal Naval',
  },
  {
    id: 'bacia_amazonica',
    name: 'Bacia Amazônica & Pantanal',
    tag: 'Fluvial',
    description: 'Selva densa, várzeas sazonais e rios navegáveis entrelaçados — ideal para emboscadas e Pactos dos Encantados.',
    biomesLabel: 'Amazônia · Pantanal · Rios',
  },
  {
    id: 'sertao_cerrado',
    name: 'Sertão, Caatinga & Cerrado',
    tag: 'Árido & Ouro',
    description: 'Chapadões dourados, caatinga severa, colinas ricas em minério e oásis ao longo do Rio São Francisco.',
    biomesLabel: 'Caatinga · Cerrado · Colinas',
  },
  {
    id: 'peninsulas_sul',
    name: 'Penínsulas & Pampas do Sul',
    tag: 'Costeiro & Cavalaria',
    description: 'Litoral recortado com baías profundas, Serras do Mar e vastos Pampas para cavalaria e marinha costeira.',
    biomesLabel: 'Pampa · Mata Atlântica · Baías',
  },
  {
    id: 'brasil_historico',
    name: 'Mapa Histórico do Brasil',
    tag: 'Oficial',
    description: 'Contorno geográfico fiel aos 27 estados brasileiros com biomas autênticos e as 4 grandes bacias fluviais.',
    biomesLabel: 'Geografia Real do Brasil',
  },
]

const FREE_PEOPLE_NAMES: Record<FreePeopleType, readonly string[]> = {
  aldeia: ['Aldeia Tupinambá', 'Aldeia Guarani', 'Aldeia Yanomami', 'Aldeia Munduruku', 'Aldeia Xavante', 'Aldeia Cariri'],
  quilombo: ['Quilombo dos Palmares', 'Quilombo Kalunga', 'Quilombo do Piolho', 'Quilombo do Ambrósio'],
  missao: ['Missão São Miguel', 'Missão de Ibiapaba', 'Missão do Tapajós', 'Missão São Nicolau'],
}

interface BrazilGeoEntry {
  center: [number, number]
  polygons: Array<Array<[number, number]>>
}

const BRAZIL_GEO = brazilGeoRaw as unknown as Record<string, BrazilGeoEntry>
const BRAZIL_STATE_RINGS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = Object.values(BRAZIL_GEO).flatMap(
  st => st.polygons,
)

function pointInRing(x: number, y: number, ring: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i]![0]
    const yi = ring[i]![1]
    const xj = ring[j]![0]
    const yj = ring[j]![1]
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Verifica se (normCol, normRow) cai dentro do contorno real do Brasil (com margem costeira de 6%). */
function isInsideRealBrazil(normCol: number, normRow: number): boolean {
  const bx = (normCol - 0.06) / 0.88
  const by = (normRow - 0.05) / 0.9
  if (bx < 0 || bx > 1 || by < 0 || by > 1) return false
  for (const ring of BRAZIL_STATE_RINGS) {
    if (pointInRing(bx, by, ring)) return true
  }
  return false
}

function pickHistoricalBrazilBiome(nx: number, ny: number, noise: number): string {
  const j = (noise - 0.5) * 0.035
  const x = (nx - 0.06) / 0.88 + j
  const y = (ny - 0.05) / 0.9 + j
  if (y >= 0.84) return 'pampa'
  if (x >= 0.36 && x <= 0.52 && y >= 0.54 && y <= 0.72) return 'pantanal'
  if (y < 0.42 && x < 0.64) return 'amazonia'
  if (y < 0.28 && x < 0.72) return 'amazonia'
  if (y >= 0.32 && y < 0.54 && x >= 0.87) return 'mata_atlantica'
  if (y >= 0.54 && y < 0.76 && x >= 0.74) return 'mata_atlantica'
  if (y >= 0.71 && y < 0.84 && x >= 0.52) return 'mata_atlantica'
  if (y >= 0.22 && y <= 0.55 && x >= 0.72 && x < 0.9) return 'caatinga'
  return 'cerrado'
}

function carveRiverPath(
  tiles: Record<HexKey, HexTile>,
  width: number,
  height: number,
  waypoints: ReadonlyArray<readonly [number, number]>,
  basin: RiverBasin,
): void {
  let prev: AxialCoord | null = null
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const [x0, y0] = waypoints[i]!
    const [x1, y1] = waypoints[i + 1]!
    const steps = Math.max(4, Math.ceil(Math.hypot((x1 - x0) * width, (y1 - y0) * height) * 1.4))
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps
      const col = Math.max(1, Math.min(width - 2, Math.round((x0 + (x1 - x0) * t) * (width - 1))))
      const row = Math.max(1, Math.min(height - 2, Math.round((y0 + (y1 - y0) * t) * (height - 1))))
      const cur = offsetToAxial(col, row)
      const tile = tiles[coordKey(cur)]
      if (!tile || tile.biome === 'agua') continue
      tile.navigableRiver = true
      tile.riverBasin = basin
      if (tile.relief === 'serra') {
        tile.relief = 'plano'
        tile.elevation = 1
      }
      if (prev && coordKey(prev) !== coordKey(cur)) {
        const dir = hexDirectionIndex(prev, cur)
        if (dir >= 0) {
          const prevTile = tiles[coordKey(prev)]
          if (prevTile && !prevTile.riverEdges.includes(dir)) prevTile.riverEdges.push(dir)
          const opp = (dir + 3) % 6
          if (!tile.riverEdges.includes(opp)) tile.riverEdges.push(opp)
        }
      }
      prev = cur
    }
  }
}

function deterministicNoise(q: number, r: number, seedInt: number): number {
  let n = Math.imul(q, 374761393) + Math.imul(r, 668265263) + Math.imul(seedInt, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

/** Ruído suave interpolado 2D para formas de ilhas, continentes e penínsulas naturais. */
function smoothNoise(x: number, y: number, freq: number, seedInt: number): number {
  const sx = x * freq
  const sy = y * freq
  const x0 = Math.floor(sx)
  const y0 = Math.floor(sy)
  const fx = sx - x0
  const fy = sy - y0
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const v00 = deterministicNoise(x0, y0, seedInt)
  const v10 = deterministicNoise(x0 + 1, y0, seedInt)
  const v01 = deterministicNoise(x0, y0 + 1, seedInt)
  const v11 = deterministicNoise(x0 + 1, y0 + 1, seedInt)
  const top = v00 + (v10 - v00) * ux
  const bot = v01 + (v11 - v01) * ux
  return top + (bot - top) * uy
}

function fbmNoise(x: number, y: number, seedInt: number): number {
  return (
    smoothNoise(x, y, 4.2, seedInt) * 0.58 +
    smoothNoise(x + 3.1, y - 1.7, 8.5, seedInt ^ 0x3c79) * 0.28 +
    smoothNoise(x - 2.3, y + 4.9, 15.0, seedInt ^ 0x91e5) * 0.14
  )
}

function pickBiomeByMapType(
  mapType: ScenarioDef['mapType'],
  normRow: number,
  normCol: number,
  noise: number,
  noise2: number,
  allowedBiomes: readonly string[],
): string {
  const has = (id: string) => allowedBiomes.includes(id)
  const pickFallback = (prefs: string[]) => prefs.find(p => has(p)) ?? allowedBiomes[0] ?? 'cerrado'

  if (mapType === 'ilhas') {
    if (normRow < 0.32) return pickFallback(noise > 0.45 ? ['amazonia', 'mata_atlantica'] : ['mata_atlantica', 'amazonia'])
    if (normRow < 0.7) {
      if (noise > 0.62) return pickFallback(['mata_atlantica', 'cerrado'])
      if (noise > 0.34) return pickFallback(['cerrado', 'mata_atlantica'])
      return pickFallback(['caatinga', 'pantanal', 'cerrado'])
    }
    return pickFallback(noise > 0.5 ? ['mata_atlantica', 'pampa'] : ['pampa', 'mata_atlantica'])
  }

  if (mapType === 'bacia_amazonica') {
    if (noise > 0.66 && normRow > 0.48) return pickFallback(['pantanal', 'amazonia'])
    if (noise2 > 0.78) return pickFallback(['cerrado', 'pantanal', 'amazonia'])
    if (normRow > 0.62 && normCol > 0.68) return pickFallback(['mata_atlantica', 'pantanal', 'amazonia'])
    return pickFallback(['amazonia', 'pantanal'])
  }

  if (mapType === 'sertao_cerrado') {
    const r = normRow + (noise - 0.5) * 0.16
    if (r < 0.48 && normCol > 0.32) return pickFallback(['caatinga', 'cerrado'])
    if (noise2 > 0.84) return pickFallback(['pantanal', 'mata_atlantica', 'cerrado'])
    if (r > 0.84 && noise > 0.55) return pickFallback(['pampa', 'cerrado'])
    return pickFallback(['cerrado', 'caatinga'])
  }

  if (mapType === 'peninsulas_sul') {
    const r = normRow + (noise - 0.5) * 0.12
    if (r > 0.52) return pickFallback(noise2 > 0.64 ? ['mata_atlantica', 'pampa'] : ['pampa', 'mata_atlantica'])
    if (normCol > 0.58) return pickFallback(['mata_atlantica', 'cerrado'])
    if (r < 0.25 && noise > 0.55) return pickFallback(['pantanal', 'cerrado'])
    return pickFallback(['cerrado', 'mata_atlantica', 'pampa'])
  }

  if (allowedBiomes.length <= 3) {
    if (normRow < 0.36 + (noise - 0.5) * 0.14 && has('amazonia')) return 'amazonia'
    if (normRow < 0.68 + (noise - 0.5) * 0.14 && has('cerrado')) return 'cerrado'
    if (has('pampa')) return 'pampa'
    return allowedBiomes[0] ?? 'cerrado'
  }

  // Distribuição continental / dois_continentes inspirada na geografia do Brasil
  const jitter = (noise - 0.5) * 0.08
  const r = normRow + jitter
  const c = normCol + (noise - 0.5) * 0.06

  if (r < 0.34) {
    if (c > 0.78 && has('mata_atlantica')) return 'mata_atlantica'
    if (c > 0.58 && has('caatinga')) return 'caatinga'
    if (has('amazonia')) return 'amazonia'
  } else if (r < 0.58) {
    if (c > 0.76 && has('mata_atlantica')) return 'mata_atlantica'
    if (c > 0.56 && has('caatinga')) return 'caatinga'
    if (c < 0.34 && has('pantanal')) return 'pantanal'
    if (has('cerrado')) return 'cerrado'
  } else if (r < 0.78) {
    if (c < 0.36 && has('pantanal')) return 'pantanal'
    if (c > 0.66 && has('mata_atlantica')) return 'mata_atlantica'
    if (has('cerrado')) return 'cerrado'
  } else {
    if (c > 0.74 && has('mata_atlantica')) return 'mata_atlantica'
    if (has('pampa')) return 'pampa'
  }
  return allowedBiomes[Math.floor(noise * allowedBiomes.length) % allowedBiomes.length] ?? 'cerrado'
}

interface IslandCenter {
  x: number
  y: number
  radius: number
}

function buildArchipelagoCenters(playerCount: number, seedInt: number): IslandCenter[] {
  const count = Math.max(6, Math.min(10, playerCount + 2))
  const centers: IslandCenter[] = []
  let rng = seedInt ^ 0x71ab
  const cols = count <= 6 ? 3 : 4
  const rows = Math.ceil(count / cols)
  for (let i = 0; i < count; i += 1) {
    const c = i % cols
    const r = Math.floor(i / cols)
    const jx = nextRandom(rng)
    rng = jx.nextState
    const jy = nextRandom(rng)
    rng = jy.nextState
    const baseX = (c + 0.5) / cols
    const baseY = (r + 0.5) / rows
    centers.push({
      x: Math.max(0.14, Math.min(0.86, baseX + (jx.value - 0.5) * 0.12)),
      y: Math.max(0.14, Math.min(0.86, baseY + (jy.value - 0.5) * 0.12)),
      radius: 0.145 + (jx.value * 0.035),
    })
  }
  return centers
}

function computeIsWaterTile(
  mapType: ScenarioDef['mapType'],
  col: number,
  row: number,
  width: number,
  height: number,
  normCol: number,
  normRow: number,
  n1: number,
  fbm: number,
  islandCenters: readonly IslandCenter[],
): boolean {
  if (col === 0 || col === width - 1 || row === 0 || row === height - 1) return true

  if (mapType === 'brasil_historico') {
    return !isInsideRealBrazil(normCol, normRow)
  }

  if (mapType === 'ilhas') {
    let minNormDist = Infinity
    for (const isl of islandCenters) {
      const d = Math.hypot((normCol - isl.x) * 1.05, normRow - isl.y) / isl.radius
      if (d < minNormDist) minNormDist = d
    }
    const coastWarp = (fbm - 0.5) * 0.48
    return minNormDist + coastWarp > 1.02
  }

  if (mapType === 'dois_continentes') {
    const channelCenter = 0.5 + (fbm - 0.5) * 0.14
    const channelHalfWidth = 0.085 + (n1 - 0.5) * 0.025
    if (Math.abs(normCol - channelCenter) < channelHalfWidth) return true
    const sideCenter = normCol < channelCenter ? 0.24 : 0.76
    const dx = (normCol - sideCenter) / 0.24
    const dy = (normRow - 0.5) / 0.45
    return Math.hypot(dx, dy) > 1.04 + (fbm - 0.5) * 0.22
  }

  if (mapType === 'bacia_amazonica') {
    const dx = (normCol - 0.5) * 2
    const dy = (normRow - 0.5) * 2
    const edge = Math.hypot(dx * 0.9, dy * 0.9)
    // Baía larga na foz a leste + lagos interiores sutis
    const riverMouthBay = normCol > 0.8 && Math.abs(normRow - 0.46) < 0.12
    const interiorLake = fbm < 0.24 && edge < 0.72
    return edge > 0.98 + (fbm - 0.5) * 0.14 || riverMouthBay || interiorLake
  }

  if (mapType === 'sertao_cerrado') {
    const dx = (normCol - 0.5) * 2
    const dy = (normRow - 0.5) * 2
    const edge = Math.hypot(dx * 0.88, dy * 0.88)
    return edge > 1.02 + (fbm - 0.5) * 0.14
  }

  if (mapType === 'peninsulas_sul') {
    const dx = (normCol - 0.5) * 2
    const dy = (normRow - 0.5) * 2
    const angle = Math.atan2(dy, dx)
    const lobes = 0.22 * Math.sin(angle * 3 + 0.7) + 0.12 * Math.cos(angle * 5 - 0.4)
    const dist = Math.hypot(dx * 0.96, dy * 0.96)
    const centralGulf = normCol > 0.58 && normCol < 0.82 && normRow > 0.36 && normRow < 0.62 && fbm < 0.55
    return dist > 0.86 + lobes + (fbm - 0.5) * 0.18 || centralGulf
  }

  // 'continente' ou 'aleatorio' (padrão equilibrado)
  const dx = (normCol - 0.5) * 2
  const dy = (normRow - 0.5) * 2
  const distEdge = Math.hypot(dx * 0.92, dy * 0.92)
  return distEdge > 0.95 + (n1 - 0.5) * 0.14
}

export function generateMap(
  scenario: ScenarioDef,
  playerCount: number,
  seedInt: number,
  data: GameData,
  tribeIds?: readonly string[],
): GeneratedMapResult {
  let rng = seedInt
  const width = scenario.mapWidth
  const height = scenario.mapHeight
  const mapType: ScenarioDef['mapType'] = scenario.mapType ?? 'continente'
  const isHistoricalBrazil = mapType === 'brasil_historico'
  const allowedBiomes = scenario.allowedBiomes?.length
    ? scenario.allowedBiomes
    : data.biomeList.filter(b => b.enabled && b.id !== 'agua').map(b => b.id)

  const islandCenters = mapType === 'ilhas' ? buildArchipelagoCenters(playerCount, seedInt) : []

  const tiles: Record<HexKey, HexTile> = {}
  const landCoords: AxialCoord[] = []

  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const coord = offsetToAxial(col, row)
      const normCol = width > 1 ? col / (width - 1) : 0.5
      const normRow = height > 1 ? row / (height - 1) : 0.5
      const n1 = deterministicNoise(coord.q, coord.r, seedInt)
      const n2 = deterministicNoise(coord.q + 17, coord.r - 11, seedInt ^ 0x55aa)
      const fbm = fbmNoise(normCol, normRow, seedInt)

      const isWater = computeIsWaterTile(
        mapType,
        col,
        row,
        width,
        height,
        normCol,
        normRow,
        n1,
        fbm,
        islandCenters,
      )

      if (isWater) {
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

      const biome = isHistoricalBrazil
        ? pickHistoricalBrazilBiome(normCol, normRow, n1)
        : pickBiomeByMapType(mapType, normRow, normCol, n1, n2, allowedBiomes)

      let relief: ReliefType = 'plano'
      let elevation = 1
      const isSerraZone =
        (isHistoricalBrazil &&
          ((normCol >= 0.62 && normCol <= 0.78 && normRow >= 0.56 && normRow <= 0.74) ||
            (normCol >= 0.52 && normCol <= 0.64 && normRow >= 0.75 && normRow <= 0.86))) ||
        (mapType === 'peninsulas_sul' && normRow >= 0.35 && normRow <= 0.68 && normCol >= 0.45 && normCol <= 0.72)

      const serraThreshold =
        mapType === 'sertao_cerrado'
          ? 0.83
          : mapType === 'bacia_amazonica'
            ? 0.94
            : isSerraZone
              ? 0.72
              : 0.86
      const colinaThreshold =
        mapType === 'sertao_cerrado'
          ? 0.52
          : mapType === 'bacia_amazonica'
            ? 0.82
            : isSerraZone
              ? 0.45
              : 0.66

      if (n2 > serraThreshold) {
        relief = 'serra'
        elevation = 3
      } else if (n2 > colinaThreshold) {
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

  // Rios navegáveis específicos de cada mapa
  if (isHistoricalBrazil) {
    carveRiverPath(tiles, width, height, [[0.14, 0.25], [0.32, 0.23], [0.46, 0.21], [0.58, 0.18]], 'solimoes')
    carveRiverPath(tiles, width, height, [[0.66, 0.61], [0.72, 0.51], [0.78, 0.43], [0.87, 0.41]], 'sao_francisco')
    carveRiverPath(tiles, width, height, [[0.6, 0.63], [0.55, 0.72], [0.5, 0.79]], 'parana')
    carveRiverPath(tiles, width, height, [[0.43, 0.52], [0.43, 0.62], [0.44, 0.69]], 'paraguai')
  } else if (mapType === 'bacia_amazonica') {
    carveRiverPath(tiles, width, height, [[0.08, 0.45], [0.32, 0.42], [0.58, 0.46], [0.88, 0.46]], 'solimoes')
    carveRiverPath(tiles, width, height, [[0.18, 0.16], [0.36, 0.3], [0.48, 0.44]], 'solimoes')
    carveRiverPath(tiles, width, height, [[0.22, 0.82], [0.42, 0.64], [0.56, 0.47]], 'paraguai')
    carveRiverPath(tiles, width, height, [[0.66, 0.82], [0.68, 0.62], [0.74, 0.46]], 'parana')
  } else if (mapType === 'sertao_cerrado') {
    carveRiverPath(tiles, width, height, [[0.22, 0.78], [0.42, 0.56], [0.64, 0.38], [0.88, 0.34]], 'sao_francisco')
    carveRiverPath(tiles, width, height, [[0.16, 0.3], [0.38, 0.48], [0.46, 0.56]], 'parana')
  } else if (mapType === 'peninsulas_sul') {
    carveRiverPath(tiles, width, height, [[0.26, 0.22], [0.36, 0.48], [0.34, 0.78]], 'parana')
    carveRiverPath(tiles, width, height, [[0.42, 0.66], [0.58, 0.76], [0.78, 0.74]], 'paraguai')
  } else if (mapType === 'dois_continentes') {
    carveRiverPath(tiles, width, height, [[0.12, 0.32], [0.26, 0.46], [0.38, 0.48]], 'solimoes')
    carveRiverPath(tiles, width, height, [[0.88, 0.34], [0.74, 0.52], [0.62, 0.56]], 'sao_francisco')
  } else if (mapType !== 'ilhas') {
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
  }

  // Distribuição de recursos conforme bioma e relevo
  const resourceChance = mapType === 'sertao_cerrado' ? 0.31 : 0.25
  // Peixe em terra só na margem: rio navegável no hexágono ou ao lado, ou vizinho do mar; nunca na serra
  const canHoldFish = (tile: HexTile): boolean =>
    tile.relief !== 'serra' &&
    (tile.navigableRiver ||
      hexNeighbors(tile).some(nb => {
        const t = tiles[coordKey(nb)]
        return Boolean(t && (t.biome === 'agua' || t.navigableRiver))
      }))
  for (const coord of landCoords) {
    const tile = tiles[coordKey(coord)]!
    const roll = nextRandom(rng)
    rng = roll.nextState
    if (roll.value > resourceChance) continue
    const matching = data.resourceList.filter(res => {
      if (!res.biomes.includes(tile.biome)) return false
      if (res.relief && !res.relief.includes(tile.relief)) return false
      return true
    })
    if (matching.length > 0) {
      const pick = nextInt(rng, 0, matching.length - 1)
      rng = pick.nextState
      const drawn = matching[pick.value]!
      // Peixe longe da água cede o lugar a outro básico do bioma. A escolha sai da coordenada, sem gastar
      // sorteio: o resto do mapa não muda e ninguém troca peixe por luxo ou estratégico
      const basics = matching.filter(res => res.category === 'basico' && res.id !== 'peixe')
      tile.resource =
        drawn.id === 'peixe' && !canHoldFish(tile) && basics.length > 0
          ? basics[Math.abs(coord.q * 7 + coord.r * 13) % basics.length]!.id
          : drawn.id
    }
  }

  // Peixe em casas costeiras (mais abundante em mapas navais: ilhas e penínsulas)
  const fishChance = mapType === 'ilhas' ? 0.28 : mapType === 'peninsulas_sul' ? 0.22 : 0.16
  for (const tile of Object.values(tiles)) {
    if (tile.biome !== 'agua') continue
    const nearLand = hexNeighbors(tile).some(nb => {
      const t = tiles[coordKey(nb)]
      return t && t.biome !== 'agua'
    })
    if (!nearLand) continue
    const roll = nextRandom(rng)
    rng = roll.nextState
    if (roll.value < fishChance && data.resources.peixe) {
      tile.resource = 'peixe'
    }
  }

  // Escolha de posições iniciais bem espaçadas para os jogadores
  const minNeighbors = mapType === 'ilhas' ? 3 : 5
  const validStarts = landCoords.filter(c => {
    const t = tiles[coordKey(c)]!
    if (t.relief === 'serra') return false
    const landAround = hexInRadius(c, 1).filter(n => {
      const nt = tiles[coordKey(n)]
      return nt && nt.biome !== 'agua' && nt.relief !== 'serra'
    })
    return landAround.length >= minNeighbors
  })

  const starts: AxialCoord[] = []
  const pool = validStarts.length >= playerCount ? validStarts : landCoords.filter(c => tiles[coordKey(c)]?.relief !== 'serra')
  const finalPool = pool.length > 0 ? pool : landCoords
  const minDist = Math.max(4, Math.floor(Math.min(width, height) / Math.max(2, Math.ceil(Math.sqrt(playerCount)))))

  if (isHistoricalBrazil && tribeIds && tribeIds.length > 0 && finalPool.length > 0) {
    for (const tid of tribeIds) {
      const tribe = data.tribes[tid]
      const geoEntry = tribe ? BRAZIL_GEO[tribe.code] : undefined
      const normX = geoEntry ? 0.06 + geoEntry.center[0] * 0.88 : (tribe?.historicalCapitalNorm.x ?? 0.5)
      const normY = geoEntry ? 0.05 + geoEntry.center[1] * 0.9 : (tribe?.historicalCapitalNorm.y ?? 0.5)
      const targetCol = Math.round(normX * (width - 1))
      const targetRow = Math.round(normY * (height - 1))
      const targetAxial = offsetToAxial(targetCol, targetRow)
      let bestCoord: AxialCoord | null = null
      let bestScore = Infinity
      for (const candidate of landCoords) {
        const ct = tiles[coordKey(candidate)]
        if (!ct || ct.relief === 'serra') continue
        const tooClose = starts.some(s => hexDistance(s, candidate) < (playerCount > 12 ? 2 : 3))
        if (tooClose) continue
        const dist = hexDistance(candidate, targetAxial)
        if (dist < bestScore) {
          bestScore = dist
          bestCoord = candidate
        }
      }
      if (!bestCoord) {
        bestCoord = landCoords.find(c => !starts.some(s => coordKey(s) === coordKey(c))) ?? landCoords[0]!
      }
      starts.push(bestCoord)
    }
  } else if (finalPool.length > 0) {
    const firstIdx = nextInt(rng, 0, Math.max(0, Math.floor(finalPool.length * 0.25)))
    rng = firstIdx.nextState
    starts.push(finalPool[firstIdx.value]!)

    while (starts.length < playerCount && starts.length < finalPool.length) {
      let bestCoord: AxialCoord | null = null
      let bestMinD = -1
      for (const candidate of finalPool) {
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

  for (const s of starts) {
    const st = tiles[coordKey(s)]
    if (st) {
      st.relief = 'plano'
      st.elevation = 1
    }
    const nbs = hexNeighbors(s)
      .map(n => tiles[coordKey(n)])
      .filter((t): t is HexTile => Boolean(t && t.biome !== 'agua'))
    // Garante pelo menos 2 vizinhos caminháveis ao lado da capital (mesmo em ilhas compactas)
    if (nbs.length < 2) {
      for (const nb of hexNeighbors(s)) {
        const nt = tiles[coordKey(nb)]
        if (nt && nt.biome === 'agua') {
          nt.biome = st?.biome && st.biome !== 'agua' ? st.biome : 'mata_atlantica'
          nt.relief = 'plano'
          nt.elevation = 1
          nt.nativeForest = nt.biome === 'mata_atlantica' || nt.biome === 'amazonia'
          nbs.push(nt)
          landCoords.push({ q: nt.q, r: nt.r })
          if (nbs.length >= 2) break
        }
      }
    }
    if (nbs.length > 0 && !nbs.some(t => t.resource)) {
      nbs[0]!.resource = data.resources.mandioca ? 'mandioca' : data.resourceList[0]?.id
    }
  }

  // Povos Livres (Aldeias Indígenas, Quilombos e Missões) em mapas M2+
  const freePeoples: Record<string, FreePeopleState> = {}
  const targetFpCount = scenario.maxEra >= 2 || width >= 18 ? Math.min(6, Math.max(3, Math.floor(playerCount * 0.85))) : 0
  const fpTypes: FreePeopleType[] = ['aldeia', 'quilombo', 'missao']
  const usedFpCoords: AxialCoord[] = []

  for (let i = 0; i < targetFpCount; i += 1) {
    const fpType = fpTypes[i % fpTypes.length]!
    const candidates = landCoords.filter(c => {
      const t = tiles[coordKey(c)]!
      if (t.relief === 'serra') return false
      if (starts.some(s => hexDistance(s, c) < 3)) return false
      if (usedFpCoords.some(u => hexDistance(u, c) < 4)) return false
      return true
    })
    if (candidates.length === 0) break
    const pick = nextInt(rng, 0, candidates.length - 1)
    rng = pick.nextState
    const coord = candidates[pick.value]!
    usedFpCoords.push(coord)
    const names = FREE_PEOPLE_NAMES[fpType]
    const id = `fp_${i + 1}`
    freePeoples[id] = {
      id,
      name: names[i % names.length] ?? `Povo Livre ${i + 1}`,
      type: fpType,
      coord: { q: coord.q, r: coord.r },
      hp: 80,
      maxHp: 80,
      relations: {},
      allyId: null,
      defeated: false,
    }
  }

  // Encantados do folclore brasileiro (7 seres no mapa; Cuca atua como evento global)
  const enchanted: Record<string, EnchantedState> = {}
  const usedEncCoords: AxialCoord[] = [...usedFpCoords]
  if (scenario.maxEra >= 2 || width >= 16) {
    for (const encDef of data.enchantedList) {
      if (encDef.isGlobalEvent) continue
      const candidates = Object.values(tiles).filter(t => {
        if (t.relief === 'serra') return false
        if (!encDef.biomes.includes(t.biome)) return false
        if (encDef.requiresRiver && !t.navigableRiver && t.riverEdges.length === 0) return false
        if (!encDef.requiresRiver && t.biome === 'agua') return false
        if (starts.some(s => hexDistance(s, t) < 2)) return false
        if (usedEncCoords.some(u => hexDistance(u, t) < 2)) return false
        return true
      })
      const poolEnc =
        candidates.length > 0
          ? candidates
          : Object.values(tiles).filter(
              t =>
                t.relief !== 'serra' &&
                t.biome !== 'agua' &&
                encDef.biomes.includes(t.biome) &&
                !starts.some(s => hexDistance(s, t) < 2) &&
                !usedEncCoords.some(u => hexDistance(u, t) < 2),
            )
      if (poolEnc.length === 0) continue
      const pick = nextInt(rng, 0, poolEnc.length - 1)
      rng = pick.nextState
      const chosen = poolEnc[pick.value]!
      usedEncCoords.push(chosen)
      if (encDef.isBoss && !chosen.resource) {
        chosen.resource = data.resources.ouro ? 'ouro' : data.resources.borracha ? 'borracha' : data.resourceList[0]?.id
      }
      const id = `enc_${encDef.id}`
      enchanted[id] = {
        id,
        defId: encDef.id,
        coord: { q: chosen.q, r: chosen.r },
        hp: encDef.maxHp,
        maxHp: encDef.maxHp,
        active: true,
        pactOwnerId: null,
        capturedBy: null,
        tributePaidBy: [],
        usedEraEffect: 0,
      }
    }
  }

  // Presentes de exploração espalhados pelo mapa (incentivam desbravar a névoa de guerra)
  const mapGifts: Record<string, MapGiftState> = {}
  let giftRng = ((seedInt ^ 0x517cc1b7) >>> 0) || 1
  const blockedKeys = new Set<string>([
    ...starts.map(coordKey),
    ...Object.values(freePeoples).map(fp => coordKey(fp.coord)),
    ...Object.values(enchanted).map(enc => coordKey(enc.coord)),
  ])
  const usedGiftCoords: AxialCoord[] = []
  let giftSeq = 1

  const pickGiftKind = (tile: HexTile): MapGiftKind => {
    const nearWater =
      tile.navigableRiver ||
      hexNeighbors(tile).some(nb => tiles[coordKey(nb)]?.biome === 'agua')
    if (nearWater) return 'marco_navegador'
    if (tile.biome === 'amazonia' || tile.biome === 'mata_atlantica' || tile.biome === 'pantanal' || tile.nativeForest) {
      return 'oferenda_mata'
    }
    if (tile.relief === 'colina' || tile.biome === 'cerrado') {
      return 'bau_bandeirante'
    }
    return 'fardo_tropeiro'
  }

  const addGiftAt = (coord: AxialCoord): void => {
    const k = coordKey(coord)
    const tile = tiles[k]
    if (!tile) return
    const id = `gift_${giftSeq++}`
    mapGifts[id] = {
      id,
      kind: pickGiftKind(tile),
      coord: { q: coord.q, r: coord.r },
    }
    blockedKeys.add(k)
    usedGiftCoords.push({ q: coord.q, r: coord.r })
  }

  // 1) Garante ao menos 1 presente próximo (distância 2..3) de cada posição inicial para estimular a exploração cedo
  for (const start of starts) {
    const allRing = landCoords.filter(c => {
      const k = coordKey(c)
      if (blockedKeys.has(k)) return false
      const t = tiles[k]!
      if (t.relief === 'serra' || t.biome === 'agua') return false
      const d = hexDistance(start, c)
      if (d < 2 || d > 3) return false
      if (starts.some(other => hexDistance(other, c) < 2)) return false
      if (usedGiftCoords.some(u => hexDistance(u, c) < 2)) return false
      return true
    })
    const flatRing = allRing.filter(c => tiles[coordKey(c)]?.relief === 'plano')
    const ringCandidates = flatRing.length > 0 ? flatRing : allRing
    if (ringCandidates.length > 0) {
      const pick = nextInt(giftRng, 0, ringCandidates.length - 1)
      giftRng = pick.nextState
      addGiftAt(ringCandidates[pick.value]!)
    }
  }

  // 2) Espalha presentes pelo restante do mapa de forma equilibrada
  const targetGiftCount = Math.max(starts.length + 3, Math.min(26, Math.round(landCoords.length / 20)))
  const minGiftSpacing = landCoords.length < 90 ? 2 : 3
  for (let attempt = 0; attempt < targetGiftCount * 2 && usedGiftCoords.length < targetGiftCount; attempt += 1) {
    const allCandidates = landCoords.filter(c => {
      const k = coordKey(c)
      if (blockedKeys.has(k)) return false
      const t = tiles[k]!
      if (t.relief === 'serra' || t.biome === 'agua') return false
      if (starts.some(s => hexDistance(s, c) < 2)) return false
      if (usedGiftCoords.some(u => hexDistance(u, c) < minGiftSpacing)) return false
      return true
    })
    const flatCandidates = allCandidates.filter(c => tiles[coordKey(c)]?.relief === 'plano')
    const candidates = flatCandidates.length > 0 ? flatCandidates : allCandidates
    if (candidates.length === 0) break
    const pick = nextInt(giftRng, 0, candidates.length - 1)
    giftRng = pick.nextState
    addGiftAt(candidates[pick.value]!)
  }

  return { tiles, starts, freePeoples, enchanted, mapGifts, rngState: rng }
}
