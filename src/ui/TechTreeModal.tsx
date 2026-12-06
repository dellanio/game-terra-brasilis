import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { GameData, GameState, PlayerState, TechDef } from '../core'
import { DialogModal } from './DialogModal'
import { ScienceArtIcon, UnitClassIcon } from './ArtIcons'
import {
  buildTechTreeLayout,
  getEraUnlockProgress,
  getTechLineage,
  getTechNodeStateInfo,
  TECH_BRANCH_META,
  TECH_ERA_HEADER_H,
  TECH_ERA_META,
} from './techTreeLayout'
import type { TechLayoutNode, TechNodeStateInfo, TechUnlockBadge } from './techTreeLayout'

export interface TechTreeModalProps {
  state: GameState
  player: PlayerState
  data: GameData
  availableTechs: readonly string[]
  sciencePerTurn: number
  onSelectTech: (techId: string) => void
  onClose: () => void
}

function TechMedallionGlyph({ tech }: { tech: TechDef }) {
  const id = tech.id
  const stroke = '#23170d'
  const accent = '#c99532'

  // Ícones temáticos específicos para reconhecimento instantâneo na timeline
  if (id === 'pesca_canoagem' || id === 'navegacao' || id === 'marinha_guerra') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 4v14M8.5 7.5h7M6 14.5c1.5 3 4 4.5 6 4.5s4.5-1.5 6-4.5" fill="none" stroke={stroke} stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="12" cy="4.8" r="1.7" fill={accent} stroke={stroke} stroke-width="1.1" />
      </svg>
    )
  }
  if (id === 'roca_mandioca' || id === 'cafeicultura' || id === 'agronegocio' || id === 'jardim_botanico' || id === 'borracha_tech' || id === 'extrativismo') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 19V7.5" stroke={stroke} stroke-width="1.8" stroke-linecap="round" />
        <path d="M12 14.5c-4-.3-6-3-5.2-6 3 .5 4.9 2.4 5.2 6z" fill="#3e8c57" stroke={stroke} stroke-width="1.1" />
        <path d="M12 13c4-.3 6-3 5.2-6-3 .5-4.9 2.4-5.2 6z" fill="#52a86e" stroke={stroke} stroke-width="1.1" />
      </svg>
    )
  }
  if (id === 'palicada_tech' || id === 'fortificacao_pedra') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 19V8h3v3h2V8h4v3h2V8h3v11H5z" fill="#a88b62" stroke={stroke} stroke-width="1.5" stroke-linejoin="round" />
        <path d="M10 19v-4h4v4" fill="#4f3722" stroke={stroke} stroke-width="1.2" />
      </svg>
    )
  }
  if (id === 'polvora' || id === 'artilharia' || id === 'artilharia_moderna' || id === 'motorizacao') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 14l11-6 2.5 4.2-11 6z" fill="#5b4634" stroke={stroke} stroke-width="1.4" stroke-linejoin="round" />
        <circle cx="9.5" cy="16.5" r="3.2" fill={accent} stroke={stroke} stroke-width="1.4" />
        <path d="M17.5 6.5l2-1.8M19 9.5l2.2-.3" stroke="#b93a2f" stroke-width="1.7" stroke-linecap="round" />
      </svg>
    )
  }
  if (id === 'arco_borduna' || id === 'metalurgia' || id === 'exercito_regular' || id === 'guerra_selva') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 19L18 6M13.5 5.5H18.5V10.5" fill="none" stroke={stroke} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M6.5 14.5l3 3M11.5 13l6.5 6" fill="none" stroke="#8f2c24" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    )
  }
  if (id === 'trilhas' || id === 'estrada_real' || id === 'ferrovia' || id === 'tropeirismo') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7.5 4L4.5 20M16.5 4l3 16" stroke={stroke} stroke-width="1.9" stroke-linecap="round" />
        <path d="M8 8h8M7 12.5h10M6 17h12" stroke={accent} stroke-width="1.6" stroke-linecap="round" />
      </svg>
    )
  }
  if (id === 'mineracao' || id === 'industrializacao' || id === 'petroleo_tech' || id === 'hidreletrica') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" fill={accent} stroke={stroke} stroke-width="1.5" />
        <path d="M12 3.8v2.6M12 17.6v2.6M3.8 12h2.6M17.6 12h2.6M6.2 6.2l1.8 1.8M16 16l1.8 1.8M17.8 6.2L16 8M8 16l-1.8 1.8" stroke={stroke} stroke-width="1.8" stroke-linecap="round" />
      </svg>
    )
  }
  if (id === 'casa_fundicao' || id === 'banco' || id === 'engenho_acucar' || id === 'ceramica') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="7.5" fill={accent} stroke={stroke} stroke-width="1.5" />
        <path d="M12 7.5v9M9.6 9.8h3.7a1.8 1.8 0 0 1 0 3.6h-2.6a1.8 1.8 0 0 0 0 3.6h3.9" fill="none" stroke={stroke} stroke-width="1.5" stroke-linecap="round" />
      </svg>
    )
  }
  if (id === 'sanitarismo') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M10 5h4v5h5v4h-5v5h-4v-5H5v-4h5z" fill="#2d7a4b" stroke={stroke} stroke-width="1.4" stroke-linejoin="round" />
      </svg>
    )
  }
  // Cartografia, Imprensa, Telégrafo, Pesquisa Científica
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="7.2" fill="none" stroke="#1e5687" stroke-width="1.5" />
      <ellipse cx="12" cy="12" rx="7.2" ry="2.8" transform="rotate(-28 12 12)" fill="none" stroke={stroke} stroke-width="1.35" />
      <ellipse cx="12" cy="12" rx="2.8" ry="7.2" transform="rotate(-28 12 12)" fill="none" stroke={accent} stroke-width="1.35" />
      <circle cx="12" cy="12" r="1.9" fill="#1e5687" />
    </svg>
  )
}

