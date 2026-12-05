import { createDailyScenario, getTodayUtcDateKey, loadGameData } from '../core'
import type { Command, GameData } from '../core'
import { LocalDailyService, LocalMatchService, LocalRankingService } from './localServices'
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
  RoomStateSnapshot,
  RoomSummary,
  SeasonLeaderboard,
} from './types'

async function apiJson<T>(baseUrl: string, path: string, init?: RequestInit): Promise<T> {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText)
    throw new Error(`Erro HTTP ${res.status}: ${errText}`)
  }
  return (await res.json()) as T
}

export class RemoteRankingService implements RankingService {
  readonly mode = 'remote' as const
  private localFallback: LocalRankingService

  constructor(private readonly baseUrl: string, data?: GameData) {
    this.localFallback = new LocalRankingService(data)
  }

  getProfile(): Promise<PlayerProfile> {
    return this.localFallback.getProfile()
  }

  saveProfile(update: { displayName?: string; heartStateId?: string }): Promise<PlayerProfile> {
    return this.localFallback.saveProfile(update)
  }

  async getCurrentSeason(): Promise<SeasonLeaderboard> {
    try {
      return await apiJson<SeasonLeaderboard>(this.baseUrl, '/api/ranking/season')
    } catch {
      return this.localFallback.getCurrentSeason()
    }
  }

  async submitMatchResult(input: GuerraSubmissionInput): Promise<SeasonLeaderboard> {
    await this.localFallback.submitMatchResult(input)
    try {
      return await apiJson<SeasonLeaderboard>(this.baseUrl, '/api/ranking/submit', {
        method: 'POST',
        body: JSON.stringify(input),
      })
    } catch {
      return this.localFallback.getCurrentSeason()
    }
  }
}

export class RemoteDailyService implements DailyService {
  readonly mode = 'remote' as const
  private data: GameData
  private localFallback: LocalDailyService

  constructor(private readonly baseUrl: string, data?: GameData) {
    this.data = data ?? loadGameData()
    this.localFallback = new LocalDailyService(this.data)
  }

  async getDailyChallenge(dateKey?: string): Promise<DailyChallengeInfo> {
    const key = dateKey ?? getTodayUtcDateKey()
    const scenario = createDailyScenario(key, this.data)
    const board = await this.getDailyLeaderboard(key)
    return {
      dateKey: key,
      scenario,
      attemptsToday: board.filter(e => e.isMe).length,
      playerBestScore: null,
      source: 'remote',
    }
  }

  async getDailyLeaderboard(dateKey?: string): Promise<DailyScoreEntry[]> {
    const key = dateKey ?? getTodayUtcDateKey()
    try {
      return await apiJson<DailyScoreEntry[]>(this.baseUrl, `/api/daily/${encodeURIComponent(key)}`)
    } catch {
      return this.localFallback.getDailyLeaderboard(key)
    }
  }

  async submitDailyScore(entry: DailyScoreSubmission): Promise<DailyScoreEntry[]> {
    await this.localFallback.submitDailyScore(entry)
    try {
      return await apiJson<DailyScoreEntry[]>(
        this.baseUrl,
        `/api/daily/${encodeURIComponent(entry.dateKey)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify(entry),
        },
      )
    } catch {
      return this.localFallback.getDailyLeaderboard(entry.dateKey)
    }
  }
}

export class RemoteMatchService implements MatchService {
  readonly mode = 'remote' as const
  private localFallback: LocalMatchService

  constructor(private readonly baseUrl: string, data?: GameData) {
    this.localFallback = new LocalMatchService(data)
  }

  async createRoom(options: CreateRoomOptions): Promise<RoomStateSnapshot> {
    return apiJson<RoomStateSnapshot>(this.baseUrl, '/api/rooms', {
      method: 'POST',
      body: JSON.stringify(options),
    })
  }

  async getRoom(roomId: string): Promise<RoomStateSnapshot | null> {
    try {
      return await apiJson<RoomStateSnapshot>(this.baseUrl, `/api/rooms/${encodeURIComponent(roomId)}`)
    } catch {
      return null
    }
  }

  async joinRoom(roomId: string, playerName: string, tribeId?: string): Promise<RoomStateSnapshot> {
    return apiJson<RoomStateSnapshot>(this.baseUrl, `/api/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      body: JSON.stringify({ playerName, tribeId }),
    })
  }

  async submitCommand(roomId: string, playerToken: string, command: Command): Promise<RoomCommandResponse> {
    return apiJson<RoomCommandResponse>(this.baseUrl, `/api/rooms/${encodeURIComponent(roomId)}/command`, {
      method: 'POST',
      body: JSON.stringify({ playerToken, command }),
    })
  }

  listMyRooms(): Promise<RoomSummary[]> {
    return this.localFallback.listMyRooms()
  }

  exportRoomShareCode(roomId: string): Promise<string | null> {
    return this.localFallback.exportRoomShareCode(roomId)
  }

  importRoomShareCode(encoded: string): Promise<RoomStateSnapshot | null> {
    return this.localFallback.importRoomShareCode(encoded)
  }
}
