import { useEffect, useRef, useState } from 'preact/hooks'
import type { AxialCoord, GameData, GameState, HexTile, ScenarioDef } from '../core'
import { evaluateScenarioObjectives, evaluateTutorialSteps, t } from '../core'
import { ChevronUiIcon, ChronicleEventIcon, CloseUiIcon, type ChronicleKind } from './ArtIcons'

export interface ChronicleNotice {
  id: string
  turn: number
  kind: ChronicleKind
  text: string
}

export interface TurnChronicleProps {
  state: GameState
  data: GameData
  notices: ChronicleNotice[]
  activeScenario?: ScenarioDef
  narratorBanner: string | null
  hoveredTile: HexTile | null
  selectedCoord: AxialCoord | null
  showTooltips: boolean
  activePhenomena: GameState['phenomena']
  onToggleSoundPage?: () => void
}

export function classifyChronicleKind(rawKind?: string, text = ''): ChronicleKind {
  const low = text.toLowerCase()
  if (rawKind === 'combat' || rawKind === 'battle' || /atacou|combate|dano|derrot|guarnição|guerra|batalha|saque/i.test(low)) return 'combat'
  if (rawKind === 'tech' || /pesquisa|tecnologia|descobert|era |ciência|impulso/i.test(low)) return 'tech'
  if (rawKind === 'city' || /cidade|produção|constru|maravilha|distrito|fundad|conquist|festa|carnaval|alcanç|captur/i.test(low)) return 'city'
  return 'terrain'
}

