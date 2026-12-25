import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AudioManager } from '../audio/AudioManager'
import {
  applyCommand,
  buildDailyShareGrid,
  canFoundCityAt,
  computeGuerraPoints,
  computeMonopolies,
  computeSupplyStatus,
  computeCityYields,
  computeEarnedStars,
  coordKey,
  createDailyScenario,
  createGameFromScenario,
  evaluateProposal,
  generateEndgameChronicle,
  getAvailablePromotionsForUnit,
  getAvailableTechsForPlayer,
  getCityAt,
  getCityGarrisonMilitaryUnit,
  getEndTurnBlockers,
  getMapGiftAt,
  getProductionName,
  getRelationBreakdown,
  getTechCostForPlayer,
  getTileYieldsForPlayer,
  getUnitReachableMap,
  hexDistance,
  hexNeighbors,
  loadGameData,
  MAP_GIFT_INFO,
  previewCityAttack,
  previewUnitCombat,
  runAllPendingAiTurns,
  SELECTABLE_MAPS,
  t,
} from '../core'
import type { AxialCoord, Command, DifficultyLevel, GameData, GameState, ImprovementType, UnitClass, UnitState } from '../core'
import type { ComponentChildren } from 'preact'
import type { ScenarioDef } from '../core'
import type { CombatCue, LensMode, LensYieldEntry, SceneManager } from '../render/SceneManager'
import { createOnlineServices } from '../services'
import type { PlayerProfile, RoomStateSnapshot, SeasonLeaderboard } from '../services'
import { deleteSaveSlot, listSaveSlots, loadGameSlot, saveGameSlot } from '../storage/saveDb'
import type { SaveSlotMeta } from '../storage/saveDb'
import { loadCampaignProgress, recordChapterCompletion, totalCampaignStars } from '../storage/campaignProgress'
import { applyColorblindAttribute, loadSettings, saveSettings } from '../storage/settings'
import type { GameSettings } from '../storage/settings'
import { Minimap } from './Minimap'
import type { CameraViewBounds } from './Minimap'
import { CultureModal } from './CultureModal'
import { ReplayModal } from './ReplayModal'
import { CampaignModal, chapterTitle } from './CampaignModal'
import { BrazilWarMap } from './BrazilWarMap'
import { DialogModal } from './DialogModal'
import { OnlineModal } from './OnlineModal'
import type { OnlineTab } from './OnlineModal'
import { OptionsModal } from './OptionsModal'
import { EncyclopediaModal } from './EncyclopediaModal'
import { HeroPortrait3D } from './HeroPortrait3D'
import { StateFlag } from './StateFlag'
import { CityLedgerPanel } from './CityLedgerPanel'
import { CityWorldPlates } from './CityWorldPlates'
import type { CityTurnProductionUpdate } from './CityWorldPlates'
import { EnemyHoverPopup } from './EnemyHoverPopup'
import { EndTurnSeal } from './EndTurnSeal'
import { TechTreeModal } from './TechTreeModal'
import { getUnitTurnActionsSummary } from './unitActions'
import { TurnChronicle, classifyChronicleKind } from './TurnChronicle'
import type { ChronicleNotice } from './TurnChronicle'
import { ToastStack } from './ToastStack'
import type { SystemToast, SystemToastTone } from './ToastStack'
import { Glyph, UnitPortrait } from './ArtIcons'
import type { ChronicleKind, GlyphName } from './ArtIcons'
import { HudTopBar } from './HudTopBar'
import { LensStrip } from './LensStrip'

import { getHpTone, handleTabListKeyDown, handleToolbarKeyDown, resolveEndTurnKeyAction } from './a11y'

export interface AppProps {
  scene: SceneManager
  onExposeDebug?: (api: DebugBridge) => void
}

export interface DebugBridge {
  getState: () => GameState | null
  dispatch: (cmd: Command) => { ok: boolean; error?: string }
  getScreen: () => string
  getFps: () => number
  getQuality?: () => string
  setQuality?: (q: 'baixa' | 'media' | 'alta') => void
  getPixelRatio?: () => number
  getRenderInfo?: () => { drawCalls: number; triangles: number; geometries: number; textures: number }
  saveNow: (slotId?: string, label?: string) => Promise<void>
  loadNow: (slotId: string) => Promise<boolean>
}

const AUTOSAVE_ID = 'autosave_atual'

const WORKER_IMPROVEMENTS: ReadonlyArray<{ id: ImprovementType; label: string; hint: string; tech?: string }> = [
  { id: 'roca', label: 'Roça', hint: 'Roça|Constrói lavoura básica (+1 Comida no hexágono; bônus em mandioca/milho). Consome 1 carga.' },
  { id: 'curral', label: 'Curral', hint: 'Curral|Criação de gado (+1 Comida e +1 Ouro em pastagens/gado). Consome 1 carga.' },
  { id: 'serraria', label: 'Serraria', hint: 'Serraria|Exploração sustentável (+2 Produção em florestas sem desmatar). Consome 1 carga.', tech: 'extrativismo' },
  { id: 'engenho', label: 'Engenho', hint: 'Engenho|Produção açucareira (+2 Ouro e +1 Produção; ideal em Cana-de-Açúcar). Consome 1 carga.', tech: 'engenho_acucar' },
  { id: 'fazenda', label: 'Fazenda', hint: 'Fazenda|Lavoura comercial (+2 Comida e +1 Ouro; ideal para Café, Cacau e Soja). Consome 1 carga.', tech: 'engenho_acucar' },
  { id: 'seringal', label: 'Seringal', hint: 'Seringal|Extração de látex (+2 Ouro e +1 Produção na Amazônia/Borracha). Consome 1 carga.', tech: 'extrativismo' },
  { id: 'salina', label: 'Salina', hint: 'Salina|Extração costeira (+2 Ouro em hexágonos de sal ou litoral). Consome 1 carga.' },
  { id: 'mina', label: 'Mina', hint: 'Mina|Mineração (+2 Produção em colinas e jazidas de ferro/estanho). Consome 1 carga.', tech: 'mineracao' },
  { id: 'garimpo', label: 'Garimpo', hint: 'Garimpo|Extração preciosa (+3 Ouro em colinas/rios com ouro ou diamantes). Consome 1 carga.', tech: 'mineracao' },
  { id: 'forte_isolado', label: 'Forte', hint: 'Forte Isolado|Fortificação de campo (+35% Defesa para qualquer unidade aliada neste hexágono). Consome 1 carga.', tech: 'fortificacao_pedra' },
]

const DIPLO_LABEL: Record<string, string> = {
  guerra: 'Em guerra',
  paz: 'Em paz',
  fronteiras_abertas: 'Fronteiras abertas',
  acordo_comercial: 'Acordo comercial',
  alianca: 'Aliança',
}

const IMPROVEMENT_GLYPHS = new Set<string>(['roca', 'curral', 'serraria', 'engenho', 'fazenda', 'seringal', 'salina', 'mina', 'garimpo', 'forte_isolado'])

const FOLIO_TABS = ['city', 'unit'] as const

const UNIT_CLASS_LABELS: Record<UnitClass, string> = {
  infantaria: 'Infantaria',
  distancia: 'Distância',
  cavalaria: 'Cavalaria',
  cerco: 'Cerco',
  naval: 'Naval',
  apoio: 'Apoio',
  heroi: 'Herói',
}

function computeUnitDefenseBonusPct(state: GameState, unit: UnitState, data: GameData): number {
  const tile = state.tiles[coordKey(unit.coord)]
  let mult = 0
  if (tile) {
    const biome = data.biomes[tile.biome]
    if (biome && (!tile.deforested || tile.relief === 'serra')) {
      mult += biome.defenseBonus
    }
    if (tile.relief === 'colina' || tile.relief === 'serra') {
      mult += 0.25
    }
    if (tile.fortLevel > 0) {
      mult += tile.fortLevel * 0.2
    }
    const city = getCityAt(state, unit.coord)
    if (city && city.ownerId === unit.ownerId) {
      mult += 0.15 + city.fortificationLevel * 0.1
    }
  }
  if (unit.fortified) {
    mult += 0.2
  }
  if (
    unit.promotions.includes('disciplina') ||
    unit.promotions.includes('cobertura') ||
    unit.promotions.includes('casco_reforcado')
  ) {
    mult += 0.15
  }
  return Math.round(mult * 100)
}

interface UnitCommandItem {
  id: string
  label: string
  hint: string
  variant: 'default' | 'gold' | 'primary' | 'danger'
  icon: ComponentChildren
  disabled?: boolean
  disabledReason?: string
  shortcut?: string // Somente atalhos existentes; propostos (M, F, X, A, P, R, B, I) ficam comentados
  onClick: () => void
}

function formatYieldsSummary(y: { food: number; production: number; gold: number; science: number }): string {
  const parts: string[] = []
  if (y.food) parts.push(`+${y.food} Comida`)
  if (y.production) parts.push(`+${y.production} Produção`)
  if (y.gold) parts.push(`+${y.gold} Ouro`)
  if (y.science) parts.push(`+${y.science} Ciência`)
  return parts.join(', ')
}

interface FloatingHintDetail {
  label: string
  value: string
}

interface FloatingHintState {
  title?: string
  body: string
  details?: FloatingHintDetail[]
  shortcut?: string
  left: number
  top: number
  arrowLeft: number
  placement: 'above' | 'below'
}

const ACTIVE_TOOLTIP_ID = 'tb-active-tooltip'

const ERA_ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI']
const ERA_NAMES = ['', 'Pindorama', 'Colônia', 'Império', 'República', 'Modernismo', 'Contemporânea']

function formatSavedAgo(iso?: string): string | null {
  if (!iso) return null
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return null
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000))
  if (diffMin < 1) return 'salvo agora'
  if (diffMin < 60) return `salvo há ${diffMin} min`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `salvo há ${diffH} h`
  const diffD = Math.floor(diffH / 24)
  return `salvo há ${diffD} ${diffD === 1 ? 'dia' : 'dias'}`
}

