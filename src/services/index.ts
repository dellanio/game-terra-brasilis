import type { GameData } from '../core'
import { LocalDailyService, LocalMatchService, LocalRankingService } from './localServices'
import { RemoteDailyService, RemoteMatchService, RemoteRankingService } from './remoteServices'
import type { DailyService, MatchService, RankingService } from './types'

export * from './types'
export {
  buildLeaderboardFromEntries,
  LocalDailyService,
  LocalMatchService,
  LocalRankingService,
  sanitizeDisplayName,
} from './localServices'
export { RemoteDailyService, RemoteMatchService, RemoteRankingService } from './remoteServices'

export interface OnlineServicesBundle {
  readonly ranking: RankingService
  readonly daily: DailyService
  readonly match: MatchService
  readonly mode: 'local' | 'remote'
  readonly apiBaseUrl: string | null
}

export function createOnlineServices(data?: GameData, overrideBaseUrl?: string): OnlineServicesBundle {
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL
      : undefined
  const envUrl = overrideBaseUrl ?? metaEnv ?? ''
  const baseUrl = envUrl.trim()

  if (baseUrl.length > 0) {
    return {
      ranking: new RemoteRankingService(baseUrl, data),
      daily: new RemoteDailyService(baseUrl, data),
      match: new RemoteMatchService(baseUrl, data),
      mode: 'remote',
      apiBaseUrl: baseUrl,
    }
  }

  return {
    ranking: new LocalRankingService(data),
    daily: new LocalDailyService(data),
    match: new LocalMatchService(data),
    mode: 'local',
    apiBaseUrl: null,
  }
}
