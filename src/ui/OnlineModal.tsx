import { useEffect, useState } from 'preact/hooks'
import type { GameData, ScenarioDef } from '../core'
import type {
  DailyChallengeInfo,
  DailyScoreEntry,
  OnlineServicesBundle,
  PlayerProfile,
  RoomStateSnapshot,
  RoomSummary,
  RoomTurnMode,
  SeasonLeaderboard,
} from '../services'
import { BrazilWarMap } from './BrazilWarMap'
import { StateFlag } from './StateFlag'
import { handleTabListKeyDown } from './a11y'

export type OnlineTab = 'guerra' | 'perfil' | 'diario' | 'salas'
const ONLINE_TABS: readonly OnlineTab[] = ['guerra', 'diario', 'salas', 'perfil']

export interface OnlineModalProps {
  initialTab?: OnlineTab
  initialJoinRoomId?: string | null
  services: OnlineServicesBundle
  data: GameData
  profile: PlayerProfile
  leaderboard: SeasonLeaderboard
  onProfileChange: (next: PlayerProfile) => void
  onLeaderboardChange: (next: SeasonLeaderboard) => void
  onStartDaily: (scenario: ScenarioDef) => void
  onEnterRoom: (snapshot: RoomStateSnapshot) => void
  onClose: () => void
  onNotify?: (title: string, message?: string, tone?: 'info' | 'success' | 'error') => void
}

