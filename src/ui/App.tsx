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
  generateEndgameChronicle,
  getAvailablePromotionsForUnit,
  getAvailableTechsForPlayer,
  getCityAt,
  getCityGarrisonMilitaryUnit,
  getTechCostForPlayer,
  getUnitReachableMap,
  hexDistance,
  hexNeighbors,
  loadGameData,
  previewCityAttack,
  previewUnitCombat,
  runAllPendingAiTurns,
  SELECTABLE_MAPS,
  t,
} from '../core'
import type { AxialCoord, Command, DifficultyLevel, GameData, GameState, ImprovementType, UnitState } from '../core'
import type { ScenarioDef } from '../core'
import type { SceneManager } from '../render/SceneManager'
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
import { CampaignModal } from './CampaignModal'
import { BrazilWarMap } from './BrazilWarMap'
import { DialogModal } from './DialogModal'
import { OnlineModal } from './OnlineModal'
import type { OnlineTab } from './OnlineModal'
import { OptionsModal } from './OptionsModal'
import { EncyclopediaModal } from './EncyclopediaModal'
import { HeroPortrait3D } from './HeroPortrait3D'
import { StateFlag } from './StateFlag'
import { CityLedgerPanel } from './CityLedgerPanel'
import { EndTurnSeal } from './EndTurnSeal'
import { TurnChronicle, classifyChronicleKind } from './TurnChronicle'
import type { ChronicleNotice } from './TurnChronicle'
import {
  AnimatedNumber,
  AzulejoCorner,
  CodexIcon,
  CompassRoseSvg,
  CultureArtIcon,
  CultureNavIcon,
  DiplomacyIcon,
  FoodArtIcon,
  GoldArtIcon,
  ProdArtIcon,
  SaveIcon,
  ScienceArtIcon,
  SettingsIcon,
  SoundIcon,
} from './ArtIcons'
import type { ChronicleKind } from './ArtIcons'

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
  { id: 'forte_isolado', label: 'Forte Isolado', hint: 'Forte Isolado|Fortificação de campo (+35% Defesa para qualquer unidade aliada neste hexágono). Consome 1 carga.', tech: 'fortificacao_pedra' },
]

function formatYieldsSummary(y: { food: number; production: number; gold: number; science: number }): string {
  const parts: string[] = []
  if (y.food) parts.push(`+${y.food} Comida`)
  if (y.production) parts.push(`+${y.production} Produção`)
  if (y.gold) parts.push(`+${y.gold} Ouro`)
  if (y.science) parts.push(`+${y.science} Ciência`)
  return parts.join(', ')
}

interface FloatingHintState {
  title?: string
  body: string
  left: number
  top: number
  placement: 'above' | 'below'
}

const ERA_ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI']
const ERA_NAMES = ['', 'Pindorama', 'Colônia', 'Império', 'República', 'Modernismo', 'Contemporânea']

