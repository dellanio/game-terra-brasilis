/**
 * Grade hexagonal axial (q, r) de topo pontudo (pointy-top).
 * Sem dependências de Three.js ou DOM — 100% puro e determinístico.
 */
export interface AxialCoord {
  readonly q: number
  readonly r: number
}

export type HexKey = string

export const SQRT3 = Math.sqrt(3)

/** Direções dos 6 vizinhos no sentido horário (topo pontudo). */
export const HEX_DIRECTIONS: readonly AxialCoord[] = [
  { q: 1, r: 0 },   // 0: Leste
  { q: 1, r: -1 },  // 1: Nordeste
  { q: 0, r: -1 },  // 2: Noroeste
  { q: -1, r: 0 },  // 3: Oeste
  { q: -1, r: 1 },  // 4: Sudoeste
  { q: 0, r: 1 },   // 5: Sudeste
]

export function hexKey(q: number, r: number): HexKey {
  return `${q},${r}`
}

export function coordKey(c: AxialCoord): HexKey {
  return `${c.q},${c.r}`
}

export function parseHexKey(key: HexKey): AxialCoord {
  const [qStr, rStr] = key.split(',')
  return { q: Number(qStr), r: Number(rStr) }
}

export function hexEquals(a: AxialCoord, b: AxialCoord): boolean {
  return a.q === b.q && a.r === b.r
}

export function hexAdd(a: AxialCoord, b: AxialCoord): AxialCoord {
  return { q: a.q + b.q, r: a.r + b.r }
}

export function hexDistance(a: AxialCoord, b: AxialCoord): number {
  const dq = a.q - b.q
  const dr = a.r - b.r
  const ds = (-a.q - a.r) - (-b.q - b.r)
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2
}

export function hexNeighbors(c: AxialCoord): AxialCoord[] {
  return HEX_DIRECTIONS.map(d => ({ q: c.q + d.q, r: c.r + d.r }))
}

export function hexDirectionIndex(from: AxialCoord, to: AxialCoord): number {
  const dq = to.q - from.q
  const dr = to.r - from.r
  for (let i = 0; i < HEX_DIRECTIONS.length; i += 1) {
    if (HEX_DIRECTIONS[i]!.q === dq && HEX_DIRECTIONS[i]!.r === dr) return i
  }
  return -1
}

export function hexInRadius(center: AxialCoord, radius: number): AxialCoord[] {
  const out: AxialCoord[] = []
  for (let dq = -radius; dq <= radius; dq += 1) {
    const rMin = Math.max(-radius, -dq - radius)
    const rMax = Math.min(radius, -dq + radius)
    for (let dr = rMin; dr <= rMax; dr += 1) {
      out.push({ q: center.q + dq, r: center.r + dr })
    }
  }
  return out
}

export function hexRing(center: AxialCoord, radius: number): AxialCoord[] {
  if (radius <= 0) return [{ q: center.q, r: center.r }]
  const results: AxialCoord[] = []
  let current: AxialCoord = {
    q: center.q + HEX_DIRECTIONS[4]!.q * radius,
    r: center.r + HEX_DIRECTIONS[4]!.r * radius,
  }
  for (let side = 0; side < 6; side += 1) {
    const dir = HEX_DIRECTIONS[side]!
    for (let step = 0; step < radius; step += 1) {
      results.push(current)
      current = { q: current.q + dir.q, r: current.r + dir.r }
    }
  }
  return results
}

/** Conversão axial (topo pontudo) -> coordenadas 2D no plano XZ (raio = 1 por padrão). */
export function axialToWorld(c: AxialCoord, hexSize = 1): { x: number; z: number } {
  const x = hexSize * (SQRT3 * c.q + (SQRT3 / 2) * c.r)
  const z = hexSize * (1.5 * c.r)
  return { x, z }
}

/** Conversão coordenadas no plano XZ -> axial arredondada mais próxima. */
export function worldToAxial(x: number, z: number, hexSize = 1): AxialCoord {
  const fq = ((SQRT3 / 3) * x - (1 / 3) * z) / hexSize
  const fr = ((2 / 3) * z) / hexSize
  return axialRound(fq, fr)
}

export function axialRound(fq: number, fr: number): AxialCoord {
  const fs = -fq - fr
  let rq = Math.round(fq)
  let rr = Math.round(fr)
  const rs = Math.round(fs)
  const dq = Math.abs(rq - fq)
  const dr = Math.abs(rr - fr)
  const ds = Math.abs(rs - fs)
  if (dq > dr && dq > ds) {
    rq = -rr - rs
  } else if (dr > ds) {
    rr = -rq - rs
  }
  return { q: rq === 0 ? 0 : rq, r: rr === 0 ? 0 : rr }
}

/** Conversão de coordenadas offset (odd-r, colunas × linhas) para axial. */
export function offsetToAxial(col: number, row: number): AxialCoord {
  const q = col - Math.floor((row - (row & 1)) / 2)
  return { q, r: row }
}

export function axialToOffset(c: AxialCoord): { col: number; row: number } {
  const col = c.q + Math.floor((c.r - (c.r & 1)) / 2)
  return { col, row: c.r }
}

export interface PathNode {
  readonly coord: AxialCoord
  readonly cost: number
}

export interface PathResult {
  readonly path: AxialCoord[]
  readonly totalCost: number
}

/**
 * Busca de caminho A* em grade hexagonal com custo arbitrário por passo e suporte a Zona de Controle.
 * `stepCost(from, to)` retorna número positivo ou `Infinity` se intransponível.
 * `stopsAt(coord)` retorna true se entrar nessa casa encerra o turno (ex: Zona de Controle).
 */