function UnlockGlyph({ badge }: { badge: TechUnlockBadge }) {
  if (badge.category === 'unit') {
    return <UnitClassIcon unitClass={badge.unitClass ?? 'infantaria'} size={15} />
  }
  if (badge.category === 'building') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 20h16M6 20V10l6-5 6 5v10" />
        <path d="M10 20v-5h4v5" />
      </svg>
    )
  }
  if (badge.category === 'district') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
        <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (badge.category === 'wonder') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 3l2.6 5.8 6.4.6-4.8 4.2 1.5 6.3L12 16.6 6.3 19.9l1.5-6.3L3 9.4l6.4-.6z" />
      </svg>
    )
  }
  if (badge.category === 'improvement') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 20l8-8M14 4l6 6-3 3-6-6z" />
      </svg>
    )
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

const UNLOCK_CATEGORY_LABEL: Record<TechUnlockBadge['category'], string> = {
  unit: 'Unidade',
  building: 'Edifício',
  district: 'Distrito',
  wonder: 'Maravilha',
  improvement: 'Melhoria',
  bonus: 'Bônus',
}

export function TechTreeModal({
  state,
  player,
  data,
  availableTechs,
  sciencePerTurn,
  onSelectTech,
  onClose,
}: TechTreeModalProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    active: boolean
    moved: boolean
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  })

  const layout = useMemo(() => buildTechTreeLayout(data, state.maxEra), [data, state.maxEra])
  const availableSet = useMemo(() => new Set(availableTechs), [availableTechs])

  const defaultSelectedId = useMemo(() => {
    if (player.currentTechId && layout.nodeById[player.currentTechId]) return player.currentTechId
    if (availableTechs[0] && layout.nodeById[availableTechs[0]]) return availableTechs[0]
    return layout.nodes[0]?.tech.id ?? null
  }, [player.currentTechId, availableTechs, layout])

  const [selectedTechId, setSelectedTechId] = useState<string | null>(defaultSelectedId)
  const [hoveredTechId, setHoveredTechId] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  // Mantém seleção sincronizada caso a tech ativa mude ou não exista no layout
  useEffect(() => {
    if (!selectedTechId || !layout.nodeById[selectedTechId]) {
      setSelectedTechId(defaultSelectedId)
    }
  }, [defaultSelectedId, layout, selectedTechId])

  const nodeStates = useMemo(() => {
    const map: Record<string, TechNodeStateInfo> = {}
    for (const node of layout.nodes) {
      map[node.tech.id] = getTechNodeStateInfo(
        node.tech,
        state,
        player,
        availableSet,
        sciencePerTurn,
        data,
      )
    }
    return map
  }, [layout.nodes, state, player, availableSet, sciencePerTurn, data])

  const focusTechId = hoveredTechId ?? selectedTechId
  const lineage = useMemo(
    () => (focusTechId ? getTechLineage(focusTechId, layout.edges) : null),
    [focusTechId, layout.edges],
  )

  const hasIncoming = useMemo(() => new Set(layout.edges.map(e => e.toId)), [layout.edges])
  const hasOutgoing = useMemo(() => new Set(layout.edges.map(e => e.fromId)), [layout.edges])

  // Ao abrir, posiciona a timeline na coluna da pesquisa atual (ou primeira disponível)
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    const targetNode =
      (player.currentTechId ? layout.nodeById[player.currentTechId] : undefined) ??
      (availableTechs[0] ? layout.nodeById[availableTechs[0]] : undefined) ??
      layout.nodes[0]
    if (!targetNode) return
    const targetScroll = Math.max(0, targetNode.x - 120)
    vp.scrollLeft = targetScroll
  }, [layout])

  // Scroll vertical da roda do mouse desliza a timeline horizontalmente
  const handleWheel = (e: WheelEvent) => {
    const vp = viewportRef.current
    if (!vp) return
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && vp.scrollWidth > vp.clientWidth) {
      vp.scrollLeft += e.deltaY
      e.preventDefault()
    }
  }

  const handlePointerDown = (e: PointerEvent) => {
    const target = e.target as HTMLElement | null
    if (target?.closest('button')) return
    const vp = viewportRef.current
    if (!vp) return
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    }
  }

  const handlePointerMove = (e: PointerEvent) => {
    if (!dragRef.current.active) return
    const vp = viewportRef.current
    if (!vp) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    if (!dragRef.current.moved && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      dragRef.current.moved = true
      setIsDragging(true)
    }
    if (dragRef.current.moved) {
      vp.scrollLeft = dragRef.current.scrollLeft - dx
      vp.scrollTop = dragRef.current.scrollTop - dy
    }
  }

  const endDrag = () => {
    if (dragRef.current.active) {
      dragRef.current.active = false
      setIsDragging(false)
      window.setTimeout(() => {
        dragRef.current.moved = false
      }, 0)
    }
  }

  const scrollToEra = (era: number) => {
    const vp = viewportRef.current
    const band = layout.eraBands.find(b => b.era === era)
    if (!vp || !band) return
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    vp.scrollTo({
      left: Math.max(0, band.x - 16),
      behavior: prefersReduced ? 'auto' : 'smooth',
    })
  }

  const handleCardClick = (node: TechLayoutNode, info: TechNodeStateInfo) => {
    if (dragRef.current.moved) return
    setSelectedTechId(node.tech.id)
    if (info.status === 'available') {
      onSelectTech(node.tech.id)
    }
  }

  const selectedNode = selectedTechId ? layout.nodeById[selectedTechId] ?? null : null
  const selectedInfo = selectedNode ? nodeStates[selectedNode.tech.id] ?? null : null
  const activeTech = player.currentTechId ? data.technologies[player.currentTechId] ?? null : null
  const activeTechInfo = activeTech ? nodeStates[activeTech.id] ?? null : null
  const completedCount = layout.nodes.filter(n => player.completedTechs.includes(n.tech.id)).length
  const totalCount = layout.nodes.length
  const currentEraMeta = TECH_ERA_META[player.era] ?? { roman: String(player.era), name: `Era ${player.era}` }

  return (
    <DialogModal
      id="modal-tech"
      labelledBy="modal-tech-title"
      cardClassName="tech-tree-modal-card"
      onClose={onClose}
    >
      {/* Cabeçalho da Árvore Tecnológica */}
      <header class="tech-tree-header">
        <div class="tech-tree-header-left">
          <ScienceArtIcon size={34} />
          <div class="tech-tree-title-block">
            <h2 id="modal-tech-title" class="tech-tree-title">
              Árvore Tecnológica
            </h2>
            <div class="tech-tree-subtitle num-tabular">
              <span>Era {currentEraMeta.roman} · {currentEraMeta.name}</span>
              <span class="tech-sep" aria-hidden="true">·</span>
              <span class="tech-rate-pill">+{sciencePerTurn} Ciência/turno</span>
              <span class="tech-sep" aria-hidden="true">·</span>
              <span>{completedCount}/{totalCount} concluídas</span>
              {activeTech && activeTechInfo && (
                <>
                  <span class="tech-sep" aria-hidden="true">·</span>
                  <span class="tech-current-pill">
                    Pesquisando: <strong>{activeTech.name}</strong> ({activeTechInfo.scienceStored}/{activeTechInfo.cost} · {activeTechInfo.turnsRemaining}t)
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          class="btn btn-close-x"
          aria-label="Fechar Árvore Tecnológica"
          onClick={onClose}
        >
          ✕
        </button>
      </header>

      {/* Navegação rápida por Eras + Legenda */}
      <div class="tech-tree-toolbar">
        <nav class="tech-era-pills" aria-label="Ir para Era na linha do tempo">
          {layout.eraBands.map(band => {
            const prog = getEraUnlockProgress(band.era, player, data)
            const isCurrent = band.era === player.era
            return (
              <button
                key={band.era}
                type="button"
                class={`tech-era-pill${isCurrent ? ' is-current' : ''}${!prog.isEraUnlocked ? ' is-locked' : ''}`}
                onClick={() => scrollToEra(band.era)}
              >
                <span class="tech-era-pill-roman">Era {band.roman}</span>
                <span class="tech-era-pill-name">{band.name}</span>
                <span class="tech-era-pill-count num-tabular">
                  {prog.completedInEra}/{prog.totalInEra}
                </span>
              </button>
            )
          })}
        </nav>

        <div class="tech-tree-legend" aria-label="Legenda dos estados">
          <span class="tech-legend-item is-completed"><i /> Concluída</span>
          <span class="tech-legend-item is-active"><i /> Pesquisando</span>
          <span class="tech-legend-item is-available"><i /> Disponível</span>
          <span class="tech-legend-item is-locked"><i /> Bloqueada</span>
        </div>
      </div>

      {/* Palco Horizontal Estilo Timeline (Civ VI × Cartografia Terra Brasilis) */}
      <div
        ref={viewportRef}
        class={`tech-timeline-viewport${isDragging ? ' is-dragging' : ''}`}
        data-tech-timeline="horizontal"
        tabIndex={0}
        aria-label="Linha do tempo horizontal da árvore tecnológica. Role horizontalmente ou arraste para navegar entre as Eras."
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        <div
          class="tech-timeline-canvas"
          style={{
            width: `${layout.canvasWidth}px`,
            height: `${layout.canvasHeight}px`,
          }}
        >
          {/* Faixas verticais de Era com cabeçalhos da Timeline */}
          {layout.eraBands.map((band, idx) => {
            const prog = getEraUnlockProgress(band.era, player, data)
            const isCurrent = band.era === player.era
            return (
              <div
                key={band.era}
                class={`tech-era-band${idx % 2 === 1 ? ' is-alt' : ''}${isCurrent ? ' is-current' : ''}${!prog.isEraUnlocked ? ' is-locked' : ''}`}
                data-era-band={band.era}
                style={{
                  left: `${band.x}px`,
                  width: `${band.width}px`,
                  height: `${layout.canvasHeight}px`,
                }}
              >
                <div class="tech-era-band-head" style={{ height: `${TECH_ERA_HEADER_H}px` }}>
                  <div class="tech-era-band-title">
                    <span class="tech-era-roman-tag">ERA {band.roman}</span>
                    <strong>{band.name}</strong>
                  </div>
                  <div class="tech-era-band-meta num-tabular">
                    <span>{prog.completedInEra}/{prog.totalInEra}</span>
                    {band.era > 1 && (
                      prog.isEraUnlocked ? (
                        <span class="tech-era-gate is-open">Liberada</span>
                      ) : (
                        <span
                          class="tech-era-gate is-closed"
                          title={`Conclua ${prog.prevEraRequired} tecnologias da Era ${TECH_ERA_META[band.era - 1]?.roman ?? band.era - 1} para liberar`}
                        >
                          {prog.prevEraCompleted}/{prog.prevEraRequired} Era {TECH_ERA_META[band.era - 1]?.roman ?? band.era - 1}
                        </span>
                      )
                    )}
                  </div>
                </div>
              </div>
            )
          })}

          {/* Camada SVG de conexões ortogonais e pinos */}
          <svg
            class="tech-timeline-edges"
            width={layout.canvasWidth}
            height={layout.canvasHeight}
            viewBox={`0 0 ${layout.canvasWidth} ${layout.canvasHeight}`}
            aria-hidden="true"
          >
            {layout.edges.map(edge => {
              const fromStatus = nodeStates[edge.fromId]?.status ?? 'locked'
              const toStatus = nodeStates[edge.toId]?.status ?? 'locked'
              const edgeState =
                fromStatus === 'completed' && toStatus === 'completed'
                  ? 'is-completed'
                  : fromStatus === 'completed' && (toStatus === 'active' || toStatus === 'available')
                    ? 'is-ready'
                    : 'is-locked'
              const isHighlighted = lineage ? lineage.edgeIds.has(edge.id) : false
              const isDimmed = Boolean(hoveredTechId && lineage && !isHighlighted)
              return (
                <g
                  key={edge.id}
                  class={`tech-edge-group ${edgeState}${isHighlighted ? ' is-highlighted' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                >
                  <path class="tech-edge-casing" d={edge.path} />
                  <path class="tech-edge-line" d={edge.path} />
                </g>
              )
            })}

            {/* Pinos circulares na lateral esquerda e direita dos cartões conectados */}
            {layout.nodes.map(node => {
              const status = nodeStates[node.tech.id]?.status ?? 'locked'
              const isInFocus = Boolean(
                focusTechId &&
                  (focusTechId === node.tech.id ||
                    lineage?.ancestors.has(node.tech.id) ||
                    lineage?.descendants.has(node.tech.id)),
              )
              const cy = node.y + node.height / 2
              return (
                <g key={`pins-${node.tech.id}`} class={`tech-pin-group is-${status}${isInFocus ? ' is-highlighted' : ''}`}>
                  {hasIncoming.has(node.tech.id) && (
                    <circle cx={node.x} cy={cy} r="4.5" class="tech-connector-pin" />
                  )}
                  {hasOutgoing.has(node.tech.id) && (
                    <circle cx={node.x + node.width} cy={cy} r="4.5" class="tech-connector-pin" />
                  )}
                </g>
              )
            })}
          </svg>

          {/* Cartões de Tecnologia na Timeline */}
          {layout.nodes.map(node => {
            const info = nodeStates[node.tech.id]!
            const isSelected = selectedTechId === node.tech.id
            const isRelated = Boolean(
              focusTechId &&
                (lineage?.ancestors.has(node.tech.id) || lineage?.descendants.has(node.tech.id)),
            )
            const isDimmed = Boolean(hoveredTechId && hoveredTechId !== node.tech.id && !isRelated)

            const ringRadius = 21
            const ringCircumference = 2 * Math.PI * ringRadius
            const ringDashOffset = ringCircumference * (1 - info.progressPct / 100)

            const statusBadge =
              info.status === 'completed'
                ? '✓ Concluída'
                : info.status === 'active'
                  ? `${info.turnsRemaining}t · ${info.scienceStored}/${info.cost}`
                  : info.status === 'available'
                    ? `${info.turnsRemaining}t · ${info.cost}`
                    : `${info.cost}`

            const cardHint =
              info.status === 'available'
                ? `${node.tech.name} (Disponível — clique para pesquisar)|${node.tech.effectDescription}`
                : info.status === 'active'
                  ? `${node.tech.name} (Pesquisando · ${info.scienceStored}/${info.cost})|${node.tech.effectDescription}`
                  : info.status === 'completed'
                    ? `${node.tech.name} (Concluída)|${node.tech.effectDescription}`
                    : `${node.tech.name} (Bloqueada)|${node.tech.effectDescription}`

            return (
              <article
                key={node.tech.id}
                class={`tech-node-card is-${info.status}${isSelected ? ' is-selected' : ''}${isRelated ? ' is-related' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                data-tech-id={node.tech.id}
                data-tech-status={info.status}
                style={{
                  left: `${node.x}px`,
                  top: `${node.y}px`,
                  width: `${node.width}px`,
                  height: `${node.height}px`,
                }}
                onMouseEnter={() => setHoveredTechId(node.tech.id)}
                onMouseLeave={() => setHoveredTechId(prev => (prev === node.tech.id ? null : prev))}
              >
                <button
                  type="button"
                  class="tech-node-surface"
                  aria-pressed={isSelected}
                  aria-label={`${node.tech.name}, Era ${node.tech.era}, ${info.status === 'completed' ? 'concluída' : info.status === 'active' ? `pesquisando ${info.scienceStored} de ${info.cost}` : info.status === 'available' ? `disponível, custo ${info.cost}, clique para pesquisar` : `bloqueada, custo ${info.cost}`}`}
                  data-hint={cardHint}
                  onClick={() => handleCardClick(node, info)}
                >
                  <div class="tech-node-main">
                    {/* Medalhão esquerdo + Anel circular de progresso */}
                    <div class="tech-node-medallion" aria-hidden="true">
                      <svg class="tech-ring-svg" width="50" height="50" viewBox="0 0 50 50">
                        <circle class="tech-ring-track" cx="25" cy="25" r={ringRadius} />
                        {info.boosted && info.status !== 'completed' && (
                          <circle
                            class="tech-ring-boost"
                            cx="25"
                            cy="25"
                            r={ringRadius}
                            stroke-dasharray={`${(ringCircumference * 0.4).toFixed(1)} ${ringCircumference.toFixed(1)}`}
                          />
                        )}
                        {info.progressPct > 0 && (
                          <circle
                            class="tech-ring-progress"
                            cx="25"
                            cy="25"
                            r={ringRadius}
                            stroke-dasharray={ringCircumference.toFixed(1)}
                            stroke-dashoffset={ringDashOffset.toFixed(1)}
                          />
                        )}
                      </svg>
                      <div class="tech-node-medallion-inner">
                        <TechMedallionGlyph tech={node.tech} />
                      </div>
                    </div>

                    {/* Corpo central: título, turnos/status e ícones de desbloqueio */}
                    <div class="tech-node-body">
                      <div class="tech-node-head">
                        <span class="tech-node-name">{node.tech.name}</span>
                        <span class={`tech-node-pill is-${info.status} num-tabular`}>{statusBadge}</span>
                      </div>

                      <div class="tech-node-unlocks" aria-label="Desbloqueios">
                        {node.unlocks.slice(0, 6).map(badge => (
                          <span
                            key={badge.id}
                            class={`tech-unlock-chip is-${badge.category}`}
                            data-hint={`${badge.name} (${UNLOCK_CATEGORY_LABEL[badge.category]})|${badge.detail}`}
                            title={`${badge.name} — ${badge.detail}`}
                          >
                            <UnlockGlyph badge={badge} />
                          </span>
                        ))}
                        {node.unlocks.length > 6 && (
                          <span class="tech-unlock-more num-tabular">+{node.unlocks.length - 6}</span>
                        )}
                        {info.biomeAffinity && info.status !== 'completed' && (
                          <span class="tech-affinity-tag" title="Desconto de 15% pela afinidade do bioma da capital">
                            -15% bioma
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Faixa inferior de Impulso (Eureka), no estilo da referência */}
                  <div class={`tech-node-boost${info.boosted ? ' is-boosted' : ''}`}>
                    <span class="tech-boost-arrow" aria-hidden="true">{info.boosted ? '✓' : '↳'}</span>
                    <span class="tech-boost-text">
                      {info.boosted
                        ? 'Impulso ativo (-40% custo)'
                        : `Impulso (-40%): ${node.tech.impulseDescription}`}
                    </span>
                  </div>
                </button>
              </article>
            )
          })}
        </div>
      </div>

      {/* Rodapé de Inspeção da Tecnologia Selecionada */}
      {selectedNode && selectedInfo && (
        <footer class="tech-inspector-bar" aria-live="polite">
          <div class="tech-inspector-copy">
            <div class="tech-inspector-head">
              <strong class="tech-inspector-title">{selectedNode.tech.name}</strong>
              <span class="tech-inspector-meta">
                Era {TECH_ERA_META[selectedNode.tech.era]?.roman ?? selectedNode.tech.era} · {TECH_BRANCH_META[selectedNode.tech.branch].label}
              </span>
              <span class="tech-inspector-cost num-tabular">
                Custo: {selectedInfo.cost} Ciência
                {selectedInfo.cost < selectedInfo.baseCost ? ` (base ${selectedInfo.baseCost})` : ''}
                {selectedInfo.status !== 'completed' && selectedInfo.turnsRemaining
                  ? ` · ~${selectedInfo.turnsRemaining} ${selectedInfo.turnsRemaining === 1 ? 'turno' : 'turnos'}`
                  : ''}
              </span>
            </div>
            <p class="tech-inspector-desc">{selectedNode.tech.effectDescription}</p>
            <div class="tech-inspector-tags">
              {selectedNode.unlocks.map(u => (
                <span key={u.id} class={`tech-inspector-unlock is-${u.category}`}>
                  <UnlockGlyph badge={u} />
                  <span>{u.name}</span>
                </span>
              ))}
              {selectedInfo.missingPrereqNames.length > 0 && (
                <span class="tech-inspector-req">
                  Pré-requisitos: {selectedInfo.missingPrereqNames.join(', ')}
                </span>
              )}
              {selectedInfo.prevEraShortfall > 0 && (
                <span class="tech-inspector-req">
                  Conclua mais {selectedInfo.prevEraShortfall}{' '}
                  {selectedInfo.prevEraShortfall === 1 ? 'tecnologia' : 'tecnologias'} da Era{' '}
                  {TECH_ERA_META[selectedNode.tech.era - 1]?.roman ?? selectedNode.tech.era - 1} (
                  {selectedInfo.prevEraCompleted}/{selectedInfo.prevEraRequired})
                </span>
              )}
            </div>
          </div>

          <div class="tech-inspector-actions">
            {selectedInfo.status === 'available' ? (
              <button
                type="button"
                class="btn btn-gold"
                data-action="confirm-select-tech"
                onClick={() => onSelectTech(selectedNode.tech.id)}
              >
                Pesquisar Agora
              </button>
            ) : selectedInfo.status === 'active' ? (
              <span class="tech-inspector-state is-active num-tabular">
                Pesquisando ({selectedInfo.scienceStored}/{selectedInfo.cost})
              </span>
            ) : selectedInfo.status === 'completed' ? (
              <span class="tech-inspector-state is-completed">✓ Concluída</span>
            ) : (
              <span class="tech-inspector-state is-locked">Bloqueada</span>
            )}
            <button type="button" class="btn" onClick={onClose}>
              Voltar ao Mapa
            </button>
          </div>
        </footer>
      )}
    </DialogModal>
  )
}