export function TurnChronicle({
  state,
  data,
  notices,
  activeScenario,
  narratorBanner,
  hoveredTile,
  selectedCoord,
  showTooltips,
  activePhenomena,
  onToggleSoundPage,
}: TurnChronicleProps) {
  const isShortViewport = () => typeof window !== 'undefined' && window.innerHeight <= 700
  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const [collapsed, setCollapsed] = useState(() => state.turn >= 2 || isShortViewport())
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [seenCount, setSeenCount] = useState(0)
  const prevTurnRef = useRef(state.turn)
  const prevSeedRef = useRef(state.seed)
  const mobileTriggerRef = useRef<HTMLButtonElement | null>(null)
  const mobileCloseRef = useRef<HTMLButtonElement | null>(null)

  // Ao iniciar nova partida ou entrar no turno >= 2, aplica regra de abertura/recolhimento
  useEffect(() => {
    if (prevSeedRef.current !== state.seed) {
      prevSeedRef.current = state.seed
      prevTurnRef.current = state.turn
      setCollapsed(state.turn >= 2 || isShortViewport())
      setMobileOpen(false)
      setSeenCount(0)
      return
    }
    if (state.turn >= 2 && prevTurnRef.current < 2) {
      setCollapsed(true)
    }
    prevTurnRef.current = state.turn
  }, [state.turn, state.seed])

  // Em telas com altura <= 700px, recolher automaticamente ao redimensionar abaixo do limite
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => {
      if (window.innerHeight <= 700) setCollapsed(true)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Fecha bottom sheet mobile com Escape e devolve foco ao botão disparador
  useEffect(() => {
    if (!mobileOpen) return
    mobileCloseRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setMobileOpen(false)
        mobileTriggerRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [mobileOpen])

  // Mescla notificações recentes com entradas do log de estado, deduplicando por turno+texto
  const merged: ChronicleNotice[] = []
  const seen = new Set<string>()
  let hasTurnOneStartEntry = false
  const pushUnique = (item: ChronicleNotice) => {
    const key = `${item.turn}|${item.text}`
    if (seen.has(key)) return
    if (
      item.turn === 1 &&
      /^(Início da partida|Partida iniciada|Capítulo iniciado|Desafio do Dia iniciado)\s*:/i.test(item.text.trim())
    ) {
      if (hasTurnOneStartEntry) return
      hasTurnOneStartEntry = true
    }
    seen.add(key)
    merged.push(item)
  }

  for (let i = notices.length - 1; i >= 0; i--) {
    pushUnique(notices[i]!)
  }
  const recentLog = state.log.slice(-14).reverse()
  for (let i = 0; i < recentLog.length; i++) {
    const entry = recentLog[i]!
    pushUnique({
      id: `log_${entry.turn}_${i}`,
      turn: entry.turn,
      kind: classifyChronicleKind(entry.kind, entry.text),
      text: entry.text,
    })
  }

  // Atualiza contagem lida quando a folha está visível
  useEffect(() => {
    if (!collapsed || mobileOpen) {
      setSeenCount(merged.length)
    }
  }, [collapsed, mobileOpen, merged.length])

  const currentTurnCount = merged.filter(m => m.turn === state.turn).length
  const unreadCount = Math.max(0, merged.length - seenCount)
  const mobileBadgeCount = unreadCount > 0 ? unreadCount : currentTurnCount

  // Agrupa por turno (máximo 3 turnos mais recentes)
  const groupsMap = new Map<number, ChronicleNotice[]>()
  for (const item of merged) {
    const arr = groupsMap.get(item.turn) ?? []
    arr.push(item)
    groupsMap.set(item.turn, arr)
  }
  const sortedTurns = Array.from(groupsMap.keys()).sort((a, b) => b - a).slice(0, 3)
  for (let idx = 0; idx < sortedTurns.length; idx++) {
    const tNum = sortedTurns[idx]!
    const maxPerTurn = idx === 0 ? 3 : 2
    const list = groupsMap.get(tNum) ?? []
    groupsMap.set(tNum, list.slice(0, maxPerTurn))
  }

  const latestEntrySig = merged.length > 0 ? `${merged[0]!.turn}|${merged[0]!.text}|${merged.length}` : ''

  // Recolher automaticamente 8s após a última entrada quando o ponteiro não está sobre a Gazeta
  useEffect(() => {
    if (collapsed || isHovered || !latestEntrySig) return
    const timer = window.setTimeout(() => {
      setCollapsed(true)
    }, 8000)
    return () => window.clearTimeout(timer)
  }, [collapsed, isHovered, latestEntrySig])

  const tutSteps = evaluateTutorialSteps(state, activeScenario)
  const activeStep = tutSteps.find(s => s.active)
  const objectives = evaluateScenarioObjectives(state, activeScenario, data)

  const phenLabels: Record<string, string> = {
    seca_caatinga: 'Seca na Caatinga',
    cheia_pantanal: 'Cheia no Pantanal',
    cheia_amazonia: 'Cheia Amazônica',
    geada_sul: 'Geada no Sul',
  }

  const renderStrips = () => (
    <>
      {activeStep && (
        <div class="gazeta-strip gazeta-strip-guide">
          <strong>Guia de Campanha ({tutSteps.filter(s => s.done).length}/{tutSteps.length})</strong>
          <span>{activeStep.text}</span>
        </div>
      )}

      {objectives.length > 0 && (
        <div class="gazeta-strip gazeta-strip-objectives">
          <strong>{activeScenario?.name} · Objetivos</strong>
          {objectives.map(obj => (
            <div key={obj.id} class={`gazeta-obj ${obj.completed ? 'is-done' : ''}`}>
              {obj.completed ? '★' : obj.primary ? '◆' : '☆'} {obj.description} ({obj.current}/{obj.target})
            </div>
          ))}
        </div>
      )}

      {narratorBanner && (
        <div class="gazeta-strip gazeta-strip-cordel">
          {narratorBanner}
        </div>
      )}

      {state.cucaActiveTurns > 0 && (
        <div class="gazeta-strip gazeta-strip-alert">
          <strong>A Cuca ronda as terras ({state.cucaActiveTurns}t):</strong> mantenha guarnição nas cidades.
        </div>
      )}

      {activePhenomena.map(ph => {
        const turnsTo = Math.max(0, ph.startsAtTurn - state.turn)
        return (
          <div key={ph.id} class="gazeta-strip gazeta-strip-alert">
            <strong>{ph.active ? 'Fenômeno em curso' : `Previsão (${turnsTo}t)`}:</strong>{' '}
            {phenLabels[ph.kind] ?? ph.kind} ({ph.targetBiome})
          </div>
        )
      })}
    </>
  )

  const renderTurnGroups = (withLiveRegion: boolean) => (
    <div class="gazeta-body">
      {sortedTurns.map((turnNum, idx) => {
        const items = groupsMap.get(turnNum) ?? []
        const ageClass = idx === 0 ? 'age-current' : idx === 1 ? 'age-prev' : 'age-older'
        const isCurrentTurn = turnNum === state.turn
        return (
          <div key={turnNum} class={`gazeta-turn-group ${ageClass}`}>
            <div class="gazeta-turn-heading">
              <span>Turno {turnNum}</span>
              <span class="gazeta-turn-rule" aria-hidden="true" />
            </div>
            <ul
              class="gazeta-list"
              aria-live={withLiveRegion && idx === 0 ? 'polite' : undefined}
              aria-relevant={withLiveRegion && idx === 0 ? 'additions' : undefined}
            >
              {items.map(ev => (
                <li key={ev.id} class={`gazeta-entry ${isCurrentTurn ? 'is-new' : ''}`}>
                  <ChronicleEventIcon kind={ev.kind} />
                  <span>{ev.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )

  return (
    <>
      <aside class="gazeta-stack" aria-label="Gazeta do Turno">
        {renderStrips()}

        {/* Folha editorial "Gazeta do Turno" em pergaminho velino */}
        {sortedTurns.length > 0 && (
          <section
            class={`gazeta-sheet ${collapsed ? 'is-collapsed' : ''}`}
            onMouseEnter={() => {
              setIsHovered(true)
              if (collapsed && !prefersReducedMotion()) {
                setCollapsed(false)
                setSeenCount(merged.length)
              }
            }}
            onMouseLeave={() => {
              setIsHovered(false)
            }}
          >
            <header class="gazeta-masthead">
              <div class="gazeta-masthead-title">
                <span class="gazeta-ornament" aria-hidden="true">❖</span>
                <span>Gazeta do Turno</span>
                {collapsed && unreadCount > 0 && (
                  <span class="gazeta-unread-pip num-tabular">
                    {unreadCount > 99 ? '99+' : unreadCount} {unreadCount === 1 ? 'nova' : 'novas'}
                  </span>
                )}
              </div>
              <button
                type="button"
                class="gazeta-toggle-btn"
                aria-expanded={!collapsed}
                aria-label={collapsed ? 'Abrir Gazeta do Turno' : 'Recolher Gazeta do Turno'}
                data-hint={collapsed ? 'Abrir Gazeta|Mostra os acontecimentos recentes do turno.' : 'Recolher Gazeta|Minimiza a folha da Gazeta do Turno.'}
                onClick={() => {
                  onToggleSoundPage?.()
                  setCollapsed(c => {
                    const next = !c
                    if (!next) setSeenCount(merged.length)
                    return next
                  })
                }}
              >
                <ChevronUiIcon size={20} direction={collapsed ? 'down' : 'up'} />
              </button>
            </header>

            {!collapsed && renderTurnGroups(true)}
          </section>
        )}

        {/* Nota cartográfica do hexágono sob o cursor (sem role="status" para não anunciar no hover) */}
        {showTooltips && hoveredTile && !(selectedCoord && selectedCoord.q === hoveredTile.q && selectedCoord.r === hoveredTile.r) && (() => {
          const biomeName = data.biomes[hoveredTile.biome]?.name ?? hoveredTile.biome
          const reliefLabel = t(data, `relief.${hoveredTile.relief}`)
          const showRelief = reliefLabel.trim().toLowerCase() !== biomeName.trim().toLowerCase()
          const seasonalLabel = hoveredTile.seasonalState !== 'normal' ? t(data, `seasonalState.${hoveredTile.seasonalState}`) : null
          const impLabel = hoveredTile.improvement ? t(data, `improvement.${hoveredTile.improvement}`) : null
          const defPct = Math.round(((data.biomes[hoveredTile.biome]?.defenseBonus ?? 0) + (hoveredTile.relief === 'colina' ? 0.25 : 0)) * 100)
          const details = [
            showRelief ? reliefLabel : null,
            seasonalLabel,
            defPct > 0 ? `Def +${defPct}%` : null,
            hoveredTile.resource ? (data.resources[hoveredTile.resource]?.name ?? hoveredTile.resource) : null,
            impLabel,
          ].filter(Boolean)
          return (
            <div class="gazeta-terrain-note">
              <ChronicleEventIcon kind="terrain" />
              <span class="gazeta-terrain-chip-copy">
                <strong>{biomeName}</strong>
                {details.length > 0 && <span class="gazeta-terrain-meta"> · {details.join(' · ')}</span>}
              </span>
            </div>
          )
        })()}
      </aside>

      {/* Botão mobile de 44×44 com pip de novidades para abrir a Gazeta como bottom sheet (I6) */}
      {sortedTurns.length > 0 && (
        <button
          ref={mobileTriggerRef}
          type="button"
          class="hud-icon-btn mobile-gazeta-btn"
          data-action="open-mobile-gazeta"
          aria-label={mobileBadgeCount > 0 ? `Abrir Gazeta do Turno (${mobileBadgeCount} eventos)` : 'Abrir Gazeta do Turno'}
          aria-expanded={mobileOpen}
          aria-controls="gazeta-mobile-sheet"
          onClick={() => {
            onToggleSoundPage?.()
            setMobileOpen(true)
            setSeenCount(merged.length)
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 4h11a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1z" />
            <path d="M18 8h2v10a2 2 0 0 1-2 2" />
            <path d="M8 8h6M8 12h6M8 16h4" />
          </svg>
          {mobileBadgeCount > 0 && (
            <span class="hud-icon-pip num-tabular" aria-hidden="true">
              {mobileBadgeCount > 99 ? '99+' : mobileBadgeCount}
            </span>
          )}
        </button>
      )}

      {/* Bottom sheet 60vh da Gazeta no celular (<= 720px) */}
      {mobileOpen && (
        <div
          class="gazeta-mobile-backdrop"
          onClick={e => {
            if (e.target === e.currentTarget) {
              setMobileOpen(false)
              mobileTriggerRef.current?.focus()
            }
          }}
        >
          <section
            id="gazeta-mobile-sheet"
            class="gazeta-sheet gazeta-mobile-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gazeta-mobile-title"
          >
            <div class="gazeta-mobile-handle" aria-hidden="true" />
            <header class="gazeta-masthead">
              <div id="gazeta-mobile-title" class="gazeta-masthead-title">
                <span class="gazeta-ornament" aria-hidden="true">❖</span>
                <span>Gazeta do Turno</span>
              </div>
              <button
                ref={mobileCloseRef}
                type="button"
                class="gazeta-toggle-btn"
                aria-label="Fechar Gazeta do Turno"
                onClick={() => {
                  setMobileOpen(false)
                  mobileTriggerRef.current?.focus()
                }}
              >
                <CloseUiIcon size={20} />
              </button>
            </header>
            <div class="gazeta-mobile-scroll">
              <div class="gazeta-mobile-strips">{renderStrips()}</div>
              {renderTurnGroups(false)}
            </div>
          </section>
        </div>
      )}
    </>
  )
}
