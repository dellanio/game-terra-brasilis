# Guia de Deploy — Terra Brasilis (Frontend Estático + Backend Edge)

O jogo foi arquitetado para funcionar **100% como site estático sem servidor** no modo padrão (single-player completo, campanha histórica, saves locais em IndexedDB, PWA offline, Desafio do Dia determinístico e modo local/mock de Guerra dos Estados e Partida por Link/Assíncrona). Quando você desejar ativar o placar nacional compartilhado e salas online entre dispositivos diferentes, basta publicar o backend em `server/` usando **Cloudflare Workers + Durable Objects** e configurar a variável `VITE_API_BASE_URL` no frontend.

---

## 1. Arquitetura do Backend Edge (`server/`)

| Arquivo | Função |
| --- | --- |
| `server/wrangler.toml` | Configuração do Worker, bindings dos Durable Objects (`MATCH_ROOMS` e `SEASON_BOARD`) e variáveis padrão |
| `server/src/index.ts` | Roteador HTTP com CORS, `GET /api/health` e encaminhamento para os Durable Objects |
| `server/src/MatchRoomDO.ts` | Durable Object por sala: cria salas, aceita entrada por link sem cadastro e **valida todo comando no servidor importando diretamente `src/core` (`applyCommand`)** |
| `server/src/SeasonBoardDO.ts` | Durable Object global: mantém a temporada de 4 semanas da **Guerra dos Estados** (pontuação ponderada por `sqrt(jogadoresAtivos)`) e os rankings diários por data UTC do **Desafio do Dia** |

Nenhuma regra do jogo é duplicada no backend: `MatchRoomDO.ts` importa `createGameFromScenario`, `applyCommand`, `runAllPendingAiTurns` e `loadGameData` diretamente de `../../src/core`.

---

## 2. Variáveis de Ambiente

### Backend (`server/wrangler.toml` ou Cloudflare Dashboard → Workers → Settings → Variables)

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `ALLOWED_ORIGIN` | Recomendada | `*` | Origem permitida no CORS (ex.: `https://terra-brasilis.manus.game`) |
| `PUBLIC_GAME_URL` | Recomendada | `https://terra-brasilis.manus.game` | URL pública usada para montar os links compartilháveis `?sala=PIN-XXXX` |
| `SEASON_LENGTH_DAYS` | Opcional | `28` | Duração de cada temporada da Guerra dos Estados em dias (4 semanas) |
| `MAX_ROOM_IDLE_HOURS` | Opcional | `168` | Tempo de referência para salas assíncronas ociosas (7 dias) |

### Frontend (`.env.production` ou painel de hospedagem estática)

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Opcional | *(vazia — modo local/mock)* | URL base do Worker publicado (ex.: `https://terra-brasilis-edge.SEU-SUBDOMINIO.workers.dev`). Quando vazia, o jogo utiliza `LocalRankingService`, `LocalDailyService` e `LocalMatchService` automaticamente |

---

## 3. Como Publicar o Backend no Cloudflare Workers

> Nenhuma credencial pessoal foi utilizada durante o desenvolvimento. O deploy abaixo deve ser feito na sua própria conta Cloudflare (o plano gratuito inclui Workers + Durable Objects com SQLite).

1. Instale as dependências do backend e autentique na sua conta Cloudflare:
   ```bash
   cd server
   npm install
   npx wrangler login
   ```

2. Teste localmente antes de publicar:
   ```bash
   npm run dev
   ```
   Verifique `http://127.0.0.1:8787/api/health` e `http://127.0.0.1:8787/api/ranking/season`.

3. Ajuste `ALLOWED_ORIGIN` e `PUBLIC_GAME_URL` em `server/wrangler.toml` para o domínio do seu frontend.

4. Publique o Worker e os Durable Objects:
   ```bash
   npm run deploy
   ```
   O Wrangler retornará a URL do serviço, por exemplo `https://terra-brasilis-edge.<seu-usuario>.workers.dev`.

---

## 4. Como Conectar o Frontend ao Backend

1. Crie um arquivo `.env.production` na raiz do projeto (ou configure no seu provedor estático — Cloudflare Pages, Vercel, Netlify ou Manus Webdev):
   ```dotenv
   VITE_API_BASE_URL=https://terra-brasilis-edge.<seu-usuario>.workers.dev
   ```
2. Gere o build de produção:
   ```bash
   npm install
   npm run build
   ```
3. Publique a pasta `dist/` em qualquer hospedagem estática. O PWA (`manifest.webmanifest` e `sw.js`) e o cache offline continuarão funcionando normalmente; se o usuário perder conexão, os clientes remotos (`src/services/remoteServices.ts`) degradam automaticamente para o fallback local sem travar o jogo.

---

## 5. Rotas da API Edge

| Método e Rota | Descrição |
| --- | --- |
| `GET /api/health` | Status e timestamp do Worker |
| `GET /api/ranking/season` | Placar atual da temporada Guerra dos Estados (27 estados ponderados) |
| `POST /api/ranking/submit` | Registra pontuação de partida encerrada para o estado de coração do jogador |
| `GET /api/daily/:dateKey` | Ranking do Desafio do Dia para a data UTC `YYYY-MM-DD` |
| `POST /api/daily/:dateKey/submit` | Registra pontuação e grade hexagonal do jogador no Desafio do Dia |
| `POST /api/rooms` | Cria nova sala (Ao Vivo ou Assíncrona) e devolve link + token do anfitrião |
| `GET /api/rooms/:roomId` | Obtém estado atual da sala e indicador `isYourTurn` |
| `POST /api/rooms/:roomId/join` | Entra na próxima vaga humana da sala sem cadastro, recebendo token de assento |
| `POST /api/rooms/:roomId/command` | Executa comando validado por `src/core/engine.ts` e avança turnos de IA pendentes |

---

## 6. O que fica ativo sem backend publicado

Enquanto `VITE_API_BASE_URL` não estiver configurada:
- O jogo publicado funciona integralmente no navegador com **modo local/mock**.
- **Desafio do Dia**: gera a mesma tribo, mapa e semente UTC para qualquer jogador no mesmo dia, salva recordes locais e gera a **grade hexagonal compartilhável** pronta para copiar/WhatsApp.
- **Guerra dos Estados**: mantém temporada local simulada realista com os 27 estados ponderados por população e atualiza o mapa SVG do Brasil imediatamente após cada vitória.
- **Partida por Link e Modo Assíncrono**: permite criar salas, jogar em múltiplas abas (`BroadcastChannel`) ou trocar rodadas entre amigos via **Código da Rodada** copiável pelo WhatsApp, com validação completa por `src/core`.
