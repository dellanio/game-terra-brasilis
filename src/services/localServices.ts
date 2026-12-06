import {
  applyCommand,
  computeWeightedStateScore,
  createDailyScenario,
  createGameFromScenario,
  getTodayUtcDateKey,
  hashSeed,
  loadGameData,
  nextInt,
  runAllPendingAiTurns,
} from '../core'
import type { Command, GameData, GameState, ScenarioDef } from '../core'
import type {
  CreateRoomOptions,
  DailyChallengeInfo,
  DailyScoreEntry,
  DailyScoreSubmission,
  DailyService,
  GuerraSubmissionInput,
  MatchService,
  PlayerProfile,
  RankingService,
  RoomCommandResponse,
  RoomSeat,
  RoomStateSnapshot,
  RoomSummary,
  SeasonLeaderboard,
  StateSeasonStanding,
} from './types'

const PROFILE_KEY = 'terra_brasilis_profile_v1'
const SEASON_KEY = 'terra_brasilis_season_v1'
const DAILY_KEY_PREFIX = 'terra_brasilis_daily_scores_v1_'
const ROOMS_KEY = 'terra_brasilis_rooms_v1'
const ROOM_TOKENS_KEY = 'terra_brasilis_room_tokens_v1'

const memStorage = new Map<string, string>()

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key)
  } catch {
    // fallback em memória (Node/SSR)
  }
  return memStorage.get(key) ?? null
}

function storageSet(key: string, val: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, val)
      return
    }
  } catch {
    // fallback em memória
  }
  memStorage.set(key, val)
}

const BLOCKED_WORDS = ['idiota', 'burro', 'otario', 'lixo', 'maldito', 'fdp', 'pqp']

export function sanitizeDisplayName(raw: string): string {
  const cleaned = raw
    .replace(/[<>{}[\]]/g, '')
    .trim()
    .slice(0, 24)
  if (!cleaned) return 'Comandante'
  const lower = cleaned.toLowerCase()
  for (const bad of BLOCKED_WORDS) {
    if (lower.includes(bad)) return 'Comandante'
  }
  return cleaned
}

function getCurrentSeasonWindow(now: Date = new Date()): {
  seasonNumber: number
  startsAt: string
  endsAt: string
  daysRemaining: number
} {
  // Temporadas fixas de 4 semanas (28 dias) ancoradas em 2026-01-05 UTC
  const epochMs = Date.UTC(2026, 0, 5, 0, 0, 0)
  const seasonMs = 28 * 24 * 60 * 60 * 1000
  const elapsed = Math.max(0, now.getTime() - epochMs)
  const seasonIdx = Math.floor(elapsed / seasonMs)
  const startMs = epochMs + seasonIdx * seasonMs
  const endMs = startMs + seasonMs
  const daysRemaining = Math.max(1, Math.ceil((endMs - now.getTime()) / (24 * 60 * 60 * 1000)))
  return {
    seasonNumber: seasonIdx + 1,
    startsAt: new Date(startMs).toISOString().slice(0, 10),
    endsAt: new Date(endMs).toISOString().slice(0, 10),
    daysRemaining,
  }
}

interface StoredSeasonData {
  seasonNumber: number
  entries: Record<string, { rawPoints: number; activePlayers: number }>
}

function buildInitialSeasonEntries(seasonNumber: number, data: GameData): Record<string, { rawPoints: number; activePlayers: number }> {
  // Base populacional simulada realista: estados maiores têm mais jogadores ativos,
  // e a ponderação por sqrt(jogadores) permite que Roraima ou Acre vençam São Paulo.
  const popTier: Record<string, number> = {
    sao_paulo: 420,
    minas_gerais: 230,
    rio_de_janeiro: 210,
    bahia: 170,
    parana: 150,
    rio_grande_do_sul: 145,
    pernambuco: 120,
    ceara: 110,
    para: 95,
    santa_catarina: 90,
    goias: 85,
    maranhao: 78,
    amazonas: 65,
    espirito_santo: 60,
    paraiba: 56,
    mato_grosso: 54,
    rio_grande_do_norte: 52,
    alagoas: 48,
    piaui: 46,
    distrito_federal: 55,
    mato_grosso_do_sul: 45,
    sergipe: 38,
    rondonia: 34,
    tocantins: 32,
    acre: 24,
    amapa: 22,
    roraima: 18,
  }

  let rng = hashSeed(`terra-brasilis-guerra-season-${seasonNumber}`)
  const entries: Record<string, { rawPoints: number; activePlayers: number }> = {}
  for (const tribe of data.tribeList) {
    const activePlayers = popTier[tribe.id] ?? 40
    const r = nextInt(rng, 210, 410)
    rng = r.nextState
    // Pontos brutos proporcionais à raiz dos jogadores ativos com variação sazonal
    const rawPoints = Math.round(r.value * Math.sqrt(activePlayers))
    entries[tribe.id] = { rawPoints, activePlayers }
  }
  return entries
}