export function findHexPath(
  start: AxialCoord,
  goal: AxialCoord,
  stepCost: (from: AxialCoord, to: AxialCoord) => number,
  options?: {
    maxCost?: number
    stopsAt?: (coord: AxialCoord) => boolean
  },
): PathResult | null {
  if (hexEquals(start, goal)) return { path: [start], totalCost: 0 }
  const startK = coordKey(start)
  const goalK = coordKey(goal)
  const maxCost = options?.maxCost ?? Infinity

  const openSet: Array<{ coord: AxialCoord; key: HexKey; g: number; f: number }> = [
    { coord: start, key: startK, g: 0, f: hexDistance(start, goal) },
  ]
  const cameFrom = new Map<HexKey, AxialCoord>()
  const gScore = new Map<HexKey, number>([[startK, 0]])
  const closed = new Set<HexKey>()

  while (openSet.length > 0) {
    // Desempate determinístico por f, depois g, depois chave lexicográfica
    let bestIdx = 0
    for (let i = 1; i < openSet.length; i += 1) {
      const a = openSet[i]!
      const b = openSet[bestIdx]!
      if (a.f < b.f || (a.f === b.f && (a.g < b.g || (a.g === b.g && a.key < b.key)))) {
        bestIdx = i
      }
    }
    const current = openSet.splice(bestIdx, 1)[0]!
    if (closed.has(current.key)) continue
    if (current.key === goalK) {
      const path: AxialCoord[] = [current.coord]
      let cursor = current.key
      while (cameFrom.has(cursor)) {
        const prev = cameFrom.get(cursor)!
        path.push(prev)
        cursor = coordKey(prev)
      }
      path.reverse()
      return { path, totalCost: current.g }
    }
    closed.add(current.key)

    // Se entrou em ZoC (não sendo o ponto de partida), não expande além dessa casa no mesmo turno
    if (current.key !== startK && options?.stopsAt && options.stopsAt(current.coord)) {
      continue
    }

    for (const neighbor of hexNeighbors(current.coord)) {
      const nKey = coordKey(neighbor)
      if (closed.has(nKey)) continue
      const cost = stepCost(current.coord, neighbor)
      if (!Number.isFinite(cost) || cost <= 0) continue
      const tentativeG = current.g + cost
      if (tentativeG > maxCost) continue
      const existingG = gScore.get(nKey)
      if (existingG === undefined || tentativeG < existingG) {
        cameFrom.set(nKey, current.coord)
        gScore.set(nKey, tentativeG)
        openSet.push({
          coord: neighbor,
          key: nKey,
          g: tentativeG,
          f: tentativeG + hexDistance(neighbor, goal),
        })
      }
    }
  }
  return null
}

/**
 * Calcula todos os hexágonos alcançáveis dentro de `movementBudget` (Dijkstra determinístico).
 * Se o movimento restante for positivo e a casa vizinha tiver custo maior que o orçamento restante,
 * segue a regra 4X clássica: unidade com movimento cheio pode entrar em casa de custo maior (gasta todo movimento).
 */
export function computeReachableHexes(
  start: AxialCoord,
  movementRemaining: number,
  maxMovement: number,
  stepCost: (from: AxialCoord, to: AxialCoord) => number,
  stopsAt?: (coord: AxialCoord) => boolean,
): Map<HexKey, { coord: AxialCoord; cost: number; parent: HexKey | null }> {
  const result = new Map<HexKey, { coord: AxialCoord; cost: number; parent: HexKey | null }>()
  if (movementRemaining <= 0) return result

  const startK = coordKey(start)
  const dist = new Map<HexKey, number>([[startK, 0]])
  const queue: Array<{ coord: AxialCoord; key: HexKey; cost: number }> = [
    { coord: start, key: startK, cost: 0 },
  ]

  while (queue.length > 0) {
    let bestIdx = 0
    for (let i = 1; i < queue.length; i += 1) {
      const a = queue[i]!
      const b = queue[bestIdx]!
      if (a.cost < b.cost || (a.cost === b.cost && a.key < b.key)) bestIdx = i
    }
    const cur = queue.splice(bestIdx, 1)[0]!
    if (cur.cost > (dist.get(cur.key) ?? Infinity)) continue
    if (cur.key !== startK && stopsAt && stopsAt(cur.coord)) continue

    for (const nb of hexNeighbors(cur.coord)) {
      const nbK = coordKey(nb)
      const rawStep = stepCost(cur.coord, nb)
      if (!Number.isFinite(rawStep) || rawStep <= 0) continue

      let nextCost = cur.cost + rawStep
      // Regra 4X: se ainda está no ponto inicial com movimento cheio, sempre pode entrar em vizinho transponível
      if (cur.key === startK && movementRemaining >= maxMovement && nextCost > movementRemaining) {
        nextCost = movementRemaining
      }
      if (nextCost > movementRemaining) continue

      // Entrar em ZoC consome o restante do movimento
      if (stopsAt && stopsAt(nb)) {
        nextCost = movementRemaining
      }

      const prev = dist.get(nbK)
      if (prev === undefined || nextCost < prev) {
        dist.set(nbK, nextCost)
        result.set(nbK, { coord: nb, cost: nextCost, parent: cur.key })
        if (nextCost < movementRemaining) {
          queue.push({ coord: nb, key: nbK, cost: nextCost })
        }
      }
    }
  }
  return result
}
