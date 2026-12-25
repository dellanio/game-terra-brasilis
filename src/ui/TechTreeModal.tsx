import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { GameData, GameState, PlayerState, TechDef } from '../core'
import { DialogModal } from './DialogModal'
import { Glyph } from './ArtIcons'
import type { GlyphName } from './ArtIcons'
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

const TECH_GLYPH: Record<string, GlyphName> = {
  roca_mandioca: 'roca', pesca_canoagem: 'naval', arco_borduna: 'distancia', palicada_tech: 'fortify',
  ceramica: 'improve', trilhas: 'road', extrativismo: 'seringal', engenho_acucar: 'engenho',
  metalurgia: 'prod', polvora: 'attack', navegacao: 'naval', cartografia: 'map', mineracao: 'mina',
  tropeirismo: 'cavalaria', fortificacao_pedra: 'forte_isolado', artilharia: 'cerco', estrada_real: 'road',
  casa_fundicao: 'garimpo', cafeicultura: 'fazenda', banco: 'gold', exercito_regular: 'infantaria',
  marinha_guerra: 'naval', imprensa: 'news', jardim_botanico: 'serraria', borracha_tech: 'seringal',
  industrializacao: 'building', telegrafo: 'news', artilharia_moderna: 'cerco', ferrovia: 'road',
  sanitarismo: 'people', petroleo_tech: 'resource', agronegocio: 'food', motorizacao: 'cavalaria',
  guerra_selva: 'serraria', hidreletrica: 'science', pesquisa_cientifica: 'tech',
}

function TechMedallionGlyph({ tech }: { tech: TechDef }) {
  return <Glyph name={TECH_GLYPH[tech.id] ?? 'tech'} size={24} />
}

function UnlockGlyph({ badge }: { badge: TechUnlockBadge }) {
  const name =
    badge.category === 'unit' ? (badge.unitClass ?? 'infantaria')
      : badge.category === 'improvement' ? 'improve'
        : badge.category === 'bonus' ? 'upgrade'
          : badge.category
  return <Glyph name={name} size={15} />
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
          <Glyph name="tech" size={28} />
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
            </div>
          </div>
        </div>
        <button
          type="button"
          class="btn btn-close-x"
          aria-label="Fechar Árvore Tecnológica"
          onClick={onClose}
        ><Glyph name="close" size={18} /></button>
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
                    <span class="tech-era-roman-tag">Era {band.roman}</span>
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
                ? 'Concluída'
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
                    <span class="tech-boost-arrow" aria-hidden="true"><Glyph name={info.boosted ? 'check' : 'arrow'} size={12} /></span>
                    <span class="tech-boost-text">
                      {info.boosted
                        ? 'Impulso ativo: 40% mais barata'
                        : `Impulso: ${node.tech.impulseDescription}`}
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
                {selectedInfo.cost} de ciência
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
                Pesquisar
              </button>
            ) : selectedInfo.status === 'active' ? (
              <span class="tech-inspector-state is-active num-tabular">
                Pesquisando ({selectedInfo.scienceStored}/{selectedInfo.cost})
              </span>
            ) : selectedInfo.status === 'completed' ? (
              <span class="tech-inspector-state is-completed">Concluída</span>
            ) : (
              <span class="tech-inspector-state is-locked">Bloqueada</span>
            )}
            <button type="button" class="btn" onClick={onClose}>
              Voltar ao mapa
            </button>
          </div>
        </footer>
      )}
    </DialogModal>
  )
}