export function buildLeaderboardFromEntries(
  seasonNumber: number,
  entries: Record<string, { rawPoints: number; activePlayers: number }>,
  data: GameData,
  source: 'local' | 'remote',
): SeasonLeaderboard {
  const win = getCurrentSeasonWindow()
  const rawList = data.tribeList.map(tribe => {
    const entry = entries[tribe.id] ?? { rawPoints: 0, activePlayers: 1 }
    const weightedScore = computeWeightedStateScore(entry.rawPoints, entry.activePlayers)
    return {
      tribeId: tribe.id,
      stateName: tribe.name,
      uf: tribe.code,
      color: tribe.primaryColor,
      rawPoints: entry.rawPoints,
      activePlayers: entry.activePlayers,
      weightedScore,
    }
  })

  rawList.sort((a, b) => b.weightedScore - a.weightedScore || b.rawPoints - a.rawPoints)

  const standings: StateSeasonStanding[] = rawList.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    badge: idx === 0 ? 'campeao' : idx === 1 ? 'vice' : idx === rawList.length - 1 ? 'lanterna' : null,
  }))

  return {
    seasonNumber,
    seasonName: `Temporada ${seasonNumber} — Guerra dos Estados`,
    startsAt: win.startsAt,
    endsAt: win.endsAt,
    daysRemaining: win.daysRemaining,
    standings,
    champion: standings[0]!,
    runnerUp: standings[1]!,
    lanterna: standings[standings.length - 1]!,
    source,
  }
}

export class LocalRankingService implements RankingService {
  readonly mode = 'local' as const
  private data: GameData

  constructor(data?: GameData) {
    this.data = data ?? loadGameData()
  }

  async getProfile(): Promise<PlayerProfile> {
    const raw = storageGet(PROFILE_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as PlayerProfile
        if (parsed && parsed.heartStateId && this.data.tribes[parsed.heartStateId]) {
          return parsed
        }
      } catch {
        // recria perfil padrão
      }
    }
    const created: PlayerProfile = {
      id: `local_${Math.abs(hashSeed(`${Date.now()}-${Math.random()}`))}`,
      displayName: 'Comandante',
      heartStateId: 'pernambuco',
      matchesWon: 0,
      totalPointsContributed: 0,
      championBadges: [],
      createdAt: new Date().toISOString(),
    }
    storageSet(PROFILE_KEY, JSON.stringify(created))
    return created
  }

  async saveProfile(update: { displayName?: string; heartStateId?: string }): Promise<PlayerProfile> {
    const current = await this.getProfile()
    const next: PlayerProfile = {
      ...current,
      displayName: update.displayName !== undefined ? sanitizeDisplayName(update.displayName) : current.displayName,
      heartStateId:
        update.heartStateId && this.data.tribes[update.heartStateId]
          ? update.heartStateId
          : current.heartStateId,
    }
    storageSet(PROFILE_KEY, JSON.stringify(next))
    return next
  }

  private loadSeasonStore(): StoredSeasonData {
    const win = getCurrentSeasonWindow()
    const raw = storageGet(SEASON_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as StoredSeasonData
        if (parsed && parsed.seasonNumber === win.seasonNumber && parsed.entries) {
          return parsed
        }
      } catch {
        // reinicializa
      }
    }
    const fresh: StoredSeasonData = {
      seasonNumber: win.seasonNumber,
      entries: buildInitialSeasonEntries(win.seasonNumber, this.data),
    }
    storageSet(SEASON_KEY, JSON.stringify(fresh))
    return fresh
  }

  async getCurrentSeason(): Promise<SeasonLeaderboard> {
    const store = this.loadSeasonStore()
    return buildLeaderboardFromEntries(store.seasonNumber, store.entries, this.data, 'local')
  }

  async submitMatchResult(input: GuerraSubmissionInput): Promise<SeasonLeaderboard> {
    const store = this.loadSeasonStore()
    const stateId = this.data.tribes[input.heartStateId] ? input.heartStateId : 'pernambuco'
    const existing = store.entries[stateId] ?? { rawPoints: 0, activePlayers: 1 }
    store.entries[stateId] = {
      rawPoints: existing.rawPoints + Math.max(0, Math.round(input.points)),
      activePlayers: existing.activePlayers,
    }
    storageSet(SEASON_KEY, JSON.stringify(store))

    // Atualiza estatísticas no perfil do jogador
    const profile = await this.getProfile()
    const board = buildLeaderboardFromEntries(store.seasonNumber, store.entries, this.data, 'local')
    const badges = [...profile.championBadges]
    const badgeTag = `T${board.seasonNumber} (${this.data.tribes[stateId]?.code ?? stateId})`
    if (board.champion.tribeId === stateId && !badges.includes(badgeTag)) {
      badges.push(badgeTag)
    }
    const updatedProfile: PlayerProfile = {
      ...profile,
      matchesWon: profile.matchesWon + (input.won ? 1 : 0),
      totalPointsContributed: profile.totalPointsContributed + Math.max(0, Math.round(input.points)),
      championBadges: badges,
    }
    storageSet(PROFILE_KEY, JSON.stringify(updatedProfile))
    return board
  }
}

