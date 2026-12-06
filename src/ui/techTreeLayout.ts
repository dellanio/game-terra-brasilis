import { coordKey, getTechCostForPlayer } from '../core'
import type { GameData, GameState, PlayerState, TechBranch, TechDef, UnitClass } from '../core'

export const TECH_CARD_WIDTH = 312
export const TECH_CARD_HEIGHT = 104
export const TECH_COL_GAP = 68
export const TECH_ROW_GAP = 16
export const TECH_ERA_HEADER_H = 44
export const TECH_PADDING_X = 28
export const TECH_PADDING_TOP = 14
export const TECH_PADDING_BOTTOM = 18
export const TECH_TOTAL_ROWS = 6

export const TECH_ERA_META: Record<number, { roman: string; name: string }> = {
  1: { roman: 'I', name: 'Pindorama' },
  2: { roman: 'II', name: 'Colônia' },
  3: { roman: 'III', name: 'Império' },
  4: { roman: 'IV', name: 'República' },
  5: { roman: 'V', name: 'Modernismo' },
  6: { roman: 'VI', name: 'Contemporânea' },
}

export const TECH_BRANCH_META: Record<TechBranch, { label: string }> = {
  economia: { label: 'Economia' },
  militar: { label: 'Militar' },
  infraestrutura: { label: 'Infraestrutura' },
}

/**
 * Linha preferencial (0..5) de cada tecnologia para manter ramos alinhados
 * da esquerda para a direita com o mínimo de cruzamentos de arestas.
 */
const PREFERRED_ROW_BY_TECH_ID: Record<string, number> = {
  // Era 1
  roca_mandioca: 0,
  ceramica: 1,
  trilhas: 2,
  pesca_canoagem: 3,
  arco_borduna: 4,
  palicada_tech: 5,
  // Era 2
  engenho_acucar: 0,
  extrativismo: 1,
  cartografia: 2,
  navegacao: 3,
  metalurgia: 4,
  polvora: 5,
  // Era 3 (sub-colunas A e B)
  tropeirismo: 0,
  mineracao: 1,
  casa_fundicao: 1,
  estrada_real: 2,
  artilharia: 4,
  fortificacao_pedra: 5,
  // Era 4
  cafeicultura: 0,
  banco: 1,
  jardim_botanico: 2,
  imprensa: 3,
  marinha_guerra: 4,
  exercito_regular: 5,
  // Era 5
  borracha_tech: 0,
  industrializacao: 1,
  ferrovia: 2,
  sanitarismo: 3,
  telegrafo: 4,
  artilharia_moderna: 5,
  // Era 6
  agronegocio: 0,
  petroleo_tech: 1,
  hidreletrica: 2,
  pesquisa_cientifica: 3,
  guerra_selva: 4,
  motorizacao: 5,
}

export type TechUnlockCategory = 'unit' | 'building' | 'district' | 'wonder' | 'improvement' | 'bonus'

export interface TechUnlockBadge {
  readonly id: string
  readonly name: string
  readonly category: TechUnlockCategory
  readonly detail: string
  readonly unitClass?: UnitClass
}

const SPECIAL_UNLOCK_LABELS: Record<string, Omit<TechUnlockBadge, 'id'>> = {
  trilha: {
    name: 'Trilha (Peabiru)',
    category: 'improvement',
    detail: 'Via inicial construída por trabalhadores para reduzir o custo de movimento.',
  },
  dist_engenho: {
    name: 'Distrito Engenho',
    category: 'district',
    detail: 'Distrito produtivo e açucareiro com bônus de ouro e produção.',
  },
  dist_quartel: {
    name: 'Distrito Quartel',
    category: 'district',
    detail: 'Distrito militar que amplia o suprimento de tropas e fortalece o recrutamento.',
  },
  estrada_real_via: {
    name: 'Estrada Real',
    category: 'improvement',
    detail: 'Estrada pavimentada que acelera deslocamentos e integra cidades.',
  },
  bonus_ouro_15: {
    name: '+15% Ouro',
    category: 'bonus',
    detail: 'Aumenta em +15% todo o ouro produzido pelas suas cidades.',
  },
  ferrovia_via: {
    name: 'Ferrovia',
    category: 'improvement',
    detail: 'Via férrea de alta velocidade (custo de movimento 0,34 por hexágono).',
  },
  cura_floresta: {
    name: 'Cura na Floresta',
    category: 'bonus',
    detail: '+10 HP/turno de recuperação em florestas e mais estabilidade nas grandes cidades.',
  },
  cerrado_bonus: {
    name: 'Bônus Cerrado',
    category: 'bonus',
    detail: 'Fazendas no Cerrado passam a render alimento e produção extraordinários.',
  },
}

