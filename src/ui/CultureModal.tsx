import { useState } from 'preact/hooks'
import { computeGuardianMetrics, getPlayerAvailableResources } from '../core'
import type { Command, GameData, GameState, PlayerState } from '../core'
import { DialogModal } from './DialogModal'
import { handleTabListKeyDown } from './a11y'

type CultureTab = 'cozinha' | 'jeitinho' | 'encantados' | 'guardiao'
const CULTURE_TABS: readonly CultureTab[] = ['cozinha', 'jeitinho', 'encantados', 'guardiao']

interface CultureModalProps {
  state: GameState
  player: PlayerState
  data: GameData
  selectedUnitId: string | null
  selectedCityId: string | null
  onDispatch: (cmd: Command) => { ok: boolean; error?: string }
  onFocusCoord: (coord: { q: number; r: number }) => void
  onClose: () => void
}

export function CultureModal({
  state,
  player,
  data,
  selectedUnitId,
  selectedCityId,
  onDispatch,
  onFocusCoord,
  onClose,
}: CultureModalProps) {
  const [tab, setTab] = useState<CultureTab>('cozinha')
  const [pickA, setPickA] = useState<string>('')
  const [pickB, setPickB] = useState<string>('')

  const availableResources = getPlayerAvailableResources(state, player.id)
  const guardian = computeGuardianMetrics(state, player.id)
  const myCities = Object.values(state.cities).filter(c => c.ownerId === player.id)
  const myUnits = Object.values(state.units).filter(u => u.ownerId === player.id)

  const handleCookExperiment = () => {
    if (!pickA || !pickB || pickA === pickB) return
    onDispatch({ type: 'COOK_RECIPE', playerId: player.id, ingredients: [pickA, pickB] })
  }

  return (
    <DialogModal id="modal-culture" labelledBy="modal-culture-title" cardStyle={{ maxWidth: 660 }} onClose={onClose}>
        <div class="context-header">
          <h2 id="modal-culture-title" class="context-title">Cultura, Folclore & Guardião</h2>
          <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}>✕</button>
        </div>

        <div
          class="folio-switch-bar is-modal-tabs"
          role="tablist"
          aria-label="Seções de Cultura"
          onKeyDown={e => handleTabListKeyDown(e, CULTURE_TABS, tab, setTab)}
        >
          <button
            type="button"
            id="tab-culture-cozinha"
            role="tab"
            aria-selected={tab === 'cozinha'}
            aria-controls="panel-culture-cozinha"
            tabIndex={tab === 'cozinha' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'cozinha' ? 'is-active' : ''}`}
            onClick={() => setTab('cozinha')}
          >
            Cozinha ({player.discoveredRecipes.length}/{data.recipeList.length})
          </button>
          <button
            type="button"
            id="tab-culture-jeitinho"
            role="tab"
            aria-selected={tab === 'jeitinho'}
            aria-controls="panel-culture-jeitinho"
            tabIndex={tab === 'jeitinho' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'jeitinho' ? 'is-active' : ''}`}
            onClick={() => setTab('jeitinho')}
          >
            Jeitinho ({player.jeitinhoCharges})
          </button>
          <button
            type="button"
            id="tab-culture-encantados"
            role="tab"
            aria-selected={tab === 'encantados'}
            aria-controls="panel-culture-encantados"
            tabIndex={tab === 'encantados' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'encantados' ? 'is-active' : ''}`}
            onClick={() => setTab('encantados')}
          >
            Encantados (8)
          </button>
          <button
            type="button"
            id="tab-culture-guardiao"
            role="tab"
            aria-selected={tab === 'guardiao'}
            aria-controls="panel-culture-guardiao"
            tabIndex={tab === 'guardiao' ? 0 : -1}
            class={`folio-tab-btn ${tab === 'guardiao' ? 'is-active' : ''}`}
            onClick={() => setTab('guardiao')}
          >
            Guardião ({Math.round(guardian.preservedRatio * 100)}%)
          </button>
        </div>

        {tab === 'cozinha' && (
          <div role="tabpanel" id="panel-culture-cozinha" aria-labelledby="tab-culture-cozinha">
            <p style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', marginBottom: 8 }}>
              Combine dois recursos acessíveis (território ou rota comercial) para descobrir pratos regionais que concedem bônus por 6 turnos.
            </p>
            {player.activeDishes.length > 0 && (
              <div style={{ padding: '6px 10px', marginBottom: 10, background: 'rgba(34, 226, 125, 0.14)', border: '1px solid rgba(34, 226, 125, 0.4)', borderRadius: 6, fontSize: '0.875rem' }}>
                <strong>Pratos ativos:</strong>{' '}
                {player.activeDishes
                  .map(d => `${data.recipes[d.recipeId]?.name ?? d.recipeId} (${d.turnsRemaining}t)`)
                  .join(' · ')}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
              <select value={pickA} onChange={e => setPickA((e.target as HTMLSelectElement).value)} style={{ padding: 5 }}>
                <option value="">Ingrediente 1...</option>
                {availableResources.map(rId => (
                  <option key={rId} value={rId}>{data.resources[rId]?.name ?? rId}</option>
                ))}
              </select>
              <span>+</span>
              <select value={pickB} onChange={e => setPickB((e.target as HTMLSelectElement).value)} style={{ padding: 5 }}>
                <option value="">Ingrediente 2...</option>
                {availableResources.map(rId => (
                  <option key={rId} value={rId}>{data.resources[rId]?.name ?? rId}</option>
                ))}
              </select>
              <button
                class="btn btn-gold"
                disabled={!pickA || !pickB || pickA === pickB}
                onClick={handleCookExperiment}
              >
                Experimentar Prato
              </button>
            </div>
            {availableResources.length < 2 && (
              <div style={{ fontSize: '0.875rem', color: '#ffb86c', marginBottom: 8 }}>
                Recursos disponíveis no momento: {availableResources.length === 0 ? 'nenhum' : availableResources.map(r => data.resources[r]?.name ?? r).join(', ')}. Expanda fronteiras ou abra rotas comerciais para reunir mais ingredientes.
              </div>
            )}
            <div class="prod-list">
              {data.recipeList.map(rec => {
                const discovered = player.discoveredRecipes.includes(rec.id)
                const hasBoth = availableResources.includes(rec.ingredients[0]) && availableResources.includes(rec.ingredients[1])
                const ingNames = rec.ingredients.map(i => data.resources[i]?.name ?? i).join(' + ')
                return (
                  <div key={rec.id} class="prod-item">
                    <div>
                      <strong>{discovered ? rec.name : 'Receita a descobrir'}</strong>{' '}
                      <span style={{ fontSize: '0.875rem', color: 'var(--cyan)' }}>({discovered ? ingNames : 'Experimente combinar recursos'})</span>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>{discovered ? rec.description : `Região: ${rec.region}`}</div>
                    </div>
                    {discovered && (
                      <button
                        class="btn btn-primary"
                        disabled={!hasBoth}
                        style={{ padding: '3px 8px', fontSize: '0.875rem' }}
                        onClick={() => onDispatch({ type: 'COOK_RECIPE', playerId: player.id, ingredients: rec.ingredients })}
                      >
                        Servir
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {tab === 'jeitinho' && (
          <div role="tabpanel" id="panel-culture-jeitinho" aria-labelledby="tab-culture-jeitinho">
            <p style={{ fontSize: '0.875rem', marginBottom: 8 }}>
              <strong>Cargas disponíveis: {player.jeitinhoCharges}</strong> · Progresso de feitos para próxima carga: {player.jeitinhoFeatProgress}/3 (batalhas, conquistas, pactos, receitas e festas recarregam o Jeitinho).
            </p>
            <div class="prod-list">
              <div class="prod-item">
                <div>
                  <strong>Mover após atacar</strong>
                  <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>Permite que a unidade selecionada volte a se movimentar (+2 MP) mesmo depois de atacar.</div>
                </div>
                <button
                  class="btn btn-gold"
                  disabled={player.jeitinhoCharges <= 0 || myUnits.length === 0}
                  onClick={() => {
                    onDispatch({
                      type: 'USE_JEITINHO',
                      playerId: player.id,
                      kind: 'mover_apos_ataque',
                      targetId: selectedUnitId ?? myUnits[0]?.id,
                    })
                    onClose()
                  }}
                >
                  Usar
                </button>
              </div>

              <div class="prod-item">
                <div>
                  <strong>Concluir obra na hora</strong>
                  <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>Conclui imediatamente a produção civil/militar atual (ou +60 produção em Maravilha).</div>
                </div>
                <button
                  class="btn btn-gold"
                  disabled={player.jeitinhoCharges <= 0 || myCities.length === 0}
                  onClick={() => {
                    onDispatch({
                      type: 'USE_JEITINHO',
                      playerId: player.id,
                      kind: 'concluir_producao',
                      targetId: selectedCityId ?? myCities[0]?.id,
                    })
                    onClose()
                  }}
                >
                  Usar
                </button>
              </div>

              <div class="prod-item">
                <div>
                  <strong>Atravessar fronteiras fechadas</strong>
                  <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>Todas as suas unidades ignoram fronteiras fechadas até o fim deste turno.</div>
                </div>
                <button
                  class="btn btn-gold"
                  disabled={player.jeitinhoCharges <= 0}
                  onClick={() => {
                    onDispatch({ type: 'USE_JEITINHO', playerId: player.id, kind: 'atravessar_fronteira' })
                    onClose()
                  }}
                >
                  Usar
                </button>
              </div>

              <div class="prod-item">
                <div>
                  <strong>Desfazer última jogada</strong>
                  <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>Volta exatamente ao estado anterior ao último comando deste turno.</div>
                </div>
                <button
                  class="btn btn-primary"
                  disabled={player.jeitinhoCharges <= 0 || !state.undoSnapshotJson}
                  onClick={() => {
                    onDispatch({ type: 'USE_JEITINHO', playerId: player.id, kind: 'desfazer' })
                    onClose()
                  }}
                >
                  Desfazer
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'encantados' && (
          <div role="tabpanel" id="panel-culture-encantados" aria-labelledby="tab-culture-encantados">
            <p style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', marginBottom: 8 }}>
              Os 8 Encantados representam tradições vivas do Brasil. Aproxime uma unidade no mapa para firmar pacto, oferecer tributo, capturar o Saci ou enfrentar o Mapinguari.
              {state.cucaActiveTurns > 0 && ` ALERTA: A Cuca ronda o mapa (${state.cucaActiveTurns}t restantes) — mantenha guarnição nas cidades!`}
            </p>
            <div class="prod-list">
              {data.enchantedList.map(def => {
                const inst = Object.values(state.enchanted).find(e => e.defId === def.id)
                const isVisible = inst ? (player.fog[`${inst.coord.q},${inst.coord.r}`] ?? 0) >= 1 : false
                const statusLabel = def.isGlobalEvent
                  ? state.cucaActiveTurns > 0
                    ? `Rondando (${state.cucaActiveTurns}t)`
                    : 'Evento noturno global'
                  : !inst
                    ? 'Ausente neste mapa'
                    : inst.capturedBy === player.id
                      ? 'Espião aliado (+5 ouro/t)'
                      : inst.pactOwnerId === player.id
                        ? 'Em pacto com você'
                        : !inst.active
                          ? 'Derrotado'
                          : isVisible
                            ? `Avistado (${inst.coord.q}, ${inst.coord.r})`
                            : 'Na névoa do mapa'
                return (
                  <div key={def.id} class="prod-item">
                    <div>
                      <strong>{def.name}</strong> <span style={{ fontSize: '0.875rem', color: '#ffe066' }}>· {statusLabel}</span>
                      <div style={{ fontSize: '0.875rem', color: '#dbe8fd' }}>{def.mechanicDescription}</div>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', fontStyle: 'italic' }}>{def.folkloreNote}</div>
                    </div>
                    {inst && isVisible && inst.active && (
                      <button
                        class="btn"
                        style={{ padding: '3px 8px', fontSize: '0.875rem' }}
                        onClick={() => {
                          onFocusCoord(inst.coord)
                          onClose()
                        }}
                      >
                        Ver
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {tab === 'guardiao' && (
          <div role="tabpanel" id="panel-culture-guardiao" aria-labelledby="tab-culture-guardiao">
            <p style={{ fontSize: '0.875rem', marginBottom: 10 }}>
              <strong>Vitória Guardião (Floresta em Pé):</strong> a partir da Era 3, mantenha pelo menos 5 hexágonos de floresta nativa intactos (≥ 60% do seu território florestal preservado), seja o líder nacional em área preservada e atinja a meta de ouro por 3 turnos seguidos.
            </p>
            <div style={{ display: 'grid', gap: 8, padding: 10, background: 'rgba(34, 226, 125, 0.12)', border: '1px solid rgba(34, 226, 125, 0.35)', borderRadius: 6, fontSize: '0.875rem' }}>
              <div><strong>Era mínima:</strong> Era {guardian.currentEra} / {guardian.minEra} {guardian.currentEra >= guardian.minEra ? '(Liberada)' : '(Avance até a Era 3)'}</div>
              <div><strong>Floresta nativa em pé:</strong> {guardian.preservedNativeTiles} / {guardian.totalNativeTiles} hexágonos ({Math.round(guardian.preservedRatio * 100)}%)</div>
              <div><strong>Líder nacional em preservação:</strong> {guardian.isLeader ? 'Sim (1º lugar)' : 'Ainda não'}</div>
              <div><strong>Ouro acumulado:</strong> {guardian.gold} / {guardian.goldGoal} ouro (florestas em pé rendem ouro crescente a partir da Era 3)</div>
              <div><strong>Turnos qualificado:</strong> {player.guardianTurns} / 3 turnos</div>
            </div>
          </div>
        )}
    </DialogModal>
  )
}