export class LocalDailyService implements DailyService {
  readonly mode = 'local' as const
  private data: GameData

  constructor(data?: GameData) {
    this.data = data ?? loadGameData()
  }

  private buildSeededDailyEntries(dateKey: string, tribeId: string): DailyScoreEntry[] {
    let rng = hashSeed(`terra-brasilis-daily-board-${dateKey}`)
    const samplePlayers = [
      { name: 'BandeiranteSul', heart: 'rio_grande_do_sul' },
      { name: 'SertaoForte', heart: 'ceara' },
      { name: 'ManausBrava', heart: 'amazonas' },
      { name: 'OuroPretoMG', heart: 'minas_gerais' },
      { name: 'RecifeLivre', heart: 'pernambuco' },
    ]
    const entries: DailyScoreEntry[] = samplePlayers.map(sp => {
      const sc = nextInt(rng, 140, 320)
      rng = sc.nextState
      const tr = nextInt(rng, 18, 30)
      rng = tr.nextState
      return {
        rank: 0,
        playerName: sp.name,
        heartStateId: sp.heart,
        tribeId,
        score: sc.value,
        turnsUsed: tr.value,
        won: sc.value >= 210,
        gridPreview: '🟦🟩🟨🟩🟥⬛',
        submittedAt: `${dateKey}T12:00:00.000Z`,
      }
    })
    return entries
  }

  async getDailyChallenge(dateKey?: string): Promise<DailyChallengeInfo> {
    const key = dateKey ?? getTodayUtcDateKey()
    const scenario = createDailyScenario(key, this.data)
    const board = await this.getDailyLeaderboard(key)
    const mine = board.filter(e => e.isMe)
    return {
      dateKey: key,
      scenario,
      attemptsToday: mine.length,
      playerBestScore: mine.length > 0 ? Math.max(...mine.map(m => m.score)) : null,
      source: 'local',
    }
  }

  async getDailyLeaderboard(dateKey?: string): Promise<DailyScoreEntry[]> {
    const key = dateKey ?? getTodayUtcDateKey()
    const scenario = createDailyScenario(key, this.data)
    const raw = storageGet(DAILY_KEY_PREFIX + key)
    let list: DailyScoreEntry[] = []
    if (raw) {
      try {
        list = JSON.parse(raw) as DailyScoreEntry[]
      } catch {
        list = []
      }
    }
    if (list.length === 0) {
      list = this.buildSeededDailyEntries(key, scenario.playerTribeId!)
      storageSet(DAILY_KEY_PREFIX + key, JSON.stringify(list))
    }
    return [...list]
      .sort((a, b) => b.score - a.score || a.turnsUsed - b.turnsUsed)
      .map((e, idx) => ({ ...e, rank: idx + 1 }))
  }