export function resolveTechUnlockBadge(unlockId: string, data: GameData): TechUnlockBadge {
  const unit = data.units[unlockId]
  if (unit) {
    const stats = unit.rangedStrength > 0
      ? `Força ${unit.strength}/${unit.rangedStrength} · Mov ${unit.movement}`
      : unit.strength > 0
        ? `Força ${unit.strength} · Mov ${unit.movement}`
        : `Apoio · Mov ${unit.movement}`
    return {
      id: unlockId,
      name: unit.name,
      category: 'unit',
      unitClass: unit.unitClass,
      detail: `Unidade (${stats}): ${unit.description}`,
    }
  }

  const building = data.buildings[unlockId]
  if (building) {
    return {
      id: unlockId,
      name: building.name,
      category: 'building',
      detail: `Edifício (custo ${building.cost}): ${building.description}`,
    }
  }

  const districtKey = unlockId.startsWith('dist_') ? unlockId.slice(5) : unlockId
  const district = data.districts[districtKey as keyof typeof data.districts]
  if (district) {
    return {
      id: unlockId,
      name: district.name,
      category: 'district',
      detail: `Distrito (custo ${district.cost}): ${district.description}`,
    }
  }

  const wonder = data.wonders[unlockId]
  if (wonder) {
    return {
      id: unlockId,
      name: wonder.name,
      category: 'wonder',
      detail: `Maravilha Nacional (+${wonder.victoryPoints} pts): ${wonder.globalEffect}`,
    }
  }

  const impName = data.strings[`improvement.${unlockId}`]
  if (impName) {
    return {
      id: unlockId,
      name: impName,
      category: 'improvement',
      detail: `Melhoria de terreno construída por Trabalhador ou Engenheiro.`,
    }
  }

  const special = SPECIAL_UNLOCK_LABELS[unlockId]
  if (special) {
    return { id: unlockId, ...special }
  }

  const fallback = unlockId
    .split('_')
    .map(part => (part ? part[0]!.toUpperCase() + part.slice(1) : ''))
    .join(' ')
  return {
    id: unlockId,
    name: fallback,
    category: 'bonus',
    detail: fallback,
  }
}

export interface TechLayoutNode {
  readonly tech: TechDef
  readonly col: number
  readonly subCol: number
  readonly row: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly unlocks: readonly TechUnlockBadge[]
}

export interface TechLayoutEdge {
  readonly id: string
  readonly fromId: string
  readonly toId: string
  readonly startX: number
  readonly startY: number
  readonly endX: number
  readonly endY: number
  readonly skipsColumns: boolean
  readonly channelY: number | null
  readonly path: string
}

export interface TechEraBand {
  readonly era: number
  readonly roman: string
  readonly name: string
  readonly startCol: number
  readonly colSpan: number
  readonly x: number
  readonly width: number
  readonly techIds: readonly string[]
}

export interface TechTreeLayout {
  readonly nodes: readonly TechLayoutNode[]
  readonly nodeById: Readonly<Record<string, TechLayoutNode>>
  readonly edges: readonly TechLayoutEdge[]
  readonly eraBands: readonly TechEraBand[]
  readonly totalCols: number
  readonly totalRows: number
  readonly canvasWidth: number
  readonly canvasHeight: number
}