export function App({ scene, onExposeDebug }: AppProps) {
  const data: GameData = useMemo(() => loadGameData(), [])
  const [screen, setScreen] = useState<'title' | 'setup' | 'hud'>('title')
  const [state, setState] = useState<GameState | null>(null)
  const [selectedCoord, setSelectedCoord] = useState<AxialCoord | null>(null)
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null)
  const [folioTab, setFolioTab] = useState<'city' | 'unit'>('city')
  const [showMoreCommands, setShowMoreCommands] = useState(false)
  const [hoveredCoord, setHoveredCoord] = useState<AxialCoord | null>(null)
  const [hoverPointer, setHoverPointer] = useState<{ x: number; y: number } | null>(null)
  const [chronicleNotices, setChronicleNotices] = useState<ChronicleNotice[]>([])
  const noticeSeq = useRef(0)
  const [systemToasts, setSystemToasts] = useState<SystemToast[]>([])
  const systemToastSeq = useRef(0)
  const [cityTurnUpdates, setCityTurnUpdates] = useState<Record<string, CityTurnProductionUpdate>>({})
  const [subtitle, setSubtitle] = useState<string | null>(null)

  const [showTechModal, setShowTechModal] = useState(false)
  const [showDiplomacyModal, setShowDiplomacyModal] = useState(false)
  const [lensMode, setLensMode] = useState<LensMode>('none')
  const [skippedUnits, setSkippedUnits] = useState<{ turn: number; ids: string[] }>({ turn: 0, ids: [] })
  const [showSaveModal, setShowSaveModal] = useState(false)
  const [showCultureModal, setShowCultureModal] = useState(false)
  const [showReplayModal, setShowReplayModal] = useState(false)
  const [showCampaignModal, setShowCampaignModal] = useState(false)
  const [openingScenario, setOpeningScenario] = useState<ScenarioDef | null>(null)
  const [campaignProgress, setCampaignProgress] = useState(() => loadCampaignProgress())
  const [narratorBanner, setNarratorBanner] = useState<string | null>(null)
  const [saves, setSaves] = useState<SaveSlotMeta[]>([])
  const [savesLoaded, setSavesLoaded] = useState(false)
  const lobbyPrimaryBtnRef = useRef<HTMLButtonElement | null>(null)
  const suppressNextFocusHintRef = useRef(false)
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings())
  const [showOptionsModal, setShowOptionsModal] = useState(false)
  const [showEncyclopediaModal, setShowEncyclopediaModal] = useState(false)
  const [showModsModal, setShowModsModal] = useState(false)
  const [showMobileMap, setShowMobileMap] = useState(false)
  const muted = settings.muted

  // Serviços Online (Marco M7: padrão local/mock; remoto se VITE_API_BASE_URL estiver definida)
  const services = useMemo(() => createOnlineServices(data), [data])
  const [showOnlineModal, setShowOnlineModal] = useState(false)
  const [onlineInitialTab, setOnlineInitialTab] = useState<OnlineTab>('guerra')
  const [pendingJoinRoomId, setPendingJoinRoomId] = useState<string | null>(null)
  const [profile, setProfile] = useState<PlayerProfile | null>(null)
  const [leaderboard, setLeaderboard] = useState<SeasonLeaderboard | null>(null)
  const [activeRoom, setActiveRoom] = useState<RoomStateSnapshot | null>(null)
  const [lastGuerraNotice, setLastGuerraNotice] = useState<string | null>(null)

  // Configuração de Nova Partida (M2 MVP padrão: 6 tribos, 6 biomas, Eras 1-3)
  const [setupScenarioId, setSetupScenarioId] = useState(data.scenarios.m2_mvp ? 'm2_mvp' : (data.scenarioList[0]?.id ?? 'm1_duelo'))
  const [setupTribeId, setSetupTribeId] = useState(data.tribeList[0]?.id ?? 'amazonas')
  const [setupAiCount, setSetupAiCount] = useState(Math.min(5, Math.max(1, data.tribeList.length - 1)))
  const [setupDifficulty, setSetupDifficulty] = useState<DifficultyLevel>('normal')
  const [setupMapType, setSetupMapType] = useState<ScenarioDef['mapType']>('continente')
  const [activeHint, setActiveHint] = useState<FloatingHintState | null>(null)
  const [cameraBounds, setCameraBounds] = useState<CameraViewBounds | null>(null)
  const rightClickTipShown = useRef(false)

  const subtitleTimer = useRef<number | null>(null)
  const audio = useMemo(
    () =>
      new AudioManager(text => {
        setSubtitle(text)
        if (subtitleTimer.current !== null) clearTimeout(subtitleTimer.current)
        subtitleTimer.current = window.setTimeout(() => setSubtitle(null), 3400)
      }),
    [],
  )

  const activePlayer = state ? state.players[state.activePlayerIndex] : null
  const humanPlayer = state
    ? activeRoom && activePlayer?.isHuman
      ? activePlayer
      : (state.players.find(p => p.isHuman) ?? state.players[0])
    : null

  const pushToast = (msg: string, turnOverride?: number, kindOverride?: ChronicleKind) => {
    noticeSeq.current += 1
    const turnNum = turnOverride ?? state?.turn ?? 1
    const kind = kindOverride ?? classifyChronicleKind(undefined, msg)
    setChronicleNotices(prev => [...prev.slice(-11), { id: `nt_${noticeSeq.current}`, turn: turnNum, kind, text: msg }])
  }
  const pushSystemToast = (title: string, message?: string, tone: SystemToastTone = 'info') => {
    systemToastSeq.current += 1
    const id = `sys_${systemToastSeq.current}`
    setSystemToasts(prev => [...prev.slice(-3), { id, tone, title, message }])
  }
  const dismissSystemToast = (id: string) => {
    setSystemToasts(prev => prev.filter(item => item.id !== id))
  }
  const resetNotices = (msg: string, turnNum = 1, kind: ChronicleKind = 'city') => {
    noticeSeq.current += 1
    setChronicleNotices([{ id: `nt_${noticeSeq.current}`, turn: turnNum, kind, text: msg }])
  }

  useEffect(() => {
    setShowMoreCommands(false)
  }, [selectedUnitId])

  const refreshSaves = async () => {
    try {
      const list = await listSaveSlots()
      setSaves(list)
    } catch {
      setSaves([])
    } finally {
      setSavesLoaded(true)
    }
  }

  useEffect(() => {
    void refreshSaves()
    void services.ranking.getProfile().then(p => setProfile(p))
    void services.ranking.getCurrentSeason().then(lb => setLeaderboard(lb))

    // Suporte a entrada direta via URL compartilhada (?sala=PIN-XXXX ou ?diario=YYYY-MM-DD)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const salaParam = params.get('sala')
      const diarioParam = params.get('diario')
      if (salaParam) {
        setPendingJoinRoomId(salaParam)
        setOnlineInitialTab('salas')
        setShowOnlineModal(true)
      } else if (diarioParam) {
        setOnlineInitialTab('diario')
        setShowOnlineModal(true)
      }
    }

    const previewScenario = data.scenarios.m4_brasil_historico ?? data.scenarios.m2_mvp ?? data.scenarioList[0]!
    const bgState = createGameFromScenario(previewScenario, { seed: 'terra-brasilis-capa-m2' }, data)
    const p0 = bgState.players[0]!
    for (const k of Object.keys(bgState.tiles)) p0.fog[k] = 2
    scene.syncState(bgState, p0.id, data, { selected: null, reachable: new Set(), attackable: new Set() })
    const cap = Object.values(bgState.cities)[0]
    if (cap) scene.focusOnCoord(cap.coord, true)
  }, [data, scene])

  // Sistema global de dicas (hints) instantâneas ao passar o mouse ou focar qualquer botão com data-hint
  useEffect(() => {
    if (!settings.showTooltips) {
      setActiveHint(null)
      return
    }
    let currentTarget: HTMLElement | null = null
    let describedEl: HTMLElement | null = null
    let prevDescribedBy: string | null = null
    let hoverTimer: number | null = null

    const clearHoverTimer = () => {
      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer)
        hoverTimer = null
      }
    }

    const detachAria = () => {
      if (!describedEl) return
      if (prevDescribedBy) {
        describedEl.setAttribute('aria-describedby', prevDescribedBy)
      } else {
        describedEl.removeAttribute('aria-describedby')
      }
      describedEl = null
      prevDescribedBy = null
    }

    const attachAria = (el: HTMLElement) => {
      if (describedEl === el) return
      detachAria()
      describedEl = el
      prevDescribedBy = el.getAttribute('aria-describedby')
      const tokens = prevDescribedBy ? prevDescribedBy.split(/\s+/).filter(Boolean) : []
      if (!tokens.includes(ACTIVE_TOOLTIP_ID)) {
        tokens.push(ACTIVE_TOOLTIP_ID)
        el.setAttribute('aria-describedby', tokens.join(' '))
      }
    }

    const showFor = (el: HTMLElement) => {
      const raw = el.getAttribute('data-hint')
      if (!raw) return
      currentTarget = el
      attachAria(el)
      const rect = el.getBoundingClientRect()
      const sepIdx = raw.indexOf('|')
      const title = sepIdx >= 0 ? raw.slice(0, sepIdx).trim() : undefined
      const body = sepIdx >= 0 ? raw.slice(sepIdx + 1).trim() : raw.trim()
      const rawDetails = el.getAttribute('data-hint-details')
      const details: FloatingHintDetail[] | undefined = rawDetails
        ? rawDetails
            .split(';')
            .map(part => {
              const idx = part.indexOf(':')
              if (idx < 0) return null
              return { label: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() }
            })
            .filter((item): item is FloatingHintDetail => Boolean(item && item.label))
        : undefined
      const shortcut = el.getAttribute('data-hint-key') || undefined
      const approxW = 320
      const centerX = rect.left + rect.width / 2
      const left = Math.max(10, Math.min(window.innerWidth - approxW - 10, centerX - approxW / 2))
      const arrowLeft = Math.max(18, Math.min(approxW - 18, Math.round(centerX - left)))
      const placeBelow = rect.top < 140
      const top = placeBelow ? Math.min(window.innerHeight - 80, rect.bottom + 8) : Math.max(12, rect.top - 8)
      setActiveHint({
        title,
        body,
        details: details && details.length > 0 ? details : undefined,
        shortcut,
        left,
        top,
        arrowLeft,
        placement: placeBelow ? 'below' : 'above',
      })
    }

    const clearAll = () => {
      clearHoverTimer()
      detachAria()
      currentTarget = null
      setActiveHint(null)
    }

    const onPointerOver = (e: Event) => {
      const target = (e.target as Element | null)?.closest?.('[data-hint]') as HTMLElement | null
      if (!target) return
      // No toque não existe passar por cima: o botão age na hora, sem abrir dica
      if ((e as PointerEvent).pointerType === 'touch' && target.tagName === 'BUTTON') return
      if (target === currentTarget && hoverTimer === null) return
      clearHoverTimer()
      currentTarget = target
      hoverTimer = window.setTimeout(() => {
        hoverTimer = null
        if (currentTarget === target && document.contains(target)) {
          showFor(target)
        }
      }, 350)
    }
    const onPointerOut = (e: MouseEvent) => {
      if (!currentTarget) return
      const related = (e.relatedTarget as Element | null)?.closest?.('[data-hint]') as HTMLElement | null
      if (related !== currentTarget) {
        clearAll()
      }
    }
    const onFocusIn = (e: FocusEvent) => {
      if (suppressNextFocusHintRef.current) {
        suppressNextFocusHintRef.current = false
        return
      }
      const target = (e.target as Element | null)?.closest?.('[data-hint]') as HTMLElement | null
      // Clique e toque também dão foco ao botão; a dica só responde ao foco por teclado
      if (target && (target.tagName !== 'BUTTON' || target.matches(':focus-visible'))) {
        clearHoverTimer()
        showFor(target)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearAll()
    }

    document.addEventListener('pointerover', onPointerOver, true)
    document.addEventListener('pointerout', onPointerOut, true)
    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('focusout', clearAll, true)
    document.addEventListener('pointerdown', clearAll, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      clearAll()
      document.removeEventListener('pointerover', onPointerOver, true)
      document.removeEventListener('pointerout', onPointerOut, true)
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('focusout', clearAll, true)
      document.removeEventListener('pointerdown', clearAll, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [settings.showTooltips])

  const speakForHuman = (tribeId: string, idxHint = 0) => {
    const tribe = data.tribes[tribeId]
    if (!tribe || tribe.voiceLines.length === 0) return
    const line = tribe.voiceLines[Math.abs(idxHint) % tribe.voiceLines.length]!
    audio.speakTribeLine(`${tribe.name}: "${line}"`)
  }

  const startMatch = (opts?: { scenarioId?: string; tribeId?: string; aiCount?: number; difficulty?: DifficultyLevel; seed?: string; mapType?: ScenarioDef['mapType'] }) => {
    const baseScenario = data.scenarios[opts?.scenarioId ?? setupScenarioId] ?? data.scenarios.m2_mvp ?? data.scenarioList[0]!
    const playerTribeId = opts?.tribeId ?? setupTribeId
    const aiCount = Math.min(data.tribeList.length - 1, Math.max(1, opts?.aiCount ?? (opts?.scenarioId ? baseScenario.aiCount : setupAiCount)))
    const aiTribeIds = data.tribeList.filter(tr => tr.id !== playerTribeId).slice(0, aiCount).map(tr => tr.id)
    const difficulty = opts?.difficulty ?? setupDifficulty
    const chosenMapType = opts?.mapType ?? (opts?.scenarioId === 'm4_brasil_historico' ? 'brasil_historico' : setupMapType)
    const seed = (opts?.seed ?? `terra-brasilis-${chosenMapType}-${Date.now()}`).trim()

    const scenario = { ...baseScenario, aiCount, mapType: chosenMapType }
    const fresh = createGameFromScenario(
      scenario,
      { seed, playerTribeId, aiTribeIds, difficulty, mapType: chosenMapType },
      data,
    )
    setState(fresh)
    setScreen('hud')
    setActiveRoom(null)
    setLastGuerraNotice(null)
    setSelectedCoord(null)
    setSelectedUnitId(null)
    setCityTurnUpdates({})
    setShowTechModal(false)
    setShowDiplomacyModal(false)
    setShowSaveModal(false)
    if (fresh.log.length > 0) {
      setChronicleNotices([])
    } else {
      resetNotices(`Partida iniciada: ${scenario.name}`, fresh.turn, 'city')
    }

    const tribe = data.tribes[playerTribeId]
    audio.playSfx('city')
    if (tribe) {
      audio.startRegionalMusic(tribe.region)
      speakForHuman(tribe.id, 0)
    }

    const cap = Object.values(fresh.cities).find(c => c.ownerId === fresh.players[0]!.id)
    if (cap) scene.focusOnCoord(cap.coord)
    void saveGameSlot(AUTOSAVE_ID, `Autosave · ${tribe?.name ?? playerTribeId}`, fresh, true).then(refreshSaves).catch(() => {})
  }

  const launchCampaignScenario = (sc: ScenarioDef, chosenTribeId?: string) => {
    const playerTribeId = chosenTribeId ?? sc.playerTribeId ?? data.tribeList[0]!.id
    const fresh = createGameFromScenario(
      sc,
      {
        seed: sc.seed ?? `camp-${sc.id}`,
        playerTribeId,
        aiTribeIds: sc.aiTribeIds ? [...sc.aiTribeIds] : undefined,
        difficulty: setupDifficulty,
      },
      data,
    )
    setState(fresh)
    setScreen('hud')
    setActiveRoom(null)
    setLastGuerraNotice(null)
    setSelectedCoord(null)
    setSelectedUnitId(null)
    setCityTurnUpdates({})
    setShowCampaignModal(false)
    setShowOnlineModal(false)
    setShowTechModal(false)
    setShowDiplomacyModal(false)
    setShowSaveModal(false)
    setShowCultureModal(false)
    setShowReplayModal(false)
    setOpeningScenario(sc.openingCordel && sc.openingCordel.length > 0 ? sc : null)
    if (fresh.log.length > 0) {
      setChronicleNotices([])
    } else {
      resetNotices(`Capítulo iniciado: ${sc.name}`, fresh.turn, 'city')
    }
    const tribe = data.tribes[playerTribeId]
    audio.playSfx('city')
    if (tribe) {
      audio.startRegionalMusic(tribe.region)
      speakForHuman(tribe.id, 0)
    }
    const cap = Object.values(fresh.cities).find(c => c.ownerId === fresh.players[0]!.id)
    if (cap) scene.focusOnCoord(cap.coord)
    void saveGameSlot(AUTOSAVE_ID, `Autosave · ${sc.name}`, fresh, true).then(refreshSaves).catch(() => {})
  }

  const startDailyScenario = (dailySc: ScenarioDef) => {
    const fresh = createGameFromScenario(
      dailySc,
      {
        seed: dailySc.seed,
        playerTribeId: dailySc.playerTribeId,
        aiTribeIds: dailySc.aiTribeIds ? [...dailySc.aiTribeIds] : undefined,
        difficulty: 'normal',
      },
      data,
    )
    setState(fresh)
    setScreen('hud')
    setActiveRoom(null)
    setLastGuerraNotice(null)
    setSelectedCoord(null)
    setSelectedUnitId(null)
    setCityTurnUpdates({})
    setShowOnlineModal(false)
    if (fresh.log.length > 0) {
      setChronicleNotices([])
    } else {
      resetNotices(`Desafio do Dia iniciado: ${dailySc.name} (30 turnos)`, fresh.turn, 'city')
    }
    const tribe = data.tribes[dailySc.playerTribeId ?? '']
    audio.playSfx('city')
    if (tribe) {
      audio.startRegionalMusic(tribe.region)
      speakForHuman(tribe.id, 0)
    }
    const cap = Object.values(fresh.cities).find(c => c.ownerId === fresh.players[0]!.id)
    if (cap) scene.focusOnCoord(cap.coord)
  }

  const enterOnlineRoom = (snapshot: RoomStateSnapshot) => {
    setActiveRoom(snapshot)
    setState(snapshot.state)
    setScreen('hud')
    setLastGuerraNotice(null)
    setSelectedCoord(null)
    setSelectedUnitId(null)
    setCityTurnUpdates({})
    setShowOnlineModal(false)
    const activeP = snapshot.state.players[snapshot.state.activePlayerIndex] ?? snapshot.state.players[0]!
    resetNotices(
      `Sala ${snapshot.summary.roomId} aberta — Turno ${snapshot.summary.turn} (${activeP.name})`,
      snapshot.summary.turn,
      'city',
    )
    const cap = Object.values(snapshot.state.cities).find(c => c.ownerId === activeP.id)
    if (cap) scene.focusOnCoord(cap.coord)
    const tribe = data.tribes[activeP.tribeId]
    if (tribe) audio.startRegionalMusic(tribe.region)
  }

  const loadFromSlot = async (slotId: string): Promise<boolean> => {
    try {
      const loaded = await loadGameSlot(slotId)
      if (!loaded) return false
      setState(loaded)
      setScreen('hud')
      setSelectedCoord(null)
      setSelectedUnitId(null)
      setCityTurnUpdates({})
      setShowSaveModal(false)
      pushSystemToast('Partida carregada', `Turno ${loaded.turn} restaurado com sucesso.`, 'success')
      const p = loaded.players.find(pl => pl.isHuman) ?? loaded.players[0]
      const cap = Object.values(loaded.cities).find(c => c.ownerId === p?.id)
      if (cap) scene.focusOnCoord(cap.coord)
      if (p) {
        const tribe = data.tribes[p.tribeId]
        if (tribe) audio.startRegionalMusic(tribe.region)
      }
      return true
    } catch (err) {
      pushSystemToast('Falha ao carregar', String(err), 'error')
      return false
    }
  }

  const dispatchCommand = (cmd: Command): { ok: boolean; error?: string } => {
    if (!state) return { ok: false, error: 'Nenhuma partida ativa.' }
    const prevState = state
    // Uma ordem nova encerra a reprodução em fila do turno da IA
    scene.cancelCombatSequence()
    const res = applyCommand(state, cmd, data)
    if (res.error) {
      pushToast(res.error)
      return { ok: false, error: res.error }
    }
    let next = res.state
    const collectedEvents = [...res.events]

    if (cmd.type === 'MOVE_UNIT') {
      audio.playSfx('move')
      const prevUnit = prevState.units[cmd.unitId]
      const destTile = next.tiles[coordKey(cmd.to)]
      const toPos = scene.getCoordWorldPos(next, cmd.to)
      scene.vfxSystem.spawnMoveOrderRipple(toPos.x, toPos.y, toPos.z, '#ffd98a')
      if (prevUnit) {
        const fromPos = scene.getCoordWorldPos(prevState, prevUnit.coord)
        const isWater = destTile?.biome === 'agua' || Boolean(destTile?.navigableRiver)
        scene.vfxSystem.spawnMoveDust(fromPos, toPos, isWater)
        // Caminho hexágono a hexágono para o render: segue os pais do mapa de alcance até a origem
        const movedTo = next.units[cmd.unitId]?.coord ?? cmd.to
        const reach = getUnitReachableMap(prevState, prevUnit, data)
        const path: AxialCoord[] = []
        let cursor: string | null = coordKey(movedTo)
        while (cursor && path.length < 64) {
          const node = reach.get(cursor)
          if (!node) break
          path.unshift(node.coord)
          cursor = node.parent
        }
        const startsAtOrigin = path[0] && coordKey(path[0]) === coordKey(prevUnit.coord)
        if (!startsAtOrigin) path.unshift(prevUnit.coord)
        if (path.length >= 2) void scene.moveUnitAlongPath(cmd.unitId, path)
      }
    } else if (cmd.type === 'ATTACK_UNIT' || cmd.type === 'ATTACK_CITY' || cmd.type === 'CITY_BOMBARD') {
      audio.playSfx('attack')
      if (humanPlayer) speakForHuman(humanPlayer.tribeId, next.turn)
      const toCoord =
        cmd.type === 'ATTACK_CITY'
          ? prevState.cities[cmd.cityId]?.coord
          : cmd.type === 'ATTACK_UNIT'
            ? prevState.units[cmd.defenderId]?.coord
            : prevState.units[cmd.targetUnitId]?.coord
      if (toCoord) {
        // Projétil, impacto, recuo, números de dano e morte são tocados pelo render em COMBAT_RESOLVED
        const toPos = scene.getCoordWorldPos(prevState, toCoord)
        scene.vfxSystem.spawnAttackOrderRipple(toPos.x, toPos.y, toPos.z)
      }
    } else if (cmd.type === 'FORTIFY_UNIT') {
      audio.playSfx('click')
      const u = next.units[cmd.unitId]
      if (u) {
        const pos = scene.getCoordWorldPos(next, u.coord)
        scene.vfxSystem.spawnMoveOrderRipple(pos.x, pos.y, pos.z, '#52a8ff')
        scene.vfxSystem.spawnFloatingText(pos, '+20% Def · Cura', '#8fd3ff')
      }
    } else if (cmd.type === 'FOUND_CITY') {
      audio.playSfx('city')
      if (humanPlayer) speakForHuman(humanPlayer.tribeId, 2)
      const u = prevState.units[cmd.unitId]
      if (u) {
        const pos = scene.getCoordWorldPos(next, u.coord)
        scene.vfxSystem.spawnCelebrationBeam(pos, '#ffd166')
        scene.vfxSystem.spawnFloatingText(pos, 'Nova Cidade!', '#ffe68c')
      }
    } else if (cmd.type === 'BUILD_IMPROVEMENT' || cmd.type === 'BUILD_ROAD') {
      audio.playSfx('click')
      const u = prevState.units[cmd.unitId]
      if (u) {
        const pos = scene.getCoordWorldPos(next, u.coord)
        scene.vfxSystem.spawnMoveOrderRipple(pos.x, pos.y, pos.z, '#f0c451')
        scene.vfxSystem.spawnFloatingText(pos, cmd.type === 'BUILD_ROAD' ? 'Estrada!' : 'Melhoria!', '#ffe394')
      }
    } else if (cmd.type === 'SELECT_TECH' || cmd.type === 'USE_HERO_ABILITY') {
      audio.playSfx('tech')
      if (cmd.type === 'USE_HERO_ABILITY') {
        const h = next.units[cmd.heroUnitId]
        if (h) {
          const pos = scene.getCoordWorldPos(next, h.coord)
          scene.vfxSystem.spawnCelebrationBeam(pos, '#ffe066')
          scene.triggerScreenShake(0.18)
        }
      }
    } else if (cmd.type === 'START_FESTIVAL') {
      audio.playSfx('festival')
      const c = next.cities[cmd.cityId]
      if (c) {
        const pos = scene.getCoordWorldPos(next, c.coord)
        scene.vfxSystem.spawnCelebrationBeam(pos, '#ff914d')
        scene.vfxSystem.spawnFloatingText(pos, 'Festa!', '#ffd166')
      }
    } else if (cmd.type === 'INTERACT_ENCHANTED') {
      audio.playSfx('enchanted')
      const enc = prevState.enchanted[cmd.enchantedId]
      if (enc) {
        const pos = scene.getCoordWorldPos(next, enc.coord)
        scene.vfxSystem.spawnCelebrationBeam(pos, '#3ee8c8')
      }
    } else if (cmd.type === 'END_TURN') audio.playSfx('stamp')
    else audio.playSfx('click')

    if (next.phase === 'playing' && !next.players[next.activePlayerIndex]!.isHuman) {
      const aiRes = runAllPendingAiTurns(next, data)
      next = aiRes.state
      collectedEvents.push(...aiRes.events)
    }

    // Se a partida pertence a uma Sala Online / Assíncrona, sincroniza o comando no serviço de salas
    if (activeRoom && activeRoom.playerToken) {
      void services.match
        .submitCommand(activeRoom.summary.roomId, activeRoom.playerToken, cmd)
        .then(r => {
          if (r.ok && r.snapshot) {
            setActiveRoom(r.snapshot)
          }
        })
        .catch(() => {})
    }

    // Unidades que não chegam ao estado final morrem no ÚLTIMO golpe do lote em que aparecem
    const lastCombatIndexOf = new Map<string, number>()
    collectedEvents.forEach((evt, idx) => {
      if (evt.type !== 'COMBAT_RESOLVED') return
      for (const id of [evt.payload?.attackerId, evt.payload?.defenderId]) {
        if (typeof id === 'string') lastCombatIndexOf.set(id, idx)
      }
    })
    const isOwnAttackCmd = cmd.type === 'ATTACK_UNIT' || cmd.type === 'ATTACK_CITY' || cmd.type === 'CITY_BOMBARD'
    // Golpes dos turnos da IA que o jogador enxerga: tocados em fila, com foco de câmera (no máximo 6)
    const aiCombatQueue: Parameters<SceneManager['playCombat']>[0][] = []
    // O render avisa o quadro exato do disparo, do impacto e da queda; o som segue a animação em qualquer velocidade
    const playCombatCue = (cue: CombatCue): void => audio.playSfx(cue === 'shot' ? 'ranged' : cue)
    const viewerFog = (humanPlayer ?? next.players[0])?.fog ?? {}
    const seesCoord = (c?: AxialCoord | null): boolean => Boolean(c) && (viewerFog[coordKey(c!)] ?? 0) >= 2

    for (const [evtIndex, evt] of collectedEvents.entries()) {
      if (evt.type === 'COMBAT_RESOLVED') {
        // O primeiro golpe do lote é o do próprio comando; os demais vêm dos turnos da IA
        const fromOwnCmd = isOwnAttackCmd && evtIndex < res.events.length
        const pl = evt.payload
        const attackerId =
          typeof pl?.attackerId === 'string'
            ? pl.attackerId
            : fromOwnCmd && cmd.type !== 'CITY_BOMBARD'
              ? cmd.attackerId
              : null
        const defenderId =
          typeof pl?.defenderId === 'string'
            ? pl.defenderId
            : fromOwnCmd && cmd.type === 'CITY_BOMBARD'
              ? cmd.targetUnitId
              : fromOwnCmd && cmd.type === 'ATTACK_UNIT'
                ? cmd.defenderId
                : null
        const atkBefore = attackerId ? prevState.units[attackerId] : undefined
        const defBefore = defenderId ? prevState.units[defenderId] : undefined
        const fromCoord =
          atkBefore?.coord ?? (fromOwnCmd && cmd.type === 'CITY_BOMBARD' ? prevState.cities[cmd.cityId]?.coord : undefined)
        const toCoord = evt.coord ?? defBefore?.coord
        if (toCoord) {
          const atkDef = atkBefore && !atkBefore.isHero ? data.units[atkBefore.defId] : undefined
          const dist = fromCoord ? hexDistance(fromCoord, toCoord) : 1
          const isBombard = fromOwnCmd && cmd.type === 'CITY_BOMBARD'
          const ranged = isBombard || (atkDef ? atkDef.range > 1 : false) || dist > 1
          const projectile: 'arrow' | 'cannon' | 'magic' =
            isBombard || atkDef?.unitClass === 'cerco' || atkDef?.unitClass === 'naval'
              ? 'cannon'
              : atkBefore?.isHero
                ? 'magic'
                : 'arrow'
          // Dano: usa o que o evento informa; sem carga útil, deduz da vida antes/depois do próprio comando
          let damageToDefender = typeof pl?.defenderDamage === 'number' ? pl.defenderDamage : 0
          let damageToAttacker = typeof pl?.attackerDamage === 'number' ? pl.attackerDamage : 0
          if (fromOwnCmd && damageToDefender <= 0) {
            if (cmd.type === 'ATTACK_CITY') {
              const before = prevState.cities[cmd.cityId]?.hp ?? 0
              const after = next.cities[cmd.cityId]?.hp ?? before
              damageToDefender = Math.max(0, before - after)
            } else if (defBefore) {
              damageToDefender = Math.max(0, defBefore.hp - (res.state.units[defBefore.id]?.hp ?? 0))
            }
          }
          if (fromOwnCmd && damageToAttacker <= 0 && atkBefore) {
            damageToAttacker = Math.max(0, atkBefore.hp - (res.state.units[atkBefore.id]?.hp ?? 0))
          }
          const diesHere = (id: string | null, flag: unknown): boolean =>
            Boolean(id) &&
            (flag === true || (!next.units[id!] && Boolean(prevState.units[id!]) && lastCombatIndexOf.get(id!) === evtIndex)) &&
            !next.units[id!]
          const playback = {
            attackerId,
            defenderId,
            from: fromCoord ?? null,
            to: toCoord,
            ranged,
            projectile,
            damageToDefender,
            damageToAttacker,
            defenderDies: diesHere(defenderId, pl?.defenderKilled) || (fromOwnCmd && Boolean(defenderId) && !res.state.units[defenderId!]),
            attackerDies: diesHere(attackerId, pl?.attackerKilled),
          }
          if (fromOwnCmd) {
            void scene.playCombat(playback, { frame: true, onCue: playCombatCue })
          } else if (seesCoord(toCoord) || seesCoord(fromCoord)) aiCombatQueue.push(playback)
        }
      }
      if (evt.type === 'CITY_CAPTURED') audio.playSfx('capture')
      if (evt.type === 'CYCLE_SHIFTED') audio.playSfx('cycle')
      if (evt.type === 'COALITION_FORMED' || evt.type === 'INVASION_WARNING' || evt.type === 'INVASION_LANDED' || evt.type === 'VICTORY_WARNING') audio.playSfx('alert')
      if (evt.type === 'PROPOSAL_RECEIVED') audio.playSfx('proposal')
      // Conquista em combate: bandeira, onda e papel picado saem da própria cidade, no quadro do impacto
      const ownerChanged = evt.coord ? getCityAt(prevState, evt.coord)?.ownerId !== getCityAt(next, evt.coord)?.ownerId : false
      if (evt.type === 'CITY_CAPTURED' && evt.coord && !ownerChanged) {
        const pos = scene.getCoordWorldPos(next, evt.coord)
        scene.vfxSystem.spawnCelebrationBeam(pos, '#ffd166')
        scene.vfxSystem.spawnFloatingText(pos, 'Conquistada!', '#ffe07a')
      }
      if (evt.type === 'TECH_COMPLETED' || evt.type === 'HERO_SPAWNED') {
        audio.playSfx('tech')
        const cap = Object.values(next.cities).find(c => c.ownerId === (humanPlayer?.id ?? next.players[0]?.id))
        if (cap) {
          const pos = scene.getCoordWorldPos(next, cap.coord)
          scene.vfxSystem.spawnCelebrationBeam(pos, '#57c7ff')
        }
      }
      if (evt.type === 'FESTIVAL_STARTED') audio.playSfx('festival')
      if (evt.type === 'ENCHANTED_TRIGGERED') audio.playSfx('enchanted')
      if (evt.type === 'GAME_ENDED') audio.playSfx('victory')
      if (evt.type === 'GIFT_COLLECTED') {
        const humanId = humanPlayer?.id ?? next.players[0]?.id
        const isHumanGift = !evt.payload?.playerId || evt.payload.playerId === humanId
        if (isHumanGift) {
          audio.playSfx('gift')
          if (evt.coord) {
            const pos = scene.getCoordWorldPos(next, evt.coord)
            const accentColor =
              typeof evt.payload?.accentColor === 'string' ? evt.payload.accentColor : '#ffd166'
            const floatingLabel =
              typeof evt.payload?.floatingLabel === 'string' ? evt.payload.floatingLabel : 'Presente!'
            scene.vfxSystem.spawnCelebrationBeam(pos, accentColor)
            scene.vfxSystem.spawnFloatingText(pos, floatingLabel, accentColor)
          }
          const rewardKind = evt.payload?.rewardKind as string | undefined
          const giftChronicleKind: ChronicleKind =
            rewardKind === 'science' || rewardKind === 'tech_impulse'
              ? 'tech'
              : rewardKind === 'food'
                ? 'city'
                : 'terrain'
          pushToast(evt.message, next.turn, giftChronicleKind)
        }
        continue
      }
      if (evt.narratorText) {
        setNarratorBanner(evt.narratorText)
        window.setTimeout(() => setNarratorBanner(prev => (prev === evt.narratorText ? null : prev)), 5500)
      }
      if (evt.type !== 'UNIT_MOVED') {
        const evKind: ChronicleKind =
          evt.type === 'COMBAT_RESOLVED'
            ? 'combat'
            : evt.type === 'TECH_COMPLETED' || evt.type === 'HERO_SPAWNED'
              ? 'tech'
              : evt.type === 'CITY_CAPTURED' || evt.type === 'CITY_FOUNDED' || evt.type === 'FESTIVAL_STARTED' || evt.type === 'PRODUCTION_COMPLETED'
                ? 'city'
                : classifyChronicleKind(undefined, evt.message)
        pushToast(evt.message, next.turn, evKind)
      }
    }

    if (aiCombatQueue.length > 0) {
      // Prioriza os golpes que envolvem o jogador; o excedente toca junto, sem foco
      const humanId = humanPlayer?.id
      const mine = aiCombatQueue.filter(
        p =>
          (p.attackerId && prevState.units[p.attackerId]?.ownerId === humanId) ||
          (p.defenderId && prevState.units[p.defenderId]?.ownerId === humanId) ||
          getCityAt(prevState, p.to)?.ownerId === humanId,
      )
      const others = aiCombatQueue.filter(p => !mine.includes(p))
      const chosen = [...mine, ...others].slice(0, 6)
      // Mantém a ordem em que os golpes aconteceram
      const shown = aiCombatQueue.filter(p => chosen.includes(p))
      for (const p of aiCombatQueue) if (!shown.includes(p)) void scene.playCombat(p)
      void scene.playCombatSequence(shown, { focus: true, onCue: playCombatCue })
    }

    setState(next)
    if (selectedUnitId && !next.units[selectedUnitId]) {
      setSelectedUnitId(null)
    }

    // Atualização por turno da produção em cima de cada cidade do jogador
    if (cmd.type === 'END_TURN' || next.turn > state.turn) {
      const nextActive = next.players[next.activePlayerIndex]
      const hp =
        activeRoom && nextActive?.isHuman
          ? nextActive
          : (next.players.find(p => p.isHuman) ?? next.players[0])
      if (hp) {
        const nextUpdates: Record<string, CityTurnProductionUpdate> = {}
        const completedCities = new Set<string>()
        const hpCities = Object.values(next.cities).filter(c => c.ownerId === hp.id)
        for (const evt of collectedEvents) {
          if (evt.type === 'PRODUCTION_COMPLETED') {
            const matched = hpCities.find(
              c =>
                evt.message.startsWith(`${c.name} `) ||
                (evt.coord && c.coord.q === evt.coord.q && c.coord.r === evt.coord.r),
            )
            if (matched) completedCities.add(matched.id)
          }
        }
        for (const city of hpCities) {
          const prevCity = state.cities[city.id]
          const prevCur = prevCity?.currentProduction
          const nextCur = city.currentProduction
          const pos = scene.getCoordWorldPos(next, city.coord)
          pos.y += city.isCapital ? 1.05 : 0.88
          if (prevCur && completedCities.has(city.id)) {
            const doneName = getProductionName(prevCur.kind, prevCur.id, data)
            nextUpdates[city.id] = {
              turn: next.turn,
              kind: 'completed',
              itemName: doneName,
            }
            scene.vfxSystem.spawnFloatingText(pos, `✓ ${doneName} pronto!`, '#82e0a6')
          } else if (nextCur) {
            const itemName = getProductionName(nextCur.kind, nextCur.id, data)
            const yields = computeCityYields(city, next, hp, data)
            const prodPerTurn = Math.max(1, yields.production)
            const remaining = Math.max(0, nextCur.totalCost - nextCur.progress)
            const turnsLeft = Math.max(1, Math.ceil(remaining / prodPerTurn))
            const prevProg =
              prevCur && prevCur.id === nextCur.id && prevCur.kind === nextCur.kind ? prevCur.progress : 0
            const delta = Math.max(0, nextCur.progress - prevProg)
            if (city.festivalTurnsRemaining > 0 && nextCur.kind === 'unit') {
              nextUpdates[city.id] = {
                turn: next.turn,
                kind: 'paused',
                itemName,
                progress: nextCur.progress,
                totalCost: nextCur.totalCost,
                turnsLeft,
              }
            } else if (nextCur.kind === 'unit' && nextCur.progress >= nextCur.totalCost) {
              nextUpdates[city.id] = {
                turn: next.turn,
                kind: 'blocked',
                itemName,
                progress: nextCur.progress,
                totalCost: nextCur.totalCost,
                turnsLeft: 1,
              }
              scene.vfxSystem.spawnFloatingText(pos, `${itemName}: libere espaço`, '#ecc468')
            } else if (delta > 0) {
              nextUpdates[city.id] = {
                turn: next.turn,
                kind: 'progress',
                itemName,
                delta,
                progress: nextCur.progress,
                totalCost: nextCur.totalCost,
                turnsLeft,
              }
              scene.vfxSystem.spawnFloatingText(pos, `+${delta} ${itemName} · ${turnsLeft}t`, '#eaa15a')
            }
          }
        }
        setCityTurnUpdates(nextUpdates)
      }
    } else if (cmd.type === 'SET_PRODUCTION') {
      setCityTurnUpdates(prev => {
        if (!prev[cmd.cityId]) return prev
        const copy = { ...prev }
        delete copy[cmd.cityId]
        return copy
      })
    }

    if (cmd.type === 'END_TURN' || next.phase === 'ended') {
      const hp = next.players.find(p => p.isHuman) ?? next.players[0]
      const tribeName = hp ? data.tribes[hp.tribeId]?.name ?? hp.name : 'Partida'
      void saveGameSlot(AUTOSAVE_ID, `Autosave · ${tribeName}`, next, true).then(refreshSaves).catch(() => {})
    }
    if (next.phase === 'ended' && next.winnerId === next.players[0]?.id) {
      const sc = data.scenarios[next.scenarioId]
      if (sc?.kind === 'campanha') {
        const stars = Math.max(1, computeEarnedStars(next, sc, data))
        const updated = recordChapterCompletion({
          scenarioId: sc.id,
          whatIfVariantId: sc.whatIfVariantId,
          stars,
          turn: next.turn,
          score: next.players[0]!.score,
          chosenTribeId: next.players[0]!.tribeId,
        })
        setCampaignProgress(updated)
      }
    }
    if (next.phase === 'ended' && profile) {
      const mainHuman = next.players[0]!
      const guerra = computeGuerraPoints(next, mainHuman.id, setupDifficulty, data)
      setLastGuerraNotice(
        `+${guerra.points} pts para ${data.tribes[profile.heartStateId]?.name ?? profile.heartStateId} (${guerra.breakdown})`,
      )
      void services.ranking
        .submitMatchResult({
          heartStateId: profile.heartStateId,
          playerName: profile.displayName,
          playedTribeId: mainHuman.tribeId,
          points: guerra.points,
          won: next.winnerId === mainHuman.id,
          rivalryBonus: guerra.rivalryBonus,
          mode: next.mode,
        })
        .then(async lb => {
          setLeaderboard(lb)
          setProfile(await services.ranking.getProfile())
        })
        .catch(() => {})

      if (next.mode === 'desafio_dia') {
        const shareGrid = buildDailyShareGrid(next, mainHuman.id, data)
        void services.daily
          .submitDailyScore({
            dateKey: shareGrid.dateKey,
            playerName: profile.displayName,
            heartStateId: profile.heartStateId,
            tribeId: mainHuman.tribeId,
            score: mainHuman.score,
            turnsUsed: next.turn,
            won: next.winnerId === mainHuman.id,
            gridPreview: shareGrid.rows[0]?.join('') ?? '',
          })
          .catch(() => {})
      }
    }

    return { ok: true }
  }

  const resolveEndTurnBlocker = (blocker: { kind: string; cityId?: string; coord?: AxialCoord }) => {
    audio.playSfx('page')
    if (blocker.kind === 'pesquisa') {
      setShowTechModal(true)
      return
    }
    if (blocker.coord) {
      setSelectedUnitId(null)
      setSelectedCoord(blocker.coord)
      setFolioTab('city')
      void scene.focusOnCoord(blocker.coord)
    }
  }

  const highlights = useMemo(() => {
    const reachable = new Set<string>()
    const attackable = new Set<string>()
    if (!state || !humanPlayer) return { selected: selectedCoord, reachable, attackable }
    const unit = selectedUnitId ? state.units[selectedUnitId] : undefined
    if (unit && unit.ownerId === humanPlayer.id) {
      const reachMap = getUnitReachableMap(state, unit, data)
      for (const k of reachMap.keys()) reachable.add(k)
      const def = data.units[unit.defId]
      const range = unit.isHero ? 1 : (def?.range ?? 1)
      if ((!unit.hasAttacked || unit.extraAttackAvailable) && (unit.isHero || (def && (def.strength > 0 || def.rangedStrength > 0)))) {
        for (const other of Object.values(state.units)) {
          if (other.ownerId !== humanPlayer.id && hexDistance(unit.coord, other.coord) <= range) {
            if ((humanPlayer.fog[coordKey(other.coord)] ?? 0) === 2) {
              attackable.add(coordKey(other.coord))
            }
          }
        }
        for (const city of Object.values(state.cities)) {
          if (city.ownerId !== humanPlayer.id && hexDistance(unit.coord, city.coord) <= range) {
            if ((humanPlayer.fog[coordKey(city.coord)] ?? 0) >= 1) {
              attackable.add(coordKey(city.coord))
            }
          }
        }
      }
    }
    return { selected: selectedCoord, reachable, attackable }
  }, [state, humanPlayer, selectedCoord, selectedUnitId, data])

  useEffect(() => {
    if (!state || !humanPlayer || screen !== 'hud') return
    scene.syncState(state, humanPlayer.id, data, highlights)
    setCameraBounds(scene.getCameraViewBounds())
  }, [state, humanPlayer, data, scene, highlights, screen])

  // Ambiente sonoro: a cama do bioma natal toca só durante a partida
  const ambienceBiome = screen === 'hud' && humanPlayer ? (data.tribes[humanPlayer.tribeId]?.primaryBiome ?? null) : null
  useEffect(() => {
    audio.setAmbience(ambienceBiome)
  }, [audio, ambienceBiome])

  // Aviso sonoro discreto quando surge uma decisão pendente (produção ou pesquisa) no turno do jogador
  const pendingBlockerCount =
    state && humanPlayer && screen === 'hud' && state.phase === 'playing' ? getEndTurnBlockers(state, humanPlayer.id, data).blockers.length : 0
  const prevPendingRef = useRef(0)
  useEffect(() => {
    if (pendingBlockerCount > prevPendingRef.current) audio.playSfx('pending')
    prevPendingRef.current = pendingBlockerCount
  }, [audio, pendingBlockerCount])

  // Lentes de mapa (Y rendimentos, R recursos, P político)
  useEffect(() => {
    if (!state || !humanPlayer || screen !== 'hud') {
      scene.setLens('none')
      return
    }
    if (lensMode !== 'yields') {
      scene.setLens(lensMode)
      return
    }
    const entries: LensYieldEntry[] = []
    for (const tile of Object.values(state.tiles)) {
      const y = getTileYieldsForPlayer(state, humanPlayer.id, { q: tile.q, r: tile.r }, data)
      if (!y) continue
      if (y.food + y.production + y.gold + y.science <= 0) continue
      entries.push({ q: tile.q, r: tile.r, food: y.food, production: y.production, gold: y.gold, science: y.science })
    }
    scene.setLens('yields', entries)
  }, [state, humanPlayer, data, scene, lensMode, screen])

  // Prévia do caminho da unidade selecionada até o hexágono sob o cursor
  useEffect(() => {
    if (!state || !humanPlayer || screen !== 'hud') {
      scene.setPathPreview(null)
      return
    }
    const unit = selectedUnitId ? state.units[selectedUnitId] : undefined
    const hk = hoveredCoord ? coordKey(hoveredCoord) : null
    if (!unit || unit.ownerId !== humanPlayer.id || !hk || !highlights.reachable.has(hk) || hk === coordKey(unit.coord)) {
      scene.setPathPreview(null)
      return
    }
    const reach = getUnitReachableMap(state, unit, data)
    const path: AxialCoord[] = []
    let cursor: string | null = hk
    while (cursor && path.length < 64) {
      const node = reach.get(cursor)
      if (!node) break
      path.unshift(node.coord)
      cursor = node.parent
    }
    if (!path[0] || coordKey(path[0]) !== coordKey(unit.coord)) path.unshift(unit.coord)
    scene.setPathPreview(path.length >= 2 ? path : null, 1)
  }, [state, humanPlayer, data, scene, screen, selectedUnitId, hoveredCoord, highlights])

  useEffect(() => {
    const executeUnitOrderAt = (coord: AxialCoord): boolean => {
      if (!state || !humanPlayer || state.phase !== 'playing' || screen !== 'hud') return false
      const k = coordKey(coord)
      const currentUnit = selectedUnitId ? state.units[selectedUnitId] : undefined
      if (!currentUnit || currentUnit.ownerId !== humanPlayer.id) return false

      if (highlights.attackable.has(k)) {
        const enemyCity = getCityAt(state, coord)
        if (enemyCity && enemyCity.ownerId !== humanPlayer.id) {
          const garrison = getCityGarrisonMilitaryUnit(state, enemyCity, data)
          if (garrison) {
            dispatchCommand({ type: 'ATTACK_UNIT', playerId: humanPlayer.id, attackerId: currentUnit.id, defenderId: garrison.id })
            return true
          }
          dispatchCommand({ type: 'ATTACK_CITY', playerId: humanPlayer.id, attackerId: currentUnit.id, cityId: enemyCity.id })
          return true
        }
        const enemyUnit = Object.values(state.units).find(u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k)
        if (enemyUnit) {
          dispatchCommand({ type: 'ATTACK_UNIT', playerId: humanPlayer.id, attackerId: currentUnit.id, defenderId: enemyUnit.id })
          return true
        }
      }

      if (highlights.reachable.has(k)) {
        const res = dispatchCommand({ type: 'MOVE_UNIT', playerId: humanPlayer.id, unitId: currentUnit.id, to: coord })
        if (res.ok) setSelectedCoord(coord)
        return true
      }
      return false
    }

    const handleLeftClick = (coord: AxialCoord, pointerType?: string) => {
      if (!state || !humanPlayer || state.phase !== 'playing' || screen !== 'hud') return
      const k = coordKey(coord)

      // Em telas sensíveis ao toque (celular/tablet), toque simples continua movendo/atacando
      if (pointerType === 'touch' && executeUnitOrderAt(coord)) {
        return
      }

      const currentUnit = selectedUnitId ? state.units[selectedUnitId] : undefined
      const ownUnitsHere = Object.values(state.units).filter(u => u.ownerId === humanPlayer.id && coordKey(u.coord) === k)
      const ownCityHere = getCityAt(state, coord)?.ownerId === humanPlayer.id

      // Se o jogador clicou com o botão esquerdo num hex de destino válido sem unidade/cidade própria, lembre do botão direito
      if (
        pointerType !== 'touch' &&
        currentUnit &&
        currentUnit.ownerId === humanPlayer.id &&
        ownUnitsHere.length === 0 &&
        !ownCityHere &&
        (highlights.reachable.has(k) || highlights.attackable.has(k)) &&
        !rightClickTipShown.current
      ) {
        rightClickTipShown.current = true
        pushToast('Use o botão direito do mouse no hexágono destacado para mover ou atacar.')
      }

      setSelectedCoord(coord)
      // Se clicar de novo no mesmo hex com herói + unidade militar, alterna seleção entre eles
      let chosenUnit = ownUnitsHere[0]
      if (ownUnitsHere.length > 1 && selectedUnitId) {
        const curIdx = ownUnitsHere.findIndex(u => u.id === selectedUnitId)
        chosenUnit = ownUnitsHere[(curIdx + 1) % ownUnitsHere.length]
      }
      setSelectedUnitId(chosenUnit ? chosenUnit.id : null)
      if (chosenUnit) {
        audio.playSfx('click')
        setFolioTab('unit')
        speakForHuman(humanPlayer.tribeId, chosenUnit.coord.q + chosenUnit.coord.r)
      } else if (ownCityHere) {
        audio.playSfx('page')
        setFolioTab('city')
      }
    }

    const handleRightClick = (coord: AxialCoord) => {
      if (!state || !humanPlayer || state.phase !== 'playing' || screen !== 'hud') return
      if (executeUnitOrderAt(coord)) return

      const currentUnit = selectedUnitId ? state.units[selectedUnitId] : undefined
      if (currentUnit && currentUnit.ownerId === humanPlayer.id) {
        if (currentUnit.movement <= 0 && !highlights.attackable.has(coordKey(coord))) {
          pushToast('Unidade sem pontos de movimento neste turno. Encerre o turno ou selecione outra unidade (N).')
        } else {
          pushToast('Hexágono fora do alcance de movimento ou ataque desta unidade.')
        }
      } else {
        // Se não há unidade selecionada, botão direito em uma unidade própria seleciona rapidamente
        const ownUnit = Object.values(state.units).find(u => u.ownerId === humanPlayer.id && coordKey(u.coord) === coordKey(coord))
        if (ownUnit) {
          setSelectedCoord(coord)
          setSelectedUnitId(ownUnit.id)
          audio.playSfx('click')
        }
      }
    }

    scene.setCallbacks({
      onHexClick: handleLeftClick,
      onHexRightClick: handleRightClick,
      onHexHover: (coord, pointer) => {
        setHoveredCoord(prev =>
          prev && coord && prev.q === coord.q && prev.r === coord.r ? prev : coord,
        )
        setHoverPointer(coord && pointer ? pointer : null)
      },
      onCameraBoundsChange: setCameraBounds,
    })
  })

  useEffect(() => {
    if (!onExposeDebug) return
    onExposeDebug({
      getState: () => state,
      dispatch: dispatchCommand,
      getScreen: () => screen,
      getFps: () => scene.getFps(),
      getQuality: () => scene.getQuality(),
      setQuality: (q: 'baixa' | 'media' | 'alta') => {
        handleSettingsChange({ ...settings, graphicsQuality: q })
      },
      getPixelRatio: () => scene.getPixelRatio(),
      getRenderInfo: () => scene.getRenderInfo(),
      saveNow: async (slotId = 'slot_manual_1', label = 'Salvamento Manual') => {
        if (!state) return
        await saveGameSlot(slotId, label, state, false)
        await refreshSaves()
      },
      loadNow: loadFromSlot,
    })
  })

  const selectedUnit: UnitState | null = state && selectedUnitId ? state.units[selectedUnitId] ?? null : null
  const selectedCity = state && selectedCoord ? getCityAt(state, selectedCoord) ?? null : null
  const selectedTile = state && selectedCoord ? state.tiles[coordKey(selectedCoord)] ?? null : null
  const selectedFreePeople = state && selectedCoord
    ? Object.values(state.freePeoples).find(fp => !fp.defeated && coordKey(fp.coord) === coordKey(selectedCoord)) ?? null
    : null
  const selectedEnchanted = state && selectedCoord && humanPlayer
    ? Object.values(state.enchanted).find(
        e => e.active && coordKey(e.coord) === coordKey(selectedCoord) && (humanPlayer.fog[coordKey(e.coord)] ?? 0) >= 2,
      ) ?? null
    : null
  const selectedMapGift = state && selectedCoord && humanPlayer && (humanPlayer.fog[coordKey(selectedCoord)] ?? 0) >= 1
    ? getMapGiftAt(state, selectedCoord) ?? null
    : null
  const hoveredTile = state && hoveredCoord && humanPlayer && (humanPlayer.fog[coordKey(hoveredCoord)] ?? 0) > 0
    ? state.tiles[coordKey(hoveredCoord)] ?? null
    : null

  const combatPreview = useMemo(() => {
    if (!state || !selectedUnit || !hoveredCoord || !humanPlayer) return null
    const k = coordKey(hoveredCoord)
    const enemyCity = getCityAt(state, hoveredCoord)
    if (enemyCity && enemyCity.ownerId !== humanPlayer.id && (humanPlayer.fog[k] ?? 0) >= 1) {
      const garrison = getCityGarrisonMilitaryUnit(state, enemyCity, data)
      if (garrison && (humanPlayer.fog[k] ?? 0) === 2) {
        const gName = garrison.isHero
          ? (data.heroes[garrison.heroId ?? '']?.name ?? 'Herói')
          : (data.units[garrison.defId]?.name ?? garrison.defId)
        return {
          targetName: `${gName} (Guarnição em ${enemyCity.name})`,
          isGarrisonGuard: true,
          targetHp: garrison.hp,
          targetMaxHp: garrison.maxHp,
          preview: previewUnitCombat(state, selectedUnit, garrison, data),
        }
      }
      return {
        targetName: enemyCity.name,
        isGarrisonGuard: false,
        targetHp: enemyCity.hp,
        targetMaxHp: enemyCity.maxHp,
        preview: previewCityAttack(state, selectedUnit, enemyCity, data),
      }
    }
    const enemy = Object.values(state.units).find(u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k)
    if (enemy && (humanPlayer.fog[k] ?? 0) === 2) {
      const targetName = enemy.isHero ? (data.heroes[enemy.heroId ?? '']?.name ?? 'Herói') : (data.units[enemy.defId]?.name ?? enemy.defId)
      return {
        targetName,
        isGarrisonGuard: false,
        targetHp: enemy.hp,
        targetMaxHp: enemy.maxHp,
        preview: previewUnitCombat(state, selectedUnit, enemy, data),
      }
    }
    return null
  }, [state, selectedUnit, hoveredCoord, humanPlayer, data])

  // Pré-visualização 3D do arco de marcha / alvo ao passar o mouse com unidade selecionada
  useEffect(() => {
    if (screen !== 'hud' || !state || !humanPlayer || !selectedUnit || selectedUnit.ownerId !== humanPlayer.id || !hoveredCoord) {
      scene.updateHoverPreview(null, null, null, null)
      return
    }
    const k = coordKey(hoveredCoord)
    if (highlights.attackable.has(k)) {
      scene.updateHoverPreview(state, selectedUnit.coord, hoveredCoord, 'attack')
    } else if (highlights.reachable.has(k)) {
      scene.updateHoverPreview(state, selectedUnit.coord, hoveredCoord, 'move')
    } else {
      scene.updateHoverPreview(null, null, null, null)
    }
  }, [screen, state, humanPlayer, selectedUnit, hoveredCoord, highlights, scene])

  const autoSaveSlot = saves.find(s => s.id === AUTOSAVE_ID) ?? null
  const hasAutoSave = Boolean(autoSaveSlot)

  // Foco inicial no lobby: Continuar (com autosave) ou Configurar nova partida (2.16)
  useEffect(() => {
    if (screen !== 'title' || !savesLoaded) return
    if (showOptionsModal || showEncyclopediaModal || showModsModal || showOnlineModal || showCampaignModal || showSaveModal) return
    const active = document.activeElement
    const shouldFocus =
      !active ||
      active === document.body ||
      active === document.documentElement ||
      active.getAttribute('data-action') === 'setup'
    if (shouldFocus) {
      suppressNextFocusHintRef.current = true
      lobbyPrimaryBtnRef.current?.focus()
    }
  }, [screen, savesLoaded, hasAutoSave, showOptionsModal, showEncyclopediaModal, showModsModal, showOnlineModal, showCampaignModal, showSaveModal])

  // Sincronizar configurações de áudio, qualidade, animações e daltonismo
  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next)
    saveSettings(next)
    audio.setVolumes(next.musicVolume, next.sfxVolume, next.muted)
    scene.setQuality(next.graphicsQuality)
    scene.setAnimationSpeed(next.animationSpeed)
    applyColorblindAttribute(next.colorblindMode)
  }

  useEffect(() => {
    saveSettings(settings)
    audio.setVolumes(settings.musicVolume, settings.sfxVolume, settings.muted)
    scene.setQuality(settings.graphicsQuality)
    scene.setAnimationSpeed(settings.animationSpeed)
    applyColorblindAttribute(settings.colorblindMode)
  }, [settings, audio, scene])

  // Atalhos globais de teclado e acessibilidade (M8)
  useEffect(() => {
    const anyModalOpen = () =>
      showOptionsModal ||
      showEncyclopediaModal ||
      showModsModal ||
      showTechModal ||
      showDiplomacyModal ||
      showSaveModal ||
      showCultureModal ||
      showReplayModal ||
      showCampaignModal ||
      showOnlineModal ||
      showMobileMap ||
      Boolean(openingScenario)

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inField = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT'

      if (e.key === 'Escape') {
        if (anyModalOpen()) {
          e.preventDefault()
          setShowOptionsModal(false)
          setShowEncyclopediaModal(false)
          setShowModsModal(false)
          setShowTechModal(false)
          setShowDiplomacyModal(false)
          setShowSaveModal(false)
          setShowCultureModal(false)
          setShowReplayModal(false)
          setShowCampaignModal(false)
          setShowOnlineModal(false)
          setShowMobileMap(false)
          setOpeningScenario(null)
        } else if (selectedUnitId || selectedCoord) {
          setSelectedUnitId(null)
          setSelectedCoord(null)
        }
        return
      }

      if (inField) return

      if (e.key === 'F1' || (e.code === 'KeyH' && !anyModalOpen())) {
        e.preventDefault()
        setShowEncyclopediaModal(true)
        return
      }
      if (e.code === 'KeyO' && !anyModalOpen()) {
        e.preventDefault()
        setShowOptionsModal(true)
        return
      }

      if (e.code === 'KeyT' && screen === 'hud' && state && humanPlayer && showTechModal) {
        e.preventDefault()
        setShowTechModal(false)
        return
      }

      if (screen !== 'hud' || !state || !humanPlayer || anyModalOpen()) return

      if (e.code === 'KeyT') {
        e.preventDefault()
        audio.playSfx('page')
        setShowTechModal(true)
      } else if (e.code === 'KeyD') {
        e.preventDefault()
        setShowDiplomacyModal(true)
      } else if (e.code === 'KeyK') {
        e.preventDefault()
        setShowCultureModal(true)
      } else if (e.code === 'KeyY' || e.code === 'KeyR' || e.code === 'KeyP') {
        e.preventDefault()
        const wanted: LensMode = e.code === 'KeyY' ? 'yields' : e.code === 'KeyR' ? 'resources' : 'political'
        setLensMode(prev => (prev === wanted ? 'none' : wanted))
        audio.playSfx('click')
      } else if (
        (e.code === 'KeyF' || e.code === 'KeyB' || e.code === 'KeyU' || e.code === 'KeyX') &&
        !e.ctrlKey && !e.metaKey && !e.altKey
      ) {
        const unit = selectedUnitId ? state.units[selectedUnitId] : undefined
        if (!unit || unit.ownerId !== humanPlayer.id || !activePlayer?.isHuman) return
        e.preventDefault()
        if (e.code === 'KeyF') {
          dispatchCommand({ type: 'FORTIFY_UNIT', playerId: humanPlayer.id, unitId: unit.id })
        } else if (e.code === 'KeyB') {
          dispatchCommand({ type: 'FOUND_CITY', playerId: humanPlayer.id, unitId: unit.id })
        } else if (e.code === 'KeyU') {
          dispatchCommand({ type: 'UPGRADE_UNIT', playerId: humanPlayer.id, unitId: unit.id })
        } else {
          // X: pula a unidade neste turno (sai da contagem de "aguardando ordens") e vai para a próxima
          const already = skippedUnits.turn === state.turn ? skippedUnits.ids : []
          const ids = already.includes(unit.id) ? already : [...already, unit.id]
          setSkippedUnits({ turn: state.turn, ids })
          const rest = Object.values(state.units).filter(
            u => u.ownerId === humanPlayer.id && u.movement > 0 && !ids.includes(u.id),
          )
          audio.playSfx('click')
          if (rest[0]) {
            setSelectedUnitId(rest[0].id)
            setSelectedCoord(rest[0].coord)
            setFolioTab('unit')
            scene.focusOnCoord(rest[0].coord)
          } else {
            setSelectedUnitId(null)
          }
        }
      } else if (e.code === 'KeyC') {
        const cap = Object.values(state.cities).find(c => c.ownerId === humanPlayer.id && c.isCapital)
          ?? Object.values(state.cities).find(c => c.ownerId === humanPlayer.id)
        if (cap) {
          e.preventDefault()
          setSelectedCoord(cap.coord)
          setSelectedUnitId(null)
          setFolioTab('city')
          audio.playSfx('page')
          scene.focusOnCoord(cap.coord)
        }
      } else if (e.code === 'KeyN' || (e.key === 'Tab' && !e.shiftKey && target?.tagName !== 'BUTTON')) {
        const myUnits = Object.values(state.units).filter(u => u.ownerId === humanPlayer.id && u.movement > 0)
        if (myUnits.length > 0) {
          e.preventDefault()
          const idx = myUnits.findIndex(u => u.id === selectedUnitId)
          const next = myUnits[(idx + 1) % myUnits.length]!
          setSelectedUnitId(next.id)
          setSelectedCoord(next.coord)
          setFolioTab('unit')
          audio.playSfx('click')
          scene.focusOnCoord(next.coord)
        }
      } else {
        const skippedNow = skippedUnits.turn === state.turn ? skippedUnits.ids : []
        const myIdleUnits = Object.values(state.units).filter(
          u => u.ownerId === humanPlayer.id && u.movement > 0 && !skippedNow.includes(u.id),
        )
        const isInteractive =
          target?.tagName === 'BUTTON' ||
          target?.tagName === 'A' ||
          target?.getAttribute?.('role') === 'application'
        const action = resolveEndTurnKeyAction({
          key: e.key,
          shiftKey: e.shiftKey,
          idleUnitsCount: myIdleUnits.length,
          canEndTurn: Boolean(activePlayer?.isHuman && state.phase !== 'ended'),
          isInteractiveTarget: isInteractive,
        })
        if (action === 'focus_next_unit' && myIdleUnits.length > 0) {
          e.preventDefault()
          const idx = myIdleUnits.findIndex(u => u.id === selectedUnitId)
          const next = myIdleUnits[(idx + 1) % myIdleUnits.length]!
          setSelectedUnitId(next.id)
          setSelectedCoord(next.coord)
          setFolioTab('unit')
          audio.playSfx('click')
          scene.focusOnCoord(next.coord)
        } else if (action === 'end_turn') {
          e.preventDefault()
          const blocker = e.shiftKey ? undefined : getEndTurnBlockers(state, humanPlayer.id, data).blockers[0]
          if (blocker) resolveEndTurnBlocker(blocker)
          else dispatchCommand({ type: 'END_TURN', playerId: humanPlayer.id })
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const renderGlobalOverlays = () => (
    <>
      <ToastStack toasts={systemToasts} onDismiss={dismissSystemToast} />
      {activeHint && (
        <div
          id={ACTIVE_TOOLTIP_ID}
          class={`hint-tooltip is-${activeHint.placement}`}
          role="tooltip"
          style={{
            left: `${activeHint.left}px`,
            top: `${activeHint.top}px`,
            transform: activeHint.placement === 'above' ? 'translateY(-100%)' : 'none',
            ['--tb-tooltip-arrow-x' as string]: `${activeHint.arrowLeft}px`,
          }}
        >
          {activeHint.title && <div class="hint-tooltip-title">{activeHint.title}</div>}
          <div class="hint-tooltip-body">{activeHint.body}</div>
          {activeHint.details && activeHint.details.length > 0 && (
            <div class="hint-tooltip-details">
              {activeHint.details.map((row, idx) => (
                <div key={idx} class="hint-tooltip-row num-tabular">
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
              ))}
            </div>
          )}
          {activeHint.shortcut && (
            <div class="hint-tooltip-foot">
              <span>Atalho</span>
              <kbd>{activeHint.shortcut}</kbd>
            </div>
          )}
        </div>
      )}
    </>
  )

  if (screen === 'title') {
    const autoSaveTribe = autoSaveSlot ? data.tribes[autoSaveSlot.tribeId] : undefined
    const autoSaveMaxTurns = autoSaveSlot ? data.scenarios[autoSaveSlot.scenarioId]?.maxTurns : undefined
    const autoSaveTurnPart = autoSaveSlot?.turn
      ? autoSaveMaxTurns
        ? `Turno ${autoSaveSlot.turn} de ${autoSaveMaxTurns}`
        : `Turno ${autoSaveSlot.turn}`
      : null
    const autoSaveAgoPart = autoSaveSlot ? formatSavedAgo(autoSaveSlot.savedAt) : null
    const autoSaveMetaLine = [autoSaveTurnPart, autoSaveAgoPart].filter(Boolean).join(' · ')
    return (
      <div class="title-overlay" data-screen="title" data-active="true">
        <main class="title-menu">
          <header class="title-brand">
            <h1 class="logo-text">{t(data, 'app.title')}</h1>
            <p class="tagline">{t(data, 'app.tagline')}</p>
          </header>
          <nav class="title-nav" aria-label="Menu principal">
            {autoSaveSlot && (
              <button
                ref={lobbyPrimaryBtnRef}
                type="button"
                class="title-continue"
                data-action="continue"
                onClick={() => void loadFromSlot(AUTOSAVE_ID)}
              >
                <StateFlag uf={autoSaveTribe?.code ?? 'BR'} width={44} height={30} />
                <span>
                  <strong>Continuar</strong>
                  <small class="num-tabular">
                    {[autoSaveTribe?.name, autoSaveMetaLine].filter(Boolean).join(' · ')}
                  </small>
                </span>
              </button>
            )}
            <button
              ref={hasAutoSave ? undefined : lobbyPrimaryBtnRef}
              type="button"
              class="title-link"
              data-action="setup"
              onClick={() => setScreen('setup')}
            >
              Nova partida
            </button>
            <button type="button" class="title-link" data-action="campaign" onClick={() => setShowCampaignModal(true)}>
              Campanha
              <small class="num-tabular">
                <Glyph name="star" size={12} /> {totalCampaignStars(campaignProgress)}/30
              </small>
            </button>
            <button type="button" class="title-link" data-action="mods" onClick={() => setShowModsModal(true)}>
              Modos de jogo
            </button>
            {saves.length > 0 && (
              <button type="button" class="title-link" data-action="load-saves" onClick={() => setShowSaveModal(true)}>
                Carregar partida <small class="num-tabular">{saves.length}</small>
              </button>
            )}
            <div class="title-nav-minor">
              <button type="button" data-action="open-encyclopedia" aria-keyshortcuts="H" onClick={() => setShowEncyclopediaModal(true)}>
                Enciclopédia
              </button>
              <button type="button" data-action="open-options" aria-keyshortcuts="O" onClick={() => setShowOptionsModal(true)}>
                Configurações
              </button>
            </div>
          </nav>
          <span class="title-version num-tabular">Versão 0.1.0</span>
        </main>

        <aside class="title-war" aria-busy={!(leaderboard && profile)} aria-label="Guerra dos Estados">
          {leaderboard && profile ? (
            <>
              <BrazilWarMap
                leaderboard={leaderboard}
                data={data}
                heartStateId={profile.heartStateId}
                onSelectState={tribeId => {
                  setSetupTribeId(tribeId)
                  setScreen('setup')
                }}
              />
              <button
                type="button"
                class="title-war-board"
                data-action="open-guerra"
                onClick={() => {
                  setOnlineInitialTab('guerra')
                  setShowOnlineModal(true)
                }}
              >
                <span class="title-war-head">
                  <strong>Guerra dos Estados</strong>
                  <small>Temporada {leaderboard.seasonNumber}</small>
                </span>
                <span class="title-war-row">
                  <StateFlag uf={leaderboard.champion.uf} width={22} height={15} />
                  <b class="num-tabular">1º</b> {leaderboard.champion.stateName}
                </span>
                <span class="title-war-row is-mine">
                  <StateFlag uf={data.tribes[profile.heartStateId]?.code ?? 'SP'} width={22} height={15} />
                  <b class="num-tabular">{leaderboard.standings.find(s => s.tribeId === profile.heartStateId)?.rank ?? '–'}º</b>{' '}
                  {data.tribes[profile.heartStateId]?.name ?? profile.heartStateId}
                  <small>seu Estado</small>
                </span>
                <span class="title-war-cta">Ver placar completo <Glyph name="arrow" size={14} /></span>
              </button>
            </>
          ) : (
            <p class="title-war-loading">Carregando o placar dos 27 Estados…</p>
          )}
        </aside>

        {showOptionsModal && (
          <OptionsModal
            settings={settings}
            onChange={handleSettingsChange}
            onClose={() => setShowOptionsModal(false)}
          />
        )}

        {showEncyclopediaModal && (
          <EncyclopediaModal
            data={data}
            onClose={() => setShowEncyclopediaModal(false)}
          />
        )}

        {showModsModal && (
          <DialogModal
            id="modal-mods"
            labelledBy="modal-mods-title"
            backdropProps={{ 'data-modal': 'mods' } as Record<string, string>}
            onClose={() => setShowModsModal(false)}
          >
            <header class="modal-head">
              <h2 id="modal-mods-title">Modos de jogo</h2>
              <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowModsModal(false)}><Glyph name="close" size={18} /></button>
            </header>
            <div class="modal-body mode-list">
              {(
                [
                  {
                    action: 'play',
                    glyph: 'map',
                    name: 'Mapa histórico do Brasil',
                    length: '80 turnos',
                    desc: 'O Brasil em escala, com os seis biomas, os rios navegáveis e o litoral. Sete Estados em disputa.',
                    run: () => startMatch({ scenarioId: 'm4_brasil_historico', aiCount: 6 }),
                  },
                  {
                    action: 'play-epic',
                    glyph: 'hourglass',
                    name: 'Modo épico',
                    length: '150 turnos',
                    desc: 'As seis Eras completas, das canoas aos porta-aviões, com todas as maravilhas e Encantados.',
                    run: () => startMatch({ scenarioId: 'm3_epico', aiCount: 5 }),
                  },
                  {
                    action: 'daily-challenge',
                    glyph: 'score',
                    name: 'Desafio do dia',
                    length: '30 turnos',
                    desc: 'O mesmo mapa para todo mundo, trocado a cada dia, com placar para comparar.',
                    run: () => startDailyScenario(createDailyScenario(new Date().toISOString().slice(0, 10), data)),
                  },
                  {
                    action: 'link-match',
                    glyph: 'people',
                    name: 'Partida por link',
                    length: 'Com amigos',
                    desc: 'Ao vivo ou passando a rodada por link ou WhatsApp, sem cadastro.',
                    run: () => {
                      setOnlineInitialTab('salas')
                      setShowOnlineModal(true)
                    },
                  },
                ] as Array<{ action: string; glyph: GlyphName; name: string; length: string; desc: string; run: () => void }>
              ).map(m => (
                <button
                  key={m.action}
                  type="button"
                  class="mode-row"
                  data-action={m.action}
                  onClick={() => {
                    setShowModsModal(false)
                    m.run()
                  }}
                >
                  <Glyph name={m.glyph} size={32} />
                  <span class="mode-copy">
                    <strong>{m.name}</strong>
                    <span>{m.desc}</span>
                  </span>
                  <span class="mode-length num-tabular">{m.length}</span>
                </button>
              ))}
            </div>
          </DialogModal>
        )}

        {showOnlineModal && profile && leaderboard && (
          <OnlineModal
            initialTab={onlineInitialTab}
            initialJoinRoomId={pendingJoinRoomId}
            services={services}
            data={data}
            profile={profile}
            leaderboard={leaderboard}
            onProfileChange={setProfile}
            onLeaderboardChange={setLeaderboard}
            onStartDaily={startDailyScenario}
            onEnterRoom={enterOnlineRoom}
            onNotify={pushSystemToast}
            onClose={() => {
              setShowOnlineModal(false)
              setPendingJoinRoomId(null)
            }}
          />
        )}

        {showCampaignModal && (
          <CampaignModal
            data={data}
            progress={campaignProgress}
            onLaunchScenario={launchCampaignScenario}
            onClose={() => setShowCampaignModal(false)}
          />
        )}

        {showSaveModal && (
          <DialogModal
            id="modal-saves-lobby"
            labelledBy="modal-saves-lobby-title"
            onClose={() => setShowSaveModal(false)}
          >
              <div class="modal-head">
                <h2 id="modal-saves-lobby-title">Partidas salvas</h2>
                <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowSaveModal(false)}><Glyph name="close" size={18} /></button>
              </div>
              <div class="modal-body prod-list">
                {saves.map(slot => (
                  <div key={slot.id} class="prod-item">
                    <div>
                      <strong>{slot.name}</strong>
                      <div class="modal-sub-muted">
                        Turno {slot.turn} · Era {slot.era} · {new Date(slot.savedAt).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <div class="modal-actions-inline">
                      <button class="btn btn-gold" onClick={() => void loadFromSlot(slot.id)}>Carregar</button>
                      <button
                        class="btn btn-quiet"
                        onClick={() =>
                          void deleteSaveSlot(slot.id)
                            .then(refreshSaves)
                            .then(() => pushSystemToast('Salvamento removido', slot.name, 'info'))
                            .catch(err => pushSystemToast('Falha ao excluir', String(err), 'error'))
                        }
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
          </DialogModal>
        )}
        {renderGlobalOverlays()}
      </div>
    )
  }

  if (screen === 'setup') {
    const previewTribe = data.tribes[setupTribeId]
    const previewHero = previewTribe ? data.heroes[previewTribe.heroId] : undefined
    const previewUnit = previewTribe ? data.units[previewTribe.uniqueUnitId] : undefined
    const previewBiome = previewTribe ? data.biomes[previewTribe.primaryBiome] : undefined
    const activeMapPreset = SELECTABLE_MAPS.find(m => m.id === setupMapType) ?? SELECTABLE_MAPS[0]!
    return (
      <div class="title-overlay" data-screen="setup" data-active="true">
        <div class="setup">
          <header class="setup-head">
            <h2>Nova partida</h2>
          </header>
          <div class="setup-options">
            <section>
              <h3>Mapa</h3>
              <div class="setup-maps" role="group" aria-label="Mapa" data-control="map-select">
                {SELECTABLE_MAPS.map(mp => (
                  <button
                    key={mp.id}
                    type="button"
                    class="setup-map"
                    aria-pressed={setupMapType === mp.id}
                    data-map-type={mp.id}
                    onClick={() => setSetupMapType(mp.id)}
                  >
                    <strong>{mp.name}</strong>
                    <span>{mp.biomesLabel}</span>
                  </button>
                ))}
              </div>
              <p class="setup-note">{activeMapPreset.description}</p>
            </section>
            <section>
              <h3>Regras</h3>
              <label class="setting">
                <span class="setting-copy">Cenário</span>
                <select value={setupScenarioId} onChange={e => setSetupScenarioId((e.target as HTMLSelectElement).value)}>
                  {data.scenarioList.filter(sc => sc.kind === 'padrao' || sc.kind === 'epico').map(sc => (
                    <option key={sc.id} value={sc.id}>{sc.name}</option>
                  ))}
                </select>
              </label>
              <label class="setting">
                <span class="setting-copy">Adversários</span>
                <select value={setupAiCount} onChange={e => setSetupAiCount(Number((e.target as HTMLSelectElement).value))}>
                  {[1, 2, 3, 4, 5, 6, 8, 11, 15, 26].filter(n => n < data.tribeList.length).map(n => (
                    <option key={n} value={n}>{n} {n === 1 ? 'Estado' : 'Estados'}</option>
                  ))}
                </select>
              </label>
              <label class="setting">
                <span class="setting-copy">Dificuldade</span>
                <select value={setupDifficulty} onChange={e => setSetupDifficulty((e.target as HTMLSelectElement).value as DifficultyLevel)}>
                  <option value="facil">Fácil: rivais rendem 15% menos</option>
                  <option value="normal">Normal: em pé de igualdade</option>
                  <option value="dificil">Difícil: rivais rendem 22% mais</option>
                </select>
              </label>
            </section>
          </div>

          <div class="setup-state">
            <h3>Seu Estado</h3>
            <div class="setup-flags" role="group" aria-label="Escolher Estado">
              {data.tribeList.map(tr => (
                <button
                  key={tr.id}
                  type="button"
                  class="setup-flag"
                  aria-pressed={setupTribeId === tr.id}
                  aria-label={tr.name}
                  data-hint={`${tr.name}|Capital ${tr.capitalName} · Líder ${data.heroes[tr.heroId]?.name ?? ''}`}
                  onClick={() => setSetupTribeId(tr.id)}
                >
                  <StateFlag uf={tr.code} width={30} height={20} />
                </button>
              ))}
            </div>
            {previewTribe && previewHero && (
              <HeroPortrait3D tribe={previewTribe} hero={previewHero} biome={previewBiome} uniqueUnit={previewUnit} />
            )}
          </div>

          <footer class="setup-foot">
            <button type="button" class="btn btn-quiet" onClick={() => setScreen('title')}>Voltar</button>
            <button type="button" class="btn btn-gold btn-cta" data-action="start-configured" onClick={() => startMatch()}>
              Iniciar partida
            </button>
          </footer>
        </div>
        {renderGlobalOverlays()}
      </div>
    )
  }

  if (!state || !humanPlayer) return null

  const humanTribe = data.tribes[humanPlayer.tribeId]!
  const humanCities = Object.values(state.cities).filter(c => c.ownerId === humanPlayer.id)
  const myTradeRoutes = state.tradeRoutes.filter(r => r.ownerId === humanPlayer.id)
  const supply = computeSupplyStatus(state, humanPlayer.id, data)
  const monopolies = computeMonopolies(state, data)[humanPlayer.id] ?? []
  const hegemonyNeeded = state.maxTurns >= 120 ? 8 : 5
  const activePhenomena = state.phenomena.filter(p => p.active || (p.startsAtTurn >= state.turn && p.startsAtTurn - state.turn <= 3))
  const totalYields = humanCities.reduce(
    (acc, c) => {
      const y = computeCityYields(c, state, humanPlayer, data)
      return {
        food: acc.food + y.food,
        production: acc.production + y.production,
        gold: acc.gold + y.gold,
        science: acc.science + y.science,
      }
    },
    { food: 0, production: 0, gold: 0, science: 0 },
  )

  const currentTech = humanPlayer.currentTechId ? data.technologies[humanPlayer.currentTechId] : null
  const currentTechCost = currentTech ? getTechCostForPlayer(state, humanPlayer, currentTech.id, data) : 0
  const availableTechs = getAvailableTechsForPlayer(state, humanPlayer, data)

  const selectedCityCanNaval = selectedCity
    ? Boolean(
        state.tiles[coordKey(selectedCity.coord)]?.navigableRiver ||
        hexNeighbors(selectedCity.coord).some(nb => {
          const nt = state.tiles[coordKey(nb)]
          return nt && (nt.biome === 'agua' || nt.navigableRiver)
        }),
      )
    : false

  const cityBombardTarget = selectedCity && selectedCity.ownerId === humanPlayer.id && selectedCity.fortificationLevel >= 1 && !selectedCity.hasBombardedThisTurn
    ? Object.values(state.units).find(
        u =>
          u.ownerId !== humanPlayer.id &&
          (humanPlayer.fog[coordKey(u.coord)] ?? 0) === 2 &&
          hexDistance(selectedCity.coord, u.coord) <= (selectedCity.fortificationLevel >= 2 ? 2 : 1),
      ) ?? null
    : null

  const toggleMute = () => {
    const nextMuted = !muted
    setSettings(prev => ({ ...prev, muted: nextMuted }))
    if (!nextMuted) audio.startRegionalMusic(humanTribe.region)
  }

  const skippedThisTurn = skippedUnits.turn === state.turn ? skippedUnits.ids : []
  const idleUnits = Object.values(state.units).filter(
    u => u.ownerId === humanPlayer.id && u.movement > 0 && !skippedThisTurn.includes(u.id),
  )
  const endTurnBlockers = activePlayer?.isHuman && state.phase === 'playing'
    ? getEndTurnBlockers(state, humanPlayer.id, data).blockers
    : []
  const firstBlocker = endTurnBlockers[0]
  const incomingProposals = (state.pendingProposals ?? []).filter(pr => pr.toId === humanPlayer.id)
  const focusNextIdleUnit = () => {
    if (idleUnits.length > 0) {
      const idx = idleUnits.findIndex(u => u.id === selectedUnitId)
      const nextU = idleUnits[(idx + 1) % idleUnits.length]!
      setSelectedUnitId(nextU.id)
      setSelectedCoord(nextU.coord)
      setFolioTab('unit')
      audio.playSfx('click')
      scene.focusOnCoord(nextU.coord)
    } else {
      pushToast('Todas as suas unidades já agiram neste turno.', state.turn, 'terrain')
    }
  }

  const focusCapital = () => {
    const cap = humanCities.find(c => c.isCapital) ?? humanCities[0]
    if (!cap) return
    scene.focusOnCoord(cap.coord)
    setSelectedCoord(cap.coord)
    setSelectedUnitId(null)
    setFolioTab('city')
    audio.playSfx('page')
  }

  const openDrawer = (setter: (v: boolean) => void) => {
    audio.playSfx('page')
    setter(true)
  }

  const toggleTechModal = () => {
    if (showTechModal) {
      setShowTechModal(false)
    } else {
      openDrawer(setShowTechModal)
    }
  }

  const totalFoodStored = humanCities.reduce((sum, c) => sum + c.foodStored, 0)
  const totalProdStored = humanCities.reduce((sum, c) => sum + (c.currentProduction?.progress ?? 0), 0)
  const hasTileFeatureOrAction = Boolean(
    selectedTile &&
      (selectedTile.resource ||
        selectedTile.improvement ||
        (selectedTile.district && selectedTile.district !== 'centro') ||
        selectedTile.wonderId ||
        selectedMapGift),
  )
  const isCompactTile = Boolean(
    selectedTile &&
      !selectedUnit &&
      !selectedCity &&
      !selectedFreePeople &&
      !selectedEnchanted &&
      !hasTileFeatureOrAction,
  )
  const eraRoman = ERA_ROMAN[humanPlayer.era] ?? String(humanPlayer.era)
  const eraName = ERA_NAMES[humanPlayer.era] ?? `Era ${humanPlayer.era}`
  const hasBothCityAndUnit = Boolean(selectedUnit && selectedCity && selectedCity.ownerId === humanPlayer.id)
  const showUnitSection = Boolean(selectedUnit && (!hasBothCityAndUnit || folioTab === 'unit'))
  const showCitySection = Boolean(selectedCity && selectedCity.ownerId === humanPlayer.id && (!hasBothCityAndUnit || folioTab === 'city'))
  const selectedUnitName = selectedUnit
    ? selectedUnit.isHero
      ? (data.heroes[selectedUnit.heroId ?? '']?.name ?? 'Herói')
      : (data.units[selectedUnit.defId]?.name ?? selectedUnit.defId)
    : ''
  const contextPanelAriaLabel = showUnitSection && selectedUnit
    ? `Unidade selecionada: ${selectedUnitName}`
    : showCitySection && selectedCity
      ? `Cidade selecionada: ${selectedCity.name}`
      : selectedFreePeople
        ? `Povo Livre selecionado: ${selectedFreePeople.name}`
        : selectedEnchanted
          ? `Encantado selecionado: ${data.enchanted[selectedEnchanted.defId]?.name ?? selectedEnchanted.defId}`
          : selectedTile
            ? `Terreno selecionado: ${data.biomes[selectedTile.biome]?.name ?? selectedTile.biome}`
            : 'Painel de contexto'

  return (
    <div data-screen="hud" data-active="true">
      <div class="canvas-vignette" aria-hidden="true" />
      <CityWorldPlates
        scene={scene}
        state={state}
        humanPlayer={humanPlayer}
        data={data}
        selectedCityId={selectedCity?.id ?? null}
        selectedUnitId={selectedUnitId}
        turnUpdates={cityTurnUpdates}
        onSelectCity={city => {
          setSelectedCoord(city.coord)
          setSelectedUnitId(null)
          setFolioTab('city')
          audio.playSfx('page')
        }}
        onSelectUnit={unit => {
          setSelectedCoord(unit.coord)
          setSelectedUnitId(unit.id)
          setFolioTab('unit')
          audio.playSfx('click')
          speakForHuman(humanPlayer.tribeId, unit.coord.q + unit.coord.r)
        }}
        onHoverEnemyCity={(city, pointer) => {
          setHoveredCoord(city ? city.coord : null)
          setHoverPointer(city && pointer ? pointer : null)
        }}
      />
      {!(
        showTechModal ||
        showDiplomacyModal ||
        showSaveModal ||
        showCultureModal ||
        showReplayModal ||
        showCampaignModal ||
        showOptionsModal ||
        showEncyclopediaModal ||
        showModsModal ||
        showOnlineModal
      ) && (
        <EnemyHoverPopup
          state={state}
          humanPlayer={humanPlayer}
          data={data}
          hoveredCoord={hoveredCoord}
          pointer={hoverPointer}
          selectedUnit={selectedUnit}
          combatPreview={combatPreview}
          attackableKeys={highlights.attackable}
          computeDefenseBonusPct={computeUnitDefenseBonusPct}
        />
      )}
      <HudTopBar
        state={state}
        data={data}
        player={humanPlayer}
        tribe={humanTribe}
        yields={totalYields}
        foodStored={totalFoodStored}
        prodStored={totalProdStored}
        cityCount={humanCities.length}
        tradeRouteCount={myTradeRoutes.length}
        supply={supply}
        monopolyCount={monopolies.length}
        hegemonyNeeded={hegemonyNeeded}
        proposalCount={incomingProposals.length}
        eraRoman={eraRoman}
        eraName={eraName}
        currentTech={currentTech}
        currentTechCost={currentTechCost}
        canChooseTech={availableTechs.length > 0}
        muted={muted}
        open={{
          tech: showTechModal,
          diplomacy: showDiplomacyModal,
          culture: showCultureModal,
          encyclopedia: showEncyclopediaModal,
        }}
        onCapital={focusCapital}
        onTech={toggleTechModal}
        onDiplomacy={() => openDrawer(setShowDiplomacyModal)}
        onCulture={() => openDrawer(setShowCultureModal)}
        onEncyclopedia={() => openDrawer(setShowEncyclopediaModal)}
        onSaves={() => { void refreshSaves(); openDrawer(setShowSaveModal) }}
        onToggleMute={toggleMute}
        onOptions={() => openDrawer(setShowOptionsModal)}
        onQuit={() => { audio.playSfx('page'); setScreen('title') }}
        room={
          activeRoom && {
            label: `Sala ${activeRoom.summary.roomId}`,
            mode: activeRoom.summary.turnMode === 'assincrono' ? 'Assíncrona' : 'Ao vivo',
            turnOf: humanPlayer.name,
            onCopyLink: async () => {
              try {
                await navigator.clipboard.writeText(activeRoom.summary.shareUrl)
                pushSystemToast('Link da sala copiado', 'Envie o link para convidar outro jogador.', 'success')
              } catch {
                pushSystemToast('Link da sala', activeRoom.summary.shareUrl, 'info')
              }
            },
            onPassRound: async () => {
              const code = await services.match.exportRoomShareCode(activeRoom.summary.roomId)
              if (!code) return
              try {
                await navigator.clipboard.writeText(code)
                pushSystemToast('Código da rodada copiado', 'Envie para o próximo jogador no WhatsApp.', 'success')
              } catch {
                pushSystemToast('Código gerado', 'Consulte a aba Partida por Link.', 'info')
              }
            },
          }
        }
      />

      {/* Gazeta do Turno (diário editorial em pergaminho agrupado por turno) */}
      <TurnChronicle
        state={state}
        data={data}
        notices={chronicleNotices}
        activeScenario={data.scenarios[state.scenarioId]}
        narratorBanner={narratorBanner}
        hoveredTile={hoveredTile}
        selectedCoord={selectedCoord}
        showTooltips={settings.showTooltips}
        activePhenomena={activePhenomena}
        onToggleSoundPage={() => audio.playSfx('page')}
      />

      {/* Legenda de fala tribal */}
      {subtitle && (
        <div class="subtitle-bar" role="status">
          {subtitle}
        </div>
      )}

      {/* Painel Contextual Inferior + Minimapa & Selo Encerrar Turno */}
      <div class="hud-bottom">
        {(selectedUnit || selectedCity || selectedFreePeople || selectedEnchanted || selectedTile) ? (
          <section
            class={`panel-paper context-panel ${isCompactTile ? 'is-compact-tile' : ''}`}
            role="region"
            aria-label={contextPanelAriaLabel}
          >
            {hasBothCityAndUnit && selectedCity && selectedUnit && (
              <div
                class="folio-switch-bar"
                role="tablist"
                aria-label="Alternar entre Cidade e Unidade"
                onKeyDown={e => handleTabListKeyDown(e, FOLIO_TABS, folioTab, next => {
                  audio.playSfx(next === 'city' ? 'page' : 'click')
                  setFolioTab(next)
                })}
              >
                <button
                  type="button"
                  id="tab-folio-city"
                  role="tab"
                  aria-selected={folioTab === 'city'}
                  aria-controls="panel-folio-city"
                  tabIndex={folioTab === 'city' ? 0 : -1}
                  class={`folio-tab-btn ${folioTab === 'city' ? 'is-active' : ''}`}
                  onClick={() => { audio.playSfx('page'); setFolioTab('city') }}
                >
                  <span class="folio-tab-label">{selectedCity.name}</span>
                </button>
                <button
                  type="button"
                  id="tab-folio-unit"
                  role="tab"
                  aria-selected={folioTab === 'unit'}
                  aria-controls="panel-folio-unit"
                  tabIndex={folioTab === 'unit' ? 0 : -1}
                  class={`folio-tab-btn ${folioTab === 'unit' ? 'is-active' : ''}`}
                  onClick={() => { audio.playSfx('click'); setFolioTab('unit') }}
                >
                  <span class="folio-tab-label">{selectedUnitName}</span>
                </button>
              </div>
            )}

            {showUnitSection && selectedUnit && (() => {
              const uDef = selectedUnit.isHero ? undefined : data.units[selectedUnit.defId]
              const heroDef = selectedUnit.isHero && selectedUnit.heroId ? data.heroes[selectedUnit.heroId] : undefined
              const unitClass: UnitClass = selectedUnit.isHero ? 'heroi' : (uDef?.unitClass ?? 'infantaria')
              const ownerPlayer = state.players.find(p => p.id === selectedUnit.ownerId)
              const ownerTribe = ownerPlayer ? data.tribes[ownerPlayer.tribeId] : undefined
              const isOwnUnit = selectedUnit.ownerId === humanPlayer.id
              const turnActions = getUnitTurnActionsSummary(
                selectedUnit,
                uDef,
                isOwnUnit ? highlights.attackable.size : 0,
              )
              const hpPct = selectedUnit.maxHp > 0 ? Math.max(0, Math.min(100, (selectedUnit.hp / selectedUnit.maxHp) * 100)) : 0
              const hpTone = getHpTone(selectedUnit.hp, selectedUnit.maxHp)
              const unitStrength = selectedUnit.isHero
                ? (heroDef?.strength ?? 22) + (selectedUnit.level - 1) * 3
                : (uDef?.strength ?? 0)
              const rangedStrength = uDef?.rangedStrength ?? 0
              const strengthLabel = rangedStrength > 0
                ? (unitStrength > 0 ? `${unitStrength}/${rangedStrength}` : String(rangedStrength))
                : String(unitStrength)
              const unitRange = selectedUnit.isHero ? 1 : (uDef?.range ?? 1)
              const maxLevel = selectedUnit.isHero ? 5 : 4
              const xpNeeded = selectedUnit.level * 25
              const xpLabel = selectedUnit.level >= maxLevel ? 'Máx.' : `${selectedUnit.xp}/${xpNeeded}`
              const defBonusPct = computeUnitDefenseBonusPct(state, selectedUnit, data)
              const currentTile = state.tiles[coordKey(selectedUnit.coord)]

              const attDmg = combatPreview?.preview.expectedAttackerDamage ?? 0
              const attGhostWidth = selectedUnit.maxHp > 0 && attDmg > 0
                ? (Math.min(selectedUnit.hp, attDmg) / selectedUnit.maxHp) * 100
                : 0
              const attGhostLeft = selectedUnit.maxHp > 0 && attDmg > 0
                ? (Math.max(0, selectedUnit.hp - attDmg) / selectedUnit.maxHp) * 100
                : 0

              const unitCommands: UnitCommandItem[] = []
              if (isOwnUnit) {
                let hasGoldPrimary = false

                // 1. Ação principal do contexto (Fundar Cidade, Habilidade ou Rota Comercial)
                if (uDef?.canFoundCity) {
                  const canFound = canFoundCityAt(state, selectedUnit.coord)
                  unitCommands.push({
                    id: 'found_city',
                    label: 'Fundar',
                    hint: canFound.ok
                      ? 'Fundar Cidade|Consome o Colono para criar uma nova cidade neste hexágono (mínimo 3 hexes de outra cidade, em terra firme).'
                      : `Fundar Cidade (indisponível)|${canFound.reason ?? 'Local inválido para fundar cidade.'}`,
                    variant: 'primary',
                    icon: <Glyph name="found" size={22} />,
                    disabled: !canFound.ok,
                    disabledReason: canFound.reason ?? 'Local inválido para fundar cidade.',
                    // proposedShortcut: 'B' (aguarda confirmação futura)
                    onClick: () => dispatchCommand({ type: 'FOUND_CITY', playerId: humanPlayer.id, unitId: selectedUnit.id }),
                  })
                }

                if (selectedUnit.isHero && heroDef) {
                  const cd = selectedUnit.abilityCooldownRemaining ?? 0
                  const abilDisabled = selectedUnit.level < 3 || cd > 0
                  const abilReason = selectedUnit.level < 3
                    ? 'Requer Herói no Nível 3 para ativar a habilidade.'
                    : cd > 0
                      ? `Em recarga: aguarde ${cd} ${cd === 1 ? 'turno' : 'turnos'}.`
                      : undefined
                  unitCommands.push({
                    id: 'hero_ability',
                    label: 'Habilidade',
                    hint: abilDisabled && abilReason
                      ? `${heroDef.abilityName} (indisponível)|${abilReason} ${heroDef.abilityDescription}`
                      : `Habilidade Heroica: ${heroDef.abilityName}|${heroDef.abilityDescription}`,
                    variant: !abilDisabled && !hasGoldPrimary ? 'gold' : 'default',
                    icon: <Glyph name="ability" size={22} />,
                    disabled: abilDisabled,
                    disabledReason: abilReason,
                    onClick: () => dispatchCommand({ type: 'USE_HERO_ABILITY', playerId: humanPlayer.id, heroUnitId: selectedUnit.id }),
                  })
                  if (!abilDisabled) hasGoldPrimary = true
                }

                if (uDef?.tradeType && humanCities.length > 0) {
                  const tradeDests = Object.values(state.cities)
                    .filter(c => c.id !== humanCities[0]!.id && (humanPlayer.fog[coordKey(c.coord)] ?? 0) >= 1)
                    .slice(0, 3)
                  if (tradeDests.length > 0) {
                    tradeDests.forEach((dest, i) => {
                      const useGold = i === 0 && !hasGoldPrimary
                      if (useGold) hasGoldPrimary = true
                      unitCommands.push({
                        id: `trade_${dest.id}`,
                        label: tradeDests.length === 1 ? 'Rota' : dest.name,
                        hint: `Abrir Rota Comercial → ${dest.name}|Estabelece rota de comércio contínua gerando Ouro por turno para sua cidade de origem.`,
                        variant: useGold ? 'gold' : 'default',
                        icon: <Glyph name="trade" size={22} />,
                        onClick: () =>
                          dispatchCommand({
                            type: 'START_TRADE_ROUTE',
                            playerId: humanPlayer.id,
                            unitId: selectedUnit.id,
                            fromCityId: humanCities.sort((a, b) => hexDistance(a.coord, selectedUnit.coord) - hexDistance(b.coord, selectedUnit.coord))[0]!.id,
                            toCityId: dest.id,
                          }),
                      })
                    })
                  } else {
                    unitCommands.push({
                      id: 'trade_none',
                      label: 'Rota',
                      hint: 'Rota Comercial (indisponível)|Descubra outra cidade no mapa para estabelecer uma rota comercial.',
                      variant: 'default',
                      icon: <Glyph name="trade" size={22} />,
                      disabled: true,
                      disabledReason: 'Descubra outra cidade no mapa para estabelecer uma rota comercial.',
                      onClick: () => {},
                    })
                  }
                }

                // 2. Fortificar
                const alreadyFortified = selectedUnit.fortified
                unitCommands.push({
                  id: 'fortify',
                  label: t(data, 'action.fortify'),
                  hint: alreadyFortified
                    ? 'Fortificar (já ativa)|Esta unidade já está fortificada (+20% Defesa e cura automática no fim do turno).'
                    : 'Fortificar Posição|+20% de Defesa em combate e cura HP automaticamente no fim do turno (+20 em cidade própria, +10 em território próprio, +5 fora). Zera o movimento restante neste turno.',
                  variant: 'default',
                  icon: <Glyph name="fortify" size={22} />,
                  disabled: alreadyFortified,
                  disabledReason: alreadyFortified ? 'Unidade já está fortificada nesta posição.' : undefined,
                  // proposedShortcut: 'F' (aguarda confirmação futura)
                  onClick: () => dispatchCommand({ type: 'FORTIFY_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id }),
                })

                // 3. Melhorias e Estrada (Trabalhador / Engenheiro)
                if (selectedUnit.buildCharges > 0) {
                  const invalidTerrain = !currentTile || currentTile.biome === 'agua' || currentTile.relief === 'serra'
                  for (const w of WORKER_IMPROVEMENTS.filter(item => !item.tech || humanPlayer.completedTechs.includes(item.tech))) {
                    unitCommands.push({
                      id: `imp_${w.id}`,
                      label: w.label,
                      hint: invalidTerrain
                        ? `${w.label} (indisponível)|Não é possível construir melhorias em água ou serra.`
                        : w.hint,
                      variant: 'default',
                      icon: <Glyph name={(IMPROVEMENT_GLYPHS.has(w.id) ? w.id : 'improve') as GlyphName} size={22} />,
                      disabled: invalidTerrain,
                      disabledReason: invalidTerrain ? 'Terreno inválido para construir melhoria.' : undefined,
                      // proposedShortcut: 'I' (aguarda confirmação futura)
                      onClick: () => dispatchCommand({ type: 'BUILD_IMPROVEMENT', playerId: humanPlayer.id, unitId: selectedUnit.id, improvement: w.id }),
                    })
                  }
                  const roadMaxed = !currentTile || currentTile.biome === 'agua' || currentTile.relief === 'serra' || currentTile.road >= 3
                  const roadReason = !currentTile || currentTile.biome === 'agua' || currentTile.relief === 'serra'
                    ? 'Terreno inválido para construir estrada.'
                    : 'Este hexágono já possui ferrovia no nível máximo.'
                  unitCommands.push({
                    id: 'build_road',
                    label: t(data, 'action.road'),
                    hint: roadMaxed
                      ? `Estrada (indisponível)|${roadReason}`
                      : 'Construir Estrada|Constrói trilha, estrada real ou ferrovia neste hexágono, reduzindo o custo de movimento das tropas e conectando cidades.',
                    variant: 'default',
                    icon: <Glyph name="road" size={22} />,
                    disabled: roadMaxed,
                    disabledReason: roadMaxed ? roadReason : undefined,
                    // proposedShortcut: 'R' (aguarda confirmação futura)
                    onClick: () => dispatchCommand({ type: 'BUILD_ROAD', playerId: humanPlayer.id, unitId: selectedUnit.id }),
                  })
                }

                // 4. Promover
                if (!selectedUnit.isHero) {
                  const availPromos = getAvailablePromotionsForUnit(selectedUnit, data)
                  if (availPromos.length > 0) {
                    availPromos.forEach((pr, idx) => {
                      const useGold = idx === 0 && !hasGoldPrimary
                      if (useGold) hasGoldPrimary = true
                      unitCommands.push({
                        id: `promo_${pr.id}`,
                        label: pr.name.split(' ')[0] ?? 'Promover',
                        hint: `Promoção: ${pr.name}|${pr.description}`,
                        variant: useGold ? 'gold' : 'default',
                        icon: <Glyph name="promote" size={22} />,
                        // proposedShortcut: 'P' (aguarda confirmação futura)
                        onClick: () => dispatchCommand({ type: 'PROMOTE_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id, promotionId: pr.id }),
                      })
                    })
                  } else if ((unitStrength > 0 || rangedStrength > 0) && selectedUnit.level < 4) {
                    const nextPromoLvl = selectedUnit.promotions.length + 2
                    const reason = `Requer Nível ${nextPromoLvl} (${selectedUnit.xp}/${xpNeeded} XP) para liberar promoção.`
                    unitCommands.push({
                      id: 'promo_locked',
                      label: 'Promover',
                      hint: `Promover (indisponível)|${reason}`,
                      variant: 'default',
                      icon: <Glyph name="promote" size={22} />,
                      disabled: true,
                      disabledReason: reason,
                      // proposedShortcut: 'P' (aguarda confirmação futura)
                      onClick: () => {},
                    })
                  }
                }

                // 5. Evoluir / Modernizar unidade
                if (!selectedUnit.isHero && uDef?.upgradesTo) {
                  const nextDef = data.units[uDef.upgradesTo]
                  if (nextDef) {
                    const techOk = !nextDef.requiredTech || humanPlayer.completedTechs.includes(nextDef.requiredTech)
                    const goldCost = Math.max(20, Math.round((nextDef.cost - uDef.cost) * 1.8))
                    const reqTechName = nextDef.requiredTech ? (data.technologies[nextDef.requiredTech]?.name ?? nextDef.requiredTech) : ''
                    const upgDisabled = !techOk || humanPlayer.gold < goldCost
                    const upgReason = !techOk
                      ? `Requer tecnologia ${reqTechName} para evoluir para ${nextDef.name}.`
                      : humanPlayer.gold < goldCost
                        ? `Precisa de ${goldCost} ouro para evoluir para ${nextDef.name} (saldo atual: ${humanPlayer.gold}).`
                        : undefined
                    unitCommands.push({
                      id: 'upgrade',
                      label: 'Evoluir',
                      hint: upgDisabled && upgReason
                        ? `Evoluir para ${nextDef.name} (indisponível)|${upgReason}`
                        : `Modernizar para ${nextDef.name}|Custo: ${goldCost} Ouro. Força ${nextDef.strength}${nextDef.rangedStrength ? ` / Dist. ${nextDef.rangedStrength}` : ''}, Mov ${nextDef.movement}. ${nextDef.description}`,
                      variant: !upgDisabled ? 'primary' : 'default',
                      icon: <Glyph name="upgrade" size={22} />,
                      disabled: upgDisabled,
                      disabledReason: upgReason,
                      onClick: () => dispatchCommand({ type: 'UPGRADE_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id }),
                    })
                  }
                }

                // 6. Desmatar (sempre por último, variante perigo)
                if (selectedUnit.buildCharges > 0) {
                  const hasNativeForest = Boolean(currentTile?.nativeForest)
                  const deforestReason = 'Este hexágono não possui floresta nativa para desmatar.'
                  unitCommands.push({
                    id: 'deforest',
                    label: 'Desmatar',
                    hint: hasNativeForest
                      ? 'Desmatar Floresta (+20 Prod)|Remove a floresta nativa para ganhar +20 Produção imediata na cidade próxima, mas reduz o bônus defensivo e pode atrair a ira dos Encantados.'
                      : `Desmatar (indisponível)|${deforestReason}`,
                    variant: 'danger',
                    icon: <Glyph name="deforest" size={22} />,
                    disabled: !hasNativeForest,
                    disabledReason: !hasNativeForest ? deforestReason : undefined,
                    onClick: () => dispatchCommand({ type: 'DEFOREST', playerId: humanPlayer.id, unitId: selectedUnit.id }),
                  })
                }
              }

              const hasOverflow = unitCommands.length > 8
              const primaryCommands = hasOverflow ? unitCommands.slice(0, 7) : unitCommands
              const overflowCommands = hasOverflow ? unitCommands.slice(7) : []

              const renderCommandButton = (cmd: UnitCommandItem) => {
                const variantClass =
                  cmd.variant === 'gold'
                    ? 'btn-gold'
                    : cmd.variant === 'primary'
                      ? 'btn-primary'
                      : cmd.variant === 'danger'
                        ? 'btn-danger'
                        : ''
                return (
                  <span
                    key={cmd.id}
                    class={`cmd-slot ${cmd.disabled ? 'is-disabled' : ''}`}
                    data-hint={cmd.hint}
                  >
                    <button
                      type="button"
                      class={`btn cmd-btn ${variantClass}`}
                      disabled={cmd.disabled}
                      title={cmd.disabled ? cmd.disabledReason : undefined}
                      aria-keyshortcuts={cmd.shortcut}
                      onClick={cmd.onClick}
                    >
                      {cmd.icon}
                      <span class="cmd-btn-label">{cmd.label}</span>
                      {cmd.shortcut && <kbd class="cmd-btn-key">{cmd.shortcut}</kbd>}
                    </button>
                  </span>
                )
              }

              const targetHpPct = combatPreview && combatPreview.targetMaxHp > 0
                ? Math.max(0, Math.min(100, (combatPreview.targetHp / combatPreview.targetMaxHp) * 100))
                : 0
              const defDmg = combatPreview?.preview.expectedDefenderDamage ?? 0
              const defGhostWidth = combatPreview && combatPreview.targetMaxHp > 0 && defDmg > 0
                ? (Math.min(combatPreview.targetHp, defDmg) / combatPreview.targetMaxHp) * 100
                : 0
              const defGhostLeft = combatPreview && combatPreview.targetMaxHp > 0 && defDmg > 0
                ? (Math.max(0, combatPreview.targetHp - defDmg) / combatPreview.targetMaxHp) * 100
                : 0

              return (
                <div
                  class="context-unit-section"
                  role={hasBothCityAndUnit ? 'tabpanel' : undefined}
                  id={hasBothCityAndUnit ? 'panel-folio-unit' : undefined}
                  aria-labelledby={hasBothCityAndUnit ? 'tab-folio-unit' : undefined}
                >
                  <header class={`unit-head${!isOwnUnit ? ' is-enemy' : ''}`}>
                    <UnitPortrait
                      kind={selectedUnit.isHero ? 'm' : 'u'}
                      id={selectedUnit.isHero ? (selectedUnit.heroId ?? '') : selectedUnit.defId}
                      unitClass={unitClass}
                      className="unit-head-portrait"
                    />
                    <div class="unit-head-copy">
                      <h3 class="unit-head-name">{selectedUnitName}</h3>
                      <div class="unit-head-sub">
                        <span>{UNIT_CLASS_LABELS[unitClass]}</span>
                        <span>Nível {selectedUnit.level}</span>
                        {!isOwnUnit && (
                          <span class="unit-head-foe">{ownerTribe?.name ?? ownerPlayer?.name ?? 'Desconhecido'}</span>
                        )}
                        {isOwnUnit && turnActions.statusKind !== 'ready' && (
                          <span class={`unit-head-state is-${turnActions.statusKind}`}>{turnActions.badgeLabel}</span>
                        )}
                      </div>
                      <div class="unit-hp-row">
                        <div
                          class={`tb-bar ${hpTone}`}
                          role="meter"
                          aria-label={`Vida de ${selectedUnitName}`}
                          aria-valuenow={selectedUnit.hp}
                          aria-valuemin={0}
                          aria-valuemax={selectedUnit.maxHp}
                        >
                          <span class="tb-bar-fill" style={{ width: `${hpPct}%` }} />
                          {attGhostWidth > 0 && (
                            <span
                              class="tb-bar-ghost"
                              style={{ left: `${attGhostLeft}%`, width: `${attGhostWidth}%` }}
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <span class="unit-hp-text num-tabular">{selectedUnit.hp}/{selectedUnit.maxHp}</span>
                      </div>
                    </div>
                  </header>

                  <dl
                    class="unit-stats num-tabular"
                    data-unit-action-status={isOwnUnit ? turnActions.statusKind : undefined}
                  >
                    <div
                      class={`unit-stat${selectedUnit.movement <= 0 ? ' is-empty' : ''}`}
                      data-hint={`Movimento|${selectedUnit.movement} de ${selectedUnit.maxMovement} pontos neste turno.${isOwnUnit ? ` ${turnActions.detailNote} Botão direito do mouse move ou ataca.` : ''}`}
                    >
                      <dt><Glyph name="move" size={16} /><span class="sr-only">Movimento</span></dt>
                      <dd>{selectedUnit.movement}<small>/{selectedUnit.maxMovement}</small></dd>
                    </div>
                    {turnActions.isMilitary && (
                      <div
                        class={`unit-stat${isOwnUnit && turnActions.attacksLeft <= 0 ? ' is-empty' : ''}`}
                        data-hint={`Ataques|${turnActions.attacksLeft} de ${turnActions.attacksTotal} neste turno.`}
                      >
                        <dt><Glyph name="attack" size={16} /><span class="sr-only">Ataques</span></dt>
                        <dd>{turnActions.attacksLeft}<small>/{turnActions.attacksTotal}</small></dd>
                      </div>
                    )}
                    {(unitStrength > 0 || rangedStrength > 0) && (
                      <div class="unit-stat" data-hint={rangedStrength > 0 ? 'Força|Corpo a corpo / à distância.' : 'Força|Força base em combate.'}>
                        <dt><Glyph name="infantaria" size={16} /><span class="sr-only">Força</span></dt>
                        <dd>{strengthLabel}</dd>
                      </div>
                    )}
                    {unitRange > 1 && (
                      <div class="unit-stat" data-hint={`Alcance|Atinge alvos a até ${unitRange} hexágonos.`}>
                        <dt><Glyph name="range" size={16} /><span class="sr-only">Alcance</span></dt>
                        <dd>{unitRange}</dd>
                      </div>
                    )}
                    <div class="unit-stat" data-hint="Defesa|Bônus do terreno, da fortificação e das promoções nesta posição.">
                      <dt><Glyph name="fortify" size={16} /><span class="sr-only">Defesa</span></dt>
                      <dd>{defBonusPct > 0 ? `+${defBonusPct}%` : '0%'}</dd>
                    </div>
                    {turnActions.isMilitary && (
                      <div class="unit-stat" data-hint="Experiência|Combates rendem experiência; ao subir de nível a unidade pode ser promovida.">
                        <dt><Glyph name="xp" size={16} /><span class="sr-only">Experiência</span></dt>
                        <dd>{xpLabel}</dd>
                      </div>
                    )}
                    {selectedUnit.buildCharges > 0 && (
                      <div class="unit-stat" data-hint="Cargas|Cada melhoria no terreno gasta uma carga.">
                        <dt><Glyph name="improve" size={16} /><span class="sr-only">Cargas</span></dt>
                        <dd>{selectedUnit.buildCharges}</dd>
                      </div>
                    )}
                  </dl>

                  {selectedUnit.promotions.length > 0 && (
                    <div class="unit-meta-line">Promoções: {selectedUnit.promotions.join(', ')}</div>
                  )}

                  {isOwnUnit && unitCommands.length > 0 && (
                    <>
                      <div
                        class="action-grid"
                        role="toolbar"
                        aria-label="Comandos da unidade"
                        onKeyDown={handleToolbarKeyDown}
                      >
                        {primaryCommands.map(renderCommandButton)}
                        {hasOverflow && (
                          <span class="cmd-slot" data-hint="Mais comandos|Exibe os demais comandos disponíveis para esta unidade.">
                            <button
                              type="button"
                              class={`btn cmd-btn ${showMoreCommands ? 'btn-gold' : ''}`}
                              aria-expanded={showMoreCommands}
                              aria-controls="unit-cmd-more-menu"
                              onClick={() => setShowMoreCommands(v => !v)}
                            >
                              <Glyph name="more" size={22} />
                              <span class="cmd-btn-label">Mais</span>
                            </button>
                          </span>
                        )}
                      </div>
                      {hasOverflow && showMoreCommands && (
                        <div
                          id="unit-cmd-more-menu"
                          class="cmd-more-menu"
                          role="toolbar"
                          aria-label="Mais comandos da unidade"
                          onKeyDown={handleToolbarKeyDown}
                        >
                          {overflowCommands.map(renderCommandButton)}
                        </div>
                      )}
                    </>
                  )}

                  {combatPreview && (
                    <div class="combat-preview-box">
                      <div class="combat-preview-title"><Glyph name="attack" size={16} /> {combatPreview.targetName}</div>
                      {combatPreview.isGarrisonGuard && (
                        <div class="garrison-shield-pill">
                          A guarnição protege a cidade: derrote a unidade antes de atingir as muralhas.
                        </div>
                      )}
                      <div class="combat-preview-hp">
                        <div
                          class={`tb-bar ${getHpTone(combatPreview.targetHp, combatPreview.targetMaxHp)}`}
                          role="meter"
                          aria-label={`Vida prevista de ${combatPreview.targetName}`}
                          aria-valuenow={combatPreview.targetHp}
                          aria-valuemin={0}
                          aria-valuemax={combatPreview.targetMaxHp}
                        >
                          <span class="tb-bar-fill" style={{ width: `${targetHpPct}%` }} />
                          {defGhostWidth > 0 && (
                            <span
                              class="tb-bar-ghost"
                              style={{ left: `${defGhostLeft}%`, width: `${defGhostWidth}%` }}
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <span class="combat-preview-hp-label">{combatPreview.targetHp}/{combatPreview.targetMaxHp}</span>
                      </div>
                      {combatPreview.preview.canAttack ? (
                        <>
                          <dl class="combat-preview-odds num-tabular">
                            <div><dt>Força</dt><dd>{combatPreview.preview.attackerStrength} × {combatPreview.preview.defenderStrength}</dd></div>
                            <div><dt>Causa</dt><dd class="is-good">{combatPreview.preview.expectedDefenderDamage}</dd></div>
                            <div><dt>Sofre</dt><dd class="is-bad">{combatPreview.preview.expectedAttackerDamage}</dd></div>
                          </dl>
                        </>
                      ) : (
                        <div class="combat-preview-reason">{combatPreview.preview.reason ?? 'Alvo fora do alcance.'}</div>
                      )}
                    </div>
                  )}
                </div>
              )
            })()}

            {selectedFreePeople && (
              <div class={`context-subsection${selectedUnit ? ' has-top-gap' : ''}`}>
                <div class="context-header">
                  <span class="context-title">{selectedFreePeople.name} </span>
                  <span class="context-kicker">Povo livre · {selectedFreePeople.type}</span>
                </div>
                <div class="unit-hp-row">
                  <div
                    class={`tb-bar ${getHpTone(selectedFreePeople.hp, selectedFreePeople.maxHp)}`}
                    role="meter"
                    aria-label={`Vida de ${selectedFreePeople.name}`}
                    aria-valuenow={selectedFreePeople.hp}
                    aria-valuemin={0}
                    aria-valuemax={selectedFreePeople.maxHp}
                  >
                    <span class="tb-bar-fill" style={{ width: `${Math.max(0, Math.min(100, (selectedFreePeople.hp / Math.max(1, selectedFreePeople.maxHp)) * 100))}%` }} />
                  </div>
                  <span class="unit-hp-text">{selectedFreePeople.hp}/{selectedFreePeople.maxHp}</span>
                </div>
                <div class="stat-row">
                  <span>Relação: {selectedFreePeople.relations[humanPlayer.id] ?? 0}</span>
                  <span>Aliado: {selectedFreePeople.allyId === humanPlayer.id ? 'Você' : selectedFreePeople.allyId ? 'Outro Estado' : 'Nenhum'}</span>
                </div>
                <div class="action-grid" role="toolbar" aria-label="Comandos de Povo Livre" onKeyDown={handleToolbarKeyDown}>
                  <span class="cmd-slot" data-hint="Comerciar (15 Ouro)|Melhora a relação diplomática com este Povo Livre e rende recursos/ouro mútuos.">
                    <button
                      type="button"
                      class="btn cmd-btn"
                      onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'comerciar' })}
                    >
                      <Glyph name="trade" size={22} />
                      <span class="cmd-btn-label">Comerciar</span>
                    </button>
                  </span>
                  <span
                    class={`cmd-slot ${selectedFreePeople.allyId === humanPlayer.id ? 'is-disabled' : ''}`}
                    data-hint={
                      selectedFreePeople.allyId === humanPlayer.id
                        ? 'Aliar (já aliado)|Este Povo Livre já é seu aliado.'
                        : 'Aliar (35 Ouro)|Torna este Povo Livre seu aliado, concedendo bônus econômicos, tropas de apoio e proteção territorial.'
                    }
                  >
                    <button
                      type="button"
                      class="btn cmd-btn btn-positive"
                      disabled={selectedFreePeople.allyId === humanPlayer.id}
                      title={selectedFreePeople.allyId === humanPlayer.id ? 'Este Povo Livre já é seu aliado.' : undefined}
                      onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'aliar' })}
                    >
                      <Glyph name="diplomacy" size={22} />
                      <span class="cmd-btn-label">Aliar</span>
                    </button>
                  </span>
                  <span class="cmd-slot" data-hint="Atacar Povo Livre|Inicia combate direto contra este assentamento para subjugá-lo e saquear recursos.">
                    <button
                      type="button"
                      class="btn cmd-btn btn-danger"
                      onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'atacar' })}
                    >
                      <Glyph name="attack" size={22} />
                      <span class="cmd-btn-label">Atacar</span>
                    </button>
                  </span>
                </div>
              </div>
            )}

            {(() => {
              const selEnc = selectedEnchanted
              if (!selEnc) return null
              const encDef = data.enchanted[selEnc.defId]
              if (!encDef) return null
              return (
                <div class={`context-subsection${showUnitSection ? ' is-divided' : ''}`}>
                  <div class="context-header">
                    <UnitPortrait kind="e" id={selEnc.defId} unitClass="heroi" className="unit-head-portrait" />
                    <span class="context-title">{encDef.name}</span>
                  </div>
                  <div class="unit-hp-row">
                    <div
                      class={`tb-bar ${getHpTone(selEnc.hp, selEnc.maxHp)}`}
                      role="meter"
                      aria-label={`Vida de ${encDef.name}`}
                      aria-valuenow={selEnc.hp}
                      aria-valuemin={0}
                      aria-valuemax={selEnc.maxHp}
                    >
                      <span class="tb-bar-fill" style={{ width: `${Math.max(0, Math.min(100, (selEnc.hp / Math.max(1, selEnc.maxHp)) * 100))}%` }} />
                    </div>
                    <span class="unit-hp-text">{selEnc.hp}/{selEnc.maxHp}</span>
                  </div>
                  <div class="enchanted-mechanic">{encDef.mechanicDescription}</div>
                  <div class="enchanted-folklore">{encDef.folkloreNote}</div>
                  <div class="action-grid" role="toolbar" aria-label="Comandos de Encantado" onKeyDown={handleToolbarKeyDown}>
                    {!encDef.isBoss && selEnc.defId !== 'saci' && (
                      <span class="cmd-slot" data-hint={`Firmar Pacto com ${encDef.name}|Busca aliança mística com este Encantado para ganhar suas bênçãos sem violência.`}>
                        <button
                          type="button"
                          class="btn cmd-btn btn-positive"
                          onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'pacto', unitId: selectedUnit?.id })}
                        >
                          <Glyph name="diplomacy" size={22} />
                          <span class="cmd-btn-label">Pacto</span>
                        </button>
                      </span>
                    )}
                    {selEnc.defId === 'caipora' && (
                      <span class="cmd-slot" data-hint="Pagar Tributo ao Caipora|Oferece fumo de rolo e respeito à mata, dobrando os rendimentos de caça no território.">
                        <button
                          type="button"
                          class="btn cmd-btn btn-gold"
                          onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'tributo', unitId: selectedUnit?.id })}
                        >
                          <Glyph name="ability" size={22} />
                          <span class="cmd-btn-label">Tributo</span>
                        </button>
                      </span>
                    )}
                    {selEnc.defId === 'saci' && (
                      <span class="cmd-slot" data-hint="Capturar Saci na Peneira|Tenta prender o Saci para recuperar bens surrupiados e ganhar um bônus surpresa.">
                        <button
                          type="button"
                          class="btn cmd-btn btn-gold"
                          onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'capturar', unitId: selectedUnit?.id })}
                        >
                          <Glyph name="ability" size={22} />
                          <span class="cmd-btn-label">Capturar</span>
                        </button>
                      </span>
                    )}
                    <span class="cmd-slot" data-hint={`Enfrentar ${encDef.name}|Desafia o Encantado em combate direto — arriscado, mas rende recompensas raras se vencer.`}>
                      <button
                        type="button"
                        class="btn cmd-btn btn-danger"
                        onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'atacar', unitId: selectedUnit?.id })}
                      >
                        <Glyph name="attack" size={22} />
                        <span class="cmd-btn-label">Enfrentar</span>
                      </button>
                    </span>
                  </div>
                </div>
              )
            })()}

            {showCitySection && selectedCity && (
              <div
                role={hasBothCityAndUnit ? 'tabpanel' : undefined}
                id={hasBothCityAndUnit ? 'panel-folio-city' : undefined}
                aria-labelledby={hasBothCityAndUnit ? 'tab-folio-city' : undefined}
              >
                <CityLedgerPanel
                  city={selectedCity}
                  state={state}
                  player={humanPlayer}
                  tribe={humanTribe}
                  data={data}
                  canBuildNaval={selectedCityCanNaval}
                  bombardTarget={cityBombardTarget}
                  formatYieldsSummary={formatYieldsSummary}
                  onCommand={dispatchCommand}
                />
              </div>
            )}

            {selectedTile && !selectedUnit && !selectedCity && !selectedFreePeople && !selectedEnchanted && (() => {
              const biomeName = data.biomes[selectedTile.biome]?.name ?? selectedTile.biome
              const reliefLabel = t(data, `relief.${selectedTile.relief}`)
              const showRelief = reliefLabel.trim().toLowerCase() !== biomeName.trim().toLowerCase()
              const seasonalLabel = selectedTile.seasonalState !== 'normal' ? t(data, `seasonalState.${selectedTile.seasonalState}`) : null
              const impLabel = selectedTile.improvement ? t(data, `improvement.${selectedTile.improvement}`) : null
              const defPct = Math.round(((data.biomes[selectedTile.biome]?.defenseBonus ?? 0) + (selectedTile.relief === 'colina' ? 0.25 : 0)) * 100)

              if (isCompactTile) {
                const compactMeta = [showRelief ? reliefLabel : null, seasonalLabel, defPct > 0 ? `Def +${defPct}%` : null].filter(Boolean)
                return (
                  <div class="compact-tile-row">
                    <span class="compact-tile-title">{biomeName}</span>
                    {compactMeta.length > 0 && (
                      <span class="compact-tile-meta">{compactMeta.join(' · ')}</span>
                    )}
                  </div>
                )
              }

              return (
                <div>
                  <div class="context-header">
                    <span class="context-title">{biomeName}</span>
                    <span class="num-tabular">({selectedTile.q}, {selectedTile.r})</span>
                  </div>
                  <div class="stat-row">
                    {showRelief && <span>Relevo: {reliefLabel}</span>}
                    {seasonalLabel && <span>Clima: {seasonalLabel}</span>}
                    {defPct > 0 && <span>Defesa: +{defPct}%</span>}
                    {selectedTile.resource && <span>Recurso: {data.resources[selectedTile.resource]?.name ?? selectedTile.resource}</span>}
                    {impLabel && <span>Melhoria: {impLabel}</span>}
                  </div>
                  {selectedMapGift && (
                    <div class="tile-gift-banner" data-tile-gift={selectedMapGift.kind}>
                      <div class="tile-gift-head">
                        <strong>{MAP_GIFT_INFO[selectedMapGift.kind].name}</strong>
                        <span class="tile-gift-tag">Presente</span>
                      </div>
                      <p>{MAP_GIFT_INFO[selectedMapGift.kind].description}</p>
                    </div>
                  )}
                </div>
              )
            })()}
          </section>
        ) : (
          <span />
        )}

        <div class="hud-bottom-right">
          <div class="minimap-desktop-slot">
            <LensStrip mode={lensMode} onChange={setLensMode} />
            <Minimap
              state={state}
              viewerPlayerId={humanPlayer.id}
              data={data}
              cameraBounds={cameraBounds}
              onFocus={c => scene.focusOnCoord(c)}
            />
          </div>
          <button
            type="button"
            class="btn mobile-map-btn"
            data-action="open-mobile-map"
            aria-label="Abrir minimapa"
            aria-expanded={showMobileMap}
            aria-controls="modal-mobile-map"
            onClick={() => openDrawer(setShowMobileMap)}
          >
            <Glyph name="map" size={22} />
          </button>
          <EndTurnSeal
            turn={state.turn}
            idleUnitsCount={idleUnits.length}
            disabled={!activePlayer?.isHuman || state.phase === 'ended'}
            isMyTurn={Boolean(activePlayer?.isHuman)}
            activePlayerName={
              activePlayer ? (data.tribes[activePlayer.tribeId]?.name ?? activePlayer.name) : undefined
            }
            isProcessing={Boolean(activePlayer && !activePlayer.isHuman && state.phase === 'playing')}
            onEndTurn={() => dispatchCommand({ type: 'END_TURN', playerId: humanPlayer.id })}
            onFocusNextUnit={focusNextIdleUnit}
            pendingLabel={firstBlocker ? (firstBlocker.kind === 'pesquisa' ? 'pesquisa' : 'produção') : undefined}
            pendingCount={endTurnBlockers.length}
            onResolvePending={firstBlocker ? () => resolveEndTurnBlocker(firstBlocker) : undefined}
          />
        </div>
      </div>

      {/* Overlay do Minimapa no Celular */}
      {showMobileMap && (
        <DialogModal
          id="modal-mobile-map"
          labelledBy="modal-mobile-map-title"
          cardStyle={{ width: 'min(420px, 94vw)' }}
          onClose={() => setShowMobileMap(false)}
        >
          <div class="modal-head">
            <h2 id="modal-mobile-map-title">Mapa</h2>
            <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowMobileMap(false)}><Glyph name="close" size={18} /></button>
          </div>
          <LensStrip mode={lensMode} onChange={setLensMode} />
          <Minimap
            state={state}
            viewerPlayerId={humanPlayer.id}
            data={data}
            cameraBounds={cameraBounds}
            isMobileOverlay
            onFocus={c => {
              scene.focusOnCoord(c)
              setShowMobileMap(false)
            }}
          />
        </DialogModal>
      )}

      {/* Modal de Tecnologias */}
      {showTechModal && (
        <TechTreeModal
          state={state}
          player={humanPlayer}
          data={data}
          availableTechs={availableTechs}
          sciencePerTurn={totalYields.science}
          onSelectTech={techId => {
            dispatchCommand({ type: 'SELECT_TECH', playerId: humanPlayer.id, techId })
          }}
          onClose={() => setShowTechModal(false)}
        />
      )}

      {/* Modal de Diplomacia */}
      {showDiplomacyModal && (
        <DialogModal
          id="modal-diplomacy"
          labelledBy="modal-diplomacy-title"
          onClose={() => setShowDiplomacyModal(false)}
        >
            <div class="modal-head">
              <h2 id="modal-diplomacy-title">Diplomacia</h2>
              <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowDiplomacyModal(false)}><Glyph name="close" size={18} /></button>
            </div>
            {incomingProposals.length > 0 && (
              <div class="diplomacy-incoming" role="region" aria-label="Propostas recebidas">
                <h3 class="diplomacy-incoming-title">Propostas recebidas</h3>
                {incomingProposals.map(pr => {
                  const from = state.players.find(p => p.id === pr.fromId)
                  const what =
                    pr.action === 'paz' ? 'paz' : pr.action === 'comercio' ? 'um acordo comercial' : pr.action === 'alianca' ? 'uma aliança' : 'fronteiras abertas'
                  return (
                    <div key={pr.id} class="diplomacy-incoming-row">
                      <span>
                        <strong>{from?.name ?? 'Um Estado'}</strong> propõe {what}
                        <span class="modal-sub-muted"> · vale até o turno {pr.expiresTurn}</span>
                      </span>
                      <span class="modal-actions-inline">
                        <button
                          class="btn btn-positive btn-compact"
                          onClick={() => dispatchCommand({ type: 'RESPOND_PROPOSAL', playerId: humanPlayer.id, proposalId: pr.id, accept: true })}
                        >
                          Aceitar
                        </button>
                        <button
                          class="btn btn-compact"
                          onClick={() => dispatchCommand({ type: 'RESPOND_PROPOSAL', playerId: humanPlayer.id, proposalId: pr.id, accept: false })}
                        >
                          Recusar
                        </button>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
            <div class="modal-body diplo-list">
              {state.players
                .filter(p => p.id !== humanPlayer.id)
                .map(other => {
                  const rel = humanPlayer.diplomacy[other.id]?.status ?? 'paz'
                  const relInfo = getRelationBreakdown(state, humanPlayer.id, other.id, data)
                  const relTone = relInfo.total >= 20 ? 'is-good' : relInfo.total <= -20 ? 'is-bad' : 'is-neutral'
                  const fmtSigned = (n: number) => (n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`)
                  const proposalHint = (action: 'paz' | 'fronteiras' | 'comercio' | 'alianca', title: string) => {
                    if (other.isHuman) return { ok: true, hint: `${title}|${other.name} é um jogador humano e responde no próprio turno.` }
                    const ev = evaluateProposal(state, humanPlayer.id, other.id, action, data)
                    const lines = ev.reasons.map(r => `${r.label} ${fmtSigned(r.value)}`).join(' · ')
                    return {
                      ok: ev.accepted,
                      hint: `${title}: ${ev.accepted ? 'aceitaria' : 'recusaria'}|${other.name} ${ev.accepted ? 'aceita' : 'recusa'} hoje (nota ${fmtSigned(ev.score)}; precisa de 0 ou mais). ${lines}`,
                    }
                  }
                  const hPaz = proposalHint('paz', 'Paz')
                  const hFront = proposalHint('fronteiras', 'Fronteiras abertas')
                  const hCom = proposalHint('comercio', 'Acordo comercial (+2 de ouro por turno)')
                  const hAli = proposalHint('alianca', 'Aliança')
                  const badgeClass =
                    rel === 'guerra' ? 'badge-war' : rel === 'alianca' || rel === 'paz' || rel === 'acordo_comercial' ? 'badge-peace' : 'badge-neutral'
                  return (
                    <article key={other.id} class={`diplo-row${other.alive ? '' : ' is-out'}`}>
                      <StateFlag uf={data.tribes[other.tribeId]?.code ?? 'SP'} width={42} height={29} />
                      <div class="diplo-copy">
                        <div class="diplo-name">
                          <strong>{other.name}</strong>
                          <span class="num-tabular">
                            {!other.alive ? 'Eliminado' : `Prestígio ${other.score} · Era ${other.era}`}
                          </span>
                        </div>
                        <div class="diplo-status">
                          <span class={`badge-status ${badgeClass}`}>{DIPLO_LABEL[rel] ?? rel}</span>
                          {(humanPlayer.diplomacy[other.id]?.peaceCooldown ?? 0) > 0 && (
                            <span class="diplo-truce">
                              trégua por {humanPlayer.diplomacy[other.id]!.peaceCooldown}t
                            </span>
                          )}
                          {other.alive && (
                            <span
                              class={`diplo-relation ${relTone}`}
                              data-hint={`Relação com ${other.name}: ${fmtSigned(relInfo.total)}|Vai de -100 a +100 e decide o que este Estado aceita. ${relInfo.reasons.length > 0 ? relInfo.reasons.map(r => `${r.label} ${fmtSigned(r.value)}`).join(' · ') : 'Sem histórico entre vocês ainda.'}`}
                            >
                              Relação <strong class="num-tabular">{fmtSigned(relInfo.total)}</strong>
                            </span>
                          )}
                        </div>
                        {other.alive && relInfo.reasons.length > 0 && (
                          <ul class="diplo-reasons">
                            {relInfo.reasons.map((r, i) => (
                              <li key={i} class={r.value >= 0 ? 'is-good' : 'is-bad'}>
                                <span>{r.label}</span>
                                <strong class="num-tabular">{fmtSigned(r.value)}</strong>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      {other.alive && (
                        <div class="diplo-actions">
                          {rel === 'guerra' && (
                            <button
                              class={`btn btn-positive btn-compact${hPaz.ok ? '' : ' is-unlikely'}`}
                              data-hint={hPaz.hint}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'paz' })}
                            >
                              Propor paz
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'fronteiras_abertas' && rel !== 'alianca' && (
                            <button
                              class={`btn btn-compact${hFront.ok ? '' : ' is-unlikely'}`}
                              data-hint={hFront.hint}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'fronteiras' })}
                            >
                              Fronteiras
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'acordo_comercial' && rel !== 'alianca' && (
                            <button
                              class={`btn btn-compact${hCom.ok ? '' : ' is-unlikely'}`}
                              data-hint={hCom.hint}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'comercio' })}
                            >
                              Comércio
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'alianca' && (
                            <button
                              class={`btn btn-compact${hAli.ok ? '' : ' is-unlikely'}`}
                              data-hint={hAli.hint}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'alianca' })}
                            >
                              Aliança
                            </button>
                          )}
                          {rel !== 'guerra' && (
                            <button
                              class="btn btn-compact is-war"
                              disabled={(humanPlayer.diplomacy[other.id]?.peaceCooldown ?? 0) > 0}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'guerra' })}
                            >
                              Declarar guerra
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  )
                })}
            </div>
        </DialogModal>
      )}

      {/* Modal de Salvar / Carregar */}
      {showSaveModal && (
        <DialogModal
          id="modal-saves"
          labelledBy="modal-saves-title"
          onClose={() => setShowSaveModal(false)}
        >
            <div class="modal-head">
              <h2 id="modal-saves-title">Salvar e carregar</h2>
              <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowSaveModal(false)}><Glyph name="close" size={18} /></button>
            </div>
            <div class="modal-actions-row">
              <button
                class="btn btn-gold"
                data-action="save-slot"
                onClick={async () => {
                  try {
                    const id = `slot_${Date.now()}`
                    await saveGameSlot(id, `${humanTribe.name} · Turno ${state.turn}`, state, false)
                    await refreshSaves()
                    pushSystemToast('Partida salva', `${humanTribe.name} · Turno ${state.turn} salvo no navegador.`, 'success')
                  } catch (err) {
                    pushSystemToast('Falha ao salvar', String(err), 'error')
                  }
                }}
              >
                Salvar partida
              </button>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  setShowSaveModal(false)
                  setScreen('title')
                  void refreshSaves()
                }}
              >
                Menu principal
              </button>
            </div>
            <div class="modal-body prod-list">
              {saves.map(slot => (
                <div key={slot.id} class="prod-item">
                  <div>
                    <strong>{slot.name}</strong>
                    <div class="modal-sub-muted">
                      Turno {slot.turn} · Era {slot.era} · {new Date(slot.savedAt).toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div class="modal-actions-inline">
                    <button class="btn btn-gold" onClick={() => void loadFromSlot(slot.id)}>Carregar</button>
                    <button
                      class="btn btn-quiet"
                      onClick={() =>
                        void deleteSaveSlot(slot.id)
                          .then(refreshSaves)
                          .then(() => pushSystemToast('Salvamento removido', slot.name, 'info'))
                          .catch(err => pushSystemToast('Falha ao excluir', String(err), 'error'))
                      }
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              ))}
              {saves.length === 0 && <div class="modal-sub-muted">Nenhum salvamento gravado ainda.</div>}
            </div>
        </DialogModal>
      )}

      {showCultureModal && (
        <CultureModal
          state={state}
          player={humanPlayer}
          data={data}
          selectedUnitId={selectedUnitId}
          selectedCityId={selectedCity?.id ?? null}
          onDispatch={dispatchCommand}
          onFocusCoord={c => scene.focusOnCoord(c)}
          onClose={() => setShowCultureModal(false)}
        />
      )}

      {showReplayModal && (
        <ReplayModal state={state} data={data} onClose={() => setShowReplayModal(false)} />
      )}

      {showOptionsModal && (
        <OptionsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setShowOptionsModal(false)}
        />
      )}

      {showEncyclopediaModal && (
        <EncyclopediaModal
          data={data}
          onClose={() => setShowEncyclopediaModal(false)}
        />
      )}

      {/* Abertura em Cordel do Capítulo */}
      {openingScenario && (
        <DialogModal
          id="modal-cordel-opening"
          labelledBy="modal-cordel-opening-title"
          cardClassName="is-opening"
          onClose={() => setOpeningScenario(null)}
        >
          <p class="modal-sub-muted">
            {[openingScenario.chapterNumber ? `Capítulo ${openingScenario.chapterNumber}` : '', openingScenario.period].filter(Boolean).join(' · ')}
          </p>
          <h2 id="modal-cordel-opening-title" class="opening-title">{chapterTitle(openingScenario.name)}</h2>
          <div class="cordel">{openingScenario.openingCordel?.map((line, i) => <div key={i}>{line}</div>)}</div>
          {openingScenario.objectives && openingScenario.objectives.length > 0 && (
            <ul class="goal-list">
              {openingScenario.objectives.map(o => (
                <li key={o.id} class={o.primary ? 'is-primary' : ''}>
                  <Glyph name="star" size={16} />
                  <span>{o.description}</span>
                  {!o.primary && <small class="modal-sub-muted">Opcional</small>}
                </li>
              ))}
            </ul>
          )}
          <div class="modal-foot">
            <button
              type="button"
              class="btn btn-quiet"
              onClick={() => {
                if (typeof window !== 'undefined' && 'speechSynthesis' in window && openingScenario.openingCordel) {
                  window.speechSynthesis.cancel()
                  const utt = new SpeechSynthesisUtterance(openingScenario.openingCordel.join(' '))
                  utt.lang = 'pt-BR'
                  window.speechSynthesis.speak(utt)
                }
              }}
            >
              <Glyph name="sound" size={18} /> Ouvir o cordel
            </button>
            <button type="button" class="btn btn-gold btn-cta" onClick={() => setOpeningScenario(null)}>
              Começar
            </button>
          </div>
        </DialogModal>
      )}

      {/* Tela de Vitória / Derrota: Primeira Página da Gazeta da Terra Brasilis + Cordel de 4 Estrofes + Replay */}
      {state.phase === 'ended' && (() => {
        const chronicle = generateEndgameChronicle(state, data)
        const activeScenario = data.scenarios[state.scenarioId]
        const earnedStars = activeScenario?.kind === 'campanha' ? computeEarnedStars(state, activeScenario, data) : 0
        const nextChapter = activeScenario?.chapterNumber
          ? data.scenarioList.find(s => s.kind === 'campanha' && s.chapterNumber === activeScenario.chapterNumber! + 1)
          : undefined
        const whatIfVariant = activeScenario?.whatIfVariantId ? data.scenarios[activeScenario.whatIfVariantId] : undefined
        return (
          <DialogModal
            id="modal-victory"
            labelledBy="modal-victory-title"
            closeOnBackdrop={false}
            closeOnEsc={false}
            backdropProps={{ 'data-screen': 'victory', 'data-active': 'true' } as Record<string, string>}
            cardClassName="is-wide victory"
          >
            <header class="victory-head">
              <p class="modal-sub-muted">{chronicle.paperName} · {chronicle.editionLabel}</p>
              <h2 id="modal-victory-title">{chronicle.headline}</h2>
              <p class="victory-sub">{chronicle.subheadline}</p>
            </header>
            <div class="online-cols">
              <div>
                <p class="victory-lead">{chronicle.leadParagraph}</p>
                {lastGuerraNotice && <p class="modal-note">Guerra dos Estados: {lastGuerraNotice}</p>}
              {state.mode === 'desafio_dia' && (() => {
                const shareUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/?diario=${state.scenarioId.replace('daily_', '')}`
                    : undefined
                const grid = buildDailyShareGrid(state, humanPlayer.id, data, shareUrl)
                return (
                  <div class="victory-daily">
                    <pre class="victory-daily-grid">
                      {grid.rows.map((r, idx) => (idx % 2 === 1 ? ' ' : '') + r.join('')).join('\n')}
                    </pre>
                    <div class="online-actions">
                      <button
                        class="btn"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(grid.text)
                            pushSystemToast('Grade copiada', 'Resultado do Desafio do Dia pronto para colar.', 'success')
                          } catch {
                            pushSystemToast('Copie manualmente', 'Selecione a grade exibida acima.', 'info')
                          }
                        }}
                      >
                        Copiar resultado
                      </button>
                      <a
                        class="btn"
                        target="_blank"
                        rel="noreferrer"
                        href={`https://wa.me/?text=${encodeURIComponent(grid.text)}`}
                      >
                        WhatsApp
                      </a>
                    </div>
                  </div>
                )
              })()}

                {activeScenario?.historicalSheet && (
                  <section class="victory-history">
                    <h3 class="modal-subhead">
                      O que aconteceu de fato
                      {activeScenario.kind === 'campanha' && (
                        <span class="chapter-stars" role="img" aria-label={`${earnedStars} de 3 estrelas`}>
                          {[1, 2, 3].map(n => <span key={n} class={n <= earnedStars ? 'is-on' : ''}><Glyph name="star" size={18} /></span>)}
                        </span>
                      )}
                    </h3>
                    <p>{activeScenario.historicalSheet.whatHappened}</p>
                    <p class="modal-sub-muted">{activeScenario.historicalSheet.date} · {activeScenario.historicalSheet.figures.join(', ')}</p>
                  </section>
                )}
                <table class="online-table num-tabular">
                  <thead>
                    <tr>
                      <th aria-label="Posição" />
                      <th>Estado</th>
                      <th>Prestígio</th>
                      <th>Era</th>
                      <th>Tecnologias</th>
                      <th>Batalhas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...state.players]
                      .sort((a, b) => b.score - a.score)
                      .map((p, idx) => (
                        <tr key={p.id} class={p.id === humanPlayer.id ? 'is-mine' : p.alive ? '' : 'is-out'}>
                          <td>{idx + 1}</td>
                          <td><StateFlag uf={data.tribes[p.tribeId]?.code ?? 'SP'} width={22} height={15} /> {p.name}</td>
                          <td>{p.score}</td>
                          <td>{p.era}</td>
                          <td>{p.completedTechs.length}</td>
                          <td>{p.feats.battlesWon}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <aside>
                <h3 class="modal-subhead">{chronicle.cordelTitle}</h3>
                {chronicle.cordelStanzas.map((stanza, si) => (
                  <div key={si} class="cordel">{stanza.map((line, li) => <div key={li}>{line}</div>)}</div>
                ))}
              </aside>
            </div>
            <div class="modal-foot">
              <div class="online-actions">
                <button type="button" class="btn btn-quiet" onClick={() => setScreen('title')}>Menu principal</button>
                <button type="button" class="btn btn-quiet" data-action="open-replay" onClick={() => setShowReplayModal(true)}>Ver replay</button>
              </div>
              <div class="online-actions">
                {whatIfVariant && state.winnerId === humanPlayer.id && (
                  <button type="button" class="btn" data-hint={`${whatIfVariant.name}|${whatIfVariant.description}`} onClick={() => launchCampaignScenario(whatIfVariant)}>E se?</button>
                )}
                {nextChapter && state.winnerId === humanPlayer.id ? (
                  <button type="button" class="btn btn-gold" onClick={() => launchCampaignScenario(nextChapter)}>Próximo capítulo</button>
                ) : (
                  <button type="button" class="btn btn-gold" onClick={() => startMatch({ seed: `terra-brasilis-${Date.now()}` })}>Nova partida</button>
                )}
              </div>
            </div>
          </DialogModal>
        )
      })()}
      {renderGlobalOverlays()}
    </div>
  )
}