  async submitDailyScore(entry: DailyScoreSubmission): Promise<DailyScoreEntry[]> {
    const list = await this.getDailyLeaderboard(entry.dateKey)
    const next: DailyScoreEntry[] = [
      ...list,
      {
        rank: 0,
        playerName: sanitizeDisplayName(entry.playerName),
        heartStateId: entry.heartStateId,
        tribeId: entry.tribeId,
        score: entry.score,
        turnsUsed: entry.turnsUsed,
        won: entry.won,
        gridPreview: entry.gridPreview,
        submittedAt: new Date().toISOString(),
        isMe: true,
      },
    ]
      .sort((a, b) => b.score - a.score || a.turnsUsed - b.turnsUsed)
      .slice(0, 50)
      .map((e, idx) => ({ ...e, rank: idx + 1 }))

    storageSet(DAILY_KEY_PREFIX + entry.dateKey, JSON.stringify(next))
    return next
  }
}

interface StoredRoomRecord {
  roomId: string
  name: string
  turnMode: 'ao_vivo' | 'assincrono'
  maxHumans: number
  seats: RoomSeat[]
  seatTokens: Record<number, string>
  state: GameState
  updatedAt: string
}

function getOriginSafe(): string {
  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin
    }
  } catch {
    // Node
  }
  return 'https://terra-brasilis.manus.game'
}

export class LocalMatchService implements MatchService {
  readonly mode = 'local' as const
  private data: GameData
  private channel: BroadcastChannel | null = null

