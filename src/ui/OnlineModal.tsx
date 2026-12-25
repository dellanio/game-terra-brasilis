import { DialogModal } from './DialogModal'
import { Glyph } from './ArtIcons'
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
    setProfileSavedMsg('Perfil salvo.')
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
      setRoomFeedback(`Sala ${snap.summary.roomId} criada. Envie o link para quem vai jogar.`)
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
      setRoomFeedback(`${label} copiado.`)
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

  const yourTurnCount = rooms.filter(r => r.isYourTurn).length
  const TABS: Array<[OnlineTab, string]> = [
    ['guerra', 'Placar'],
    ['diario', 'Desafio do dia'],
    ['salas', yourTurnCount > 0 ? `Partidas por link (${yourTurnCount})` : 'Partidas por link'],
    ['perfil', 'Perfil'],
  ]
  const flagOf = (tribeId: string) => data.tribes[tribeId]?.code ?? 'SP'
  const dailyTribe = dailyInfo?.scenario.playerTribeId ?? ''

  return (
    <DialogModal id="modal-online" labelledBy="modal-online-title" cardClassName="is-wide" onClose={onClose}>
      <header class="modal-head">
        <h2 id="modal-online-title">Guerra dos Estados</h2>
        <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}><Glyph name="close" size={18} /></button>
      </header>

      <div
        class="folio-switch-bar is-modal-tabs"
        role="tablist"
        aria-label="Seções Online"
        onKeyDown={e => handleTabListKeyDown(e, ONLINE_TABS, tab, setTab)}
      >
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            id={`tab-online-${id}`}
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-online-${id}`}
            tabIndex={tab === id ? 0 : -1}
            class={`folio-tab-btn ${tab === id ? 'is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'guerra' && (
        <div role="tabpanel" id="panel-online-guerra" aria-labelledby="tab-online-guerra" class="online-cols">
          <div>
            <h3 class="online-title">{leaderboard.seasonName}</h3>
            <p class="modal-sub-muted">
              {leaderboard.daysRemaining} {leaderboard.daysRemaining === 1 ? 'dia restante' : 'dias restantes'}
              {services.mode !== 'remote' && ' · Sem servidor: este placar é simulado no seu aparelho'}
            </p>
            <BrazilWarMap
              leaderboard={leaderboard}
              data={data}
              heartStateId={profile.heartStateId}
              onSelectState={tid => {
                setHeartInput(tid)
                setTab('perfil')
              }}
            />
            <p class="modal-sub-muted">Os pontos são divididos pela raiz do número de jogadores, para Roraima e Acre disputarem de igual para igual com São Paulo.</p>
          </div>
          <div class="online-table-wrap">
            <table class="online-table num-tabular">
              <thead>
                <tr>
                  <th aria-label="Posição" />
                  <th>Estado</th>
                  <th>Pontos</th>
                  <th>Jogadores</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.standings.map(st => (
                  <tr key={st.tribeId} class={st.tribeId === profile.heartStateId ? 'is-mine' : ''}>
                    <td>{st.rank}</td>
                    <td><StateFlag uf={st.uf} width={22} height={15} /> {st.stateName}</td>
                    <td>{st.weightedScore.toFixed(1).replace('.', ',')}</td>
                    <td>{st.activePlayers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {heartStanding && (
            <p class="sr-only">Seu Estado, {heartStanding.stateName}, está em {heartStanding.rank}º lugar.</p>
          )}
        </div>
      )}

      {tab === 'diario' && dailyInfo && (
        <div role="tabpanel" id="panel-online-diario" aria-labelledby="tab-online-diario" class="online-cols">
          <div>
            <h3 class="online-title">{dailyInfo.scenario.name}</h3>
            <p class="modal-lead">{dailyInfo.scenario.description}</p>
            <dl class="enc-facts">
              <div>
                <dt>Seu Estado hoje</dt>
                <dd class="inline-flex-row"><StateFlag uf={flagOf(dailyTribe)} width={22} height={15} /> {data.tribes[dailyTribe]?.name ?? dailyTribe}</dd>
              </div>
              <div><dt>Duração</dt><dd>{dailyInfo.scenario.maxTurns} turnos</dd></div>
              <div><dt>Mapa</dt><dd>{dailyInfo.scenario.mapType === 'brasil_historico' ? 'Brasil histórico' : 'Sorteado pela data'}</dd></div>
              {dailyInfo.playerBestScore !== null && (
                <div>
                  <dt>Seu melhor hoje</dt>
                  <dd>{dailyInfo.playerBestScore} pontos em {dailyInfo.attemptsToday} {dailyInfo.attemptsToday === 1 ? 'tentativa' : 'tentativas'}</dd>
                </div>
              )}
            </dl>
            <button type="button" class="btn btn-gold btn-cta online-cta" onClick={() => onStartDaily(dailyInfo.scenario)}>
              Jogar o desafio
            </button>
            <p class="modal-sub-muted">No fim você recebe uma grade de hexágonos para compartilhar sem entregar a estratégia.</p>
          </div>
          <div class="online-table-wrap">
            <table class="online-table num-tabular">
              <thead>
                <tr>
                  <th aria-label="Posição" />
                  <th>Jogador</th>
                  <th>Pontos</th>
                  <th>Turnos</th>
                </tr>
              </thead>
              <tbody>
                {dailyBoard.slice(0, 15).map(e => (
                  <tr key={`${e.rank}-${e.playerName}-${e.submittedAt}`} class={e.isMe ? 'is-mine' : ''}>
                    <td>{e.rank}</td>
                    <td><StateFlag uf={flagOf(e.heartStateId)} width={22} height={15} /> {e.playerName}</td>
                    <td>{e.score}</td>
                    <td>{e.turnsUsed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'salas' && (
        <div role="tabpanel" id="panel-online-salas" aria-labelledby="tab-online-salas" class="online-cols">
          <div>
            <h3 class="online-title">Criar partida</h3>
            <label class="setting">
              <span class="setting-copy">Ritmo</span>
              <select value={roomTurnMode} onChange={e => setRoomTurnMode((e.target as HTMLSelectElement).value as RoomTurnMode)}>
                <option value="assincrono">Cada um joga quando puder</option>
                <option value="ao_vivo">Ao vivo</option>
              </select>
            </label>
            <label class="setting">
              <span class="setting-copy">Pessoas</span>
              <select value={roomHumans} onChange={e => setRoomHumans(Number((e.target as HTMLSelectElement).value))}>
                {[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label class="setting">
              <span class="setting-copy">Estados do computador</span>
              <select value={roomAis} onChange={e => setRoomAis(Number((e.target as HTMLSelectElement).value))}>
                {[0, 1, 2, 3, 4].map(n => <option key={n} value={n}>{n === 0 ? 'Nenhum' : n}</option>)}
              </select>
            </label>
            <label class="setting">
              <span class="setting-copy">Seu Estado</span>
              <select value={roomTribe} onChange={e => setRoomTribe((e.target as HTMLSelectElement).value)}>
                {data.tribeList.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label class="setting">
              <span class="setting-copy">Mapa</span>
              <select value={roomMapType} onChange={e => setRoomMapType((e.target as HTMLSelectElement).value as 'aleatorio' | 'brasil_historico')}>
                <option value="brasil_historico">Brasil histórico</option>
                <option value="aleatorio">Sorteado</option>
              </select>
            </label>
            <button type="button" class="btn btn-gold online-cta" onClick={() => void handleCreateRoom()}>
              Criar e gerar link
            </button>
            {lastCreatedRoom && (
              <div class="modal-note online-link">
                <code>{lastCreatedRoom.summary.shareUrl}</code>
                <div class="online-actions">
                  <button type="button" class="btn btn-compact btn-gold" onClick={() => onEnterRoom(lastCreatedRoom)}>Entrar</button>
                  <button type="button" class="btn btn-compact" onClick={() => void handleCopyText(lastCreatedRoom.summary.shareUrl, 'Link da sala')}>Copiar link</button>
                  <a
                    class="btn btn-compact"
                    target="_blank"
                    rel="noreferrer"
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Vem jogar Terra Brasilis comigo! Abra a sala sem cadastro: ${lastCreatedRoom.summary.shareUrl}`,
                    )}`}
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>

          <div>
            <h3 class="online-title">Entrar em uma partida</h3>
            <div class="online-field">
              <input class="input" aria-label="Código da sala" placeholder="Código da sala, como PIN-4821" value={joinCode} onInput={e => setJoinCode((e.target as HTMLInputElement).value)} />
              <button type="button" class="btn" onClick={() => void handleJoinRoom()}>Entrar</button>
            </div>
            <div class="online-field">
              <input class="input" aria-label="Código da rodada" placeholder="Rodada recebida pelo WhatsApp" value={importTurnCode} onInput={e => setImportTurnCode((e.target as HTMLInputElement).value)} />
              <button type="button" class="btn" onClick={() => void handleImportTurnCode()}>Carregar</button>
            </div>
            {roomFeedback && <p class="modal-note" role="status">{roomFeedback}</p>}

            <h3 class="modal-subhead">Suas partidas</h3>
            {rooms.length === 0 ? (
              <p class="modal-sub-muted">Nenhuma aberta. Crie uma e mande o link para alguém.</p>
            ) : (
              <div class="prod-list">
                {rooms.map(rm => (
                  <div key={rm.roomId} class="online-room">
                    <div>
                      <strong>{rm.roomId}</strong>{' '}
                      {rm.isYourTurn ? <span class="is-good">Sua vez</span> : <span class="modal-sub-muted">Vez de {rm.activePlayerName}</span>}
                      <div class="modal-sub-muted num-tabular">
                        Turno {rm.turn} · {rm.joinedHumans} de {rm.maxHumans} pessoas · {rm.turnMode === 'assincrono' ? 'cada um no seu tempo' : 'ao vivo'}
                      </div>
                    </div>
                    <div class="online-actions">
                      <button type="button" class={`btn btn-compact${rm.isYourTurn ? ' btn-gold' : ''}`} onClick={() => void handleResumeRoom(rm.roomId)}>Abrir</button>
                      <button type="button" class="btn btn-compact" onClick={() => void handleCopyText(rm.shareUrl, 'Link')}>Copiar link</button>
                      <button type="button" class="btn btn-compact" onClick={() => void handleExportTurnCode(rm.roomId)}>Copiar rodada</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'perfil' && (
        <div role="tabpanel" id="panel-online-perfil" aria-labelledby="tab-online-perfil" class="online-profile">
          <p class="modal-lead">Toda vitória sua, com qualquer Estado e em qualquer modo, soma pontos para o Estado que você escolher aqui.</p>
          <label class="setting">
            <span class="setting-copy">Apelido no placar</span>
            <input class="input" maxLength={24} value={nameInput} onInput={e => setNameInput((e.target as HTMLInputElement).value)} />
          </label>
          <label class="setting">
            <span class="setting-copy inline-flex-row"><StateFlag uf={flagOf(heartInput)} width={30} height={20} /> Estado do coração</span>
            <select value={heartInput} onChange={e => setHeartInput((e.target as HTMLSelectElement).value)}>
              {data.tribeList.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <dl class="recipe-count num-tabular">
            <div><dt>Vitórias</dt><dd>{profile.matchesWon}</dd></div>
            <div><dt>Pontos para o Estado</dt><dd>{profile.totalPointsContributed}</dd></div>
            <div><dt>Temporadas campeãs</dt><dd>{profile.championBadges.length}</dd></div>
          </dl>
          <div class="modal-foot">
            <span class="is-good" role="status">{profileSavedMsg}</span>
            <button type="button" class="btn btn-gold" onClick={() => void handleSaveProfile()}>Salvar perfil</button>
          </div>
        </div>
      )}
    </DialogModal>
  )
}
