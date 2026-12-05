import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AudioManager } from '../audio/AudioManager'
import {
  applyCommand,
  buildDailyShareGrid,
  canBuildWonderInCity,
  canFoundCityAt,
  computeDistrictAdjacency,
  computeGuerraPoints,
  computeMonopolies,
  computeSupplyStatus,
  computeCityYields,
  computeEarnedStars,
  coordKey,
  createDailyScenario,
  createGameFromScenario,
  evaluateScenarioObjectives,
  evaluateTutorialSteps,
  findBestDistrictTile,
  generateEndgameChronicle,
  getAvailablePromotionsForUnit,
  getAvailableTechsForPlayer,
  getCityAt,
  getTechCostForPlayer,
  getUnitReachableMap,
  hexDistance,
  hexNeighbors,
  loadGameData,
  previewCityAttack,
  previewUnitCombat,
  runAllPendingAiTurns,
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
import { CultureModal } from './CultureModal'
import { ReplayModal } from './ReplayModal'
import { CampaignModal } from './CampaignModal'
import { BrazilWarMap } from './BrazilWarMap'
import { OnlineModal } from './OnlineModal'
import type { OnlineTab } from './OnlineModal'
import { OptionsModal } from './OptionsModal'
import { EncyclopediaModal } from './EncyclopediaModal'

export interface AppProps {
  scene: SceneManager
  onExposeDebug?: (api: DebugBridge) => void
}

export interface DebugBridge {
  getState: () => GameState | null
  dispatch: (cmd: Command) => { ok: boolean; error?: string }
  getScreen: () => string
  getFps: () => number
  saveNow: (slotId?: string, label?: string) => Promise<void>
  loadNow: (slotId: string) => Promise<boolean>
}

const AUTOSAVE_ID = 'autosave_atual'

const WORKER_IMPROVEMENTS: ReadonlyArray<{ id: ImprovementType; label: string; tech?: string }> = [
  { id: 'roca', label: 'Roça' },
  { id: 'curral', label: 'Curral' },
  { id: 'serraria', label: 'Serraria', tech: 'extrativismo' },
  { id: 'engenho', label: 'Engenho', tech: 'engenho_acucar' },
  { id: 'fazenda', label: 'Fazenda', tech: 'engenho_acucar' },
  { id: 'seringal', label: 'Seringal', tech: 'extrativismo' },
  { id: 'salina', label: 'Salina' },
  { id: 'mina', label: 'Mina', tech: 'mineracao' },
  { id: 'garimpo', label: 'Garimpo', tech: 'mineracao' },
  { id: 'forte_isolado', label: 'Forte Isolado', tech: 'fortificacao_pedra' },
]

function YieldIcon({ kind }: { kind: 'food' | 'prod' | 'gold' | 'science' | 'score' }) {
  if (kind === 'food') {
    return (
      <svg class="icon-svg" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 14V4M8 8C5 8 3 6 3 3c3 0 5 2 5 5zm0-2c3 0 5-2 5-5-3 0-5 2-5 5z" fill="#3a8a3e" stroke="#22160c" stroke-width="1" />
      </svg>
    )
  }
  if (kind === 'prod') {
    return (
      <svg class="icon-svg" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 13l5-5M7 4l5 5-2 2-5-5 2-2z" fill="#8b5a2b" stroke="#22160c" stroke-width="1.2" />
      </svg>
    )
  }
  if (kind === 'gold') {
    return (
      <svg class="icon-svg" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6" fill="#d9a126" stroke="#22160c" stroke-width="1.2" />
        <circle cx="8" cy="8" r="2.5" fill="#f7da74" />
      </svg>
    )
  }
  if (kind === 'science') {
    return (
      <svg class="icon-svg" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4 2h8v12l-4-2.5L4 14V2z" fill="#2c6ea3" stroke="#22160c" stroke-width="1.1" />
      </svg>
    )
  }
  return (
    <svg class="icon-svg" viewBox="0 0 16 16" aria-hidden="true">
      <polygon points="8,1.5 10,6 14.8,6.5 11.2,9.7 12.2,14.5 8,12 3.8,14.5 4.8,9.7 1.2,6.5 6,6" fill="#c98b1e" stroke="#22160c" stroke-width="1" />
    </svg>
  )
}

export function App({ scene, onExposeDebug }: AppProps) {
  const data: GameData = useMemo(() => loadGameData(), [])
  const [screen, setScreen] = useState<'title' | 'setup' | 'hud'>('title')
  const [state, setState] = useState<GameState | null>(null)
  const [selectedCoord, setSelectedCoord] = useState<AxialCoord | null>(null)
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null)
  const [hoveredCoord, setHoveredCoord] = useState<AxialCoord | null>(null)
  const [toasts, setToasts] = useState<string[]>([])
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
  const [setupSeed, setSetupSeed] = useState('pindorama-m2')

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

  const pushToast = (msg: string) => {
    setToasts(prev => [...prev.slice(-3), msg])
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
    const bgState = createGameFromScenario(previewScenario, { seed: 'pindorama-capa-m2' }, data)
    const p0 = bgState.players[0]!
    for (const k of Object.keys(bgState.tiles)) p0.fog[k] = 2
    scene.syncState(bgState, p0.id, data, { selected: null, reachable: new Set(), attackable: new Set() })
    const cap = Object.values(bgState.cities)[0]
    if (cap) scene.focusOnCoord(cap.coord)
  }, [data, scene])

  const speakForHuman = (tribeId: string, idxHint = 0) => {
    const tribe = data.tribes[tribeId]
    if (!tribe || tribe.voiceLines.length === 0) return
    const line = tribe.voiceLines[Math.abs(idxHint) % tribe.voiceLines.length]!
    audio.speakTribeLine(`${tribe.name}: "${line}"`)
  }

  const startMatch = (opts?: { scenarioId?: string; tribeId?: string; aiCount?: number; difficulty?: DifficultyLevel; seed?: string }) => {
    const baseScenario = data.scenarios[opts?.scenarioId ?? setupScenarioId] ?? data.scenarios.m2_mvp ?? data.scenarioList[0]!
    const playerTribeId = opts?.tribeId ?? setupTribeId
    const aiCount = Math.min(data.tribeList.length - 1, Math.max(1, opts?.aiCount ?? (opts?.scenarioId ? baseScenario.aiCount : setupAiCount)))
    const aiTribeIds = data.tribeList.filter(tr => tr.id !== playerTribeId).slice(0, aiCount).map(tr => tr.id)
    const difficulty = opts?.difficulty ?? setupDifficulty
    const seed = (opts?.seed ?? setupSeed).trim() || `pindorama-${Date.now()}`

    const scenario = { ...baseScenario, aiCount }
    const fresh = createGameFromScenario(
      scenario,
      { seed, playerTribeId, aiTribeIds, difficulty },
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
    setToasts([`Partida iniciada: ${scenario.name}`])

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
    setToasts([`Capítulo iniciado: ${sc.name}`])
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
    setToasts([`Desafio do Dia iniciado: ${dailySc.name} (30 turnos)`])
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
    setToasts([
      `Sala ${snapshot.summary.roomId} aberta — Turno ${snapshot.summary.turn} (${activeP.name})`,
    ])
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
    const res = applyCommand(state, cmd, data)
    if (res.error) {
      pushToast(res.error)
      return { ok: false, error: res.error }
    }
    let next = res.state
    const collectedEvents = [...res.events]

    if (cmd.type === 'MOVE_UNIT') audio.playSfx('move')
    else if (cmd.type === 'ATTACK_UNIT' || cmd.type === 'ATTACK_CITY' || cmd.type === 'CITY_BOMBARD') {
      audio.playSfx('attack')
      if (humanPlayer) speakForHuman(humanPlayer.tribeId, next.turn)
    } else if (cmd.type === 'FOUND_CITY') {
      audio.playSfx('city')
      if (humanPlayer) speakForHuman(humanPlayer.tribeId, 2)
    } else if (cmd.type === 'SELECT_TECH' || cmd.type === 'USE_HERO_ABILITY') audio.playSfx('tech')
    else if (cmd.type === 'START_FESTIVAL') audio.playSfx('festival')
    else if (cmd.type === 'INTERACT_ENCHANTED') audio.playSfx('enchanted')
    else if (cmd.type === 'END_TURN') audio.playSfx('turn')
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
      }
      if (evt.type === 'TECH_COMPLETED' || evt.type === 'HERO_SPAWNED') audio.playSfx('tech')
      if (evt.type === 'FESTIVAL_STARTED') audio.playSfx('festival')
      if (evt.type === 'ENCHANTED_TRIGGERED') audio.playSfx('enchanted')
      if (evt.type === 'GAME_ENDED') audio.playSfx('victory')
      if (evt.narratorText) {
        setNarratorBanner(evt.narratorText)
        window.setTimeout(() => setNarratorBanner(prev => (prev === evt.narratorText ? null : prev)), 5500)
      }
      if (evt.type !== 'UNIT_MOVED') {
        pushToast(evt.message)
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
  }, [state, humanPlayer, data, scene, highlights, screen])

  useEffect(() => {
    const handleClick = (coord: AxialCoord) => {
      if (!state || !humanPlayer || state.phase !== 'playing' || screen !== 'hud') return
      const k = coordKey(coord)
      const selectedUnit = selectedUnitId ? state.units[selectedUnitId] : undefined

      if (selectedUnit && selectedUnit.ownerId === humanPlayer.id && highlights.attackable.has(k)) {
        const enemyUnit = Object.values(state.units).find(u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k)
        if (enemyUnit) {
          dispatchCommand({ type: 'ATTACK_UNIT', playerId: humanPlayer.id, attackerId: selectedUnit.id, defenderId: enemyUnit.id })
          return
        }
        const enemyCity = getCityAt(state, coord)
        if (enemyCity && enemyCity.ownerId !== humanPlayer.id) {
          dispatchCommand({ type: 'ATTACK_CITY', playerId: humanPlayer.id, attackerId: selectedUnit.id, cityId: enemyCity.id })
          return
        }
      }

      if (selectedUnit && selectedUnit.ownerId === humanPlayer.id && highlights.reachable.has(k)) {
        const res = dispatchCommand({ type: 'MOVE_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id, to: coord })
        if (res.ok) setSelectedCoord(coord)
        return
      }

      setSelectedCoord(coord)
      const ownUnitsHere = Object.values(state.units).filter(u => u.ownerId === humanPlayer.id && coordKey(u.coord) === k)
      // Se clicar de novo no mesmo hex com herói + unidade militar, alterna seleção entre eles
      let chosenUnit = ownUnitsHere[0]
      if (ownUnitsHere.length > 1 && selectedUnitId) {
        const curIdx = ownUnitsHere.findIndex(u => u.id === selectedUnitId)
        chosenUnit = ownUnitsHere[(curIdx + 1) % ownUnitsHere.length]
      }
      setSelectedUnitId(chosenUnit ? chosenUnit.id : null)
      if (chosenUnit) {
        audio.playSfx('click')
        speakForHuman(humanPlayer.tribeId, chosenUnit.coord.q + chosenUnit.coord.r)
      }
    }

    ;(scene as unknown as { callbacks: { onHexClick: (c: AxialCoord) => void; onHexHover: (c: AxialCoord | null) => void } }).callbacks.onHexClick = handleClick
    ;(scene as unknown as { callbacks: { onHexHover: (c: AxialCoord | null) => void } }).callbacks.onHexHover = setHoveredCoord
  })

  useEffect(() => {
    if (!onExposeDebug) return
    onExposeDebug({
      getState: () => state,
      dispatch: dispatchCommand,
      getScreen: () => screen,
      getFps: () => scene.getFps(),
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
  const hoveredTile = state && hoveredCoord && humanPlayer && (humanPlayer.fog[coordKey(hoveredCoord)] ?? 0) > 0
    ? state.tiles[coordKey(hoveredCoord)] ?? null
    : null

  const combatPreview = useMemo(() => {
    if (!state || !selectedUnit || !hoveredCoord || !humanPlayer) return null
    const k = coordKey(hoveredCoord)
    const enemy = Object.values(state.units).find(u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k)
    if (enemy && (humanPlayer.fog[k] ?? 0) === 2) {
      const targetName = enemy.isHero ? (data.heroes[enemy.heroId ?? '']?.name ?? 'Herói') : (data.units[enemy.defId]?.name ?? enemy.defId)
      return { targetName, preview: previewUnitCombat(state, selectedUnit, enemy, data) }
    }
    const enemyCity = getCityAt(state, hoveredCoord)
    if (enemyCity && enemyCity.ownerId !== humanPlayer.id && (humanPlayer.fog[k] ?? 0) >= 1) {
      return { targetName: enemyCity.name, preview: previewCityAttack(state, selectedUnit, enemyCity, data) }
    }
    return null
  }, [state, selectedUnit, hoveredCoord, humanPlayer, data])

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
    return (
      <div class="title-overlay" data-screen="title" data-active="true">
        <div class="panel-paper title-card">
          <div class="cordel-border">
            <h1 class="logo-text">{t(data, 'app.title')}</h1>
            <div style={{ fontWeight: 700, color: '#6e4526', marginTop: 4 }}>{t(data, 'app.subtitle')}</div>
          </div>
          <p class="tagline">{t(data, 'app.tagline')}</p>
          <div class="menu-actions">
            <button class="btn btn-primary" data-action="play" onClick={() => startMatch({ scenarioId: 'm4_brasil_historico', aiCount: 6 })}>
              Mapa Histórico do Brasil (27 Estados · 6 Biomas)
            </button>
            <button class="btn btn-gold" data-action="play-epic" onClick={() => startMatch({ scenarioId: 'm3_epico', aiCount: 5 })}>
              Modo Épico (150 Turnos · 36 Techs · 7 Maravilhas)
            </button>
            <button class="btn" data-action="setup" onClick={() => setScreen('setup')}>
              Configurar Nova Partida
            </button>
            <button class="btn btn-gold" data-action="campaign" onClick={() => setShowCampaignModal(true)}>
              Campanha Histórica ({totalCampaignStars(campaignProgress)}/30 ★)
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                class="btn btn-primary"
                data-action="daily-challenge"
                onClick={() => startDailyScenario(createDailyScenario(new Date().toISOString().slice(0, 10), data))}
              >
                Desafio do Dia (30t)
              </button>
              <button
                class="btn"
                data-action="link-match"
                onClick={() => {
                  setOnlineInitialTab('salas')
                  setShowOnlineModal(true)
                }}
              >
                Partida por Link
              </button>
            </div>
            {hasAutoSave && (
              <button class="btn btn-gold" data-action="continue" onClick={() => void loadFromSlot(AUTOSAVE_ID)}>
                Continuar Última Partida
              </button>
            )}
            {saves.length > 0 && (
              <button class="btn" onClick={() => setShowSaveModal(true)}>
                Carregar Salvamento ({saves.length})
              </button>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                class="btn"
                data-action="open-encyclopedia"
                onClick={() => setShowEncyclopediaModal(true)}
              >
                Enciclopédia (H)
              </button>
              <button
                class="btn"
                data-action="open-options"
                onClick={() => setShowOptionsModal(true)}
              >
                Opções (O)
              </button>
            </div>
          </div>
          {leaderboard && profile && (
            <div
              style={{
                marginTop: 12,
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(245,235,212,0.85)',
                border: '1px solid rgba(110,75,38,0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                textAlign: 'left',
                cursor: 'pointer',
              }}
              data-action="open-guerra"
              onClick={() => {
                setOnlineInitialTab('guerra')
                setShowOnlineModal(true)
              }}
            >
              <BrazilWarMap leaderboard={leaderboard} data={data} heartStateId={profile.heartStateId} compact />
              <div style={{ flex: 1, fontSize: '0.78rem', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 800, color: '#3b2410', fontSize: '0.84rem' }}>
                  Guerra dos Estados · Temporada {leaderboard.seasonNumber}
                </div>
                <div>
                  Líder: <strong>1º {leaderboard.champion.stateName} ({leaderboard.champion.uf})</strong>
                </div>
                <div>
                  Seu estado:{' '}
                  <strong>
                    #{leaderboard.standings.find(s => s.tribeId === profile.heartStateId)?.rank ?? '-'}{' '}
                    {data.tribes[profile.heartStateId]?.name ?? profile.heartStateId}
                  </strong>
                </div>
                <div style={{ color: '#6b4e2e', fontSize: '0.72rem', marginTop: 2 }}>
                  Clique para abrir placar ao vivo, perfil e salas →
                </div>
              </div>
            </div>
          )}
          <p style={{ marginTop: 14, fontSize: '0.78rem', color: '#6b533b' }}>
            Versão 1.0 (Marco M8) · 27 Tribos · 10 Capítulos · Guerra dos Estados · Enciclopédia · Acessibilidade
          </p>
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
          <div class="modal-backdrop" onClick={() => setShowSaveModal(false)}>
            <div class="panel-paper modal-card" onClick={e => e.stopPropagation()}>
              <div class="context-header">
                <span class="context-title">Partidas Salvas (IndexedDB)</span>
                <button class="btn" onClick={() => setShowSaveModal(false)}>Fechar</button>
              </div>
              <div class="prod-list">
                {saves.map(slot => (
                  <div key={slot.id} class="prod-item">
                    <div>
                      <strong>{slot.name}</strong>
                      <div style={{ fontSize: '0.76rem', color: '#5a432d' }}>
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
            </div>
          </div>
        )}
      </div>
    )
  }

  if (screen === 'setup') {
    const previewTribe = data.tribes[setupTribeId]
    const previewHero = previewTribe ? data.heroes[previewTribe.heroId] : undefined
    const previewUnit = previewTribe ? data.units[previewTribe.uniqueUnitId] : undefined
    return (
      <div class="title-overlay" data-screen="setup" data-active="true">
        <div class="panel-paper title-card">
          <div class="cordel-border">
            <h2 style={{ fontSize: '1.45rem' }}>Configurar Partida</h2>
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
                  <option key={tr.id} value={tr.id}>{tr.name} ({tr.code})</option>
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
            <label class="form-field">
              Semente do Mapa
              <input value={setupSeed} onInput={e => setSetupSeed((e.target as HTMLInputElement).value)} />
            </label>
          </div>
          {previewTribe && (
            <div style={{ textAlign: 'left', fontSize: '0.82rem', padding: '8px 10px', background: 'rgba(255,250,238,0.65)', borderRadius: 4, border: '1px solid rgba(76,47,25,0.25)', lineHeight: 1.45 }}>
              <div><strong>Bônus de {previewTribe.name}:</strong> {previewTribe.bonus.description}</div>
              {previewUnit && <div><strong>Unidade única:</strong> {previewUnit.name}</div>}
              {previewHero && <div><strong>Herói:</strong> {previewHero.name} ({previewHero.abilityName})</div>}
            </div>
          )}
          <div class="menu-actions">
            <button class="btn btn-primary" data-action="start-configured" onClick={() => startMatch()}>
              Iniciar Partida
            </button>
            <button class="btn" onClick={() => setScreen('title')}>Voltar</button>
          </div>
        </div>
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

  return (
    <div data-screen="hud" data-active="true">
      {/* Barra Superior */}
      <div class="hud-top">
        {activeRoom && (
          <div
            class="panel-paper"
            style={{
              padding: '4px 10px',
              fontSize: '0.76rem',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              borderColor: '#245c36',
            }}
          >
            <strong>
              Sala {activeRoom.summary.roomId} ({activeRoom.summary.turnMode === 'assincrono' ? 'Assíncrona' : 'Ao Vivo'})
            </strong>
            <span>Vez de: {humanPlayer.name}</span>
            <button
              class="btn"
              style={{ padding: '2px 7px', fontSize: '0.72rem' }}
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
              style={{ padding: '2px 7px', fontSize: '0.72rem' }}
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
        <div class="panel-paper yield-bar">
          <span class="yield-item" style={{ color: humanTribe.primaryColor }}>
            ● {humanTribe.name}
          </span>
          <span class="yield-item" title="Comida por turno"><YieldIcon kind="food" /> +{totalYields.food}</span>
          <span class="yield-item" title="Produção por turno"><YieldIcon kind="prod" /> +{totalYields.production}</span>
          <span class="yield-item" title="Ouro acumulado (+por turno)"><YieldIcon kind="gold" /> {humanPlayer.gold} (+{totalYields.gold})</span>
          <span class="yield-item" title="Ciência por turno"><YieldIcon kind="science" /> +{totalYields.science}</span>
          <span class="yield-item" title="Pontuação atual"><YieldIcon kind="score" /> {humanPlayer.score}</span>
          <span
            class="yield-item"
            title="Suprimento militar (unidades / limite)"
            style={{ fontSize: '0.78rem', color: supply.overLimit ? '#a82218' : '#3a4a24', fontWeight: supply.overLimit ? 700 : 500 }}
          >
            Sup: {supply.used}/{supply.limit}
          </span>
          <span class="yield-item" title="Ciclo econômico e rotas ativas" style={{ fontSize: '0.78rem', color: '#6b4523' }}>
            Rotas: {myTradeRoutes.length} · Alta: {state.economicCycle.activeResources.map(id => data.resources[id]?.name ?? id).join(', ')}
            {state.economicCycle.announced && ` (Próx. em ${Math.max(1, state.economicCycle.nextShiftTurn - state.turn)}t)`}
            {monopolies.length > 0 && ` · Monop: ${monopolies.length}`}
            {humanPlayer.hegemonyTurns > 0 && ` · Hegem: ${humanPlayer.hegemonyTurns}/${hegemonyNeeded}`}
          </span>
        </div>

        <div class="panel-wood hud-turn-box">
          <span>{t(data, 'hud.turn')} {state.turn}/{state.maxTurns}</span>
          <span>· {t(data, 'hud.era')} {humanPlayer.era}</span>
          <button class="btn" style={{ padding: '4px 9px', fontSize: '0.8rem' }} onClick={() => setShowTechModal(true)}>
            {currentTech ? `${currentTech.name} (${humanPlayer.scienceStored}/${currentTechCost})` : t(data, 'hud.tech')}
          </button>
          <button class="btn" style={{ padding: '4px 9px', fontSize: '0.8rem' }} onClick={() => setShowDiplomacyModal(true)}>
            Diplomacia
          </button>
          <button class="btn" style={{ padding: '4px 9px', fontSize: '0.8rem' }} onClick={() => setShowCultureModal(true)}>
            Cultura ({humanPlayer.jeitinhoCharges})
          </button>
          <button class="btn" style={{ padding: '4px 9px', fontSize: '0.8rem' }} onClick={() => { void refreshSaves(); setShowSaveModal(true) }}>
            Salvar
          </button>
          <button
            class="btn"
            data-action="hud-encyclopedia"
            style={{ padding: '4px 8px', fontSize: '0.8rem' }}
            onClick={() => setShowEncyclopediaModal(true)}
            title="Abrir Pindorama-pédia (H)"
          >
            Encicl.
          </button>
          <button
            class="btn"
            data-action="hud-options"
            style={{ padding: '4px 8px', fontSize: '0.8rem' }}
            onClick={() => setShowOptionsModal(true)}
            title="Opções e Acessibilidade (O)"
          >
            Opções
          </button>
          <button class="btn" style={{ padding: '4px 8px', fontSize: '0.8rem' }} onClick={toggleMute} title="Alternar áudio">
            {muted ? 'Mudo' : 'Som'}
          </button>
          <button
            class="btn btn-gold"
            data-action="end-turn"
            disabled={!activePlayer?.isHuman || state.phase === 'ended'}
            onClick={() => dispatchCommand({ type: 'END_TURN', playerId: humanPlayer.id })}
          >
            {t(data, 'hud.endTurn')}
          </button>
        </div>
      </div>

      {/* Notificações */}
      <div class="toast-stack">
        {(() => {
          const activeScenario = data.scenarios[state.scenarioId]
          const objectives = evaluateScenarioObjectives(state, activeScenario, data)
          const tutSteps = evaluateTutorialSteps(state, activeScenario)
          const activeStep = tutSteps.find(s => s.active)
          return (
            <>
              {activeStep && (
                <div class="panel-paper toast-msg" style={{ fontSize: '0.78rem', borderLeft: '4px solid #2d6a4f', color: '#1b4332' }}>
                  <strong>Tutorial Guiado ({tutSteps.filter(s => s.done).length}/{tutSteps.length}):</strong> {activeStep.text}
                </div>
              )}
              {objectives.length > 0 && (
                <div class="panel-paper toast-msg" style={{ fontSize: '0.76rem', borderLeft: '4px solid #b57b11' }}>
                  <strong>{activeScenario?.name} · Objetivos:</strong>
                  {objectives.map(obj => (
                    <div key={obj.id} style={{ color: obj.completed ? '#2d6a4f' : '#3b2818', textDecoration: obj.completed ? 'line-through' : 'none' }}>
                      {obj.completed ? '★' : obj.primary ? '◆' : '☆'} {obj.description} ({obj.current}/{obj.target})
                    </div>
                  ))}
                </div>
              )}
            </>
          )
        })()}
        {narratorBanner && (
          <div class="panel-wood toast-msg" style={{ fontSize: '0.82rem', borderLeft: '4px solid #f2c12e', color: '#fff7dd', fontWeight: 700 }}>
            {narratorBanner}
          </div>
        )}
        {state.cucaActiveTurns > 0 && (
          <div class="panel-paper toast-msg" style={{ fontSize: '0.78rem', borderLeft: '4px solid #6b21a8', color: '#4c1d95' }}>
            <strong>A Cuca está à solta ({state.cucaActiveTurns}t):</strong> mantenha guarnição nas cidades para proteger a população!
          </div>
        )}
        {activePhenomena.map(ph => {
          const labels: Record<string, string> = {
            seca_caatinga: 'Seca na Caatinga',
            cheia_pantanal: 'Cheia no Pantanal',
            cheia_amazonia: 'Cheia Amazônica',
            geada_sul: 'Geada no Sul',
          }
          const turnsTo = Math.max(0, ph.startsAtTurn - state.turn)
          return (
            <div key={ph.id} class="panel-paper toast-msg" style={{ fontSize: '0.78rem', borderLeft: '4px solid #b5451b', color: '#5c1f0c' }}>
              <strong>{ph.active ? 'Fenômeno Ativo' : `Aviso (${turnsTo}t)`}:</strong> {labels[ph.kind] ?? ph.kind} ({ph.targetBiome})
            </div>
          )
        })}
        {toasts.map((msg, i) => (
          <div key={i} class="panel-paper toast-msg">{msg}</div>
        ))}
        {settings.showTooltips && hoveredTile && (
          <div class="panel-paper toast-msg" style={{ fontSize: '0.76rem', color: '#4c2f19' }}>
            <strong>{data.biomes[hoveredTile.biome]?.name ?? hoveredTile.biome}</strong> ({hoveredTile.relief}
            {hoveredTile.seasonalState !== 'normal' ? ` · ${hoveredTile.seasonalState}` : ''})
            {' · '}Defesa +{Math.round(((data.biomes[hoveredTile.biome]?.defenseBonus ?? 0) + (hoveredTile.relief === 'colina' ? 0.25 : 0)) * 100)}%
            {hoveredTile.resource ? ` · ${data.resources[hoveredTile.resource]?.name ?? hoveredTile.resource}` : ''}
            {hoveredTile.improvement ? ` · [${hoveredTile.improvement}]` : ''}
          </div>
        )}
      </div>

      {/* Legenda de fala tribal */}
      {subtitle && (
        <div class="panel-wood subtitle-bar" role="status">
          {subtitle}
        </div>
      )}

      {/* Painel Contextual Inferior + Minimapa */}
      <div class="hud-bottom">
        {(selectedUnit || selectedCity || selectedFreePeople || selectedTile) ? (
          <div class="panel-paper context-panel">
            {selectedUnit && (
              <div>
                <div class="context-header">
                  <span class="context-title">
                    {selectedUnit.isHero
                      ? `${data.heroes[selectedUnit.heroId ?? '']?.name ?? 'Herói'} (Nv.${selectedUnit.level})`
                      : (data.units[selectedUnit.defId]?.name ?? selectedUnit.defId)}
                  </span>
                  <span>HP {selectedUnit.hp}/{selectedUnit.maxHp}</span>
                </div>
                <div class="stat-row">
                  <span>Mov: {selectedUnit.movement}/{selectedUnit.maxMovement}</span>
                  <span>
                    Força: {selectedUnit.isHero ? (data.heroes[selectedUnit.heroId ?? '']?.strength ?? 22) + (selectedUnit.level - 1) * 3 : (data.units[selectedUnit.defId]?.strength ?? 0)}
                  </span>
                  <span>Nv.{selectedUnit.level} (XP {selectedUnit.xp})</span>
                  {selectedUnit.buildCharges > 0 && <span>Cargas: {selectedUnit.buildCharges}</span>}
                </div>
                {selectedUnit.promotions.length > 0 && (
                  <div style={{ fontSize: '0.74rem', color: '#5b4024', marginBottom: 4 }}>
                    Promoções: {selectedUnit.promotions.join(', ')}
                  </div>
                )}
                {selectedUnit.ownerId === humanPlayer.id && (
                  <div class="action-grid">
                    <button
                      class="btn"
                      onClick={() => dispatchCommand({ type: 'FORTIFY_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                    >
                      {t(data, 'action.fortify')}
                    </button>

                    {!selectedUnit.isHero && getAvailablePromotionsForUnit(selectedUnit, data).map(pr => (
                      <button
                        key={pr.id}
                        class="btn btn-gold"
                        title={pr.description}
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
                      return (
                        <button
                          class="btn btn-primary"
                          disabled={humanPlayer.gold < goldCost}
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
                        title={data.heroes[selectedUnit.heroId]!.abilityDescription}
                        onClick={() => dispatchCommand({ type: 'USE_HERO_ABILITY', playerId: humanPlayer.id, heroUnitId: selectedUnit.id })}
                      >
                        {data.heroes[selectedUnit.heroId]!.abilityName}
                        {selectedUnit.level < 3 ? ' (Nv.3)' : (selectedUnit.abilityCooldownRemaining ?? 0) > 0 ? ` (${selectedUnit.abilityCooldownRemaining}t)` : ''}
                      </button>
                    )}

                    {data.units[selectedUnit.defId]?.canFoundCity && (
                      <button
                        class="btn btn-primary"
                        disabled={!canFoundCityAt(state, selectedUnit.coord).ok}
                        onClick={() => dispatchCommand({ type: 'FOUND_CITY', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                      >
                        {t(data, 'action.foundCity')}
                      </button>
                    )}

                    {data.units[selectedUnit.defId]?.tradeType && humanCities.length > 0 && (
                      <>
                        {Object.values(state.cities)
                          .filter(c => c.id !== humanCities[0]!.id && (humanPlayer.fog[coordKey(c.coord)] ?? 0) >= 1)
                          .slice(0, 3)
                          .map(dest => (
                            <button
                              key={dest.id}
                              class="btn btn-gold"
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
                            onClick={() => dispatchCommand({ type: 'BUILD_IMPROVEMENT', playerId: humanPlayer.id, unitId: selectedUnit.id, improvement: w.id })}
                          >
                            {w.label}
                          </button>
                        ))}
                        <button
                          class="btn"
                          onClick={() => dispatchCommand({ type: 'BUILD_ROAD', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                        >
                          {t(data, 'action.road')}
                        </button>
                        {state.tiles[coordKey(selectedUnit.coord)]?.nativeForest && (
                          <button
                            class="btn btn-danger"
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
                    onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'comerciar' })}
                  >
                    Comerciar (15 ouro)
                  </button>
                  <button
                    class="btn btn-primary"
                    disabled={selectedFreePeople.allyId === humanPlayer.id}
                    onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'aliar' })}
                  >
                    Aliar (35 ouro)
                  </button>
                  <button
                    class="btn btn-danger"
                    onClick={() => dispatchCommand({ type: 'INTERACT_FREE_PEOPLE', playerId: humanPlayer.id, freePeopleId: selectedFreePeople.id, action: 'atacar' })}
                  >
                    Atacar
                  </button>
                </div>
              </div>
            )}

            {(() => {
              const selEnc = selectedCoord
                ? Object.values(state.enchanted).find(
                    e => e.active && coordKey(e.coord) === coordKey(selectedCoord) && (humanPlayer.fog[coordKey(e.coord)] ?? 0) >= 2,
                  )
                : undefined
              if (!selEnc) return null
              const encDef = data.enchanted[selEnc.defId]
              if (!encDef) return null
              return (
                <div style={{ marginTop: selectedUnit ? 10 : 0, padding: 8, background: 'rgba(255,244,214,0.8)', borderRadius: 4, border: '1px solid #c28e2b' }}>
                  <div class="context-header">
                    <span class="context-title">Encantado: {encDef.name}</span>
                    <span>HP {selEnc.hp}/{selEnc.maxHp}</span>
                  </div>
                  <div style={{ fontSize: '0.76rem', marginBottom: 4 }}>{encDef.mechanicDescription}</div>
                  <div style={{ fontSize: '0.72rem', fontStyle: 'italic', color: '#5c4128', marginBottom: 6 }}>{encDef.folkloreNote}</div>
                  <div class="action-grid">
                    {!encDef.isBoss && selEnc.defId !== 'saci' && (
                      <button
                        class="btn btn-primary"
                        onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'pacto', unitId: selectedUnit?.id })}
                      >
                        Firmar Pacto
                      </button>
                    )}
                    {selEnc.defId === 'caipora' && (
                      <button
                        class="btn btn-gold"
                        onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'tributo', unitId: selectedUnit?.id })}
                      >
                        Pagar Tributo (Caça ×2)
                      </button>
                    )}
                    {selEnc.defId === 'saci' && (
                      <button
                        class="btn btn-gold"
                        onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'capturar', unitId: selectedUnit?.id })}
                      >
                        Capturar na Peneira
                      </button>
                    )}
                    <button
                      class="btn btn-danger"
                      onClick={() => dispatchCommand({ type: 'INTERACT_ENCHANTED', playerId: humanPlayer.id, enchantedId: selEnc.id, action: 'atacar', unitId: selectedUnit?.id })}
                    >
                      Enfrentar
                    </button>
                  </div>
                </div>
              )
            })()}

            {selectedCity && selectedCity.ownerId === humanPlayer.id && (
              <div style={{ marginTop: selectedUnit ? 12 : 0 }}>
                <div class="context-header">
                  <span class="context-title">{selectedCity.name} (Pop {selectedCity.population})</span>
                  <span>HP {selectedCity.hp}/{selectedCity.maxHp}{selectedCity.maxWallHp > 0 ? ` · Muralha ${selectedCity.wallHp}/${selectedCity.maxWallHp}` : ''}</span>
                </div>
                <div class="stat-row">
                  <span>Comida: {selectedCity.foodStored}/{selectedCity.foodNeeded}</span>
                  <span>Estabilidade: {selectedCity.stability}</span>
                  {selectedCity.fortificationLevel > 0 && <span>Fortif. Nv.{selectedCity.fortificationLevel}</span>}
                  {selectedCity.festivalTurnsRemaining > 0 && <span style={{ color: '#9c2f1b', fontWeight: 700 }}>Festa ({selectedCity.festivalTurnsRemaining}t)</span>}
                  {selectedCity.isVassal && <span style={{ color: '#8a4b10', fontWeight: 700 }}>Vassala</span>}
                </div>
                {!selectedCity.isVassal && (() => {
                  const fest = data.festivals[humanTribe.festivalId]
                  if (!fest) return null
                  const canInvoke = selectedCity.festivalUsedInEra < humanPlayer.era && selectedCity.festivalTurnsRemaining === 0
                  return (
                    <div style={{ marginBottom: 6 }}>
                      <button
                        class="btn btn-gold"
                        style={{ width: '100%', padding: '4px 8px', fontSize: '0.78rem' }}
                        disabled={!canInvoke}
                        title={fest.description}
                        onClick={() => dispatchCommand({ type: 'START_FESTIVAL', playerId: humanPlayer.id, cityId: selectedCity.id })}
                      >
                        {selectedCity.festivalTurnsRemaining > 0
                          ? `${fest.name} em festa (${selectedCity.festivalTurnsRemaining}t restantes)`
                          : canInvoke
                            ? `Convocar ${fest.name} (${fest.duration}t · +${fest.goldBonus}o/t · +${fest.stabilityBonus} est.)`
                            : `${fest.name} já realizada na Era ${humanPlayer.era}`}
                      </button>
                    </div>
                  )
                })()}
                {selectedCity.wonders.length > 0 && (
                  <div style={{ fontSize: '0.75rem', color: '#8c6111', marginBottom: 4 }}>
                    Maravilhas: {selectedCity.wonders.map(wid => data.wonders[wid]?.name ?? wid).join(', ')}
                  </div>
                )}
                {!selectedCity.isCapital && selectedCity.originalOwnerId !== humanPlayer.id && (
                  <div style={{ marginBottom: 6 }}>
                    <button
                      class="btn"
                      style={{ padding: '3px 8px', fontSize: '0.76rem' }}
                      onClick={() =>
                        dispatchCommand({
                          type: 'ANNEX_OR_VASSAL',
                          playerId: humanPlayer.id,
                          cityId: selectedCity.id,
                          mode: selectedCity.isVassal ? 'anexar' : 'vassala',
                        })
                      }
                    >
                      {selectedCity.isVassal ? 'Anexar Cidade (controle direto)' : 'Tornar Vassala (estável, metade dos rendimentos)'}
                    </button>
                  </div>
                )}
                {cityBombardTarget && (
                  <div style={{ marginBottom: 8 }}>
                    <button
                      class="btn btn-danger"
                      style={{ width: '100%', padding: '5px 8px', fontSize: '0.8rem' }}
                      onClick={() => dispatchCommand({ type: 'CITY_BOMBARD', playerId: humanPlayer.id, cityId: selectedCity.id, targetUnitId: cityBombardTarget.id })}
                    >
                      Bombardear {data.units[cityBombardTarget.defId]?.name ?? 'Inimigo'}
                    </button>
                  </div>
                )}
                <div style={{ fontSize: '0.84rem', fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span>
                    {t(data, 'panel.production')}:{' '}
                    {selectedCity.currentProduction
                      ? `${selectedCity.currentProduction.id} (${selectedCity.currentProduction.progress}/${selectedCity.currentProduction.totalCost})`
                      : 'Ociosa'}
                  </span>
                  {selectedCity.currentProduction && (
                    <button
                      class="btn btn-gold"
                      style={{ padding: '3px 7px', fontSize: '0.75rem' }}
                      onClick={() => dispatchCommand({ type: 'BUY_PRODUCTION', playerId: humanPlayer.id, cityId: selectedCity.id })}
                    >
                      Comprar Ouro
                    </button>
                  )}
                </div>
                <div class="prod-list">
                  {data.unitList
                    .filter(
                      u =>
                        u.era <= state.maxEra &&
                        (!u.naval || selectedCityCanNaval) &&
                        (!u.uniqueToTribe || u.uniqueToTribe === humanPlayer.tribeId) &&
                        (!u.requiredTech || humanPlayer.completedTechs.includes(u.requiredTech)),
                    )
                    .map(u => (
                      <div key={u.id} class="prod-item">
                        <span>{u.name} (Custo {u.cost})</span>
                        <button
                          class="btn"
                          style={{ padding: '3px 8px', fontSize: '0.78rem' }}
                          onClick={() =>
                            dispatchCommand({
                              type: 'SET_PRODUCTION',
                              playerId: humanPlayer.id,
                              cityId: selectedCity.id,
                              kind: 'unit',
                              itemId: u.id,
                            })
                          }
                        >
                          Produzir
                        </button>
                      </div>
                    ))}
                  {data.buildingList
                    .filter(
                      b =>
                        b.era <= state.maxEra &&
                        !selectedCity.buildings.includes(b.id) &&
                        (!b.uniqueToTribe || b.uniqueToTribe === humanPlayer.tribeId) &&
                        (!b.requiredTech || humanPlayer.completedTechs.includes(b.requiredTech)),
                    )
                    .map(b => (
                      <div key={b.id} class="prod-item">
                        <span>{b.name} (Custo {b.cost})</span>
                        <button
                          class="btn"
                          style={{ padding: '3px 8px', fontSize: '0.78rem' }}
                          onClick={() =>
                            dispatchCommand({
                              type: 'SET_PRODUCTION',
                              playerId: humanPlayer.id,
                              cityId: selectedCity.id,
                              kind: 'building',
                              itemId: b.id,
                            })
                          }
                        >
                          Construir
                        </button>
                      </div>
                    ))}
                  {data.districtList
                    .filter(
                      d =>
                        d.id !== 'centro' &&
                        !selectedCity.districts.some(x => x.type === d.id) &&
                        (!d.requiredTech || humanPlayer.completedTechs.includes(d.requiredTech)),
                    )
                    .map(d => {
                      const bestTile = findBestDistrictTile(state, selectedCity, d.id, data)
                      const adj = bestTile ? computeDistrictAdjacency(d.id, bestTile, state, data) : null
                      const adjStr = adj
                        ? [
                            adj.food ? `+${adj.food}C` : '',
                            adj.production ? `+${adj.production}P` : '',
                            adj.gold ? `+${adj.gold}O` : '',
                            adj.science ? `+${adj.science}Ci` : '',
                          ].filter(Boolean).join(' ')
                        : ''
                      return (
                        <div key={d.id} class="prod-item">
                          <span>
                            Distrito: {d.name} (Custo {d.cost}{adjStr ? ` · Adj ${adjStr}` : ''})
                          </span>
                          <button
                            class="btn btn-primary"
                            disabled={!bestTile}
                            style={{ padding: '3px 8px', fontSize: '0.78rem' }}
                            onClick={() =>
                              bestTile &&
                              dispatchCommand({
                                type: 'SET_PRODUCTION',
                                playerId: humanPlayer.id,
                                cityId: selectedCity.id,
                                kind: 'district',
                                itemId: d.id,
                                targetCoord: bestTile,
                              })
                            }
                          >
                            {bestTile ? 'Erguer' : 'Sem hex'}
                          </button>
                        </div>
                      )
                    })}
                  {data.wonderList
                    .filter(w => w.era <= state.maxEra && (!w.requiredTech || humanPlayer.completedTechs.includes(w.requiredTech)))
                    .map(w => {
                      const elig = canBuildWonderInCity(state, selectedCity, w.id, data)
                      return (
                        <div key={w.id} class="prod-item">
                          <div>
                            <strong>Maravilha: {w.name}</strong> (Custo {w.cost})
                            <div style={{ fontSize: '0.72rem', color: '#5c4128' }}>{w.globalEffect}</div>
                          </div>
                          <button
                            class="btn btn-gold"
                            disabled={!elig.ok}
                            title={elig.reason ?? w.globalEffect}
                            style={{ padding: '3px 8px', fontSize: '0.78rem' }}
                            onClick={() =>
                              dispatchCommand({
                                type: 'SET_PRODUCTION',
                                playerId: humanPlayer.id,
                                cityId: selectedCity.id,
                                kind: 'wonder',
                                itemId: w.id,
                              })
                            }
                          >
                            {elig.ok ? 'Construir' : 'Indisp.'}
                          </button>
                        </div>
                      )
                    })}
                </div>
              </div>
            )}

            {selectedTile && !selectedUnit && !selectedCity && !selectedFreePeople && (
              <div>
                <div class="context-header">
                  <span class="context-title">{data.biomes[selectedTile.biome]?.name ?? selectedTile.biome}</span>
                  <span>({selectedTile.q}, {selectedTile.r})</span>
                </div>
                <div class="stat-row">
                  <span>Relevo: {selectedTile.relief}</span>
                  {selectedTile.resource && <span>Recurso: {data.resources[selectedTile.resource]?.name ?? selectedTile.resource}</span>}
                  {selectedTile.improvement && <span>Melhoria: {selectedTile.improvement}</span>}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              class="btn"
              onClick={() => {
                const cap = humanCities[0]
                if (cap) scene.focusOnCoord(cap.coord)
              }}
            >
              Capital
            </button>
            <button class="btn" onClick={() => setScreen('title')}>Menu</button>
          </div>
        )}

        <Minimap state={state} viewerPlayerId={humanPlayer.id} data={data} onFocus={c => scene.focusOnCoord(c)} />
      </div>

      {/* Modal de Tecnologias */}
      {showTechModal && (
        <div class="modal-backdrop" onClick={() => setShowTechModal(false)}>
          <div class="panel-paper modal-card" onClick={e => e.stopPropagation()}>
            <div class="context-header">
              <span class="context-title">Árvore de Tecnologias (Era {humanPlayer.era}/{state.maxEra})</span>
              <button class="btn" onClick={() => setShowTechModal(false)}>Fechar</button>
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
                        <div style={{ fontSize: '0.78rem', color: '#5a432d' }}>{tech.effectDescription}</div>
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
          </div>
        </div>
      )}

      {/* Modal de Diplomacia */}
      {showDiplomacyModal && (
        <div class="modal-backdrop" onClick={() => setShowDiplomacyModal(false)}>
          <div class="panel-paper modal-card" onClick={e => e.stopPropagation()}>
            <div class="context-header">
              <span class="context-title">Diplomacia entre Estados</span>
              <button class="btn" onClick={() => setShowDiplomacyModal(false)}>Fechar</button>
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
                        <strong>{other.name}</strong> {!other.alive ? '(Eliminada)' : `(Pontos: ${other.score} · Era ${other.era})`}
                        <div style={{ marginTop: 4 }}>
                          <span class={`badge-status ${badgeClass}`}>{rel.toUpperCase()}</span>
                          {(humanPlayer.diplomacy[other.id]?.peaceCooldown ?? 0) > 0 && (
                            <span style={{ marginLeft: 6, fontSize: '0.74rem', color: '#5c4128' }}>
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
                              style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'guerra' })}
                            >
                              Declarar Guerra
                            </button>
                          ) : (
                            <button
                              class="btn btn-primary"
                              style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'paz' })}
                            >
                              Propor Paz
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'fronteiras_abertas' && rel !== 'alianca' && (
                            <button
                              class="btn"
                              style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'fronteiras' })}
                            >
                              Fronteiras
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'acordo_comercial' && rel !== 'alianca' && (
                            <button
                              class="btn"
                              style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                              onClick={() => dispatchCommand({ type: 'DIPLOMACY_ACTION', playerId: humanPlayer.id, targetPlayerId: other.id, action: 'comercio' })}
                            >
                              Comércio (+2o)
                            </button>
                          )}
                          {rel !== 'guerra' && rel !== 'alianca' && (
                            <button
                              class="btn btn-gold"
                              style={{ padding: '4px 8px', fontSize: '0.78rem' }}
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
          </div>
        </div>
      )}

      {/* Modal de Salvar / Carregar */}
      {showSaveModal && (
        <div class="modal-backdrop" onClick={() => setShowSaveModal(false)}>
          <div class="panel-paper modal-card" onClick={e => e.stopPropagation()}>
            <div class="context-header">
              <span class="context-title">Salvar e Carregar (IndexedDB)</span>
              <button class="btn" onClick={() => setShowSaveModal(false)}>Fechar</button>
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
                    <div style={{ fontSize: '0.76rem', color: '#5a432d' }}>
                      Turno {slot.turn} · Era {slot.era} · {new Date(slot.savedAt).toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button class="btn btn-primary" onClick={() => void loadFromSlot(slot.id)}>Carregar</button>
                    <button class="btn btn-danger" onClick={() => void deleteSaveSlot(slot.id).then(refreshSaves)}>Excluir</button>
                  </div>
                </div>
              ))}
              {saves.length === 0 && <div style={{ fontSize: '0.84rem', color: '#5a432d' }}>Nenhum salvamento gravado ainda.</div>}
            </div>
          </div>
        </div>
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
        <div class="modal-backdrop" onClick={() => setOpeningScenario(null)}>
          <div class="panel-paper modal-card" style={{ maxWidth: 620, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
            <div class="cordel-border" style={{ padding: 14, marginBottom: 12 }}>
              <div style={{ fontSize: '0.78rem', letterSpacing: '0.1em', color: '#7a4b1b' }}>{openingScenario.period}</div>
              <h2 style={{ fontSize: '1.55rem', margin: '4px 0 10px' }}>{openingScenario.name}</h2>
              <div style={{ fontStyle: 'italic', lineHeight: 1.6, fontSize: '0.95rem', color: '#2b1d12' }}>
                {openingScenario.openingCordel?.map((line, i) => <div key={i}>{line}</div>)}
              </div>
            </div>
            {openingScenario.objectives && openingScenario.objectives.length > 0 && (
              <div style={{ textAlign: 'left', fontSize: '0.82rem', marginBottom: 12 }}>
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
          </div>
        </div>
      )}

      {/* Tela de Vitória / Derrota: Primeira Página da Gazeta de Pindorama + Cordel de 4 Estrofes + Replay */}
      {state.phase === 'ended' && (() => {
        const chronicle = generateEndgameChronicle(state, data)
        const activeScenario = data.scenarios[state.scenarioId]
        const earnedStars = activeScenario?.kind === 'campanha' ? computeEarnedStars(state, activeScenario, data) : 0
        const nextChapter = activeScenario?.chapterNumber
          ? data.scenarioList.find(s => s.kind === 'campanha' && s.chapterNumber === activeScenario.chapterNumber! + 1)
          : undefined
        const whatIfVariant = activeScenario?.whatIfVariantId ? data.scenarios[activeScenario.whatIfVariantId] : undefined
        return (
          <div class="modal-backdrop" data-screen="victory" data-active="true">
            <div class="panel-paper modal-card" style={{ maxWidth: 740, textAlign: 'left' }}>
              <div style={{ borderTop: '4px double #2b1d12', borderBottom: '2px solid #2b1d12', padding: '6px 0', textAlign: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: '0.72rem', letterSpacing: '0.16em', color: '#5c4128' }}>{chronicle.editionLabel}</div>
                <h2 style={{ fontSize: '1.75rem', letterSpacing: '0.08em', margin: '2px 0' }}>{chronicle.paperName}</h2>
              </div>

              <h3 style={{ fontSize: '1.22rem', textAlign: 'center', marginBottom: 4, color: '#24150a' }}>{chronicle.headline}</h3>
              <p style={{ textAlign: 'center', fontSize: '0.84rem', color: '#5a432d', marginBottom: 10 }}>{chronicle.subheadline}</p>
              <p style={{ fontSize: '0.84rem', lineHeight: 1.5, marginBottom: 12 }}>{chronicle.leadParagraph}</p>

              {lastGuerraNotice && (
                <div
                  style={{
                    padding: '7px 10px',
                    marginBottom: 10,
                    borderRadius: 6,
                    background: '#e9f6ec',
                    border: '1px solid #2b7a42',
                    fontSize: '0.8rem',
                    color: '#1b4f2b',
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
                      borderRadius: 8,
                      background: '#f7efe0',
                      border: '1px solid #b5925d',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', marginBottom: 4 }}>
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
                <div style={{ padding: 10, marginBottom: 12, background: 'rgba(139,90,43,0.1)', borderRadius: 6, border: '1px solid rgba(76,47,25,0.35)', fontSize: '0.8rem', lineHeight: 1.48 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong>Ficha Histórica · {activeScenario.historicalSheet.date}</strong>
                    {activeScenario.kind === 'campanha' && (
                      <span style={{ color: '#b57b11', fontWeight: 700, fontSize: '0.95rem' }}>
                        {'★'.repeat(earnedStars)}{'☆'.repeat(3 - earnedStars)}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#5a432d', marginBottom: 4 }}>
                    <strong>Personagens históricos:</strong> {activeScenario.historicalSheet.figures.join(', ')}
                  </div>
                  <div><strong>O que aconteceu de fato:</strong> {activeScenario.historicalSheet.whatHappened}</div>
                </div>
              )}

              <div class="cordel-border" style={{ padding: 10, marginBottom: 12, background: 'rgba(255,248,230,0.75)' }}>
                <div style={{ fontWeight: 700, textAlign: 'center', marginBottom: 8 }}>{chronicle.cordelTitle}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: '0.78rem', lineHeight: 1.45, fontStyle: 'italic' }}>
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
                      <span>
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
                <button class="btn btn-primary" onClick={() => startMatch({ seed: `pindorama-${Date.now()}` })}>
                  Nova Partida
                </button>
                <button class="btn" onClick={() => setScreen('title')}>Menu Principal</button>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
