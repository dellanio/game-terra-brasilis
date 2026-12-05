import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  buildDailyShareGrid,
  computeGuerraPoints,
  computeWeightedStateScore,
  createDailyScenario,
  createGameFromScenario,
  loadGameData,
  runAllPendingAiTurns,
} from '../src/core'
import {
  LocalDailyService,
  LocalMatchService,
  LocalRankingService,
  sanitizeDisplayName,
} from '../src/services'
import { MatchRoomDO } from '../server/src/MatchRoomDO'
import { SeasonBoardDO } from '../server/src/SeasonBoardDO'
import type { WorkerDurableState } from '../server/src/SeasonBoardDO'

function createMockDurableState(): WorkerDurableState {
  const store = new Map<string, unknown>()
  return {
    storage: {
      async get<T>(key: string): Promise<T | undefined> {
        const v = store.get(key)
        return v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as T)
      },
      async put<T>(key: string, value: T): Promise<void> {
        store.set(key, JSON.parse(JSON.stringify(value)))
      },
    },
  }
}

describe('Marco M7 — Online (Desafio do Dia, Guerra dos Estados, Salas por Link e Backend Edge)', () => {
  const data = loadGameData()

  it('Desafio do Dia gera cenário determinístico de 30 turnos por data UTC e grade hexagonal compartilhável', () => {
    const scA1 = createDailyScenario('2026-12-04', data)
    const scA2 = createDailyScenario('2026-12-04', data)
    const scB = createDailyScenario('2026-12-05', data)

    expect(scA1.maxTurns).toBe(30)
    expect(scA1.kind).toBe('desafio_dia')
    expect(scA1.playerTribeId).toBe(scA2.playerTribeId)
    expect(scA1.aiTribeIds).toEqual(scA2.aiTribeIds)
    expect(scA1.seed).toBe(scA2.seed)
    expect(scA1.seed).not.toBe(scB.seed)

    let state = createGameFromScenario(
      scA1,
      { seed: scA1.seed, playerTribeId: scA1.playerTribeId, aiTribeIds: scA1.aiTribeIds ? [...scA1.aiTribeIds] : undefined },
      data,
    )
    for (let i = 0; i < 3 && state.phase === 'playing'; i += 1) {
      const r = applyCommand(state, { type: 'END_TURN', playerId: 'p0' }, data)
      expect(r.error).toBeUndefined()
      state = runAllPendingAiTurns(r.state, data).state
    }

    const grid = buildDailyShareGrid(state, 'p0', data, 'https://pindorama-kcbjys7n.manus.game/?diario=2026-12-04')
    expect(grid.rows.length).toBe(6)
    expect(grid.rows[0]!.length).toBe(6)
    expect(grid.text).toContain('Desafio do Dia 2026-12-04')
    expect(grid.text).toContain('?diario=2026-12-04')
  })

  it('Guerra dos Estados pondera por jogadores ativos (Roraima pode superar São Paulo) e aplica bônus de rivalidade histórica', async () => {
    // Prova matemática da ponderação: RR com 18 jogadores e 2000 pts supera SP com 420 jogadores e 8000 pts
    const rrWeighted = computeWeightedStateScore(2000, 18)
    const spWeighted = computeWeightedStateScore(8000, 420)
    expect(rrWeighted).toBeGreaterThan(spWeighted)

    expect(sanitizeDisplayName('  <b>Ana</b>  ')).toBe('bAna/b')
    expect(sanitizeDisplayName('idiota123')).toBe('Comandante')

    const ranking = new LocalRankingService(data)
    const profile = await ranking.saveProfile({ displayName: 'Guardiã do Norte', heartStateId: 'roraima' })
    expect(profile.heartStateId).toBe('roraima')
    expect(profile.displayName).toBe('Guardiã do Norte')

    const before = await ranking.getCurrentSeason()
    expect(before.standings.length).toBe(27)
    expect(before.champion.rank).toBe(1)
    expect(before.lanterna.rank).toBe(27)

    // Verifica bônus de rivalidade histórica (+50%) em vitória SP vs RJ
    const scRival = data.scenarios.m1_duelo!
    const stRival = createGameFromScenario(
      scRival,
      { seed: 'm7-rival', playerTribeId: 'sao_paulo', aiTribeIds: ['rio_de_janeiro'] },
      data,
    )
    stRival.phase = 'ended'
    stRival.winnerId = 'p0'
    stRival.players[0]!.score = 200
    const ptsRival = computeGuerraPoints(stRival, 'p0', 'normal', data)
    expect(ptsRival.rivalryBonus).toBe(true)
    expect(ptsRival.points).toBeGreaterThan(200)

    const after = await ranking.submitMatchResult({
      heartStateId: 'roraima',
      playerName: profile.displayName,
      playedTribeId: 'sao_paulo',
      points: 5000,
      won: true,
      rivalryBonus: true,
      mode: 'padrao',
    })
    const rrAfter = after.standings.find(s => s.tribeId === 'roraima')!
    expect(rrAfter.rank).toBe(1)
    expect(after.champion.tribeId).toBe('roraima')
  })

  it('Desafio do Dia registra e ordena pontuações no DailyService local', async () => {
    const daily = new LocalDailyService(data)
    const info = await daily.getDailyChallenge('2026-12-04')
    expect(info.dateKey).toBe('2026-12-04')
    const board = await daily.submitDailyScore({
      dateKey: '2026-12-04',
      playerName: 'CampeaoBR',
      heartStateId: 'bahia',
      tribeId: info.scenario.playerTribeId!,
      score: 999,
      turnsUsed: 22,
      won: true,
      gridPreview: '🟩🟩🟨🟩🟦⬛',
    })
    expect(board[0]!.playerName).toBe('CampeaoBR')
    expect(board[0]!.rank).toBe(1)
  })

  it('Partida por Link e Modo Assíncrono valida comandos via src/core e exporta/importa código da rodada', async () => {
    const match = new LocalMatchService(data)
    const created = await match.createRoom({
      hostName: 'Maria',
      hostTribeId: 'pernambuco',
      maxHumans: 2,
      aiCount: 1,
      turnMode: 'assincrono',
      mapType: 'aleatorio',
    })
    expect(created.summary.roomId).toMatch(/^PIN-\d{4}$/)
    expect(created.summary.shareUrl).toContain(`?sala=${created.summary.roomId}`)
    expect(created.seats.filter(s => !s.isAi).length).toBe(2)

    // Jogador 2 entra sem cadastro via código da sala
    const joined = await match.joinRoom(created.summary.roomId, 'João', 'bahia')
    expect(joined.summary.joinedHumans).toBe(2)
    expect(joined.summary.status).toBe('em_andamento')
    expect(joined.playerToken).toBeTruthy()

    // Anfitrião encerra turno -> vez passa para o Jogador 2 humano
    const end1 = await match.submitCommand(created.summary.roomId, created.playerToken!, {
      type: 'END_TURN',
      playerId: 'p0',
    })
    expect(end1.ok).toBe(true)
    expect(end1.snapshot!.state.activePlayerIndex).toBe(1)

    // Exporta e reimporta código compacto da rodada (compartilhamento offline/WhatsApp)
    const code = await match.exportRoomShareCode(created.summary.roomId)
    expect(code && code.length).toBeGreaterThan(50)
    const restored = await match.importRoomShareCode(code!)
    expect(restored).not.toBeNull()
    expect(restored!.summary.roomId).toBe(created.summary.roomId)
    expect(restored!.state.activePlayerIndex).toBe(1)
  })

  it('Backend Cloudflare Durable Objects (MatchRoomDO + SeasonBoardDO) valida comandos com src/core e rejeita jogadas fora da vez', async () => {
    const roomDO = new MatchRoomDO(createMockDurableState())
    const createRes = await roomDO.fetch(
      new Request('https://room.internal/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: 'PIN-9001',
          hostName: 'AnfitriaoDO',
          hostTribeId: 'amazonas',
          maxHumans: 2,
          aiCount: 1,
          turnMode: 'assincrono',
          mapType: 'aleatorio',
        }),
      }),
    )
    expect(createRes.status).toBe(200)
    const created = (await createRes.json()) as { playerToken: string; summary: { roomId: string } }
    expect(created.summary.roomId).toBe('PIN-9001')

    const joinRes = await roomDO.fetch(
      new Request('https://room.internal/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName: 'ConvidadoDO', tribeId: 'para' }),
      }),
    )
    expect(joinRes.status).toBe(200)
    const joined = (await joinRes.json()) as { playerToken: string }

    // Convidado tenta jogar na vez do Anfitrião -> rejeitado com 403
    const outOfTurn = await roomDO.fetch(
      new Request('https://room.internal/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerToken: joined.playerToken,
          command: { type: 'END_TURN', playerId: 'p1' },
        }),
      }),
    )
    expect(outOfTurn.status).toBe(403)

    // Anfitrião envia comando válido -> aceito e passa para p1
    const okCmd = await roomDO.fetch(
      new Request('https://room.internal/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerToken: created.playerToken,
          command: { type: 'END_TURN', playerId: 'p0' },
        }),
      }),
    )
    expect(okCmd.status).toBe(200)
    const okData = (await okCmd.json()) as { ok: boolean; snapshot: { state: { activePlayerIndex: number } } }
    expect(okData.ok).toBe(true)
    expect(okData.snapshot.state.activePlayerIndex).toBe(1)

    // SeasonBoardDO valida Guerra dos Estados e Desafio do Dia
    const boardDO = new SeasonBoardDO(createMockDurableState())
    const subRes = await boardDO.fetch(
      new Request('https://board.internal/ranking/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ heartStateId: 'acre', playerName: 'Seringueiro', points: 250 }),
      }),
    )
    expect(subRes.status).toBe(200)
    const boardJson = (await subRes.json()) as { champion: { tribeId: string }; standings: unknown[] }
    expect(boardJson.standings.length).toBe(27)
    expect(boardJson.champion.tribeId).toBe('acre')

    const dailyRes = await boardDO.fetch(
      new Request('https://board.internal/daily/2026-12-04/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: 'Acreano',
          heartStateId: 'acre',
          score: 340,
          turnsUsed: 25,
          won: true,
          gridPreview: '🟩🟨🟩',
        }),
      }),
    )
    expect(dailyRes.status).toBe(200)
    const dailyList = (await dailyRes.json()) as Array<{ playerName: string; score: number }>
    expect(dailyList[0]!.playerName).toBe('Acreano')
    expect(dailyList[0]!.score).toBe(340)
  })
})