function roundedOrthogonalPath(points: ReadonlyArray<{ x: number; y: number }>, radius = 10): string {
  if (points.length < 2) return ''
  // Remove pontos colineares redundantes
  const cleaned: Array<{ x: number; y: number }> = [points[0]!]
  for (let i = 1; i < points.length; i += 1) {
    const prev = cleaned[cleaned.length - 1]!
    const cur = points[i]!
    if (Math.abs(prev.x - cur.x) < 0.5 && Math.abs(prev.y - cur.y) < 0.5) continue
    if (cleaned.length >= 2) {
      const prev2 = cleaned[cleaned.length - 2]!
      const sameX = Math.abs(prev2.x - prev.x) < 0.5 && Math.abs(prev.x - cur.x) < 0.5
      const sameY = Math.abs(prev2.y - prev.y) < 0.5 && Math.abs(prev.y - cur.y) < 0.5
      if (sameX || sameY) {
        cleaned[cleaned.length - 1] = cur
        continue
      }
    }
    cleaned.push(cur)
  }

  if (cleaned.length === 2) {
    const a = cleaned[0]!
    const b = cleaned[1]!
    return `M ${a.x} ${a.y} L ${b.x} ${b.y}`
  }

  let d = `M ${cleaned[0]!.x} ${cleaned[0]!.y}`
  for (let i = 1; i < cleaned.length - 1; i += 1) {
    const p0 = cleaned[i - 1]!
    const p1 = cleaned[i]!
    const p2 = cleaned[i + 1]!

    const dx1 = p1.x - p0.x
    const dy1 = p1.y - p0.y
    const len1 = Math.hypot(dx1, dy1)

    const dx2 = p2.x - p1.x
    const dy2 = p2.y - p1.y
    const len2 = Math.hypot(dx2, dy2)

    const r = Math.min(radius, len1 / 2, len2 / 2)
    const inX = p1.x - (dx1 / len1) * r
    const inY = p1.y - (dy1 / len1) * r
    const outX = p1.x + (dx2 / len2) * r
    const outY = p1.y + (dy2 / len2) * r

    d += ` L ${inX.toFixed(1)} ${inY.toFixed(1)} Q ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} ${outX.toFixed(1)} ${outY.toFixed(1)}`
  }

  const last = cleaned[cleaned.length - 1]!
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`
  return d
}

export function buildTechTreeLayout(data: GameData, maxEra: number): TechTreeLayout {
  const clampedMaxEra = Math.max(1, Math.min(6, maxEra))
  const visibleTechs = data.techList.filter(t => t.era <= clampedMaxEra)
  const visibleMap = new Map(visibleTechs.map(t => [t.id, t]))

  const eraBands: TechEraBand[] = []
  const nodes: TechLayoutNode[] = []
  const nodeById: Record<string, TechLayoutNode> = {}

  let colCursor = 0
  let maxRowUsed = TECH_TOTAL_ROWS - 1
  const colStep = TECH_CARD_WIDTH + TECH_COL_GAP
  const rowStep = TECH_CARD_HEIGHT + TECH_ROW_GAP
  const gridTop = TECH_ERA_HEADER_H + TECH_PADDING_TOP

  for (let era = 1; era <= clampedMaxEra; era += 1) {
    const eraTechs = visibleTechs.filter(t => t.era === era)
    if (eraTechs.length === 0) continue

    const subColMemo = new Map<string, number>()
    const computeSubCol = (techId: string, stack = new Set<string>()): number => {
      if (subColMemo.has(techId)) return subColMemo.get(techId)!
      if (stack.has(techId)) return 0
      stack.add(techId)
      const tech = visibleMap.get(techId)
      if (!tech) return 0
      let depth = 0
      for (const reqId of tech.prerequisites) {
        const req = visibleMap.get(reqId)
        if (req && req.era === era) {
          depth = Math.max(depth, computeSubCol(reqId, stack) + 1)
        }
      }
      subColMemo.set(techId, depth)
      return depth
    }

    let eraMaxSubCol = 0
    for (const tech of eraTechs) {
      eraMaxSubCol = Math.max(eraMaxSubCol, computeSubCol(tech.id))
    }

    const colSpan = eraMaxSubCol + 1
    const startCol = colCursor
    const bandX = TECH_PADDING_X + startCol * colStep - TECH_COL_GAP / 2
    const bandWidth = colSpan * colStep

    const occupiedBySubCol = new Map<number, Set<number>>()
    const sortedEraTechs = [...eraTechs].sort((a, b) => {
      const subDiff = (subColMemo.get(a.id) ?? 0) - (subColMemo.get(b.id) ?? 0)
      if (subDiff !== 0) return subDiff
      const prefA = PREFERRED_ROW_BY_TECH_ID[a.id] ?? 99
      const prefB = PREFERRED_ROW_BY_TECH_ID[b.id] ?? 99
      if (prefA !== prefB) return prefA - prefB
      return a.id.localeCompare(b.id)
    })

    for (const tech of sortedEraTechs) {
      const subCol = subColMemo.get(tech.id) ?? 0
      const globalCol = startCol + subCol
      let usedRows = occupiedBySubCol.get(subCol)
      if (!usedRows) {
        usedRows = new Set<number>()
        occupiedBySubCol.set(subCol, usedRows)
      }
      let row = PREFERRED_ROW_BY_TECH_ID[tech.id]
      if (row === undefined || usedRows.has(row)) {
        row = 0
        while (usedRows.has(row)) row += 1
      }
      usedRows.add(row)
      if (row > maxRowUsed) maxRowUsed = row

      const x = TECH_PADDING_X + globalCol * colStep
      const y = gridTop + row * rowStep

      const node: TechLayoutNode = {
        tech,
        col: globalCol,
        subCol,
        row,
        x,
        y,
        width: TECH_CARD_WIDTH,
        height: TECH_CARD_HEIGHT,
        unlocks: tech.unlocks.map(uid => resolveTechUnlockBadge(uid, data)),
      }
      nodes.push(node)
      nodeById[tech.id] = node
    }

    const meta = TECH_ERA_META[era] ?? { roman: String(era), name: `Era ${era}` }
    eraBands.push({
      era,
      roman: meta.roman,
      name: meta.name,
      startCol,
      colSpan,
      x: Math.max(0, bandX),
      width: startCol === 0 ? bandWidth + TECH_PADDING_X - TECH_COL_GAP / 2 : bandWidth,
      techIds: eraTechs.map(t => t.id),
    })

    colCursor += colSpan
  }

  const totalCols = Math.max(1, colCursor)
  const totalRows = maxRowUsed + 1
  const canvasWidth = TECH_PADDING_X * 2 + totalCols * TECH_CARD_WIDTH + Math.max(0, totalCols - 1) * TECH_COL_GAP
  const canvasHeight = gridTop + totalRows * TECH_CARD_HEIGHT + Math.max(0, totalRows - 1) * TECH_ROW_GAP + TECH_PADDING_BOTTOM

  // Contar arestas que entram/saem em corredores para escalonar offsets suavemente
  const skipLaneUsage = new Map<number, number>()
  const colBendUsage = new Map<number, number>()
  const edges: TechLayoutEdge[] = []

  for (const node of nodes) {
    for (const reqId of node.tech.prerequisites) {
      const from = nodeById[reqId]
      if (!from) continue

      const startX = from.x + from.width
      const startY = from.y + from.height / 2
      const endX = node.x
      const endY = node.y + node.height / 2
      const skipsColumns = node.col - from.col > 1

      let path: string
      let channelY: number | null = null

      if (!skipsColumns) {
        if (Math.abs(startY - endY) < 1) {
          path = `M ${startX} ${startY} L ${endX} ${endY}`
        } else {
          const bendCount = colBendUsage.get(from.col) ?? 0
          colBendUsage.set(from.col, bendCount + 1)
          const slotOffsets = [0, -8, 8, -14, 14]
          const offset = slotOffsets[bendCount % slotOffsets.length] ?? 0
          const midX = startX + TECH_COL_GAP / 2 + offset
          path = roundedOrthogonalPath(
            [
              { x: startX, y: startY },
              { x: midX, y: startY },
              { x: midX, y: endY },
              { x: endX, y: endY },
            ],
            10,
          )
        }
      } else {
        // Aresta que pula colunas: navega pelo corredor livre horizontal entre duas fileiras
        const gapAfterRow = node.row > from.row ? from.row : Math.max(0, from.row - 1)
        const baseGapY =
          node.row > from.row
            ? from.y + from.height + TECH_ROW_GAP / 2
            : from.y - TECH_ROW_GAP / 2

        const laneIdx = skipLaneUsage.get(gapAfterRow) ?? 0
        skipLaneUsage.set(gapAfterRow, laneIdx + 1)
        const laneShifts = [0, -4, 4]
        const yShift = laneShifts[laneIdx % laneShifts.length] ?? 0
        channelY = baseGapY + yShift

        const exitX = startX + 20 + (laneIdx % 2) * 8
        const entryX = endX - 24 - (laneIdx % 2) * 8

        path = roundedOrthogonalPath(
          [
            { x: startX, y: startY },
            { x: exitX, y: startY },
            { x: exitX, y: channelY },
            { x: entryX, y: channelY },
            { x: entryX, y: endY },
            { x: endX, y: endY },
          ],
          9,
        )
      }

      edges.push({
        id: `${from.tech.id}__${node.tech.id}`,
        fromId: from.tech.id,
        toId: node.tech.id,
        startX,
        startY,
        endX,
        endY,
        skipsColumns,
        channelY,
        path,
      })
    }
  }

  return {
    nodes,
    nodeById,
    edges,
    eraBands,
    totalCols,
    totalRows,
    canvasWidth,
    canvasHeight,
  }
}

export type TechNodeStatus = 'completed' | 'active' | 'available' | 'locked'

export interface TechNodeStateInfo {
  readonly status: TechNodeStatus
  readonly cost: number
  readonly baseCost: number
  readonly boosted: boolean
  readonly biomeAffinity: boolean
  readonly progressPct: number
  readonly scienceStored: number
  readonly turnsRemaining: number | null
  readonly missingPrereqNames: readonly string[]
  readonly prevEraRequired: number
  readonly prevEraCompleted: number
  readonly prevEraShortfall: number
}

export function getEraUnlockProgress(era: number, player: PlayerState, data: GameData): {
  completedInEra: number
  totalInEra: number
  prevEraCompleted: number
  prevEraRequired: number
  isEraUnlocked: boolean
} {
  const eraTechs = data.techList.filter(t => t.era === era)
  const completedInEra = eraTechs.filter(t => player.completedTechs.includes(t.id)).length
  if (era <= 1) {
    return {
      completedInEra,
      totalInEra: eraTechs.length,
      prevEraCompleted: 0,
      prevEraRequired: 0,
      isEraUnlocked: true,
    }
  }
  const prevEraCompleted = data.techList.filter(
    t => t.era === era - 1 && player.completedTechs.includes(t.id),
  ).length
  const prevEraRequired = 4
  return {
    completedInEra,
    totalInEra: eraTechs.length,
    prevEraCompleted,
    prevEraRequired,
    isEraUnlocked: prevEraCompleted >= prevEraRequired,
  }
}

export function getTechNodeStateInfo(
  tech: TechDef,
  state: GameState,
  player: PlayerState,
  availableIds: ReadonlySet<string>,
  sciencePerTurn: number,
  data: GameData,
): TechNodeStateInfo {
  const done = player.completedTechs.includes(tech.id)
  const active = player.currentTechId === tech.id
  const avail = availableIds.has(tech.id)
  const status: TechNodeStatus = done ? 'completed' : active ? 'active' : avail ? 'available' : 'locked'

  const cost = getTechCostForPlayer(state, player, tech.id, data)
  const boosted = player.techImpulses.includes(tech.id)

  const capital = Object.values(state.cities).find(c => c.ownerId === player.id && c.isCapital)
  const capBiome = capital ? state.tiles[coordKey(capital.coord)]?.biome : data.tribes[player.tribeId]?.primaryBiome
  const biomeAffinity = Boolean(capBiome && tech.affinityBiomes.includes(capBiome))

  const stored = active ? player.scienceStored : 0
  const progressPct = done
    ? 100
    : active && cost > 0
      ? Math.max(0, Math.min(100, Math.round((stored / cost) * 100)))
      : 0

  const rate = Math.max(1, sciencePerTurn)
  const turnsRemaining = done
    ? 0
    : active
      ? Math.max(1, Math.ceil(Math.max(0, cost - stored) / rate))
      : Math.max(1, Math.ceil(cost / rate))

  const missingPrereqNames = tech.prerequisites
    .filter(reqId => !player.completedTechs.includes(reqId))
    .map(reqId => data.technologies[reqId]?.name ?? reqId)

  const eraProg = getEraUnlockProgress(tech.era, player, data)
  const prevEraShortfall = Math.max(0, eraProg.prevEraRequired - eraProg.prevEraCompleted)

  return {
    status,
    cost,
    baseCost: tech.cost,
    boosted,
    biomeAffinity,
    progressPct,
    scienceStored: stored,
    turnsRemaining,
    missingPrereqNames,
    prevEraRequired: eraProg.prevEraRequired,
    prevEraCompleted: eraProg.prevEraCompleted,
    prevEraShortfall,
  }
}

export function getTechLineage(
  techId: string,
  edges: readonly TechLayoutEdge[],
): { ancestors: Set<string>; descendants: Set<string>; edgeIds: Set<string> } {
  const ancestors = new Set<string>()
  const descendants = new Set<string>()
  const edgeIds = new Set<string>()

  const upQueue = [techId]
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!
    for (const e of edges) {
      if (e.toId === cur) {
        edgeIds.add(e.id)
        if (!ancestors.has(e.fromId)) {
          ancestors.add(e.fromId)
          upQueue.push(e.fromId)
        }
      }
    }
  }

  const downQueue = [techId]
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!
    for (const e of edges) {
      if (e.fromId === cur) {
        edgeIds.add(e.id)
        if (!descendants.has(e.toId)) {
          descendants.add(e.toId)
          downQueue.push(e.toId)
        }
      }
    }
  }

  return { ancestors, descendants, edgeIds }
}
