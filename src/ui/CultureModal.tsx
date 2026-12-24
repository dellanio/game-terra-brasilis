import { Glyph, UnitPortrait } from './ArtIcons'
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

const REGION_LABEL: Record<string, string> = {
  norte: 'Norte',
  nordeste: 'Nordeste',
  centro_oeste: 'Centro-Oeste',
  'centro-oeste': 'Centro-Oeste',
  sudeste: 'Sudeste',
  sul: 'Sul',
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

  const discovered = data.recipeList.filter(r => player.discoveredRecipes.includes(r.id))
  const missingByRegion = new Map<string, number>()
  for (const r of data.recipeList) {
    if (!player.discoveredRecipes.includes(r.id)) missingByRegion.set(r.region, (missingByRegion.get(r.region) ?? 0) + 1)
  }
  const resourceName = (id: string) => data.resources[id]?.name ?? id
  const noCharge = player.jeitinhoCharges <= 0

  const TABS: Array<[CultureTab, string]> = [
    ['cozinha', 'Cozinha'],
    ['jeitinho', `Jeitinho (${player.jeitinhoCharges})`],
    ['encantados', 'Encantados'],
    ['guardiao', 'Guardião'],
  ]

  const useJeitinho = (kind: 'mover_apos_ataque' | 'concluir_producao' | 'atravessar_fronteira' | 'desfazer', targetId?: string) => {
    onDispatch({ type: 'USE_JEITINHO', playerId: player.id, kind, ...(targetId ? { targetId } : {}) })
    onClose()
  }

  const enchantedStatus = (def: GameData['enchantedList'][number]) => {
    const inst = Object.values(state.enchanted).find(e => e.defId === def.id)
    const visible = inst ? (player.fog[`${inst.coord.q},${inst.coord.r}`] ?? 0) >= 1 : false
    const label = def.isGlobalEvent
      ? state.cucaActiveTurns > 0
        ? `Rondando por mais ${state.cucaActiveTurns} turnos`
        : 'Aparece à noite'
      : !inst
        ? 'Fora deste mapa'
        : inst.capturedBy === player.id
          ? 'Seu espião: +5 de ouro por turno'
          : inst.pactOwnerId === player.id
            ? 'Em pacto com você'
            : !inst.active
              ? 'Derrotado'
              : visible
                ? 'Avistado'
                : 'Ainda não avistado'
    return { label, coord: inst && visible && inst.active ? inst.coord : null }
  }

  const goals: Array<[string, string, boolean]> = [
    ['Era', `${guardian.currentEra} de ${guardian.minEra}`, guardian.currentEra >= guardian.minEra],
    [
      'Floresta nativa em pé',
      `${guardian.preservedNativeTiles} de ${guardian.totalNativeTiles} hexágonos`,
      guardian.preservedNativeTiles >= 5 && guardian.preservedRatio >= 0.6,
    ],
    ['Maior área preservada do país', guardian.isLeader ? '1º lugar' : 'Outro Estado lidera', guardian.isLeader],
    ['Ouro', `${guardian.gold} de ${guardian.goldGoal}`, guardian.gold >= guardian.goldGoal],
    ['Turnos seguidos', `${player.guardianTurns} de 3`, player.guardianTurns >= 3],
  ]

  return (
    <DialogModal id="modal-culture" labelledBy="modal-culture-title" onClose={onClose}>
      <header class="modal-head">
        <h2 id="modal-culture-title">Cultura</h2>
        <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}><Glyph name="close" size={18} /></button>
      </header>

      <div
        class="folio-switch-bar is-modal-tabs"
        role="tablist"
        aria-label="Seções de Cultura"
        onKeyDown={e => handleTabListKeyDown(e, CULTURE_TABS, tab, setTab)}
      >
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            id={`tab-culture-${id}`}
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-culture-${id}`}
            tabIndex={tab === id ? 0 : -1}
            class={`folio-tab-btn ${tab === id ? 'is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-culture-${tab}`} aria-labelledby={`tab-culture-${tab}`}>
        {tab === 'cozinha' && (
          <>
            <p class="modal-lead">Junte dois recursos que você já tem, do território ou de rotas de comércio. Se a combinação existir, vira um prato com bônus por 6 turnos.</p>
            {player.activeDishes.length > 0 && (
              <p class="modal-note is-good">
                Na mesa: {player.activeDishes.map(d => `${data.recipes[d.recipeId]?.name ?? d.recipeId}, ${d.turnsRemaining} turnos`).join(' · ')}
              </p>
            )}
            {availableResources.length < 2 ? (
              <p class="modal-note">
                {availableResources.length === 0 ? 'Você ainda não tem nenhum ingrediente.' : `Por enquanto você só tem ${resourceName(availableResources[0]!)}.`} Expanda as
                fronteiras ou abra rotas de comércio.
              </p>
            ) : (
              <div class="cook-row">
                {([[pickA, setPickA, 'Primeiro ingrediente'], [pickB, setPickB, 'Segundo ingrediente']] as const).map(([value, set, label]) => (
                  <select key={label} aria-label={label} value={value} onChange={e => set((e.target as HTMLSelectElement).value)}>
                    <option value="">{label}</option>
                    {availableResources.map(id => (
                      <option key={id} value={id}>{resourceName(id)}</option>
                    ))}
                  </select>
                ))}
                <button type="button" class="btn btn-gold" disabled={!pickA || !pickB || pickA === pickB} onClick={handleCookExperiment}>
                  Cozinhar
                </button>
              </div>
            )}
            <div class="prod-list">
              {discovered.map(rec => (
                <div key={rec.id} class="prod-item">
                  <div>
                    <strong>{rec.name}</strong>
                    <div class="modal-sub-muted">{rec.ingredients.map(resourceName).join(' + ')}</div>
                    <div>{rec.description}</div>
                  </div>
                  <button
                    type="button"
                    class="btn btn-compact"
                    disabled={!rec.ingredients.every(i => availableResources.includes(i))}
                    onClick={() => onDispatch({ type: 'COOK_RECIPE', playerId: player.id, ingredients: rec.ingredients })}
                  >
                    Servir
                  </button>
                </div>
              ))}
            </div>
            {missingByRegion.size > 0 && (
              <>
                <h3 class="modal-subhead">Receitas a descobrir</h3>
                <dl class="recipe-count num-tabular">
                  {[...missingByRegion].map(([region, n]) => (
                    <div key={region}>
                      <dt>{REGION_LABEL[region] ?? region}</dt>
                      <dd>{n}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </>
        )}

        {tab === 'jeitinho' && (
          <>
            <p class="modal-lead">
              Você tem <strong>{player.jeitinhoCharges} {player.jeitinhoCharges === 1 ? 'carga' : 'cargas'}</strong>. Batalhas, conquistas, pactos, receitas e festas
              enchem a próxima: {player.jeitinhoFeatProgress} de 3 feitos.
            </p>
            <div class="prod-list">
              {(
                [
                  ['Mover após atacar', 'A unidade selecionada ganha 2 de movimento, mesmo depois de atacar.', noCharge || myUnits.length === 0, () => useJeitinho('mover_apos_ataque', selectedUnitId ?? myUnits[0]?.id)],
                  ['Concluir obra na hora', 'Termina a produção atual da cidade. Em maravilha, soma 60 de produção.', noCharge || myCities.length === 0, () => useJeitinho('concluir_producao', selectedCityId ?? myCities[0]?.id)],
                  ['Atravessar fronteiras fechadas', 'Todas as suas unidades passam até o fim do turno.', noCharge, () => useJeitinho('atravessar_fronteira')],
                  ['Desfazer última jogada', 'Volta ao momento antes do seu último comando neste turno.', noCharge || !state.undoSnapshotJson, () => useJeitinho('desfazer')],
                ] as Array<[string, string, boolean, () => void]>
              ).map(([name, desc, disabled, run]) => (
                <div key={name} class="prod-item">
                  <div>
                    <strong>{name}</strong>
                    <div class="modal-sub-muted">{desc}</div>
                  </div>
                  <button type="button" class="btn" disabled={disabled} onClick={run}>
                    Usar
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'encantados' && (
          <>
            {state.cucaActiveTurns > 0 && <p class="modal-note is-bad">A Cuca ronda o mapa por mais {state.cucaActiveTurns} turnos. Deixe guarnição nas cidades.</p>}
            <div class="prod-list">
              {data.enchantedList.map(def => {
                const { label, coord } = enchantedStatus(def)
                return (
                  <div key={def.id} class="prod-item is-top">
                    <UnitPortrait kind="e" id={def.id} unitClass="heroi" />
                    <div class="prod-item-copy">
                      <strong>{def.name}</strong> <span class="modal-sub-muted">{label}</span>
                      <div>{def.mechanicDescription}</div>
                    </div>
                    {coord && (
                      <button
                        type="button"
                        class="btn btn-compact"
                        onClick={() => {
                          onFocusCoord(coord)
                          onClose()
                        }}
                      >
                        Ver no mapa
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}

        {tab === 'guardiao' && (
          <>
            <p class="modal-lead">
              Vença mantendo a mata em pé: a partir da Era 3, tenha pelo menos 5 hexágonos de floresta nativa, 60% da sua mata preservada, a maior área preservada do país e
              a meta de ouro, por 3 turnos seguidos.
            </p>
            <ul class="goal-list num-tabular">
              {goals.map(([name, value, done]) => (
                <li key={name} class={done ? 'is-done' : ''}>
                  <Glyph name={done ? 'check' : 'hourglass'} size={16} />
                  <span>{name}</span>
                  <b>{value}</b>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </DialogModal>
  )
}
