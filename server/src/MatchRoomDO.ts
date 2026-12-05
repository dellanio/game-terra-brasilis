import {
  applyCommand,
  createGameFromScenario,
  hashSeed,
  loadGameData,
  runAllPendingAiTurns,
} from '../../src/core'
import type { Command, DifficultyLevel, GameState, ScenarioDef } from '../../src/core'
import type { WorkerDurableState } from './SeasonBoardDO'

interface ServerRoomSeat {
  seatIndex: number
  playerId: string
  playerName: string
  tribeId: string
  joined: boolean
  isAi: boolean
  lastActiveAt: string | null
}

interface PersistedRoom {
  roomId: string
  name: string
  turnMode: 'ao_vivo' | 'assincrono'
  maxHumans: number
  seats: ServerRoomSeat[]
  seatTokens: Record<number, string>
  state: GameState
  publicGameUrl: string
  updatedAt: string
}

function randomToken(prefix: string): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return `${prefix}_${hex}`
}

export class MatchRoomDO {
  private readonly data = loadGameData()

  constructor(private readonly state: WorkerDurableState) {}

  private buildSummary(rec: PersistedRoom, callerToken?: string) {
    const activeIdx = rec.state.activePlayerIndex
    let yourSeatIndex: number | null = null
    if (callerToken) {
      for (const [k, v] of Object.entries(rec.seatTokens)) {
        if (v === callerToken) yourSeatIndex = Number(k)
      }
    }
    const joinedHumans = rec.seats.filter(s => !s.isAi && s.joined).length
    return {
      roomId: rec.roomId,
      name: rec.name,
      turnMode: rec.turnMode,
      status:
        rec.state.phase === 'ended'
          ? 'encerrada'
          : joinedHumans >= rec.maxHumans
            ? 'em_andamento'
            : 'aguardando',
      maxHumans: rec.maxHumans,
      joinedHumans,
      turn: rec.state.turn,
      activeSeatIndex: activeIdx,
      activePlayerName: rec.seats[activeIdx]?.playerName ?? `Jogador ${activeIdx + 1}`,
      isYourTurn: rec.state.phase === 'playing' && yourSeatIndex !== null && yourSeatIndex === activeIdx,
      yourSeatIndex,
      shareUrl: `${rec.publicGameUrl.replace(/\/+$/, '')}/?sala=${encodeURIComponent(rec.roomId)}`,
      updatedAt: rec.updatedAt,
      source: 'remote',
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    // Criar nova sala autoritativa no Durable Object
    if (url.pathname === '/create' && request.method === 'POST') {
      const body = (await request.json()) as {
        roomId: string
        hostName?: string
        hostTribeId?: string
        maxHumans?: number
        aiCount?: number
        turnMode?: 'ao_vivo' | 'assincrono'
        mapType?: 'aleatorio' | 'brasil_historico'
        difficulty?: DifficultyLevel
        publicGameUrl?: string
      }
      const roomId = body.roomId || `PIN-${(Math.abs(hashSeed(`${Date.now()}`)) % 9000) + 1000}`
      const maxHumans = Math.max(2, Math.min(6, Number(body.maxHumans ?? 2)))
      const totalPlayers = Math.min(6, maxHumans + Math.max(0, Number(body.aiCount ?? 0)))
      const aiCount = Math.max(0, totalPlayers - maxHumans)
      const hostTribeId =
        body.hostTribeId && this.data.tribes[body.hostTribeId]
          ? body.hostTribeId
          : this.data.tribeList[0]!.id
      const chosenTribes: string[] = [hostTribeId]
      for (const t of this.data.tribeList) {
        if (chosenTribes.length >= totalPlayers) break
        if (!chosenTribes.includes(t.id)) chosenTribes.push(t.id)
      }

      const mapType = body.mapType === 'brasil_historico' ? 'brasil_historico' : 'aleatorio'
      const turnMode = body.turnMode === 'ao_vivo' ? 'ao_vivo' : 'assincrono'

      const scenario: ScenarioDef = {
        id: `sala_${roomId}`,
        name: `Sala ${roomId}`,
        description: 'Partida online validada por Cloudflare Durable Object.',
        kind: 'link_async',
        mapType,
        mapWidth: mapType === 'brasil_historico' ? 24 : 20,
        mapHeight: mapType === 'brasil_historico' ? 26 : 20,
        maxTurns: 80,
        maxEra: 6,
        aiCount: totalPlayers - 1,
        playerTribeId: chosenTribes[0],
        aiTribeIds: chosenTribes.slice(1),
        seed: `room-${roomId}`,
        victoryTypes: ['dominacao', 'economica', 'guardiao', 'pontuacao'],
      }

      const gameState = createGameFromScenario(
        scenario,
        {
          seed: scenario.seed,
          playerTribeId: chosenTribes[0],
          aiTribeIds: chosenTribes.slice(1),
          difficulty: body.difficulty ?? 'normal',
        },
        this.data,
      )

      const hostName = String(body.hostName ?? 'Anfitrião').trim().slice(0, 24) || 'Anfitrião'
      const seats: ServerRoomSeat[] = gameState.players.map((p, idx) => {
        const isHuman = idx < maxHumans
        const tName = this.data.tribes[p.tribeId]?.name ?? p.name
        gameState.players[idx] = {
          ...p,
          isHuman,
          name: idx === 0 ? `${hostName} (${tName})` : p.name,
        }
        return {
          seatIndex: idx,
          playerId: p.id,
          playerName: idx === 0 ? hostName : isHuman ? `Vaga ${idx + 1} (Link)` : `IA ${tName}`,
          tribeId: p.tribeId,
          joined: idx === 0 || !isHuman,
          isAi: !isHuman,
          lastActiveAt: idx === 0 ? new Date().toISOString() : null,
        }
      })

      const hostToken = randomToken(`p0_${roomId}`)
      const rec: PersistedRoom = {
        roomId,
        name: `Sala ${roomId} · ${maxHumans}H/${aiCount}IA`,
        turnMode,
        maxHumans,
        seats,
        seatTokens: { 0: hostToken },
        state: gameState,
        publicGameUrl: body.publicGameUrl ?? 'https://pindorama-kcbjys7n.manus.game',
        updatedAt: new Date().toISOString(),
      }
      await this.state.storage.put('room', rec)

      return Response.json({
        summary: this.buildSummary(rec, hostToken),
        seats: rec.seats,
        state: rec.state,
        playerToken: hostToken,
      })
    }

    const rec = await this.state.storage.get<PersistedRoom>('room')
    if (!rec) {
      return Response.json({ error: 'Sala não encontrada ou expirada.' }, { status: 404 })
    }

    if (url.pathname === '/state' && request.method === 'GET') {
      const token = request.headers.get('X-Player-Token') ?? undefined
      return Response.json({
        summary: this.buildSummary(rec, token),
        seats: rec.seats,
        state: rec.state,
      })
    }

    // Entrada via link sem cadastro
    if (url.pathname === '/join' && request.method === 'POST') {
      const body = (await request.json()) as { playerName?: string; tribeId?: string }
      const openSeat = rec.seats.find(s => !s.isAi && !s.joined)
      if (!openSeat) {
        return Response.json({ error: 'Todas as vagas humanas desta sala já foram ocupadas.' }, { status: 409 })
      }
      const cleanName = String(body.playerName ?? 'Visitante').trim().slice(0, 24) || 'Visitante'
      const seatIdx = openSeat.seatIndex
      const token = randomToken(`p${seatIdx}_${rec.roomId}`)
      const player = rec.state.players[seatIdx]
      if (player) {
        const nextTribeId =
          body.tribeId &&
          this.data.tribes[body.tribeId] &&
          rec.state.turn === 1 &&
          !rec.state.players.some(p => p.tribeId === body.tribeId)
            ? body.tribeId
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
      rec.seatTokens[seatIdx] = token
      rec.updatedAt = new Date().toISOString()
      await this.state.storage.put('room', rec)

      return Response.json({
        summary: this.buildSummary(rec, token),
        seats: rec.seats,
        state: rec.state,
        playerToken: token,
      })
    }

    // Validação autoritativa de comando usando src/core/engine.ts
    if (url.pathname === '/command' && request.method === 'POST') {
      const body = (await request.json()) as { playerToken?: string; command?: Command }
      if (!body.command || typeof body.command.type !== 'string') {
        return Response.json({ ok: false, error: 'Comando inválido.' }, { status: 400 })
      }

      const activeIdx = rec.state.activePlayerIndex
      const expectedToken = rec.seatTokens[activeIdx]
      if (!expectedToken || body.playerToken !== expectedToken) {
        return Response.json({ ok: false, error: 'Token inválido ou ainda não é a sua vez.' }, { status: 403 })
      }

      const activePlayer = rec.state.players[activeIdx]
      if (!activePlayer || body.command.playerId !== activePlayer.id) {
        return Response.json({ ok: false, error: 'Comando não pertence ao jogador da vez.' }, { status: 403 })
      }

      const applied = applyCommand(rec.state, body.command, this.data)
      if (applied.error) {
        return Response.json({ ok: false, error: applied.error }, { status: 400 })
      }

      // Executa turnos de IA pendentes de forma determinística no servidor
      const afterAi = runAllPendingAiTurns(applied.state, this.data)
      rec.state = afterAi.state
      rec.updatedAt = new Date().toISOString()
      const nextSeat = rec.seats[rec.state.activePlayerIndex]
      if (nextSeat) {
        rec.seats[rec.state.activePlayerIndex] = { ...nextSeat, lastActiveAt: rec.updatedAt }
      }
      await this.state.storage.put('room', rec)

      return Response.json({
        ok: true,
        snapshot: {
          summary: this.buildSummary(rec, body.playerToken),
          seats: rec.seats,
          state: rec.state,
          playerToken: body.playerToken,
        },
      })
    }

    return Response.json({ error: 'Rota não encontrada em MatchRoomDO.' }, { status: 404 })
  }
}