export function OnlineModal({
  initialTab = 'guerra',
  initialJoinRoomId = null,
  services,
  data,
  profile,
  leaderboard,
  onProfileChange,
  onLeaderboardChange,
  onStartDaily,
  onEnterRoom,
  onClose,
  onNotify,
}: OnlineModalProps) {
  const [tab, setTab] = useState<OnlineTab>(initialTab)
  const [nameInput, setNameInput] = useState(profile.displayName)
  const [heartInput, setHeartInput] = useState(profile.heartStateId)
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null)

  // Desafio do Dia
  const [dailyInfo, setDailyInfo] = useState<DailyChallengeInfo | null>(null)
  const [dailyBoard, setDailyBoard] = useState<DailyScoreEntry[]>([])

  // Partida por Link / Assíncrona
  const [rooms, setRooms] = useState<RoomSummary[]>([])
  const [roomHumans, setRoomHumans] = useState<number>(2)
  const [roomAis, setRoomAis] = useState<number>(2)
  const [roomTurnMode, setRoomTurnMode] = useState<RoomTurnMode>('assincrono')
  const [roomMapType, setRoomMapType] = useState<'aleatorio' | 'brasil_historico'>('brasil_historico')
  const [roomTribe, setRoomTribe] = useState<string>(profile.heartStateId)
  const [joinCode, setJoinCode] = useState<string>(initialJoinRoomId ?? '')
  const [importTurnCode, setImportTurnCode] = useState<string>('')
  const [roomFeedback, setRoomFeedback] = useState<string | null>(null)
  const [lastCreatedRoom, setLastCreatedRoom] = useState<RoomStateSnapshot | null>(null)

  useEffect(() => {
    void services.daily.getDailyChallenge().then(info => setDailyInfo(info))
    void services.daily.getDailyLeaderboard().then(board => setDailyBoard(board))
    void services.match.listMyRooms().then(list => setRooms(list))
    void services.ranking.getCurrentSeason().then(lb => onLeaderboardChange(lb))
  }, [services])

  const handleSaveProfile = async () => {
    const saved = await services.ranking.saveProfile({
      displayName: nameInput,
      heartStateId: heartInput,
    })
    onProfileChange(saved)
    setNameInput(saved.displayName)
    setHeartInput(saved.heartStateId)
    setRoomTribe(saved.heartStateId)
    setProfileSavedMsg('Perfil salvo! Suas vitórias agora pontuam para seu Estado de Coração.')
    setTimeout(() => setProfileSavedMsg(null), 3500)
  }

  const handleCreateRoom = async () => {
    setRoomFeedback(null)
    try {
      const snap = await services.match.createRoom({
        hostName: profile.displayName,
        hostTribeId: roomTribe,
        maxHumans: roomHumans,
        aiCount: roomAis,
        turnMode: roomTurnMode,
        mapType: roomMapType,
      })
      setLastCreatedRoom(snap)
      setRooms(await services.match.listMyRooms())
      setRoomFeedback(`Sala ${snap.summary.roomId} criada! Envie o link ou clique em Entrar na Partida.`)
    } catch (err) {
      setRoomFeedback(err instanceof Error ? err.message : 'Erro ao criar sala.')
    }
  }

  const handleJoinRoom = async (codeOverride?: string) => {
    const target = (codeOverride ?? joinCode).trim().toUpperCase()
    if (!target) {
      setRoomFeedback('Informe o código da sala (ex: PIN-4821).')
      return
    }
    setRoomFeedback(null)
    try {
      const snap = await services.match.joinRoom(target, profile.displayName, profile.heartStateId)
      setRooms(await services.match.listMyRooms())
      onEnterRoom(snap)
    } catch (err) {
      setRoomFeedback(err instanceof Error ? err.message : 'Não foi possível entrar na sala.')
    }
  }

  const handleResumeRoom = async (roomId: string) => {
    const snap = await services.match.getRoom(roomId)
    if (snap) {
      onEnterRoom(snap)
    } else {
      setRoomFeedback('Sala não encontrada.')
    }
  }

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setRoomFeedback(`${label} copiado para a área de transferência!`)
      onNotify?.(`${label} copiado`, 'Pronto para colar e compartilhar.', 'success')
    } catch {
      setRoomFeedback(`Copie manualmente: ${text.slice(0, 60)}...`)
      onNotify?.('Falha ao copiar', 'Copie o código manualmente na tela.', 'error')
    }
  }

  const handleExportTurnCode = async (roomId: string) => {
    const code = await services.match.exportRoomShareCode(roomId)
    if (!code) {
      setRoomFeedback('Não foi possível exportar a rodada.')
      return
    }
    await handleCopyText(code, `Código da rodada da sala ${roomId}`)
  }

  const handleImportTurnCode = async () => {
    if (!importTurnCode.trim()) return
    const snap = await services.match.importRoomShareCode(importTurnCode)
    if (!snap) {
      setRoomFeedback('Código da rodada inválido.')
      return
    }
    setImportTurnCode('')
    setRooms(await services.match.listMyRooms())
    setRoomFeedback(`Sala ${snap.summary.roomId} sincronizada (Turno ${snap.summary.turn})!`)
  }

  const heartStanding = leaderboard.standings.find(s => s.tribeId === profile.heartStateId)

  return (
    <DialogModal
      id="modal-online"
      labelledBy="modal-online-title"
      onClose={onClose}
      cardStyle={{ width: 'min(920px, 96vw)', maxHeight: '88vh', overflowY: 'auto' }}
    >
        <div class="context-header" style={{ marginBottom: 8 }}>
          <div>
            <h2 id="modal-online-title" style={{ margin: 0 }}>Terra Brasilis Online — Guerra dos Estados</h2>
            <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
              {services.mode === 'remote'
                ? `Conectado ao servidor edge (${services.apiBaseUrl})`
                : 'Modo local/offline ativo (pronto para conectar ao Cloudflare Worker via VITE_API_BASE_URL)'}
            </div>
          </div>
          <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}>
            ✕
          </button>
        </div>

        {/* Abas */}
        <div
          class="folio-switch-bar is-modal-tabs"
          role="tablist"
          aria-label="Seções Online"
          onKeyDown={e => handleTabListKeyDown(e, ONLINE_TABS, tab, setTab)}
        >
          <button
            type="button"
            id="tab-online-guerra"
            role="tab"
            aria-selected={tab === 'guerra'}
            aria-controls="panel-online-guerra"
            tabIndex={tab === 'guerra' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'guerra' ? 'is-active' : ''}`}
            onClick={() => setTab('guerra')}
          >
            Guerra dos Estados
          </button>
          <button
            type="button"
            id="tab-online-diario"
            role="tab"
            aria-selected={tab === 'diario'}
            aria-controls="panel-online-diario"
            tabIndex={tab === 'diario' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'diario' ? 'is-active' : ''}`}
            onClick={() => setTab('diario')}
          >
            Desafio do Dia
          </button>
          <button
            type="button"
            id="tab-online-salas"
            role="tab"
            aria-selected={tab === 'salas'}
            aria-controls="panel-online-salas"
            tabIndex={tab === 'salas' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'salas' ? 'is-active' : ''}`}
            onClick={() => setTab('salas')}
          >
            Partida por Link ({rooms.filter(r => r.isYourTurn).length} vez)
          </button>
          <button
            type="button"
            id="tab-online-perfil"
            role="tab"
            aria-selected={tab === 'perfil'}
            aria-controls="panel-online-perfil"
            tabIndex={tab === 'perfil' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'perfil' ? 'is-active' : ''}`}
            onClick={() => setTab('perfil')}
          >
            <StateFlag uf={data.tribes[profile.heartStateId]?.code ?? 'SP'} width={20} height={14} />
            Perfil
          </button>
        </div>

        {/* ABA 1: GUERRA DOS ESTADOS */}
        {tab === 'guerra' && (
          <div
            role="tabpanel"
            id="panel-online-guerra"
            aria-labelledby="tab-online-guerra"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}
          >
            <div class="panel-paper" style={{ padding: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                {leaderboard.seasonName}
              </div>
              <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', marginBottom: 10 }}>
                Temporada de 4 semanas ({leaderboard.startsAt} a {leaderboard.endsAt}) ·{' '}
                <b>{leaderboard.daysRemaining} dias restantes</b>
              </div>

              <BrazilWarMap
                leaderboard={leaderboard}
                data={data}
                heartStateId={profile.heartStateId}
                onSelectState={tid => {
                  setHeartInput(tid)
                  setTab('perfil')
                }}
              />

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 1fr',
                  gap: 6,
                  marginTop: 10,
                  fontSize: '0.875rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ padding: 6, borderRadius: 7, background: 'rgba(255, 190, 36, 0.16)', border: '1px solid rgba(255, 190, 36, 0.65)' }}>
                  <div style={{ fontWeight: 800, color: '#ffe066', marginBottom: 3 }}>1º Campeão</div>
                  <StateFlag uf={leaderboard.champion.uf} width={28} height={19} style={{ margin: '0 auto 3px' }} />
                  <div>{leaderboard.champion.stateName}</div>
                  <div style={{ fontSize: '0.875rem', color: '#ffe066' }}>{leaderboard.champion.weightedScore} pts</div>
                </div>
                <div style={{ padding: 6, borderRadius: 7, background: 'rgba(148, 163, 184, 0.16)', border: '1px solid rgba(203, 213, 225, 0.5)' }}>
                  <div style={{ fontWeight: 800, color: '#e2e8f0', marginBottom: 3 }}>2º Vice</div>
                  <StateFlag uf={leaderboard.runnerUp.uf} width={28} height={19} style={{ margin: '0 auto 3px' }} />
                  <div>{leaderboard.runnerUp.stateName}</div>
                  <div style={{ fontSize: '0.875rem', color: '#cbd5e1' }}>{leaderboard.runnerUp.weightedScore} pts</div>
                </div>
                <div style={{ padding: 6, borderRadius: 7, background: 'rgba(240, 68, 56, 0.16)', border: '1px solid rgba(240, 68, 56, 0.6)' }}>
                  <div style={{ fontWeight: 800, color: '#fca5a5', marginBottom: 3 }}>27º Lanterna</div>
                  <StateFlag uf={leaderboard.lanterna.uf} width={28} height={19} style={{ margin: '0 auto 3px' }} />
                  <div>{leaderboard.lanterna.stateName}</div>
                  <div style={{ fontSize: '0.875rem', color: '#fca5a5' }}>{leaderboard.lanterna.weightedScore} pts</div>
                </div>
              </div>

              <p style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', margin: '10px 0 0' }}>
                Pontuação ponderada por <code>pontos / √jogadores ativos</code>: assim estados menores como
                Roraima ou Acre competem de igual para igual com São Paulo e Minas Gerais.
              </p>
            </div>

            <div class="panel-paper" style={{ padding: 12, maxHeight: 450, overflowY: 'auto' }}>
              <div class="context-header" style={{ marginBottom: 8 }}>
                <b>Classificação Nacional (27 Estados)</b>
                {heartStanding && (
                  <span style={{ fontSize: '0.875rem', fontWeight: 700, color: '#5efca8', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    Seu estado: #{heartStanding.rank} <StateFlag uf={heartStanding.uf} width={20} height={14} />
                  </span>
                )}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(112, 168, 240, 0.35)', textAlign: 'left', color: 'var(--ink-muted)' }}>
                    <th style={{ padding: '4px 3px' }}>#</th>
                    <th style={{ padding: '4px 3px' }}>Estado</th>
                    <th style={{ padding: '4px 3px', textAlign: 'right' }}>Ponderado</th>
                    <th style={{ padding: '4px 3px', textAlign: 'right' }}>Jogadores</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.standings.map(st => {
                    const isHeart = st.tribeId === profile.heartStateId
                    return (
                      <tr
                        key={st.tribeId}
                        style={{
                          background: isHeart ? 'rgba(255, 190, 36, 0.16)' : 'transparent',
                          borderBottom: '1px solid rgba(112, 168, 240, 0.16)',
                          fontWeight: isHeart ? 700 : 400,
                        }}
                      >
                        <td style={{ padding: '4px 3px' }}>{st.rank}º</td>
                        <td style={{ padding: '4px 3px', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <StateFlag uf={st.uf} width={22} height={15} />
                          <span>
                            {st.stateName}
                            {st.badge === 'campeao' ? ' ★' : st.badge === 'lanterna' ? ' ▼' : ''}
                          </span>
                        </td>
                        <td style={{ padding: '4px 3px', textAlign: 'right', fontWeight: 700, color: '#ffe066' }}>
                          {st.weightedScore.toFixed(1)}
                        </td>
                        <td style={{ padding: '4px 3px', textAlign: 'right', color: 'var(--ink-muted)' }}>
                          {st.activePlayers}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ABA 2: DESAFIO DO DIA */}
        {tab === 'diario' && dailyInfo && (
          <div
            role="tabpanel"
            id="panel-online-diario"
            aria-labelledby="tab-online-diario"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}
          >
            <div class="panel-paper" style={{ padding: 14 }}>
              <div style={{ fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: 1, color: 'var(--cyan)' }}>
                Semente UTC · {dailyInfo.dateKey}
              </div>
              <h3 style={{ margin: '4px 0 8px' }}>{dailyInfo.scenario.name}</h3>
              <p style={{ fontSize: '0.875rem', lineHeight: 1.45, margin: '0 0 10px' }}>
                {dailyInfo.scenario.description}
              </p>
              <div style={{ fontSize: '0.875rem', marginBottom: 12, color: 'var(--ink-muted)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <b>Tribo do dia:</b>{' '}
                  <StateFlag uf={data.tribes[dailyInfo.scenario.playerTribeId ?? '']?.code ?? 'SP'} width={22} height={15} />
                  {data.tribes[dailyInfo.scenario.playerTribeId ?? '']?.name ?? dailyInfo.scenario.playerTribeId}
                </div>
                <div>
                  <b>Limite:</b> {dailyInfo.scenario.maxTurns} turnos · <b>Mapa:</b>{' '}
                  {dailyInfo.scenario.mapType === 'brasil_historico' ? 'Brasil Histórico' : 'Gerado pela Data'}
                </div>
                {dailyInfo.playerBestScore !== null && (
                  <div style={{ color: '#5efca8', fontWeight: 700, marginTop: 4 }}>
                    Seu melhor hoje: {dailyInfo.playerBestScore} pts ({dailyInfo.attemptsToday} tentativa(s))
                  </div>
                )}
              </div>
              <button
                class="btn btn-primary"
                style={{ width: '100%', padding: '10px 14px', fontSize: 14 }}
                onClick={() => onStartDaily(dailyInfo.scenario)}
              >
                Jogar Desafio de Hoje (30 turnos)
              </button>
              <p style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', marginTop: 8 }}>
                Ao concluir, você recebe uma grade de hexágonos coloridos pronta para copiar e enviar sem revelar sua estratégia.
              </p>
            </div>

            <div class="panel-paper" style={{ padding: 14, maxHeight: 390, overflowY: 'auto' }}>
              <b>Placar de Hoje ({dailyInfo.dateKey})</b>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem', marginTop: 8 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(112, 168, 240, 0.35)', textAlign: 'left', color: 'var(--ink-muted)' }}>
                    <th style={{ padding: 4 }}>#</th>
                    <th style={{ padding: 4 }}>Jogador</th>
                    <th style={{ padding: 4, textAlign: 'right' }}>Pts</th>
                    <th style={{ padding: 4, textAlign: 'right' }}>Turnos</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyBoard.slice(0, 15).map(e => (
                    <tr
                      key={`${e.rank}-${e.playerName}-${e.submittedAt}`}
                      style={{
                        background: e.isMe ? 'rgba(255, 190, 36, 0.16)' : 'transparent',
                        borderBottom: '1px solid rgba(112, 168, 240, 0.16)',
                        fontWeight: e.isMe ? 700 : 400,
                      }}
                    >
                      <td style={{ padding: 4 }}>{e.rank}º</td>
                      <td style={{ padding: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <StateFlag uf={data.tribes[e.heartStateId]?.code ?? 'SP'} width={20} height={14} />
                        <span>{e.playerName}</span>
                      </td>
                      <td style={{ padding: 4, textAlign: 'right', fontWeight: 700, color: '#ffe066' }}>{e.score}</td>
                      <td style={{ padding: 4, textAlign: 'right' }}>T{e.turnsUsed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ABA 3: PARTIDA POR LINK & ASSÍNCRONA */}
        {tab === 'salas' && (
          <div
            role="tabpanel"
            id="panel-online-salas"
            aria-labelledby="tab-online-salas"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}
          >
            <div class="panel-paper" style={{ padding: 14 }}>
              <h3 style={{ margin: '0 0 8px' }}>Criar Sala por Link (sem cadastro)</h3>
              <div style={{ display: 'grid', gap: 8, fontSize: '0.875rem' }}>
                <label>
                  Modo de Turnos:
                  <select
                    class="input"
                    style={{ width: '100%', marginTop: 3 }}
                    value={roomTurnMode}
                    onChange={e => setRoomTurnMode((e.target as HTMLSelectElement).value as RoomTurnMode)}
                  >
                    <option value="assincrono">Assíncrono (cada um joga quando puder)</option>
                    <option value="ao_vivo">Ao Vivo (turnos em sequência)</option>
                  </select>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label>
                    Jogadores humanos:
                    <select
                      class="input"
                      style={{ width: '100%', marginTop: 3 }}
                      value={roomHumans}
                      onChange={e => setRoomHumans(Number((e.target as HTMLSelectElement).value))}
                    >
                      {[2, 3, 4, 5, 6].map(n => (
                        <option key={n} value={n}>
                          {n} humanos
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Tribos IA extras:
                    <select
                      class="input"
                      style={{ width: '100%', marginTop: 3 }}
                      value={roomAis}
                      onChange={e => setRoomAis(Number((e.target as HTMLSelectElement).value))}
                    >
                      {[0, 1, 2, 3, 4].map(n => (
                        <option key={n} value={n}>
                          {n} IAs
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Sua Tribo:
                  <select
                    class="input"
                    style={{ width: '100%', marginTop: 3 }}
                    value={roomTribe}
                    onChange={e => setRoomTribe((e.target as HTMLSelectElement).value)}
                  >
                    {data.tribeList.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Mapa:
                  <select
                    class="input"
                    style={{ width: '100%', marginTop: 3 }}
                    value={roomMapType}
                    onChange={e =>
                      setRoomMapType((e.target as HTMLSelectElement).value as 'aleatorio' | 'brasil_historico')
                    }
                  >
                    <option value="brasil_historico">Mapa Histórico do Brasil</option>
                    <option value="aleatorio">Mapa Aleatório Balanceado</option>
                  </select>
                </label>
                <button class="btn btn-primary" onClick={() => void handleCreateRoom()}>
                  Criar Sala e Gerar Link
                </button>
              </div>

              {lastCreatedRoom && (
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 8,
                    background: 'rgba(16, 28, 50, 0.92)',
                    border: '1px solid rgba(255, 190, 36, 0.5)',
                    fontSize: '0.875rem',
                  }}
                >
                  <div>
                    <b>Link da Sala {lastCreatedRoom.summary.roomId}:</b>
                  </div>
                  <div style={{ wordBreak: 'break-all', fontSize: '0.875rem', margin: '4px 0 8px' }}>
                    {lastCreatedRoom.summary.shareUrl}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      class="btn"
                      onClick={() => void handleCopyText(lastCreatedRoom.summary.shareUrl, 'Link da sala')}
                    >
                      Copiar Link
                    </button>
                    <a
                      class="btn"
                      style={{ textDecoration: 'none' }}
                      target="_blank"
                      rel="noreferrer"
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Vem jogar Terra Brasilis comigo! Abra a sala sem cadastro: ${lastCreatedRoom.summary.shareUrl}`,
                      )}`}
                    >
                      Enviar no WhatsApp
                    </a>
                    <button
                      class="btn btn-primary"
                      onClick={() => onEnterRoom(lastCreatedRoom)}
                    >
                      Entrar na Partida
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div class="panel-paper" style={{ padding: 14 }}>
              <h3 style={{ margin: '0 0 8px' }}>Entrar por Código / Minhas Salas</h3>
              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                <input
                  class="input"
                  style={{ flex: 1 }}
                  placeholder="Código da sala (ex: PIN-4821)"
                  value={joinCode}
                  onInput={e => setJoinCode((e.target as HTMLInputElement).value)}
                />
                <button class="btn btn-primary" onClick={() => void handleJoinRoom()}>
                  Entrar
                </button>
              </div>

              {roomFeedback && (
                <div
                  style={{
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: 'rgba(255, 190, 36, 0.16)',
                    border: '1px solid rgba(255, 190, 36, 0.55)',
                    color: '#ffe066',
                    fontSize: '0.875rem',
                    marginBottom: 8,
                  }}
                >
                  {roomFeedback}
                </div>
              )}

              <div style={{ fontSize: '0.875rem', fontWeight: 700, marginBottom: 6 }}>
                Salas Ativas ({rooms.length})
              </div>
              {rooms.length === 0 ? (
                <p style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                  Nenhuma sala aberta ainda. Crie uma sala ao lado e envie o link pelo WhatsApp.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                  {rooms.map(rm => (
                    <div
                      key={rm.roomId}
                      style={{
                        padding: 8,
                        borderRadius: 6,
                        border: rm.isYourTurn ? '2px solid #22e27d' : '1px solid rgba(112, 168, 240, 0.32)',
                        background: rm.isYourTurn ? 'rgba(34, 226, 125, 0.12)' : 'rgba(16, 28, 48, 0.85)',
                        fontSize: '0.875rem',
                      }}
                    >
                      <div class="context-header" style={{ marginBottom: 2 }}>
                        <b>
                          {rm.roomId} ({rm.turnMode === 'assincrono' ? 'Assíncrona' : 'Ao Vivo'})
                        </b>
                        {rm.isYourTurn ? (
                          <span style={{ color: '#5efca8', fontWeight: 800 }}>● SUA VEZ!</span>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>Vez de {rm.activePlayerName}</span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', margin: '2px 0 6px' }}>
                        Turno {rm.turn} · Humanos: {rm.joinedHumans}/{rm.maxHumans}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button class="btn btn-primary" onClick={() => void handleResumeRoom(rm.roomId)}>
                          Abrir Sala
                        </button>
                        <button class="btn" onClick={() => void handleCopyText(rm.shareUrl, 'Link')}>
                          Copiar Link
                        </button>
                        <button class="btn" onClick={() => void handleExportTurnCode(rm.roomId)}>
                          Copiar Rodada
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Troca assíncrona offline via Código da Rodada */}
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid rgba(112, 168, 240, 0.25)' }}>
                <div style={{ fontSize: '0.875rem', fontWeight: 700, marginBottom: 4 }}>
                  Importar Código da Rodada (Assíncrono sem servidor)
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    class="input"
                    style={{ flex: 1, fontSize: '0.875rem' }}
                    placeholder="Cole aqui o código da rodada recebido no WhatsApp..."
                    value={importTurnCode}
                    onInput={e => setImportTurnCode((e.target as HTMLInputElement).value)}
                  />
                  <button class="btn" onClick={() => void handleImportTurnCode()}>
                    Sincronizar
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ABA 4: PERFIL & ESTADO DE CORAÇÃO */}
        {tab === 'perfil' && (
          <div
            role="tabpanel"
            id="panel-online-perfil"
            aria-labelledby="tab-online-perfil"
            class="panel-paper"
            style={{ padding: 14, maxWidth: 540, margin: '0 auto' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <StateFlag uf={data.tribes[heartInput]?.code ?? 'SP'} width={42} height={28} />
              <h3 style={{ margin: 0 }}>Seu Perfil — Estado de Coração</h3>
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', margin: '0 0 12px' }}>
              Toda vitória — com qualquer tribo e em qualquer modo — soma pontos para o seu Estado de Coração
              no placar nacional da Guerra dos Estados.
            </p>
            <div style={{ display: 'grid', gap: 10 }}>
              <label style={{ fontSize: '0.875rem' }}>
                Apelido no placar:
                <input
                  class="input"
                  style={{ width: '100%', marginTop: 4 }}
                  maxLength={24}
                  value={nameInput}
                  onInput={e => setNameInput((e.target as HTMLInputElement).value)}
                />
              </label>
              <label style={{ fontSize: '0.875rem' }}>
                Estado de Coração (27 estados + DF):
                <select
                  class="input"
                  style={{ width: '100%', marginTop: 4 }}
                  value={heartInput}
                  onChange={e => setHeartInput((e.target as HTMLSelectElement).value)}
                >
                  {data.tribeList.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <button class="btn btn-primary" onClick={() => void handleSaveProfile()}>
                Salvar Perfil e Estado de Coração
              </button>
              {profileSavedMsg && (
                <div style={{ fontSize: '0.875rem', color: '#5efca8', fontWeight: 700 }}>{profileSavedMsg}</div>
              )}
              <div
                style={{
                  marginTop: 6,
                  padding: 10,
                  borderRadius: 8,
                  background: 'rgba(10, 18, 34, 0.85)',
                  border: '1px solid rgba(112, 168, 240, 0.32)',
                  fontSize: '0.875rem',
                }}
              >
                <div>
                  <b>Vitórias registradas:</b> {profile.matchesWon}
                </div>
                <div>
                  <b>Pontos somados para seu estado:</b> {profile.totalPointsContributed}
                </div>
                <div>
                  <b>Insígnias de temporada campeã:</b>{' '}
                  {profile.championBadges.length > 0 ? profile.championBadges.join(', ') : 'Nenhuma ainda — lidere sua temporada!'}
                </div>
              </div>
            </div>
          </div>
        )}
    </DialogModal>
  )
}
import { DialogModal } from './DialogModal'