  constructor(data?: GameData) {
    this.data = data ?? loadGameData()
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel('terra_brasilis_rooms_sync')
      }
    } catch {
      this.channel = null
    }
  }

  private loadRooms(): Record<string, StoredRoomRecord> {
    const raw = storageGet(ROOMS_KEY)
    if (!raw) return {}
    try {
      return JSON.parse(raw) as Record<string, StoredRoomRecord>
    } catch {
      return {}
    }
  }

  private saveRooms(rooms: Record<string, StoredRoomRecord>): void {
    storageSet(ROOMS_KEY, JSON.stringify(rooms))
    try {
      this.channel?.postMessage({ type: 'rooms_updated', at: Date.now() })
    } catch {
      // ignora
    }
  }

  private loadMyTokens(): Record<string, { seatIndex: number; token: string }> {
    const raw = storageGet(ROOM_TOKENS_KEY)
    if (!raw) return {}
    try {
      return JSON.parse(raw) as Record<string, { seatIndex: number; token: string }>
    } catch {
      return {}
    }
  }

  private saveMyToken(roomId: string, seatIndex: number, token: string): void {
    const all = this.loadMyTokens()
    all[roomId] = { seatIndex, token }
    storageSet(ROOM_TOKENS_KEY, JSON.stringify(all))
  }

  private toSummary(rec: StoredRoomRecord): RoomSummary {
    const myTok = this.loadMyTokens()[rec.roomId]
    const activeIdx = rec.state.activePlayerIndex
    const activeSeat = rec.seats[activeIdx]
    const status: RoomSummary['status'] =
      rec.state.phase === 'ended'
        ? 'encerrada'
        : rec.seats.filter(s => !s.isAi && s.joined).length >= rec.maxHumans
          ? 'em_andamento'
          : 'aguardando'
    const yourSeatIndex = myTok ? myTok.seatIndex : null
    // Em modo local hotseat/link, se o jogador criou ou entrou na sala, também pode jogar o turno humano ativo
    const isYourTurn =
      rec.state.phase === 'playing' &&
      (yourSeatIndex === activeIdx || (rec.seats[activeIdx] && !rec.seats[activeIdx]!.isAi))

    return {
      roomId: rec.roomId,
      name: rec.name,
      turnMode: rec.turnMode,
      status,
      maxHumans: rec.maxHumans,
      joinedHumans: rec.seats.filter(s => !s.isAi && s.joined).length,
      turn: rec.state.turn,
      activeSeatIndex: activeIdx,
      activePlayerName: activeSeat?.playerName ?? `Jogador ${activeIdx + 1}`,
      isYourTurn,
      yourSeatIndex,
      shareUrl: `${getOriginSafe()}/?sala=${encodeURIComponent(rec.roomId)}`,
      updatedAt: rec.updatedAt,
      source: 'local',
    }
  }

  async createRoom(options: CreateRoomOptions): Promise<RoomStateSnapshot> {
    const codeNum = Math.abs(hashSeed(`${Date.now()}-${Math.random()}`)) % 9000 + 1000
    const roomId = `PIN-${codeNum}`
    const maxHumans = Math.max(2, Math.min(6, options.maxHumans))
    const totalPlayers = Math.min(6, maxHumans + Math.max(0, options.aiCount))
    const aiCount = Math.max(0, totalPlayers - maxHumans)

    const chosenTribes: string[] = [
      this.data.tribes[options.hostTribeId] ? options.hostTribeId : this.data.tribeList[0]!.id,
    ]
    for (const t of this.data.tribeList) {
      if (chosenTribes.length >= totalPlayers) break
      if (!chosenTribes.includes(t.id)) chosenTribes.push(t.id)
    }

    const scenario: ScenarioDef = {
      id: `sala_${roomId}`,
      name: `Sala ${roomId} (${options.turnMode === 'assincrono' ? 'Assíncrona' : 'Ao Vivo'})`,
      description: 'Partida multijogador por link em Terra Brasilis.',
      kind: 'link_async',
      mapType: options.mapType,
      mapWidth: options.mapType === 'brasil_historico' ? 24 : 20,
      mapHeight: options.mapType === 'brasil_historico' ? 26 : 20,
      maxTurns: 80,
      maxEra: 6,
      aiCount: totalPlayers - 1,
      playerTribeId: chosenTribes[0],
      aiTribeIds: chosenTribes.slice(1),
      seed: `room-${roomId}`,
      victoryTypes: ['dominacao', 'economica', 'guardiao', 'pontuacao'],
    }

    const state = createGameFromScenario(
      scenario,
      {
        seed: scenario.seed,
        playerTribeId: chosenTribes[0],
        aiTribeIds: chosenTribes.slice(1),
        difficulty: options.difficulty ?? 'normal',
      },
      this.data,
    )

    // Marca os primeiros maxHumans jogadores como humanos no núcleo (isHuman = true)
    const hostName = sanitizeDisplayName(options.hostName)
    const seats: RoomSeat[] = state.players.map((p, idx) => {
      const isHumanSeat = idx < maxHumans
      const tribeName = this.data.tribes[p.tribeId]?.name ?? p.name
      state.players[idx] = {
        ...p,
        isHuman: isHumanSeat,
        name: idx === 0 ? `${hostName} (${tribeName})` : p.name,
      }
      return {
        seatIndex: idx,
        playerId: p.id,
        playerName: idx === 0 ? hostName : isHumanSeat ? `Vaga ${idx + 1} (Link)` : `IA ${tribeName}`,
        tribeId: p.tribeId,
        joined: idx === 0 || !isHumanSeat,
        isAi: !isHumanSeat,
        lastActiveAt: idx === 0 ? new Date().toISOString() : null,
      }
    })

    const hostToken = `tok_${roomId}_0_${Math.abs(hashSeed(`${roomId}-0-${Date.now()}`))}`
    const rec: StoredRoomRecord = {
      roomId,
      name: `Sala ${roomId} · ${maxHumans}H/${aiCount}IA`,
      turnMode: options.turnMode,
      maxHumans,
      seats,
      seatTokens: { 0: hostToken },
      state,
      updatedAt: new Date().toISOString(),
    }

    const rooms = this.loadRooms()
    rooms[roomId] = rec
    this.saveRooms(rooms)
    this.saveMyToken(roomId, 0, hostToken)

    return {
      summary: this.toSummary(rec),
      seats: rec.seats,
      state: rec.state,
      playerToken: hostToken,
    }
  }

  async getRoom(roomId: string): Promise<RoomStateSnapshot | null> {
    const rooms = this.loadRooms()
    const rec = rooms[roomId]
    if (!rec) return null
    const myTok = this.loadMyTokens()[roomId]
    return {
      summary: this.toSummary(rec),
      seats: rec.seats,
      state: rec.state,
      playerToken: myTok?.token,
    }
  }

  async joinRoom(roomId: string, playerName: string, tribeId?: string): Promise<RoomStateSnapshot> {
    const rooms = this.loadRooms()
    const rec = rooms[roomId]
    if (!rec) {
      throw new Error(`Sala ${roomId} não encontrada neste dispositivo. Se foi criada em outro aparelho sem servidor configurado, cole o Código da Rodada ou configure VITE_API_BASE_URL.`)
    }

    const existingTok = this.loadMyTokens()[roomId]
    const cleanName = sanitizeDisplayName(playerName)
    const openSeat = rec.seats.find(s => !s.isAi && !s.joined)
    if (!openSeat) {
      return {
        summary: this.toSummary(rec),
        seats: rec.seats,
        state: rec.state,
        playerToken: existingTok?.token ?? rec.seatTokens[0],
      }
    }

    const seatIdx = openSeat.seatIndex
    const newToken = `tok_${roomId}_${seatIdx}_${Math.abs(hashSeed(`${roomId}-${seatIdx}-${Date.now()}`))}`
    const player = rec.state.players[seatIdx]
    if (player) {
      const nextTribeId =
        tribeId && this.data.tribes[tribeId] && rec.state.turn === 1 && !rec.state.players.some(p => p.tribeId === tribeId)
          ? tribeId
          : player.tribeId
      const tName = this.data.tribes[nextTribeId]?.name ?? player.name
      rec.state.players[seatIdx] = {
        ...player,
        tribeId: nextTribeId,
        name: `${cleanName} (${tName})`,
      }
      rec.seats[seatIdx] = {
        ...openSeat,
        playerName: cleanName,
        tribeId: nextTribeId,
        joined: true,
        lastActiveAt: new Date().toISOString(),
      }
    }
    rec.seatTokens[seatIdx] = newToken
    rec.updatedAt = new Date().toISOString()
    rooms[roomId] = rec
    this.saveRooms(rooms)
    this.saveMyToken(roomId, seatIdx, newToken)

    return {
      summary: this.toSummary(rec),
      seats: rec.seats,
      state: rec.state,
      playerToken: newToken,
    }
  }

  async submitCommand(roomId: string, playerToken: string, command: Command): Promise<RoomCommandResponse> {
    const rooms = this.loadRooms()
    const rec = rooms[roomId]
    if (!rec) return { ok: false, error: 'Sala não encontrada.' }

    const activePlayer = rec.state.players[rec.state.activePlayerIndex]
    if (!activePlayer) return { ok: false, error: 'Jogador ativo inválido.' }

    // Validação de posse do turno (em modo local hotseat aceita o token do criador ou do assento ativo)
    const expectedToken = rec.seatTokens[rec.state.activePlayerIndex]
    const isHostHotseat = playerToken === rec.seatTokens[0]
    if (expectedToken && playerToken !== expectedToken && !isHostHotseat) {
      return { ok: false, error: 'Ainda não é a sua vez nesta sala.' }
    }

    // Validação estrita pelo núcleo puro src/core
    const res = applyCommand(rec.state, command, this.data)
    if (res.error) {
      return { ok: false, error: res.error }
    }

    let nextState = res.state
    // Executa automaticamente turnos de assentos de IA pendentes até chegar no próximo assento humano
    const aiOut = runAllPendingAiTurns(nextState, this.data)
    nextState = aiOut.state

    rec.state = nextState
    rec.updatedAt = new Date().toISOString()
    const seat = rec.seats[rec.state.activePlayerIndex]
    if (seat) {
      rec.seats[rec.state.activePlayerIndex] = { ...seat, lastActiveAt: rec.updatedAt }
    }
    rooms[roomId] = rec
    this.saveRooms(rooms)

    return {
      ok: true,
      snapshot: {
        summary: this.toSummary(rec),
        seats: rec.seats,
        state: rec.state,
        playerToken,
      },
    }
  }

  async listMyRooms(): Promise<RoomSummary[]> {
    const rooms = this.loadRooms()
    return Object.values(rooms)
      .map(r => this.toSummary(r))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async exportRoomShareCode(roomId: string): Promise<string | null> {
    const rooms = this.loadRooms()
    const rec = rooms[roomId]
    if (!rec) return null
    // Serializa sem histórico de replay para manter o pacote de turno assíncrono leve
    const compact: StoredRoomRecord = {
      ...rec,
      state: { ...rec.state, replay: [], undoSnapshotJson: undefined },
    }
    const json = JSON.stringify(compact)
    return btoa(unescape(encodeURIComponent(json)))
  }

  async importRoomShareCode(encoded: string): Promise<RoomStateSnapshot | null> {
    try {
      const trimmed = encoded.trim()
      const json = decodeURIComponent(escape(atob(trimmed)))
      const rec = JSON.parse(json) as StoredRoomRecord
      if (!rec || !rec.roomId || !rec.state || !Array.isArray(rec.seats)) return null
      const rooms = this.loadRooms()
      rooms[rec.roomId] = rec
      this.saveRooms(rooms)
      const activeIdx = rec.state.activePlayerIndex
      const tok = rec.seatTokens[activeIdx] ?? rec.seatTokens[0]
      if (tok) {
        this.saveMyToken(rec.roomId, activeIdx, tok)
      }
      return {
        summary: this.toSummary(rec),
        seats: rec.seats,
        state: rec.state,
        playerToken: tok,
      }
    } catch {
      return null
    }
  }
}