export function App({ scene, onExposeDebug }: AppProps) {
  const data: GameData = useMemo(() => loadGameData(), [])
  const [screen, setScreen] = useState<'title' | 'setup' | 'hud'>('title')
  const [state, setState] = useState<GameState | null>(null)
  const [selectedCoord, setSelectedCoord] = useState<AxialCoord | null>(null)
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null)
  const [folioTab, setFolioTab] = useState<'city' | 'unit'>('city')
  const [hoveredCoord, setHoveredCoord] = useState<AxialCoord | null>(null)
  const [chronicleNotices, setChronicleNotices] = useState<ChronicleNotice[]>([])
  const noticeSeq = useRef(0)
  const [subtitle, setSubtitle] = useState<string | null>(null)

  const [showTechModal, setShowTechModal] = useState(false)
  const [showDiplomacyModal, setShowDiplomacyModal] = useState(false)
  const [showSaveModal, setShowSaveModal] = useState(false)
  const [showCultureModal, setShowCultureModal] = useState(false)
  const [showReplayModal, setShowReplayModal] = useState(false)
  const [showCampaignModal, setShowCampaignModal] = useState(false)
  const [openingScenario, setOpeningScenario] = useState<ScenarioDef | null>(null)
  const [campaignProgress, setCampaignProgress] = useState(() => loadCampaignProgress())
  const [narratorBanner, setNarratorBanner] = useState<string | null>(null)
  const [saves, setSaves] = useState<SaveSlotMeta[]>([])
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings())
  const [showOptionsModal, setShowOptionsModal] = useState(false)
  const [showEncyclopediaModal, setShowEncyclopediaModal] = useState(false)
  const [showModsModal, setShowModsModal] = useState(false)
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
  const resetNotices = (msg: string, turnNum = 1, kind: ChronicleKind = 'city') => {
    noticeSeq.current += 1
    setChronicleNotices([{ id: `nt_${noticeSeq.current}`, turn: turnNum, kind, text: msg }])
  }

  const refreshSaves = async () => {
    try {
      const list = await listSaveSlots()
      setSaves(list)
    } catch {
      setSaves([])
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

    const showFor = (el: HTMLElement) => {
      const raw = el.getAttribute('data-hint')
      if (!raw) return
      currentTarget = el
      const rect = el.getBoundingClientRect()
      const sepIdx = raw.indexOf('|')
      const title = sepIdx >= 0 ? raw.slice(0, sepIdx).trim() : undefined
      const body = sepIdx >= 0 ? raw.slice(sepIdx + 1).trim() : raw.trim()
      const approxW = 300
      const centerX = rect.left + rect.width / 2
      const left = Math.max(10, Math.min(window.innerWidth - approxW - 10, centerX - approxW / 2))
      const placeBelow = rect.top < 140
      const top = placeBelow ? Math.min(window.innerHeight - 80, rect.bottom + 8) : Math.max(12, rect.top - 8)
      setActiveHint({ title, body, left, top, placement: placeBelow ? 'below' : 'above' })
    }

    const onPointerOver = (e: Event) => {
      const target = (e.target as Element | null)?.closest?.('[data-hint]') as HTMLElement | null
      if (target) showFor(target)
    }
    const onPointerOut = (e: MouseEvent) => {
      if (!currentTarget) return
      const related = (e.relatedTarget as Element | null)?.closest?.('[data-hint]') as HTMLElement | null
      if (related !== currentTarget) {
        currentTarget = null
        setActiveHint(null)
      }
    }
    const onFocusIn = (e: FocusEvent) => {
      const target = (e.target as Element | null)?.closest?.('[data-hint]') as HTMLElement | null
      if (target) showFor(target)
    }
    const onClear = () => {
      currentTarget = null
      setActiveHint(null)
    }

    document.addEventListener('pointerover', onPointerOver, true)
    document.addEventListener('pointerout', onPointerOut, true)
    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('focusout', onClear, true)
    document.addEventListener('pointerdown', onClear, true)
    return () => {
      document.removeEventListener('pointerover', onPointerOver, true)
      document.removeEventListener('pointerout', onPointerOut, true)
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('focusout', onClear, true)
      document.removeEventListener('pointerdown', onClear, true)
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
    setShowTechModal(false)
    setShowDiplomacyModal(false)
    setShowSaveModal(false)
    resetNotices(`Partida iniciada: ${scenario.name}`, fresh.turn, 'city')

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
    setShowCampaignModal(false)
    setShowOnlineModal(false)
    setShowTechModal(false)
    setShowDiplomacyModal(false)
    setShowSaveModal(false)
    setShowCultureModal(false)
    setShowReplayModal(false)
    setOpeningScenario(sc.openingCordel && sc.openingCordel.length > 0 ? sc : null)
    resetNotices(`Capítulo iniciado: ${sc.name}`, fresh.turn, 'city')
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
    setShowOnlineModal(false)
    resetNotices(`Desafio do Dia iniciado: ${dailySc.name} (30 turnos)`, fresh.turn, 'city')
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
      setShowSaveModal(false)
      pushToast(`Partida carregada (Turno ${loaded.turn}).`)
      const p = loaded.players.find(pl => pl.isHuman) ?? loaded.players[0]
      const cap = Object.values(loaded.cities).find(c => c.ownerId === p?.id)
      if (cap) scene.focusOnCoord(cap.coord)
      if (p) {
        const tribe = data.tribes[p.tribeId]
        if (tribe) audio.startRegionalMusic(tribe.region)
      }
      return true
    } catch (err) {
      pushToast(`Erro ao carregar: ${String(err)}`)
      return false
    }
  }

  const dispatchCommand = (cmd: Command): { ok: boolean; error?: string } => {
    if (!state) return { ok: false, error: 'Nenhuma partida ativa.' }
    const prevState = state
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
      scene.vfxSystem.spawnMoveOrderRipple(toPos.x, toPos.y, toPos.z, '#46e6c3')
      if (prevUnit) {
        const fromPos = scene.getCoordWorldPos(prevState, prevUnit.coord)
        const isWater = destTile?.biome === 'agua' || Boolean(destTile?.navigableRiver)
        scene.vfxSystem.spawnMoveDust(fromPos, toPos, isWater)
      }
    } else if (cmd.type === 'ATTACK_UNIT' || cmd.type === 'ATTACK_CITY' || cmd.type === 'CITY_BOMBARD') {
      audio.playSfx('attack')
      if (humanPlayer) speakForHuman(humanPlayer.tribeId, next.turn)
      const attacker = cmd.type === 'CITY_BOMBARD' ? null : prevState.units[cmd.attackerId]
      const fromCoord = cmd.type === 'CITY_BOMBARD' ? prevState.cities[cmd.cityId]?.coord : attacker?.coord
      const toCoord =
        cmd.type === 'ATTACK_CITY'
          ? prevState.cities[cmd.cityId]?.coord
          : cmd.type === 'ATTACK_UNIT'
            ? prevState.units[cmd.defenderId]?.coord
            : prevState.units[cmd.targetUnitId]?.coord
      if (fromCoord && toCoord) {
        const fromPos = scene.getCoordWorldPos(prevState, fromCoord)
        const toPos = scene.getCoordWorldPos(prevState, toCoord)
        scene.vfxSystem.spawnAttackOrderRipple(toPos.x, toPos.y, toPos.z)
        const def = attacker ? data.units[attacker.defId] : undefined
        const dist = hexDistance(fromCoord, toCoord)
        const isRanged = cmd.type === 'CITY_BOMBARD' || (def && def.range > 1) || dist > 1
        const kind: 'arrow' | 'cannon' | 'magic' =
          cmd.type === 'CITY_BOMBARD' || def?.unitClass === 'cerco' || def?.unitClass === 'naval'
            ? 'cannon'
            : attacker?.isHero
              ? 'magic'
              : 'arrow'
        const targetDestroyed =
          cmd.type === 'ATTACK_UNIT'
            ? !next.units[cmd.defenderId]
            : cmd.type === 'CITY_BOMBARD'
              ? !next.units[cmd.targetUnitId]
              : next.cities[cmd.cityId]?.ownerId === cmd.playerId
        if (isRanged) {
          scene.vfxSystem.spawnProjectile(fromPos, toPos, kind, () => {
            scene.vfxSystem.spawnImpactBurst(toPos, kind === 'cannon' ? '#ff7b29' : '#ff9f43', Boolean(targetDestroyed))
            scene.triggerScreenShake(targetDestroyed ? 0.3 : 0.16)
          })
        } else {
          scene.vfxSystem.spawnImpactBurst(toPos, '#ff7847', Boolean(targetDestroyed))
          scene.triggerScreenShake(targetDestroyed ? 0.28 : 0.15)
        }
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

    for (const evt of collectedEvents) {
      if (evt.type === 'COMBAT_RESOLVED') {
        const pid = evt.payload?.attackerId as string | undefined
        if (pid) scene.entityRenderer.triggerUnitAnim(pid, 'attack')
        const dmg = evt.payload?.damageToDefender as number | undefined
        if (evt.coord && typeof dmg === 'number' && dmg > 0) {
          const pos = scene.getCoordWorldPos(next, evt.coord)
          scene.vfxSystem.spawnFloatingText(pos, `-${dmg} HP`, '#ff6b6b')
        }
      }
      if (evt.type === 'CITY_CAPTURED' && evt.coord) {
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

    setState(next)
    if (selectedUnitId && !next.units[selectedUnitId]) {
      setSelectedUnitId(null)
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
      onHexHover: setHoveredCoord,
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
          preview: previewUnitCombat(state, selectedUnit, garrison, data),
        }
      }
      return { targetName: enemyCity.name, isGarrisonGuard: false, preview: previewCityAttack(state, selectedUnit, enemyCity, data) }
    }
    const enemy = Object.values(state.units).find(u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k)
    if (enemy && (humanPlayer.fog[k] ?? 0) === 2) {
      const targetName = enemy.isHero ? (data.heroes[enemy.heroId ?? '']?.name ?? 'Herói') : (data.units[enemy.defId]?.name ?? enemy.defId)
      return { targetName, isGarrisonGuard: false, preview: previewUnitCombat(state, selectedUnit, enemy, data) }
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

  const hasAutoSave = saves.some(s => s.id === AUTOSAVE_ID)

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

      if (screen !== 'hud' || !state || !humanPlayer || anyModalOpen()) return

      if (e.code === 'KeyT') {
        e.preventDefault()
        setShowTechModal(true)
      } else if (e.code === 'KeyD') {
        e.preventDefault()
        setShowDiplomacyModal(true)
      } else if (e.code === 'KeyK') {
        e.preventDefault()
        setShowCultureModal(true)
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
          scene.focusOnCoord(next.coord)
        }
      } else if (
        (e.key === 'Enter' || e.key === ' ') &&
        target?.tagName !== 'BUTTON' &&
        target?.tagName !== 'A' &&
        activePlayer?.isHuman &&
        state.phase !== 'ended'
      ) {
        e.preventDefault()
        dispatchCommand({ type: 'END_TURN', playerId: humanPlayer.id })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (screen === 'title') {
    const hintNode = activeHint ? (
      <div
        class="hint-tooltip"
        role="tooltip"
        style={{
          left: `${activeHint.left}px`,
          top: `${activeHint.top}px`,
          transform: activeHint.placement === 'above' ? 'translateY(-100%)' : 'none',
        }}
      >
        {activeHint.title && <div class="hint-tooltip-title">{activeHint.title}</div>}
        <div class="hint-tooltip-body">{activeHint.body}</div>
      </div>
    ) : null
    return (
      <div class="title-overlay" data-screen="title" data-active="true">
        <div class="panel-paper title-card">
          <AzulejoCorner position="tl" size={22} />
          <AzulejoCorner position="tr" size={22} />
          <AzulejoCorner position="bl" size={22} />
          <AzulejoCorner position="br" size={22} />
          <div class="title-split">
            {leaderboard && profile ? (
              <div class="title-showcase">
                <span class="title-showcase-pill">
                  Mapa 3D Oficial · Temporada {leaderboard.seasonNumber}
                </span>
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
                  class="title-guerra-banner"
                  data-action="open-guerra"
                  data-hint="Guerra dos Estados|Abra o placar completo dos 27 Estados nesta temporada, pontuação ponderada e seu ranking estadual."
                  onClick={() => {
                    setOnlineInitialTab('guerra')
                    setShowOnlineModal(true)
                  }}
                >
                  <div class="guerra-title">
                    Guerra dos Estados · 27 Unidades Federativas
                  </div>
                  <div class="guerra-row">
                    <StateFlag uf={leaderboard.champion.uf} width={22} height={15} />
                    <span>
                      Líder: <strong class="guerra-leader-name">1º {leaderboard.champion.stateName}</strong>
                    </span>
                  </div>
                  <div class="guerra-row">
                    <StateFlag uf={data.tribes[profile.heartStateId]?.code ?? 'SP'} width={22} height={15} />
                    <span>
                      Seu estado:{' '}
                      <strong class="guerra-heart-name">
                        #{leaderboard.standings.find(s => s.tribeId === profile.heartStateId)?.rank ?? '-'}{' '}
                        {data.tribes[profile.heartStateId]?.name ?? profile.heartStateId}
                      </strong>
                    </span>
                  </div>
                  <div class="guerra-cta-hint">
                    Clique num estado 3D para comandá-lo ou aqui para o placar →
                  </div>
                </button>
              </div>
            ) : (
              <div class="title-showcase" aria-busy="true" aria-label="Carregando mapa 3D da Guerra dos Estados">
                <span class="title-showcase-pill">Mapa 3D Oficial · Carregando placar</span>
                <div class="title-skeleton-stage">Preparando mapa dos 27 Estados…</div>
                <div class="title-skeleton-banner" aria-hidden="true" />
              </div>
            )}
            <div class="title-command-col">
              <div class="cordel-border">
                <h1 class="logo-text">{t(data, 'app.title')}</h1>
                <div class="logo-sub">{t(data, 'app.subtitle')}</div>
              </div>
              <p class="tagline">{t(data, 'app.tagline')}</p>
              <div class="menu-actions">
                {hasAutoSave && (
                  <button
                    class="btn btn-gold btn-cta"
                    data-action="continue"
                    data-hint="Continuar|Retoma exatamente do último salvamento automático gravado no navegador."
                    onClick={() => void loadFromSlot(AUTOSAVE_ID)}
                  >
                    Continuar Última Partida
                  </button>
                )}
                <button
                  class={hasAutoSave ? 'btn' : 'btn btn-gold btn-cta'}
                  data-action="setup"
                  data-hint="Configurar Nova Partida|Escolha cenário, qualquer um dos 27 Estados (com retrato gerado do líder, traços econômicos e bandeira), tipo de mapa e dificuldade."
                  onClick={() => setScreen('setup')}
                >
                  Configurar Nova Partida
                </button>
                <button
                  class="btn btn-primary"
                  data-action="campaign"
                  data-hint="Campanha|10 capítulos históricos narrados em cordel (1500 a 1960), objetivos de 3 estrelas e cenários 'E Se?' desbloqueáveis."
                  onClick={() => setShowCampaignModal(true)}
                >
                  Campanha ({totalCampaignStars(campaignProgress)}/30 ★)
                </button>
                <button
                  class="btn"
                  data-action="mods"
                  data-hint="Modos de Jogo|Acesse Mapa Histórico do Brasil, Modo Épico, Desafio do Dia e Partida por Link."
                  onClick={() => setShowModsModal(true)}
                >
                  Modos
                </button>
                {saves.length > 0 && (
                  <button
                    class="btn"
                    data-hint="Carregar Salvamento|Gerencie todos os slots salvos localmente no IndexedDB."
                    onClick={() => setShowSaveModal(true)}
                  >
                    Carregar Salvamento ({saves.length})
                  </button>
                )}
                <div class="menu-actions-pair">
                  <button
                    class="btn"
                    data-action="open-encyclopedia"
                    data-hint="Enciclopédia Terra Brasilis (H)|Guia completo de regras, 27 Estados, biomas, frota naval, Encantados e controles do mouse/teclado."
                    onClick={() => setShowEncyclopediaModal(true)}
                  >
                    Enciclopédia (H)
                  </button>
                  <button
                    class="btn"
                    data-action="open-options"
                    data-hint="Configurações e Acessibilidade (O)|Ajuste volume, qualidade 3D (sombras/nuvens), velocidade das animações, dicas e daltonismo."
                    onClick={() => setShowOptionsModal(true)}
                  >
                    Configurações (O)
                  </button>
                </div>
              </div>
              <p class="title-footer">
                Versão 0.1.0 · 27 Estados · 27 Líderes Históricos · 7 Mapas · Guerra dos Estados 3D
              </p>
            </div>
          </div>
        </div>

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
            cardStyle={{ maxWidth: 640 }}
            onClose={() => setShowModsModal(false)}
          >
              <div class="context-header" style={{ marginBottom: 12 }}>
                <div>
                  <h2 id="modal-mods-title" style={{ margin: 0, fontSize: '1.5rem' }}>Modos de Jogo</h2>
                  <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                    Selecione um modo oficial ou especial de Terra Brasilis
                  </div>
                </div>
                <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowModsModal(false)}>
                  ✕
                </button>
              </div>
              <div class="mods-grid">
                <div class="mod-card mod-card-featured">
                  <div class="mod-card-head">
                    <strong>Mapa Histórico do Brasil</strong>
                    <span class="mod-badge">Mod Oficial</span>
                  </div>
                  <p class="mod-card-desc">
                    Mod geográfico em escala fiel do Brasil com os 6 biomas autênticos, rios navegáveis, litoral Atlântico e 27 Estados em 80 turnos.
                  </p>
                  <button
                    class="btn btn-primary"
                    data-action="play"
                    data-hint="Mapa Histórico do Brasil|Inicia imediatamente no mod geográfico do Brasil com os 6 biomas, 7 Estados e 80 turnos."
                    onClick={() => {
                      setShowModsModal(false)
                      startMatch({ scenarioId: 'm4_brasil_historico', aiCount: 6 })
                    }}
                  >
                    Jogar Mapa Histórico
                  </button>
                </div>

                <div class="mod-card">
                  <div class="mod-card-head">
                    <strong>Modo Épico</strong>
                    <span class="mod-badge">150 Turnos</span>
                  </div>
                  <p class="mod-card-desc">
                    Jornada completa pelas 6 Eras, 36 tecnologias, 7 Maravilhas Nacionais, frota naval moderna e Encantados.
                  </p>
                  <button
                    class="btn btn-gold"
                    data-action="play-epic"
                    data-hint="Modo Épico|Campanha longa de 150 turnos atravessando todas as 6 Eras até couraçados, porta-aviões e Brasília."
                    onClick={() => {
                      setShowModsModal(false)
                      startMatch({ scenarioId: 'm3_epico', aiCount: 5 })
                    }}
                  >
                    Jogar Modo Épico
                  </button>
                </div>

                <div class="mod-card">
                  <div class="mod-card-head">
                    <strong>Desafio do Dia</strong>
                    <span class="mod-badge">30 Turnos</span>
                  </div>
                  <p class="mod-card-desc">
                    Mapa competitivo com semente única do dia igual para todos os jogadores e placar diário compartilhável.
                  </p>
                  <button
                    class="btn btn-primary"
                    data-action="daily-challenge"
                    data-hint="Desafio do Dia|Partida rápida de 30 turnos com a mesma semente diária para todos os jogadores."
                    onClick={() => {
                      setShowModsModal(false)
                      startDailyScenario(createDailyScenario(new Date().toISOString().slice(0, 10), data))
                    }}
                  >
                    Iniciar Desafio do Dia
                  </button>
                </div>

                <div class="mod-card">
                  <div class="mod-card-head">
                    <strong>Partida por Link</strong>
                    <span class="mod-badge">Multiplayer</span>
                  </div>
                  <p class="mod-card-desc">
                    Crie ou entre em salas multiplayer ao vivo ou assíncronas (passe a rodada por link ou WhatsApp).
                  </p>
                  <button
                    class="btn"
                    data-action="link-match"
                    data-hint="Partida por Link|Abre o lobby de salas online para criar ou ingressar em partidas por convite."
                    onClick={() => {
                      setShowModsModal(false)
                      setOnlineInitialTab('salas')
                      setShowOnlineModal(true)
                    }}
                  >
                    Abrir Partida por Link
                  </button>
                </div>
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
              <div class="context-header">
                <h2 id="modal-saves-lobby-title" class="context-title">Partidas Salvas (IndexedDB)</h2>
                <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowSaveModal(false)}>✕</button>
              </div>
              <div class="prod-list">
                {saves.map(slot => (
                  <div key={slot.id} class="prod-item">
                    <div>
                      <strong>{slot.name}</strong>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                        Turno {slot.turn} · Era {slot.era} · {new Date(slot.savedAt).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button class="btn btn-primary" onClick={() => void loadFromSlot(slot.id)}>Carregar</button>
                      <button class="btn btn-danger" onClick={() => void deleteSaveSlot(slot.id).then(refreshSaves)}>Excluir</button>
                    </div>
                  </div>
                ))}
              </div>
          </DialogModal>
        )}
        {hintNode}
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
        <div class="panel-paper title-card setup-card">
          <div class="cordel-border">
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', fontWeight: 700, color: 'var(--ouro-claro)' }}>
              Configurar Nova Partida
            </h2>
          </div>
          <div class="form-grid">
            <label class="form-field">
              Cenário
              <select value={setupScenarioId} onChange={e => setSetupScenarioId((e.target as HTMLSelectElement).value)}>
                {data.scenarioList.filter(sc => sc.kind === 'padrao' || sc.kind === 'epico').map(sc => (
                  <option key={sc.id} value={sc.id}>{sc.name}</option>
                ))}
              </select>
            </label>
            <label class="form-field">
              Sua Tribo (Estado)
              <select value={setupTribeId} onChange={e => setSetupTribeId((e.target as HTMLSelectElement).value)}>
                {data.tribeList.map(tr => (
                  <option key={tr.id} value={tr.id}>{tr.name}</option>
                ))}
              </select>
            </label>
            <label class="form-field">
              Oponentes IA ({setupAiCount})
              <select value={setupAiCount} onChange={e => setSetupAiCount(Number((e.target as HTMLSelectElement).value))}>
                {[1, 2, 3, 4, 5, 6, 8, 11, 15, 26].filter(n => n < data.tribeList.length).map(n => (
                  <option key={n} value={n}>{n} {n === 1 ? 'adversário IA' : 'adversários IA'}</option>
                ))}
              </select>
            </label>
            <label class="form-field">
              Dificuldade da IA
              <select value={setupDifficulty} onChange={e => setSetupDifficulty((e.target as HTMLSelectElement).value as DifficultyLevel)}>
                <option value="facil">Fácil (IA -15% rendimentos)</option>
                <option value="normal">Normal (Equilibrada)</option>
                <option value="dificil">Difícil (IA +22% rendimentos)</option>
              </select>
            </label>
          </div>

          {/* Faixa interativa com as 27 bandeiras reais dos Estados Brasileiros */}
          <div class="state-flag-strip" aria-label="Selecionar Estado pela Bandeira">
            {data.tribeList.map(tr => (
              <button
                key={tr.id}
                type="button"
                class={`state-flag-chip ${setupTribeId === tr.id ? 'active' : ''}`}
                data-hint={`${tr.name}|Capital: ${tr.capitalName} · Líder: ${data.heroes[tr.heroId]?.name ?? ''}`}
                onClick={() => setSetupTribeId(tr.id)}
              >
                <StateFlag uf={tr.code} width={22} height={15} />
              </button>
            ))}
          </div>

          {/* Seletor visual de Mapas distintos por geografia e biomas */}
          <div class="map-selector-section">
            <div class="map-selector-header">
              <label class="map-selector-title" htmlFor="select-map-dropdown">
                Selecione Mapa ({SELECTABLE_MAPS.length} tipos distintos)
              </label>
              <select
                id="select-map-dropdown"
                aria-label="Selecione Mapa"
                data-control="map-select"
                value={setupMapType ?? 'continente'}
                onChange={e => setSetupMapType((e.target as HTMLSelectElement).value as ScenarioDef['mapType'])}
                style={{ padding: '4px 8px', fontSize: '0.875rem' }}
              >
                {SELECTABLE_MAPS.map(mp => (
                  <option key={mp.id} value={mp.id}>
                    {mp.name} ({mp.tag})
                  </option>
                ))}
              </select>
            </div>
            <div class="map-selector-grid">
              {SELECTABLE_MAPS.map(mp => (
                <button
                  key={mp.id}
                  type="button"
                  class={`map-preset-btn ${setupMapType === mp.id ? 'active' : ''}`}
                  data-map-type={mp.id}
                  data-hint={`${mp.name}|${mp.description}`}
                  onClick={() => setSetupMapType(mp.id)}
                >
                  <div class="map-preset-top">
                    <span class="map-preset-name">{mp.name}</span>
                    <span class="map-preset-tag">{mp.tag}</span>
                  </div>
                  <span class="map-preset-biomes">{mp.biomesLabel}</span>
                </button>
              ))}
            </div>
            <div class="map-preset-desc-bar">
              <strong>{activeMapPreset.name}:</strong> {activeMapPreset.description}
            </div>
          </div>

          {previewTribe && (
            previewHero ? (
              <HeroPortrait3D
                tribe={previewTribe}
                hero={previewHero}
                biome={previewBiome}
                uniqueUnit={previewUnit}
              />
            ) : (
              <div style={{ textAlign: 'left', fontSize: '0.9rem', padding: '8px 10px', background: 'var(--jacaranda-mid)', borderRadius: 5, border: '1px solid var(--border-slate)', lineHeight: 1.45 }}>
                <div><strong>Bônus de {previewTribe.name}:</strong> {previewTribe.bonus.description}</div>
                {previewUnit && <div><strong>Unidade única:</strong> {previewUnit.name}</div>}
              </div>
            )
          )}
          <div class="setup-actions-row">
            <button
              class="btn btn-gold btn-cta"
              data-action="start-configured"
              data-hint="Iniciar Partida|Gera o mapa 3D escolhido com seu Estado e seu Líder histórico no turno 1."
              onClick={() => startMatch()}
            >
              Iniciar Partida
            </button>
            <button class="btn" data-hint="Voltar|Retorna à tela inicial de Terra Brasilis." onClick={() => setScreen('title')}>Voltar</button>
          </div>
        </div>
        {activeHint && (
          <div
            class="hint-tooltip"
            role="tooltip"
            style={{
              left: `${activeHint.left}px`,
              top: `${activeHint.top}px`,
              transform: activeHint.placement === 'above' ? 'translateY(-100%)' : 'none',
            }}
          >
            {activeHint.title && <div class="hint-tooltip-title">{activeHint.title}</div>}
            <div class="hint-tooltip-body">{activeHint.body}</div>
          </div>
        )}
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

  const idleUnits = Object.values(state.units).filter(u => u.ownerId === humanPlayer.id && u.movement > 0)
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

  const openDrawer = (setter: (v: boolean) => void) => {
    audio.playSfx('page')
    setter(true)
  }

  const currentTechPct = currentTech && currentTechCost > 0
    ? Math.min(100, Math.round((humanPlayer.scienceStored / currentTechCost) * 100))
    : 0
  const totalFoodStored = humanCities.reduce((sum, c) => sum + c.foodStored, 0)
  const totalProdStored = humanCities.reduce((sum, c) => sum + (c.currentProduction?.progress ?? 0), 0)
  const hasTileFeatureOrAction = Boolean(
    selectedTile &&
      (selectedTile.resource ||
        selectedTile.improvement ||
        (selectedTile.district && selectedTile.district !== 'centro') ||
        selectedTile.wonderId),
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

  return (
    <div data-screen="hud" data-active="true">
      <div class="canvas-vignette" aria-hidden="true" />
      {/* Barra Superior — Hierarquia de Estúdio (Recursos · Era/Turno · Menu Silencioso) */}
      <div class="hud-top">
        {/* Esquerda: Brasão + 5 Recursos com números grandes tabulares e sub-faixa de economia */}
        <div class="hud-left-col">
          {activeRoom && (
            <div
              class="panel-paper"
              style={{
                padding: '5px 12px',
                fontSize: '0.875rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                borderColor: 'var(--mata-claro)',
              }}
            >
              <strong>
                Sala {activeRoom.summary.roomId} ({activeRoom.summary.turnMode === 'assincrono' ? 'Assíncrona' : 'Ao Vivo'})
              </strong>
              <span>Vez de: {humanPlayer.name}</span>
              <button
                class="btn"
                style={{ minHeight: 36, padding: '4px 10px', fontSize: '0.875rem' }}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(activeRoom.summary.shareUrl)
                    pushToast('Link da sala copiado!')
                  } catch {
                    pushToast(activeRoom.summary.shareUrl)
                  }
                }}
              >
                Copiar Link
              </button>
              <button
                class="btn"
                style={{ minHeight: 36, padding: '4px 10px', fontSize: '0.875rem' }}
                onClick={async () => {
                  const code = await services.match.exportRoomShareCode(activeRoom.summary.roomId)
                  if (code) {
                    try {
                      await navigator.clipboard.writeText(code)
                      pushToast('Código da rodada copiado! Envie para o próximo jogador no WhatsApp.')
                    } catch {
                      pushToast('Código gerado na aba Partida por Link.')
                    }
                  }
                }}
              >
                Passar Rodada
              </button>
            </div>
          )}

          <div class="hud-resources-bar" role="group" aria-label="Recursos do Estado">
            <div
              class="hud-state-crest"
              data-hint={(() => {
                const h = data.heroes[humanTribe.heroId]
                if (!h) return humanTribe.name
                return `Líder: ${h.name} (${humanTribe.name})|Economia: ${h.economyTrait?.name ?? ''} (${h.economyTrait?.description ?? ''}) · Estratégia: ${h.strategyTrait?.name ?? ''} (${h.strategyTrait?.description ?? ''})`
              })()}
            >
              <StateFlag uf={humanTribe.code} width={28} height={20} />
              <span class="hud-state-name">{humanTribe.name}</span>
            </div>

            <div class="hud-res-group">
              <div
                class={`hud-res-cell hud-res-food${totalFoodStored < 0 || totalYields.food < 0 ? ' is-alert' : ''}`}
                tabIndex={0}
                aria-label={`${t(data, 'hud.food')}: ${totalFoodStored}, ${totalYields.food >= 0 ? 'mais' : 'menos'} ${Math.abs(totalYields.food)} por turno`}
                data-hint={`Comida (${totalFoodStored} estocado · ${totalYields.food >= 0 ? '+' : ''}${totalYields.food} por turno)|Alimenta suas cidades para aumentar a população e trabalhar mais hexágonos no território.`}
              >
                <FoodArtIcon size={26} />
                <span class="hud-res-copy">
                  <span class="hud-res-label">{t(data, 'hud.food')}</span>
                  <span class="hud-res-nums">
                    <AnimatedNumber value={totalFoodStored} className="hud-res-value" />
                    <span class={`hud-res-delta num-tabular${totalYields.food < 0 ? ' is-neg' : ''}`}>{totalYields.food >= 0 ? '+' : ''}{totalYields.food}/t</span>
                  </span>
                </span>
              </div>

              <div
                class={`hud-res-cell hud-res-prod${totalProdStored < 0 || totalYields.production < 0 ? ' is-alert' : ''}`}
                tabIndex={0}
                aria-label={`${t(data, 'hud.production')}: ${totalProdStored}, ${totalYields.production >= 0 ? 'mais' : 'menos'} ${Math.abs(totalYields.production)} por turno`}
                data-hint={`Produção (${totalProdStored} em andamento · ${totalYields.production >= 0 ? '+' : ''}${totalYields.production} por turno)|Velocidade com que suas cidades treinam unidades e erguem edifícios, distritos e maravilhas.`}
              >
                <ProdArtIcon size={26} />
                <span class="hud-res-copy">
                  <span class="hud-res-label">{t(data, 'hud.production')}</span>
                  <span class="hud-res-nums">
                    <AnimatedNumber value={totalProdStored} className="hud-res-value" />
                    <span class={`hud-res-delta num-tabular${totalYields.production < 0 ? ' is-neg' : ''}`}>{totalYields.production >= 0 ? '+' : ''}{totalYields.production}/t</span>
                  </span>
                </span>
              </div>

              <div
                class={`hud-res-cell hud-res-gold${humanPlayer.gold < 0 || totalYields.gold < 0 ? ' is-alert' : ''}`}
                tabIndex={0}
                aria-label={`${t(data, 'hud.gold')}: ${humanPlayer.gold}, ${totalYields.gold >= 0 ? 'mais' : 'menos'} ${Math.abs(totalYields.gold)} por turno`}
                data-hint={`Tesouro de Ouro (${humanPlayer.gold} no caixa · ${totalYields.gold >= 0 ? '+' : ''}${totalYields.gold} por turno)|Compra obras instantaneamente, moderniza tropas, financia acordos e mantém o exército.`}
              >
                <GoldArtIcon size={26} />
                <span class="hud-res-copy">
                  <span class="hud-res-label">{t(data, 'hud.gold')}</span>
                  <span class="hud-res-nums">
                    <AnimatedNumber value={humanPlayer.gold} className="hud-res-value" />
                    <span class={`hud-res-delta num-tabular${totalYields.gold < 0 ? ' is-neg' : ''}`}>{totalYields.gold >= 0 ? '+' : ''}{totalYields.gold}/t</span>
                  </span>
                </span>
              </div>

              <div
                class="hud-res-cell hud-res-science"
                tabIndex={0}
                aria-label={`${t(data, 'hud.science')}: ${humanPlayer.scienceStored}, mais ${totalYields.science} por turno`}
                data-hint={`Ciência (${humanPlayer.scienceStored} acumulada · +${totalYields.science} por turno)|Avança a pesquisa na Árvore de Tecnologias e desbloqueia novas Eras e unidades modernas.`}
              >
                <ScienceArtIcon size={26} />
                <span class="hud-res-copy">
                  <span class="hud-res-label">{t(data, 'hud.science')}</span>
                  <span class="hud-res-nums">
                    <AnimatedNumber value={humanPlayer.scienceStored} className="hud-res-value" />
                    <span class="hud-res-delta num-tabular">+{totalYields.science}/t</span>
                  </span>
                </span>
              </div>

              <div
                class="hud-res-cell hud-res-culture"
                tabIndex={0}
                aria-label={`${t(data, 'hud.score')}: ${humanPlayer.score} pontos`}
                data-hint={`Cultura e Prestígio (${humanPlayer.score} pontos · ${humanPlayer.jeitinhoCharges} cargas de Jeitinho)|Soma maravilhas, território, população, tecnologias e feitos do seu Estado.`}
              >
                <CultureArtIcon size={26} />
                <span class="hud-res-copy">
                  <span class="hud-res-label">{t(data, 'hud.score')}</span>
                  <span class="hud-res-nums">
                    <AnimatedNumber value={humanPlayer.score} className="hud-res-value" />
                    <span class="hud-res-delta num-tabular">pts</span>
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div class="hud-economy-ribbon">
            <span
              class={`hud-economy-chip num-tabular ${supply.overLimit ? 'hud-supply-warn' : 'hud-supply-ok'}`}
              data-hint="Suprimento Militar|Limite de tropas sustentadas sem penalidade. Acima do limite, a produção sofre redução — cresça cidades ou erga Quartéis."
            >
              Suprimento {supply.used}/{supply.limit}
            </span>
            <span
              class="hud-economy-chip"
              data-hint="Ciclo Econômico & Rotas|Recursos em alta rendem ouro dobrado neste ciclo. Controlar maioria dos recursos estratégicos gera Monopólios e Hegemonia Econômica."
            >
              {myTradeRoutes.length > 0 && `Rotas ${myTradeRoutes.length} · `}
              Em alta: {state.economicCycle.activeResources.map(id => data.resources[id]?.name ?? id).join(', ')}
              {state.economicCycle.announced && ` (Próx. ${Math.max(1, state.economicCycle.nextShiftTurn - state.turn)}t)`}
              {monopolies.length > 0 && ` · Monop. ${monopolies.length}`}
              {humanPlayer.hegemonyTurns > 0 && ` · Hegem. ${humanPlayer.hegemonyTurns}/${hegemonyNeeded}`}
            </span>
          </div>
        </div>

        {/* Centro: Placa Estática Era & Turno (destaque não-botão) + Pesquisa */}
        <div class="hud-center-cluster">
          <div
            class="hud-chronicle-plaque"
            role="status"
            aria-live="polite"
            aria-label={`Era ${humanPlayer.era}, ${eraName}, Turno ${state.turn} de ${state.maxTurns}`}
            data-hint={`Era ${eraRoman} — ${eraName}|Turno atual ${state.turn} de ${state.maxTurns}. Avance na árvore tecnológica para inaugurar a próxima Era.`}
          >
            <CompassRoseSvg size={30} />
            <div class="hud-chronicle-text">
              <span class="hud-era-label">Era {eraRoman} · {eraName}</span>
              <span class="hud-turn-readout num-tabular">
                {t(data, 'hud.turn')} {state.turn} <small class="hud-turn-max">/ {state.maxTurns}</small>
              </span>
            </div>
          </div>

          <button
            type="button"
            class={`hud-research-btn${!currentTech ? ' is-idle' : ''}${showTechModal ? ' is-open' : ''}`}
            data-action="open-tech"
            aria-expanded={showTechModal}
            aria-controls="modal-tech"
            aria-label={
              currentTech
                ? `Pesquisa: ${currentTech.name}, ${humanPlayer.scienceStored} de ${currentTechCost}. Atalho T`
                : 'Escolher pesquisa. Atalho T'
            }
            data-hint={
              currentTech
                ? `Pesquisa: ${currentTech.name} (${humanPlayer.scienceStored}/${currentTechCost})|Clique ou pressione T para abrir a Árvore de Tecnologias (+${totalYields.science} Ciência/turno).`
                : 'Escolher pesquisa (T)|Escolha qual tecnologia pesquisar com sua Ciência para liberar unidades, edifícios, distritos e novas Eras.'
            }
            onClick={() => openDrawer(setShowTechModal)}
          >
            <ScienceArtIcon size={22} />
            <span class="hud-research-copy">
              <span class="hud-research-name num-tabular">
                {currentTech ? (
                  <>
                    {currentTech.name}{' '}
                    <span class="hud-research-progress-num">
                      {humanPlayer.scienceStored}/{currentTechCost}
                    </span>
                  </>
                ) : (
                  'Escolher pesquisa'
                )}
              </span>
              <span
                class="hud-research-bar"
                role="progressbar"
                aria-label="Progresso da pesquisa"
                aria-valuenow={currentTech ? humanPlayer.scienceStored : 0}
                aria-valuemin={0}
                aria-valuemax={currentTech ? currentTechCost : 100}
              >
                <span class="hud-research-fill" style={{ width: `${currentTech ? currentTechPct : 0}%` }} />
              </span>
            </span>
          </button>
        </div>

        {/* Direita: Menu Secundário Discreto em Ícones 44×44 + Utilidades no Canto */}
        <nav class="hud-nav-cluster" aria-label="Menu de Estado e Sistema">
          <button
            type="button"
            class={`hud-icon-btn${showDiplomacyModal ? ' is-open' : ''}`}
            aria-label="Diplomacia"
            aria-expanded={showDiplomacyModal}
            aria-controls="modal-diplomacy"
            data-hint="Diplomacia (D)|Declare guerra, proponha paz, abra fronteiras, feche acordos comerciais (+2 Ouro) ou alianças com outros Estados."
            onClick={() => openDrawer(setShowDiplomacyModal)}
          >
            <DiplomacyIcon />
          </button>
          <button
            type="button"
            class={`hud-icon-btn${showCultureModal ? ' is-open' : ''}`}
            aria-label={`Cultura e Jeitinho (${humanPlayer.jeitinhoCharges})`}
            aria-expanded={showCultureModal}
            aria-controls="modal-culture"
            data-hint={`Cultura & Jeitinho Brasileiro (K)|Você possui ${humanPlayer.jeitinhoCharges} cargas de Jeitinho para ações especiais e acompanha Encantados, Festas e vitórias culturais.`}
            onClick={() => openDrawer(setShowCultureModal)}
          >
            <CultureNavIcon />
            {humanPlayer.jeitinhoCharges > 0 && (
              <span class="hud-icon-pip num-tabular">
                {humanPlayer.jeitinhoCharges > 99 ? '99+' : humanPlayer.jeitinhoCharges}
              </span>
            )}
          </button>
          <button
            type="button"
            class={`hud-icon-btn${showEncyclopediaModal ? ' is-open' : ''}`}
            data-action="hud-encyclopedia"
            aria-label="Enciclopédia"
            aria-expanded={showEncyclopediaModal}
            aria-controls="modal-encyclopedia"
            data-hint="Enciclopédia Terra Brasilis (H)|Consulte regras detalhadas, controles do mouse, 27 Estados, biomas, unidades e Encantados."
            onClick={() => openDrawer(setShowEncyclopediaModal)}
          >
            <CodexIcon />
          </button>

          <span class="hud-nav-divider" aria-hidden="true" />

          <button
            type="button"
            class={`hud-icon-btn is-utility${showSaveModal ? ' is-open' : ''}`}
            aria-label="Salvar ou Carregar"
            aria-expanded={showSaveModal}
            aria-controls="modal-saves"
            data-hint="Salvar / Carregar|Salve manualmente sua partida atual em um slot no navegador ou recarregue partidas anteriores."
            onClick={() => { void refreshSaves(); openDrawer(setShowSaveModal) }}
          >
            <SaveIcon />
          </button>
          <button
            type="button"
            class="hud-icon-btn is-utility"
            aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
            aria-pressed={muted}
            data-hint={muted ? 'Ativar Áudio|Reativa a trilha regional e os efeitos sonoros do jogo.' : 'Silenciar Áudio|Coloca trilha sonora e efeitos sonoros em mudo.'}
            onClick={toggleMute}
          >
            <SoundIcon muted={muted} />
          </button>
          <button
            type="button"
            class={`hud-icon-btn is-utility${showOptionsModal ? ' is-open' : ''}`}
            data-action="hud-options"
            aria-label="Configurações"
            aria-expanded={showOptionsModal}
            aria-controls="modal-options"
            data-hint="Configurações e Acessibilidade (O)|Configure qualidade gráfica 3D (nuvens/sombras), áudio, velocidade das animações, dicas e filtros de daltonismo."
            onClick={() => openDrawer(setShowOptionsModal)}
          >
            <SettingsIcon />
          </button>
        </nav>
      </div>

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
        <div class="panel-wood subtitle-bar" role="status">
          {subtitle}
        </div>
      )}

      {/* Painel Contextual Inferior + Minimapa & Selo Encerrar Turno */}
      <div class="hud-bottom">
        {(selectedUnit || selectedCity || selectedFreePeople || selectedEnchanted || selectedTile) ? (
          <div class={`panel-paper context-panel ${isCompactTile ? 'is-compact-tile' : ''}`}>
            {hasBothCityAndUnit && selectedCity && selectedUnit && (
              <div class="folio-switch-bar" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={folioTab === 'city'}
                  class={`folio-tab-btn ${folioTab === 'city' ? 'is-active' : ''}`}
                  onClick={() => { audio.playSfx('page'); setFolioTab('city') }}
                >
                  Cidade: {selectedCity.name}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={folioTab === 'unit'}
                  class={`folio-tab-btn ${folioTab === 'unit' ? 'is-active' : ''}`}
                  onClick={() => { audio.playSfx('click'); setFolioTab('unit') }}
                >
                  Unidade: {selectedUnit.isHero ? (data.heroes[selectedUnit.heroId ?? '']?.name ?? 'Herói') : (data.units[selectedUnit.defId]?.name ?? selectedUnit.defId)}
                </button>
              </div>
            )}

            {showUnitSection && selectedUnit && (
              <div>
                <div class="context-header">
                  <span class="context-title">
                    {selectedUnit.isHero
                      ? `${data.heroes[selectedUnit.heroId ?? '']?.name ?? 'Herói'} (Nv.${selectedUnit.level})`
                      : (data.units[selectedUnit.defId]?.name ?? selectedUnit.defId)}
                  </span>
                  <span class="num-tabular">HP {selectedUnit.hp}/{selectedUnit.maxHp}</span>
                </div>
                <div class="stat-row num-tabular">
                  <span>Mov: {selectedUnit.movement}/{selectedUnit.maxMovement}</span>
                  <span>
                    Força: {selectedUnit.isHero ? (data.heroes[selectedUnit.heroId ?? '']?.strength ?? 22) + (selectedUnit.level - 1) * 3 : (data.units[selectedUnit.defId]?.strength ?? 0)}
                  </span>
                  <span>Nv.{selectedUnit.level} (XP {selectedUnit.xp})</span>
                  {selectedUnit.fortified && <span style={{ color: 'var(--azulejo-claro)', fontWeight: 700 }}>Fortificada (+20% Def · Cura)</span>}
                  {selectedUnit.buildCharges > 0 && <span>Cargas: {selectedUnit.buildCharges}</span>}
                </div>
                {selectedUnit.promotions.length > 0 && (
                  <div style={{ fontSize: '0.875rem', color: 'var(--ouro-claro)', marginBottom: 6 }}>
                    Promoções: {selectedUnit.promotions.join(', ')}
                  </div>
                )}
                {selectedUnit.ownerId === humanPlayer.id && (
                  <div class="controls-hint-bar">
                    <span><strong>Botão Direito:</strong> Mover (verde) / Atacar (vermelho)</span>
                    <span><strong>Arrastar Direito:</strong> Girar câmera</span>
                  </div>
                )}
                {selectedUnit.ownerId === humanPlayer.id && (
                  <div class="action-grid">
                    <button
                      class="btn"
                      data-hint="Fortificar Posição|+20% de Defesa em combate e cura HP automaticamente no fim do turno (+20 em cidade própria, +10 em território próprio, +5 fora). Zera o movimento restante neste turno."
                      onClick={() => dispatchCommand({ type: 'FORTIFY_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                    >
                      {t(data, 'action.fortify')}
                    </button>

                    {!selectedUnit.isHero && getAvailablePromotionsForUnit(selectedUnit, data).map(pr => (
                      <button
                        key={pr.id}
                        class="btn btn-gold"
                        data-hint={`Promoção: ${pr.name}|${pr.description}`}
                        onClick={() => dispatchCommand({ type: 'PROMOTE_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id, promotionId: pr.id })}
                      >
                        ★ {pr.name}
                      </button>
                    ))}

                    {!selectedUnit.isHero && (() => {
                      const uDef = data.units[selectedUnit.defId]
                      const nextDef = uDef?.upgradesTo ? data.units[uDef.upgradesTo] : undefined
                      if (!nextDef) return null
                      const techOk = !nextDef.requiredTech || humanPlayer.completedTechs.includes(nextDef.requiredTech)
                      if (!techOk) return null
                      const goldCost = Math.max(20, Math.round((nextDef.cost - (uDef?.cost ?? 0)) * 1.8))
                      const upgHint = `Modernizar para ${nextDef.name}|Custo: ${goldCost} Ouro. Força ${nextDef.strength}${nextDef.rangedStrength ? ` / Dist. ${nextDef.rangedStrength}` : ''}, Mov ${nextDef.movement}. ${nextDef.description}`
                      return (
                        <button
                          class="btn btn-primary"
                          disabled={humanPlayer.gold < goldCost}
                          data-hint={upgHint}
                          title={humanPlayer.gold < goldCost ? `Ouro insuficiente (${humanPlayer.gold}/${goldCost}).` : undefined}
                          onClick={() => dispatchCommand({ type: 'UPGRADE_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                        >
                          Modernizar → {nextDef.name} ({goldCost}o)
                        </button>
                      )
                    })()}

                    {selectedUnit.isHero && selectedUnit.heroId && data.heroes[selectedUnit.heroId] && (
                      <button
                        class="btn btn-gold"
                        disabled={selectedUnit.level < 3 || (selectedUnit.abilityCooldownRemaining ?? 0) > 0}
                        data-hint={`Habilidade Heroica: ${data.heroes[selectedUnit.heroId]!.abilityName}|${data.heroes[selectedUnit.heroId]!.abilityDescription}`}
                        title={selectedUnit.level < 3 ? 'Requer Herói no Nível 3.' : (selectedUnit.abilityCooldownRemaining ?? 0) > 0 ? `Em recarga (${selectedUnit.abilityCooldownRemaining} turnos).` : undefined}
                        onClick={() => dispatchCommand({ type: 'USE_HERO_ABILITY', playerId: humanPlayer.id, heroUnitId: selectedUnit.id })}
                      >
                        {data.heroes[selectedUnit.heroId]!.abilityName}
                        {selectedUnit.level < 3 ? ' (Nv.3)' : (selectedUnit.abilityCooldownRemaining ?? 0) > 0 ? ` (${selectedUnit.abilityCooldownRemaining}t)` : ''}
                      </button>
                    )}

                    {data.units[selectedUnit.defId]?.canFoundCity && (() => {
                      const canFound = canFoundCityAt(state, selectedUnit.coord)
                      return (
                        <button
                          class="btn btn-primary"
                          disabled={!canFound.ok}
                          data-hint="Fundar Cidade|Consome o Colono para criar uma nova cidade neste hexágono (precisa estar a pelo menos 3 hexes de outra cidade, em terra firme)."
                          title={!canFound.ok ? (canFound.reason ?? 'Local inválido para fundar cidade.') : undefined}
                          onClick={() => dispatchCommand({ type: 'FOUND_CITY', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                        >
                          {t(data, 'action.foundCity')}
                        </button>
                      )
                    })()}

                    {data.units[selectedUnit.defId]?.tradeType && humanCities.length > 0 && (
                      <>
                        {Object.values(state.cities)
                          .filter(c => c.id !== humanCities[0]!.id && (humanPlayer.fog[coordKey(c.coord)] ?? 0) >= 1)
                          .slice(0, 3)
                          .map(dest => (
                            <button
                              key={dest.id}
                              class="btn btn-gold"
                              data-hint={`Abrir Rota Comercial → ${dest.name}|Estabelece rota de comércio contínua gerando Ouro por turno para sua cidade de origem.`}
                              onClick={() =>
                                dispatchCommand({
                                  type: 'START_TRADE_ROUTE',
                                  playerId: humanPlayer.id,
                                  unitId: selectedUnit.id,
                                  fromCityId: humanCities.sort((a, b) => hexDistance(a.coord, selectedUnit.coord) - hexDistance(b.coord, selectedUnit.coord))[0]!.id,
                                  toCityId: dest.id,
                                })
                              }
                            >
                              Rota → {dest.name}
                            </button>
                          ))}
                      </>
                    )}

                    {selectedUnit.buildCharges > 0 && (
                      <>
                        {WORKER_IMPROVEMENTS.filter(w => !w.tech || humanPlayer.completedTechs.includes(w.tech)).map(w => (
                          <button
                            key={w.id}
                            class="btn"
                            data-hint={w.hint}
                            onClick={() => dispatchCommand({ type: 'BUILD_IMPROVEMENT', playerId: humanPlayer.id, unitId: selectedUnit.id, improvement: w.id })}
                          >
                            {w.label}
                          </button>
                        ))}
                        <button
                          class="btn"
                          data-hint="Construir Estrada|Constrói trilha, estrada real ou ferrovia neste hexágono, reduzindo o custo de movimento das tropas e conectando cidades."
                          onClick={() => dispatchCommand({ type: 'BUILD_ROAD', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                        >
                          {t(data, 'action.road')}
                        </button>
                        {state.tiles[coordKey(selectedUnit.coord)]?.nativeForest && (
                          <button
                            class="btn btn-danger"
                            data-hint="Desmatar Floresta|Remove a floresta nativa para ganhar +20 Produção imediata na cidade próxima, mas reduz o bônus defensivo e pode atrair a ira dos Encantados."
                            onClick={() => dispatchCommand({ type: 'DEFOREST', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                          >
                            Desmatar (+20P)
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
                {combatPreview && (
                  <div class="combat-preview-box">
                    <strong>{t(data, 'panel.combatPreview')} vs {combatPreview.targetName}</strong>
                    {combatPreview.isGarrisonGuard && (
                      <div class="garrison-shield-pill">
                        GUARNIÇÃO PROTEGENDO A CIDADE — derrote a unidade antes de reduzir o HP da cidade
                      </div>
                    )}
                    <div>Força: {combatPreview.preview.attackerStrength} vs {combatPreview.preview.defenderStrength}</div>
                    <div>Dano esperado: {combatPreview.preview.expectedDefenderDamage} · Contra-ataque: {combatPreview.preview.expectedAttackerDamage}</div>
                  </div>
                )}
              </div>
            )}

            {selectedFreePeople && (
              <div style={{ marginTop: selectedUnit ? 10 : 0 }}>
                <div class="context-header">
                  <span class="context-title">{selectedFreePeople.name} ({selectedFreePeople.type})</span>
                  <span>HP {selectedFreePeople.hp}/{selectedFreePeople.maxHp}</span>
                </div>
                <div class="stat-row">
                  <span>Relação: {selectedFreePeople.relations[humanPlayer.id] ?? 0}</span>
                  <span>Aliado: {selectedFreePeople.allyId === humanPlayer.id ? 'Você' : selectedFreePeople.allyId ? 'Outro Estado' : 'Nenhum'}</span>
                </div>
                <div class="action-grid">
                  <button
                    class="btn"
                    data-hint="Comerciar (15 Ouro)|Melhora a relação diplomática com este Povo Livre e rende recursos/ouro mútuos."
                    onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'comerciar' })}
                  >
                    Comerciar (15 ouro)
                  </button>
                  <button
                    class="btn btn-primary"
                    disabled={selectedFreePeople.allyId === humanPlayer.id}
                    data-hint="Aliar (35 Ouro)|Torna este Povo Livre seu aliado, concedendo bônus econômicos, tropas de apoio e proteção territorial."
                    onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'aliar' })}
                  >
                    Aliar (35 ouro)
                  </button>
                  <button
                    class="btn btn-danger"
                    data-hint="Atacar Povo Livre|Inicia combate direto contra este assentamento para subjugá-lo e saquear recursos."
                    onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'atacar' })}
                  >
                    Atacar
                  </button>
                </div>
              </div>
            )}

            {(() => {
              const selEnc = selectedEnchanted
              if (!selEnc) return null
              const encDef = data.enchanted[selEnc.defId]
              if (!encDef) return null
              return (
                <div style={{ marginTop: showUnitSection ? 12 : 0, paddingTop: showUnitSection ? 10 : 0, borderTop: showUnitSection ? '1px solid rgba(201,149,50,0.34)' : 'none' }}>
                  <div class="context-header">
                    <span class="context-title">Encantado: {encDef.name}</span>
                    <span>HP {selEnc.hp}/{selEnc.maxHp}</span>
                  </div>
                  <div style={{ fontSize: '0.9rem', marginBottom: 4 }}>{encDef.mechanicDescription}</div>
                  <div style={{ fontSize: '0.875rem', fontStyle: 'italic', color: 'var(--ink-muted)', marginBottom: 6 }}>{encDef.folkloreNote}</div>
                  <div class="action-grid">
                    {!encDef.isBoss && selEnc.defId !== 'saci' && (
                      <button
                        class="btn btn-primary"
                        data-hint={`Firmar Pacto com ${encDef.name}|Busca aliança mística com este Encantado para ganhar suas bênçãos sem violência.`}
                        onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'pacto', unitId: selectedUnit?.id })}
                      >
                        Firmar Pacto
                      </button>
                    )}
                    {selEnc.defId === 'caipora' && (
                      <button
                        class="btn btn-gold"
                        data-hint="Pagar Tributo ao Caipora|Oferece fumo de rolo e respeito à mata, dobrando os rendimentos de caça no território."
                        onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'tributo', unitId: selectedUnit?.id })}
                      >
                        Pagar Tributo (Caça ×2)
                      </button>
                    )}
                    {selEnc.defId === 'saci' && (
                      <button
                        class="btn btn-gold"
                        data-hint="Capturar Saci na Peneira|Tenta prender o Saci para recuperar bens surrupiados e ganhar um bônus surpresa."
                        onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'capturar', unitId: selectedUnit?.id })}
                      >
                        Capturar na Peneira
                      </button>
                    )}
                    <button
                      class="btn btn-danger"
                      data-hint={`Enfrentar ${encDef.name}|Desafia o Encantado em combate direto — arriscado, mas rende recompensas raras se vencer.`}
                      onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'atacar', unitId: selectedUnit?.id })}
                    >
                      Enfrentar
                    </button>
                  </div>
                </div>
              )
            })()}

            {showCitySection && selectedCity && (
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
                </div>
              )
            })()}
          </div>
        ) : (
          <div class="hud-quick-dock">
            <button
              class="btn"
              data-hint="Focar Capital (C)|Centraliza a câmera 3D na sua capital e abre o menu da cidade."
              onClick={() => {
                const cap = humanCities[0]
                if (cap) {
                  scene.focusOnCoord(cap.coord)
                  setSelectedCoord(cap.coord)
                  setSelectedUnitId(null)
                  setFolioTab('city')
                  audio.playSfx('page')
                }
              }}
            >
              Capital
            </button>
            <button
              class="btn"
              data-hint="Próxima Unidade (N / Tab)|Seleciona e centraliza a câmera na próxima unidade que ainda possui movimento neste turno."
              onClick={focusNextIdleUnit}
            >
              Próx. Unidade (N)
            </button>
            <button
              class="btn"
              data-hint="Menu Principal|Retorna ao menu inicial de Terra Brasilis (sua partida fica salva no autosave)."
              onClick={() => { audio.playSfx('page'); setScreen('title') }}
            >
              Menu
            </button>
          </div>
        )}

        <div class="hud-bottom-right">
          <Minimap
            state={state}
            viewerPlayerId={humanPlayer.id}
            data={data}
            cameraBounds={cameraBounds}
            onFocus={c => scene.focusOnCoord(c)}
          />
          <EndTurnSeal
            turn={state.turn}
            idleUnitsCount={idleUnits.length}
            disabled={!activePlayer?.isHuman || state.phase === 'ended'}
            isMyTurn={Boolean(activePlayer?.isHuman)}
            onEndTurn={() => dispatchCommand({ type: 'END_TURN', playerId: humanPlayer.id })}
            onFocusNextUnit={focusNextIdleUnit}
          />
        </div>
      </div>

      {/* Modal de Tecnologias */}
      {showTechModal && (
        <DialogModal
          id="modal-tech"
          labelledBy="modal-tech-title"
          cardStyle={{ width: 'min(960px, 96vw)' }}
          onClose={() => setShowTechModal(false)}
        >
            <div class="context-header">
              <h2 id="modal-tech-title" class="context-title">Árvore de Tecnologias (Era {humanPlayer.era}/{state.maxEra})</h2>
              <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowTechModal(false)}>✕</button>
            </div>
            <div class="prod-list">
              {data.techList
                .filter(tech => tech.era <= state.maxEra)
                .map(tech => {
                  const done = humanPlayer.completedTechs.includes(tech.id)
                  const active = humanPlayer.currentTechId === tech.id
                  const avail = availableTechs.includes(tech.id)
                  const cost = getTechCostForPlayer(state, humanPlayer, tech.id, data)
                  const boosted = humanPlayer.techImpulses.includes(tech.id)
                  return (
                    <div key={tech.id} class="prod-item">
                      <div>
                        <strong>{tech.name}</strong> (Era {tech.era} · Custo {cost}{boosted ? ' · Impulso -40%' : ''})
                        <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>{tech.effectDescription}</div>
                      </div>
                      {done ? (
                        <span class="badge-status badge-peace">Concluída</span>
                      ) : active ? (
                        <span class="badge-status badge-neutral">Pesquisando</span>
                      ) : (
                        <button
                          class="btn btn-primary"
                          disabled={!avail}
                          onClick={() => {
                            dispatchCommand({ type: 'SELECT_TECH', playerId: humanPlayer.id, techId: tech.id })
                            setShowTechModal(false)
                          }}
                        >
                          Pesquisar
                        </button>
                      )}
                    </div>
                  )
                })}
            </div>
        </DialogModal>
      )}

      {/* Modal de Diplomacia */}
      {showDiplomacyModal && (
        <DialogModal
          id="modal-diplomacy"
          labelledBy="modal-diplomacy-title"
          onClose={() => setShowDiplomacyModal(false)}
        >
            <div class="context-header">
              <h2 id="modal-diplomacy-title" class="context-title">Diplomacia entre Estados</h2>
              <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowDiplomacyModal(false)}>✕</button>
            </div>
            <div class="prod-list">
              {state.players
                .filter(p => p.id !== humanPlayer.id)
                .map(other => {
                  const rel = humanPlayer.diplomacy[other.id]?.status ?? 'paz'
                  const badgeClass =
                    rel === 'guerra' ? 'badge-war' : rel === 'alianca' || rel === 'paz' || rel === 'acordo_comercial' ? 'badge-peace' : 'badge-neutral'
                  return (
                    <div key={other.id} class="prod-item">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <StateFlag uf={data.tribes[other.tribeId]?.code ?? 'SP'} width={24} height={16} />
                          <strong>{other.name}</strong>
                          <span style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                            {!other.alive ? '(Eliminada)' : `Pontos: ${other.score} · Era ${other.era}`}
                          </span>
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <span class={`badge-status ${badgeClass}`}>{rel.toUpperCase()}</span>
                          {(humanPlayer.diplomacy[other.id]?.peaceCooldown ?? 0) > 0 && (
                            <span style={{ marginLeft: 6, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                              Trégua ({humanPlayer.diplomacy[other.id]!.peaceCooldown}t)
                            </span>
                          )}
                        </div>
                      </div>
                      {other.alive && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {rel !== 'guerra' ? (
                            <button
                              class="btn btn-danger"
                              disabled={(humanPlayer.diplomacy[other.id]?.peaceCooldown ?? 0) > 0}
                              style={{ padding: '4px 8px', fontSize: '0.875rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'guerra' })}
                            >
                              Declarar Guerra
                            </button>
                          ) : (
                            <button
                              class="btn btn-primary"
                              style={{ padding: '4px 8px', fontSize: '0.875rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'paz' })}
                            >
                              Propor Paz
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'fronteiras_abertas' && rel !== 'alianca' && (
                            <button
                              class="btn"
                              style={{ padding: '4px 8px', fontSize: '0.875rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'fronteiras' })}
                            >
                              Fronteiras
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'acordo_comercial' && rel !== 'alianca' && (
                            <button
                              class="btn"
                              style={{ padding: '4px 8px', fontSize: '0.875rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'comercio' })}
                            >
                              Comércio (+2o)
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'alianca' && (
                            <button
                              class="btn btn-gold"
                              style={{ padding: '4px 8px', fontSize: '0.875rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'alianca' })}
                            >
                              Aliança
                            </button>
                          )}
                        </div>
                      )}
                    </div>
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
            <div class="context-header">
              <h2 id="modal-saves-title" class="context-title">Salvar e Carregar (IndexedDB)</h2>
              <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={() => setShowSaveModal(false)}>✕</button>
            </div>
            <div style={{ marginBottom: 12, display: 'flex', gap: 8 }}>
              <button
                class="btn btn-primary"
                data-action="save-slot"
                onClick={async () => {
                  const id = `slot_${Date.now()}`
                  await saveGameSlot(id, `${humanTribe.name} · Turno ${state.turn}`, state, false)
                  await refreshSaves()
                  pushToast('Partida salva no navegador.')
                }}
              >
                Salvar Novo Slot
              </button>
              <button class="btn" onClick={() => setScreen('title')}>Voltar ao Menu</button>
            </div>
            <div class="prod-list">
              {saves.map(slot => (
                <div key={slot.id} class="prod-item">
                  <div>
                    <strong>{slot.name}</strong>
                    <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                      Turno {slot.turn} · Era {slot.era} · {new Date(slot.savedAt).toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button class="btn btn-primary" onClick={() => void loadFromSlot(slot.id)}>Carregar</button>
                    <button class="btn btn-danger" onClick={() => void deleteSaveSlot(slot.id).then(refreshSaves)}>Excluir</button>
                  </div>
                </div>
              ))}
              {saves.length === 0 && <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>Nenhum salvamento gravado ainda.</div>}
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
          cardStyle={{ maxWidth: 620, textAlign: 'center' }}
          onClose={() => setOpeningScenario(null)}
        >
            <div class="cordel-border" style={{ padding: 14, marginBottom: 12 }}>
              <div style={{ fontSize: '0.875rem', letterSpacing: '0.1em', color: 'var(--cyan)' }}>{openingScenario.period}</div>
              <h2 id="modal-cordel-opening-title" style={{ fontSize: '1.55rem', margin: '4px 0 10px' }}>{openingScenario.name}</h2>
              <div style={{ fontStyle: 'italic', lineHeight: 1.6, fontSize: '0.95rem', color: '#e6f0ff' }}>
                {openingScenario.openingCordel?.map((line, i) => <div key={i}>{line}</div>)}
              </div>
            </div>
            {openingScenario.objectives && openingScenario.objectives.length > 0 && (
              <div style={{ textAlign: 'left', fontSize: '0.875rem', marginBottom: 12 }}>
                <strong>Objetivos do Capítulo (até 3 ★):</strong>
                {openingScenario.objectives.map(o => (
                  <div key={o.id} style={{ marginTop: 4 }}>
                    {o.primary ? '★ Principal: ' : '☆ Opcional: '}
                    {o.description}
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                class="btn"
                onClick={() => {
                  if (typeof window !== 'undefined' && 'speechSynthesis' in window && openingScenario.openingCordel) {
                    window.speechSynthesis.cancel()
                    const utt = new SpeechSynthesisUtterance(openingScenario.openingCordel.join(' '))
                    utt.lang = 'pt-BR'
                    window.speechSynthesis.speak(utt)
                  }
                }}
              >
                Ouvir Cordel
              </button>
              <button class="btn btn-primary" onClick={() => setOpeningScenario(null)}>
                Iniciar Capítulo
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
            cardStyle={{ maxWidth: 740, textAlign: 'left' }}
          >
              <div style={{ borderTop: '3px solid var(--gold)', borderBottom: '1.5px solid var(--border-strong)', padding: '6px 0', textAlign: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: '0.875rem', letterSpacing: '0.16em', color: 'var(--cyan)' }}>{chronicle.editionLabel}</div>
                <h2 id="modal-victory-title" style={{ fontSize: '1.75rem', fontStyle: 'italic', letterSpacing: '0.08em', margin: '2px 0', color: 'var(--gold-bright)' }}>{chronicle.paperName}</h2>
              </div>

              <h3 style={{ fontSize: '1.22rem', textAlign: 'center', marginBottom: 4, color: '#ffffff' }}>{chronicle.headline}</h3>
              <p style={{ textAlign: 'center', fontSize: '0.875rem', color: 'var(--ink-muted)', marginBottom: 10 }}>{chronicle.subheadline}</p>
              <p style={{ fontSize: '0.875rem', lineHeight: 1.5, marginBottom: 12 }}>{chronicle.leadParagraph}</p>

              {lastGuerraNotice && (
                <div
                  style={{
                    padding: '7px 10px',
                    marginBottom: 10,
                    borderRadius: 6,
                    background: 'rgba(43, 122, 75, 0.28)',
                    border: '1px solid var(--mata-claro)',
                    fontSize: '0.875rem',
                    color: 'var(--mata-claro)',
                    fontWeight: 700,
                  }}
                >
                  Guerra dos Estados: {lastGuerraNotice}
                </div>
              )}

              {state.mode === 'desafio_dia' && (() => {
                const shareUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/?diario=${state.scenarioId.replace('daily_', '')}`
                    : undefined
                const grid = buildDailyShareGrid(state, humanPlayer.id, data, shareUrl)
                return (
                  <div
                    style={{
                      padding: 10,
                      marginBottom: 12,
                      borderRadius: 6,
                      background: 'var(--jacaranda-mid)',
                      border: '1px solid rgba(201, 149, 50, 0.5)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.875rem', marginBottom: 4 }}>
                      Resultado Compartilhável — Desafio do Dia ({grid.dateKey})
                    </div>
                    <pre
                      style={{
                        margin: '6px auto',
                        fontSize: '0.95rem',
                        lineHeight: 1.25,
                        fontFamily: 'monospace',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {grid.rows.map((r, idx) => (idx % 2 === 1 ? ' ' : '') + r.join('')).join('\n')}
                    </pre>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                      <button
                        class="btn btn-primary"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(grid.text)
                            pushToast('Grade do Desafio do Dia copiada!')
                          } catch {
                            pushToast('Copie o resultado acima.')
                          }
                        }}
                      >
                        Copiar Grade Hexagonal
                      </button>
                      <a
                        class="btn"
                        style={{ textDecoration: 'none' }}
                        target="_blank"
                        rel="noreferrer"
                        href={`https://wa.me/?text=${encodeURIComponent(grid.text)}`}
                      >
                        Enviar no WhatsApp
                      </a>
                    </div>
                  </div>
                )
              })()}

              {activeScenario?.historicalSheet && (
                <div style={{ padding: 10, marginBottom: 12, background: 'var(--jacaranda-mid)', borderRadius: 6, border: '1px solid var(--border-slate)', fontSize: '0.875rem', lineHeight: 1.48 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong>Ficha Histórica · {activeScenario.historicalSheet.date}</strong>
                    {activeScenario.kind === 'campanha' && (
                      <span style={{ color: 'var(--ouro-claro)', fontWeight: 700, fontSize: '0.95rem' }}>
                        {'★'.repeat(earnedStars)}{'☆'.repeat(3 - earnedStars)}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', marginBottom: 4 }}>
                    <strong>Personagens históricos:</strong> {activeScenario.historicalSheet.figures.join(', ')}
                  </div>
                  <div><strong>O que aconteceu de fato:</strong> {activeScenario.historicalSheet.whatHappened}</div>
                </div>
              )}

              <div class="cordel-border" style={{ padding: 10, marginBottom: 12, background: 'var(--jacaranda-mid)', borderRadius: 6 }}>
                <div style={{ fontWeight: 800, textAlign: 'center', marginBottom: 8, color: 'var(--gold-bright)' }}>{chronicle.cordelTitle}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: '0.875rem', lineHeight: 1.45, fontStyle: 'italic' }}>
                  {chronicle.cordelStanzas.map((stanza, si) => (
                    <div key={si}>
                      {stanza.map((line, li) => <div key={li}>{line}</div>)}
                    </div>
                  ))}
                </div>
              </div>

              <div class="prod-list" style={{ maxHeight: 160, marginBottom: 12 }}>
                {[...state.players]
                  .sort((a, b) => b.score - a.score)
                  .map((p, idx) => (
                    <div key={p.id} class="prod-item">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <StateFlag uf={data.tribes[p.tribeId]?.code ?? 'SP'} width={22} height={15} />
                        <strong>#{idx + 1} {p.name}</strong> {p.alive ? '' : '(Eliminada)'}
                      </span>
                      <span>
                        Pontos: <strong>{p.score}</strong> · Era {p.era} · Techs: {p.completedTechs.length} · Batalhas: {p.feats.battlesWon}
                      </span>
                    </div>
                  ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button class="btn btn-gold" data-action="open-replay" onClick={() => setShowReplayModal(true)}>
                  Assistir / Exportar Replay
                </button>
                {nextChapter && state.winnerId === humanPlayer.id && (
                  <button class="btn btn-primary" onClick={() => launchCampaignScenario(nextChapter)}>
                    Próximo: {nextChapter.name}
                  </button>
                )}
                {whatIfVariant && state.winnerId === humanPlayer.id && (
                  <button class="btn btn-gold" onClick={() => launchCampaignScenario(whatIfVariant)}>
                    Liberado: {whatIfVariant.name}
                  </button>
                )}
                <button class="btn btn-primary" data-hint="Nova Partida|Gera uma nova semente aleatória e inicia outra disputa em Terra Brasilis." onClick={() => startMatch({ seed: `terra-brasilis-${Date.now()}` })}>
                  Nova Partida
                </button>
                <button class="btn" data-hint="Menu Principal|Retorna à tela inicial." onClick={() => setScreen('title')}>Menu Principal</button>
              </div>
          </DialogModal>
        )
      })()}
      {activeHint && (
        <div
          class="hint-tooltip"
          role="tooltip"
          style={{
            left: `${activeHint.left}px`,
            top: `${activeHint.top}px`,
            transform: activeHint.placement === 'above' ? 'translateY(-100%)' : 'none',
          }}
        >
          {activeHint.title && <div class="hint-tooltip-title">{activeHint.title}</div>}
          <div class="hint-tooltip-body">{activeHint.body}</div>
        </div>
      )}
    </div>
  )
}
