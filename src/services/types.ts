import type { Command, DifficultyLevel, GameState, ScenarioDef } from '../core'

export interface PlayerProfile {
  readonly id: string
  readonly displayName: string
  readonly heartStateId: string // Estado de coração (uma das 27 tribos)
  readonly matchesWon: number
  readonly totalPointsContributed: number
  readonly championBadges: string[] // temporadas vencidas pelo estado de coração
  readonly createdAt: string
}

export interface StateSeasonStanding {
  readonly tribeId: string
  readonly stateName: string
  readonly uf: string
  readonly color: string
  readonly rawPoints: number
  readonly activePlayers: number
  readonly weightedScore: number
  readonly rank: number
  readonly badge: 'campeao' | 'vice' | 'lanterna' | null
}

export interface SeasonLeaderboard {
  readonly seasonNumber: number
  readonly seasonName: string
  readonly startsAt: string
  readonly endsAt: string
  readonly daysRemaining: number
  readonly standings: StateSeasonStanding[]
  readonly champion: StateSeasonStanding
  readonly runnerUp: StateSeasonStanding
  readonly lanterna: StateSeasonStanding
  readonly source: 'local' | 'remote'
}

export interface GuerraSubmissionInput {
  readonly heartStateId: string
  readonly playerName: string
  readonly playedTribeId: string
  readonly points: number
  readonly won: boolean
  readonly rivalryBonus: boolean
  readonly mode: string
}

export interface RankingService {
  readonly mode: 'local' | 'remote'
  getProfile(): Promise<PlayerProfile>
  saveProfile(update: { displayName?: string; heartStateId?: string }): Promise<PlayerProfile>
  getCurrentSeason(): Promise<SeasonLeaderboard>
  submitMatchResult(input: GuerraSubmissionInput): Promise<SeasonLeaderboard>
}

export interface DailyChallengeInfo {
  readonly dateKey: string
  readonly scenario: ScenarioDef
  readonly attemptsToday: number
  readonly playerBestScore: number | null
  readonly source: 'local' | 'remote'
}

export interface DailyScoreEntry {
  readonly rank: number
  readonly playerName: string
  readonly heartStateId: string
  readonly tribeId: string
  readonly score: number
  readonly turnsUsed: number
  readonly won: boolean
  readonly gridPreview: string
  readonly submittedAt: string
  readonly isMe?: boolean
}

export interface DailyScoreSubmission {
  readonly dateKey: string
  readonly playerName: string
  readonly heartStateId: string
  readonly tribeId: string
  readonly score: number
  readonly turnsUsed: number
  readonly won: boolean
  readonly gridPreview: string
}

export interface DailyService {
  readonly mode: 'local' | 'remote'
  getDailyChallenge(dateKey?: string): Promise<DailyChallengeInfo>
  getDailyLeaderboard(dateKey?: string): Promise<DailyScoreEntry[]>
  submitDailyScore(entry: DailyScoreSubmission): Promise<DailyScoreEntry[]>
}

export type RoomTurnMode = 'ao_vivo' | 'assincrono'

export interface RoomSeat {
  readonly seatIndex: number
  readonly playerId: string // p0, p1, ...
  readonly playerName: string
  readonly tribeId: string
  readonly joined: boolean
  readonly isAi: boolean
  readonly lastActiveAt: string | null
}

export interface RoomSummary {
  readonly roomId: string
  readonly name: string
  readonly turnMode: RoomTurnMode
  readonly status: 'aguardando' | 'em_andamento' | 'encerrada'
  readonly maxHumans: number
  readonly joinedHumans: number
  readonly turn: number
  readonly activeSeatIndex: number
  readonly activePlayerName: string
  readonly isYourTurn: boolean
  readonly yourSeatIndex: number | null
  readonly shareUrl: string
  readonly updatedAt: string
  readonly source: 'local' | 'remote'
}

export interface RoomStateSnapshot {
  readonly summary: RoomSummary
  readonly seats: RoomSeat[]
  readonly state: GameState
  readonly playerToken?: string
}

export interface CreateRoomOptions {
  readonly hostName: string
  readonly hostTribeId: string
  readonly maxHumans: number
  readonly aiCount: number
  readonly turnMode: RoomTurnMode
  readonly mapType: 'aleatorio' | 'brasil_historico'
  readonly difficulty?: DifficultyLevel
}

export interface RoomCommandResponse {
  readonly ok: boolean
  readonly error?: string
  readonly snapshot?: RoomStateSnapshot
}

export interface MatchService {
  readonly mode: 'local' | 'remote'
  createRoom(options: CreateRoomOptions): Promise<RoomStateSnapshot>
  getRoom(roomId: string): Promise<RoomStateSnapshot | null>
  joinRoom(roomId: string, playerName: string, tribeId?: string): Promise<RoomStateSnapshot>
  submitCommand(roomId: string, playerToken: string, command: Command): Promise<RoomCommandResponse>
  listMyRooms(): Promise<RoomSummary[]>
  exportRoomShareCode(roomId: string): Promise<string | null>
  importRoomShareCode(encoded: string): Promise<RoomStateSnapshot | null>
}
