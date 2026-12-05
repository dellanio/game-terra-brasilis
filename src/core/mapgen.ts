import { coordKey, hexDirectionIndex, hexDistance, hexInRadius, hexNeighbors, offsetToAxial } from './hex'
import type { AxialCoord, HexKey } from './hex'
import { nextInt, nextRandom } from './rng'
import type { EnchantedState, FreePeopleState, FreePeopleType, GameData, HexTile, ReliefType, RiverBasin, ScenarioDef } from './types'

export interface GeneratedMapResult {
  tiles: Record<HexKey, HexTile>
  starts: AxialCoord[]
  freePeoples: Record<string, FreePeopleState>
  enchanted: Record<string, EnchantedState>
  rngState: number
}

const FREE_PEOPLE_NAMES: Record<FreePeopleType, readonly string[]> = {
  aldeia: ['Aldeia Tupinambá', 'Aldeia Guarani', 'Aldeia Yanomami', 'Aldeia Munduruku', 'Aldeia Xavante', 'Aldeia Cariri'],
  quilombo: ['Quilombo dos Palmares', 'Quilombo Kalunga', 'Quilombo do Piolho', 'Quilombo do Ambrósio'],
  missao: ['Missão São Miguel', 'Missão de Ibiapaba', 'Missão do Tapajós', 'Missão São Nicolau'],
}

// Polígono estilizado fiel ao contorno geográfico do Brasil em coordenadas normalizadas [0..1]
const BRAZIL_POLYGON: ReadonlyArray<readonly [number, number]> = [
  [0.50, 0.04], // Oiapoque (AP)
  [0.58, 0.16], // Foz do Amazonas (PA)
  [0.68, 0.22], // São Luís (MA)
  [0.81, 0.25], // Fortaleza (CE)
  [0.91, 0.30], // Natal (RN)
  [0.90, 0.39], // Recife (PE)
  [0.86, 0.46], // Maceió / Aracaju (AL/SE)
  [0.80, 0.52], // Salvador (BA)
  [0.79, 0.60], // Sul da Bahia
  [0.79, 0.67], // Vitória (ES)
  [0.74, 0.74], // Rio de Janeiro (RJ)
  [0.64, 0.76], // Santos (SP)
  [0.60, 0.85], // Florianópolis (SC)
  [0.52, 0.96], // Chuí (RS)
  [0.42, 0.91], // Fronteira Oeste RS
  [0.48, 0.79], // Foz do Iguaçu (PR)
  [0.38, 0.66], // Corumbá / Pantanal (MS)
  [0.34, 0.52], // Cáceres (MT)
  [0.22, 0.42], // Guajará-Mirim (RO)
  [0.07, 0.36], // Cruzeiro do Sul (AC)
  [0.12, 0.22], // Tabatinga (AM)
  [0.18, 0.12], // Cabeça do Cachorro (AM)
  [0.34, 0.04], // Monte Roraima (RR)
  [0.44, 0.09], // Fronteira Norte
]

