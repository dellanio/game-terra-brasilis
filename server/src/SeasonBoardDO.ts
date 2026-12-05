import {
  computeWeightedStateScore,
  createDailyScenario,
  getTodayUtcDateKey,
  loadGameData,
} from '../../src/core'

export interface WorkerDurableStorage {
  get<T>(key: string): Promise<T | undefined>
  put<T>(key: string, value: T): Promise<void>
}

export interface WorkerDurableState {
  storage: WorkerDurableStorage
}

interface StoredSeason {
  seasonNumber: number
  entries: Record<string, { rawPoints: number; activePlayers: number; playerIds: string[] }>
}

interface DailyEntry {
  playerName: string
  heartStateId: string
  tribeId: string
  score: number
  turnsUsed: number
  won: boolean
  gridPreview: string
  submittedAt: string
}

function getSeasonWindow(seasonDays = 28): {
  seasonNumber: number
  startsAt: string
  endsAt: string
  daysRemaining: number
} {
  const epochMs = Date.UTC(2026, 0, 5, 0, 0, 0)
  const seasonMs = seasonDays * 24 * 60 * 60 * 1000
  const now = Date.now()
  const idx = Math.floor(Math.max(0, now - epochMs) / seasonMs)
  const startMs = epochMs + idx * seasonMs
  const endMs = startMs + seasonMs
  return {
    seasonNumber: idx + 1,
    startsAt: new Date(startMs).toISOString().slice(0, 10),
    endsAt: new Date(endMs).toISOString().slice(0, 10),
    daysRemaining: Math.max(1, Math.ceil((endMs - now) / (24 * 60 * 60 * 1000))),
  }
}

export class SeasonBoardDO {
  private readonly data = loadGameData()

  constructor(private readonly state: WorkerDurableState) {}

  private async getOrInitSeason(): Promise<StoredSeason> {
    const win = getSeasonWindow()
    const key = `season_${win.seasonNumber}`
    const existing = await this.state.storage.get<StoredSeason>(key)
    if (existing) return existing

    const entries: StoredSeason['entries'] = {}
    for (const tribe of this.data.tribeList) {
      entries[tribe.id] = { rawPoints: 0, activePlayers: 0, playerIds: [] }
    }
    const created: StoredSeason = { seasonNumber: win.seasonNumber, entries }
    await this.state.storage.put(key, created)
    return created
  }

  private formatLeaderboard(season: StoredSeason) {
    const win = getSeasonWindow()
    const list = this.data.tribeList.map(tribe => {
      const e = season.entries[tribe.id] ?? { rawPoints: 0, activePlayers: 0, playerIds: [] }
      const activePlayers = Math.max(1, e.activePlayers)
      return {
        tribeId: tribe.id,
        stateName: tribe.name,
        uf: tribe.code,
        color: tribe.primaryColor,
        rawPoints: e.rawPoints,
        activePlayers: e.activePlayers,
        weightedScore: e.rawPoints > 0 ? computeWeightedStateScore(e.rawPoints, activePlayers) : 0,
      }
    })
    list.sort((a, b) => b.weightedScore - a.weightedScore || b.rawPoints - a.rawPoints)
    const standings = list.map((item, idx) => ({
      ...item,
      rank: idx + 1,
      badge: idx === 0 ? 'campeao' : idx === 1 ? 'vice' : idx === list.length - 1 ? 'lanterna' : null,
    }))
    return {
      seasonNumber: season.seasonNumber,
      seasonName: `Temporada ${season.seasonNumber} — Guerra dos Estados`,
      startsAt: win.startsAt,
      endsAt: win.endsAt,
      daysRemaining: win.daysRemaining,
      standings,
      champion: standings[0]!,
      runnerUp: standings[1]!,
      lanterna: standings[standings.length - 1]!,
      source: 'remote',
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/ranking/season' && request.method === 'GET') {
      const season = await this.getOrInitSeason()
      return Response.json(this.formatLeaderboard(season))
    }

    if (url.pathname === '/ranking/submit' && request.method === 'POST') {
      const body = (await request.json()) as {
        heartStateId?: string
        playerName?: string
        points?: number
      }
      const stateId = body.heartStateId && this.data.tribes[body.heartStateId] ? body.heartStateId : null
      if (!stateId) {
        return Response.json({ error: 'Estado de coração inválido.' }, { status: 400 })
      }
      const points = Math.max(0, Math.min(800, Math.round(Number(body.points ?? 0))))
      const season = await this.getOrInitSeason()
      const slot = season.entries[stateId] ?? { rawPoints: 0, activePlayers: 0, playerIds: [] }
      const playerKey = String(body.playerName ?? 'anon').trim().toLowerCase().slice(0, 24)
      if (!slot.playerIds.includes(playerKey)) {
        slot.playerIds.push(playerKey)
        slot.activePlayers = slot.playerIds.length
      }
      slot.rawPoints += points
      season.entries[stateId] = slot
      await this.state.storage.put(`season_${season.seasonNumber}`, season)
      return Response.json(this.formatLeaderboard(season))
    }

    const dailyMatch = url.pathname.match(/^\/daily\/(\d{4}-\d{2}-\d{2})(\/submit)?$/)
    if (dailyMatch) {
      const dateKey = dailyMatch[1] ?? getTodayUtcDateKey()
      const isSubmit = Boolean(dailyMatch[2])
      const scenario = createDailyScenario(dateKey, this.data)
      const storageKey = `daily_${dateKey}`
      const entries = (await this.state.storage.get<DailyEntry[]>(storageKey)) ?? []

      if (!isSubmit && request.method === 'GET') {
        const ranked = [...entries]
          .sort((a, b) => b.score - a.score || a.turnsUsed - b.turnsUsed)
          .slice(0, 100)
          .map((e, idx) => ({ ...e, rank: idx + 1 }))
        return Response.json(ranked)
      }

      if (isSubmit && request.method === 'POST') {
        const body = (await request.json()) as Partial<DailyEntry>
        const nextEntry: DailyEntry = {
          playerName: String(body.playerName ?? 'Comandante').trim().slice(0, 24) || 'Comandante',
          heartStateId: body.heartStateId && this.data.tribes[body.heartStateId] ? body.heartStateId : scenario.playerTribeId!,
          tribeId: scenario.playerTribeId!,
          score: Math.max(0, Math.min(5000, Math.round(Number(body.score ?? 0)))),
          turnsUsed: Math.max(1, Math.min(30, Math.round(Number(body.turnsUsed ?? 30)))),
          won: Boolean(body.won),
          gridPreview: String(body.gridPreview ?? '').slice(0, 200),
          submittedAt: new Date().toISOString(),
        }
        const nextList = [...entries, nextEntry]
          .sort((a, b) => b.score - a.score || a.turnsUsed - b.turnsUsed)
          .slice(0, 200)
        await this.state.storage.put(storageKey, nextList)
        return Response.json(nextList.slice(0, 100).map((e, idx) => ({ ...e, rank: idx + 1 })))
      }
    }

    return Response.json({ error: 'Rota não encontrada em SeasonBoardDO.' }, { status: 404 })
  }
}
