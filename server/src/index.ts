import { MatchRoomDO } from './MatchRoomDO'
import { SeasonBoardDO } from './SeasonBoardDO'

export { MatchRoomDO, SeasonBoardDO }

interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown
  get(id: unknown): { fetch(request: Request): Promise<Response> }
}

export interface Env {
  MATCH_ROOMS: DurableObjectNamespaceLike
  SEASON_BOARD: DurableObjectNamespaceLike
  ALLOWED_ORIGIN?: string
  SEASON_LENGTH_DAYS?: string
  MAX_ROOM_IDLE_HOURS?: string
  PUBLIC_GAME_URL?: string
}

function corsHeaders(env: Env): HeadersInit {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN ?? '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Player-Token',
  }
}

function withCors(res: Response, env: Env): Response {
  const headers = new Headers(res.headers)
  for (const [k, v] of Object.entries(corsHeaders(env))) {
    headers.set(k, v)
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) })
    }

    const url = new URL(request.url)

    try {
      if (url.pathname === '/api/health') {
        return withCors(
          Response.json({
            ok: true,
            service: 'terra-brasilis-edge',
            runtime: 'cloudflare-workers-durable-objects',
            timestamp: new Date().toISOString(),
          }),
          env,
        )
      }

      // Rotas da Guerra dos Estados e Desafio do Dia -> SeasonBoardDO (singleton global)
      if (url.pathname.startsWith('/api/ranking/') || url.pathname.startsWith('/api/daily/')) {
        const boardId = env.SEASON_BOARD.idFromName('global-brasil-v1')
        const stub = env.SEASON_BOARD.get(boardId)
        const forwardUrl = new URL(url.pathname.replace(/^\/api/, ''), url.origin)
        const forwarded = new Request(forwardUrl.toString(), request)
        const resp = await stub.fetch(forwarded)
        return withCors(resp, env)
      }

      // Criar sala por link -> MatchRoomDO dedicado ao código da sala
      if (url.pathname === '/api/rooms' && request.method === 'POST') {
        const body = (await request.json()) as Record<string, unknown>
        const randBytes = new Uint16Array(1)
        crypto.getRandomValues(randBytes)
        const roomId = `PIN-${1000 + (randBytes[0]! % 9000)}`
        const stub = env.MATCH_ROOMS.get(env.MATCH_ROOMS.idFromName(roomId))
        const resp = await stub.fetch(
          new Request('https://room.internal/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...body,
              roomId,
              publicGameUrl: env.PUBLIC_GAME_URL ?? 'https://terra-brasilis.manus.game',
            }),
          }),
        )
        return withCors(resp, env)
      }

      // Operações em sala existente: GET /api/rooms/:id, POST /api/rooms/:id/join, POST /api/rooms/:id/command
      const roomMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]+)(?:\/(join|command))?$/)
      if (roomMatch) {
        const roomId = roomMatch[1]!
        const action = roomMatch[2] ?? 'state'
        const stub = env.MATCH_ROOMS.get(env.MATCH_ROOMS.idFromName(roomId))
        const forward = new Request(`https://room.internal/${action}`, {
          method: request.method,
          headers: request.headers,
          body: request.method === 'GET' ? undefined : request.body,
        })
        const resp = await stub.fetch(forward)
        return withCors(resp, env)
      }

      return withCors(Response.json({ error: 'Endpoint não encontrado.' }, { status: 404 }), env)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro interno no Worker.'
      return withCors(Response.json({ error: message }, { status: 500 }), env)
    }
  },
}