function isInsideBrazilPolygon(x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = BRAZIL_POLYGON.length - 1; i < BRAZIL_POLYGON.length; j = i, i += 1) {
    const xi = BRAZIL_POLYGON[i]![0]
    const yi = BRAZIL_POLYGON[i]![1]
    const xj = BRAZIL_POLYGON[j]![0]
    const yj = BRAZIL_POLYGON[j]![1]
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function pickHistoricalBrazilBiome(nx: number, ny: number, noise: number): string {
  const j = (noise - 0.5) * 0.04
  const x = nx + j
  const y = ny + j
  // Pampa no extremo Sul (RS)
  if (y >= 0.85) return 'pampa'
  // Pantanal a oeste de MS e sudoeste de MT
  if (x >= 0.33 && x <= 0.48 && y >= 0.55 && y <= 0.72) return 'pantanal'
  // Amazônia no Norte e Noroeste
  if (y < 0.43 && x < 0.65) return 'amazonia'
  if (y < 0.30 && x < 0.70) return 'amazonia'
  // Faixa costeira da Mata Atlântica (RN até SC + interior de PR/SP/RJ/ES)
  if (y >= 0.34 && y < 0.52 && x >= 0.83) return 'mata_atlantica'
  if (y >= 0.52 && y < 0.75 && x >= 0.72) return 'mata_atlantica'
  if (y >= 0.70 && y < 0.85 && x >= 0.50) return 'mata_atlantica'
  // Caatinga no semiárido nordestino
  if (y >= 0.25 && y <= 0.56 && x >= 0.67 && x < 0.84) return 'caatinga'
  // Cerrado no Planalto Central (GO, DF, TO, MG, MT, oeste da BA)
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

function pickBiomeByLatitude(
  normRow: number,
  normCol: number,
  noise: number,
  allowedBiomes: readonly string[],
): string {
  const has = (id: string) => allowedBiomes.includes(id)
  if (allowedBiomes.length <= 3) {
    if (normRow < 0.36 + (noise - 0.5) * 0.14 && has('amazonia')) return 'amazonia'
    if (normRow < 0.68 + (noise - 0.5) * 0.14 && has('cerrado')) return 'cerrado'
    if (has('pampa')) return 'pampa'
    return allowedBiomes[0] ?? 'cerrado'
  }

  // Distribuição dos 6 biomas inspirada na geografia do Brasil (com transição orgânica)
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
  const isHistoricalBrazil = scenario.mapType === 'brasil_historico'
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

      const dx = (normCol - 0.5) * 2
      const dy = (normRow - 0.5) * 2
      const distEdge = Math.hypot(dx * 0.92, dy * 0.92)
      const isBorderWater =
        col === 0 ||
        col === width - 1 ||
        row === 0 ||
        row === height - 1 ||
        (isHistoricalBrazil
          ? !isInsideBrazilPolygon(normCol, normRow)
          : distEdge > 0.95 + (n1 - 0.5) * 0.14)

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

      const biome = isHistoricalBrazil
        ? pickHistoricalBrazilBiome(normCol, normRow, n1)
        : pickBiomeByLatitude(normRow, normCol, n1, allowedBiomes)
      let relief: ReliefType = 'plano'
      let elevation = 1
      const isSerraZone =
        isHistoricalBrazil &&
        ((normCol >= 0.62 && normCol <= 0.76 && normRow >= 0.58 && normRow <= 0.74) || // Espinhaço / Serra do Mar
          (normCol >= 0.54 && normCol <= 0.62 && normRow >= 0.77 && normRow <= 0.86)) // Serra Geral
      if (n2 > (isSerraZone ? 0.72 : 0.85)) {
        relief = 'serra'
        elevation = 3
      } else if (n2 > (isSerraZone ? 0.45 : 0.65)) {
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

  // Rios navegáveis (1 a 3 grandes bacias cortando o continente)
  if (isHistoricalBrazil) {
    // 4 grandes bacias navegáveis reais do Brasil (GDD seção 3)
    carveRiverPath(tiles, width, height, [[0.13, 0.24], [0.31, 0.22], [0.46, 0.20], [0.56, 0.18]], 'solimoes')
    carveRiverPath(tiles, width, height, [[0.65, 0.62], [0.71, 0.52], [0.76, 0.44], [0.85, 0.44]], 'sao_francisco')
    carveRiverPath(tiles, width, height, [[0.58, 0.64], [0.54, 0.72], [0.50, 0.78]], 'parana')
    carveRiverPath(tiles, width, height, [[0.41, 0.52], [0.40, 0.62], [0.41, 0.68]], 'paraguai')
  } else {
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
  for (const coord of landCoords) {
    const tile = tiles[coordKey(coord)]!
    const roll = nextRandom(rng)
    rng = roll.nextState
    if (roll.value > 0.25) continue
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
    if (roll.value < 0.16 && data.resources.peixe) {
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

  if (isHistoricalBrazil && tribeIds && tribeIds.length > 0 && pool.length > 0) {
    // Posiciona cada tribo na localização geográfica real de sua capital (historicalCapitalNorm)
    for (const tid of tribeIds) {
      const tribe = data.tribes[tid]
      const targetCol = Math.round((tribe?.historicalCapitalNorm.x ?? 0.5) * (width - 1))
      const targetRow = Math.round((tribe?.historicalCapitalNorm.y ?? 0.5) * (height - 1))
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
  } else if (pool.length > 0) {
    const firstIdx = nextInt(rng, 0, Math.max(0, Math.floor(pool.length * 0.22)))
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
      // Fallback suave para rios se não encontrou tile com riverEdges no bioma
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
      // Mapinguari guarda um recurso raro no coração da mata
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

  return { tiles, starts, freePeoples, enchanted, rngState: rng }
}
