import type { CityState, Command, GameData, GameState, PlayerState, TribeDef, UnitState } from '../core'
import {
  canBuildWonderInCity,
  computeCityYields,
  computeDistrictAdjacency,
  findBestDistrictTile,
  getBuyProductionCost,
  getCityGarrisonMilitaryUnit,
  getProductionCost,
  getProductionName,
  t,
} from '../core'
import { AzulejoCorner, BuyGoldCmdIcon, FestivalArtBanner, FestivalCmdIcon, ProductionItemIcon } from './ArtIcons'
import { StateFlag } from './StateFlag'

export interface CityLedgerPanelProps {
  city: CityState
  state: GameState
  player: PlayerState
  tribe: TribeDef
  data: GameData
  canBuildNaval: boolean
  bombardTarget: UnitState | null
  formatYieldsSummary: (y: { food: number; production: number; gold: number; science: number }) => string
  onCommand: (cmd: Command) => void
  onClose?: () => void
}

function stabilityDescriptor(val: number): { label: string; pct: number; tone: 'high' | 'mid' | 'low' } {
  const clamped = Math.max(-5, Math.min(12, val))
  const pct = Math.round(((clamped + 5) / 17) * 100)
  if (val >= 5) return { label: 'Próspera', pct, tone: 'high' }
  if (val >= 0) return { label: 'Estável', pct, tone: 'mid' }
  return { label: 'Instável', pct, tone: 'low' }
}

export function CityLedgerPanel({
  city,
  state,
  player,
  tribe,
  data,
  canBuildNaval,
  bombardTarget,
  formatYieldsSummary,
  onCommand,
}: CityLedgerPanelProps) {
  const cityYields = computeCityYields(city, state, player, data)
  const prodPerTurn = Math.max(1, cityYields.production)
  const foodPerTurn = Math.max(1, cityYields.food)
  const foodPct = Math.min(100, Math.round((city.foodStored / Math.max(1, city.foodNeeded)) * 100))
  const foodTurns = Math.max(1, Math.ceil(Math.max(0, city.foodNeeded - city.foodStored) / foodPerTurn))

  const cur = city.currentProduction
  const kindLabel: Record<string, string> = {
    unit: 'Unidade em preparo',
    building: 'Construção em andamento',
    district: 'Distrito em obra',
    wonder: 'Maravilha em obra',
  }
  const curName = cur ? getProductionName(cur.kind, cur.id, data) : ''
  const curUnitDef = cur?.kind === 'unit' ? data.units[cur.id] : undefined
  const curPct = cur ? Math.min(100, Math.round((cur.progress / Math.max(1, cur.totalCost)) * 100)) : 0
  const curRemaining = cur ? Math.max(0, cur.totalCost - cur.progress) : 0
  const curTurnsLeft = cur ? Math.max(1, Math.ceil(curRemaining / prodPerTurn)) : 0
  const buyGoldCost = cur ? getBuyProductionCost(player, curRemaining, data) : 0
  const canAffordBuy = player.gold >= buyGoldCost
  const estimateTurns = (cost: number) => Math.max(1, Math.ceil(cost / prodPerTurn))

  const stab = stabilityDescriptor(city.stability)
  const garrison = getCityGarrisonMilitaryUnit(state, city, data)
  const garrisonName = garrison
    ? garrison.isHero
      ? (data.heroes[garrison.heroId ?? '']?.name ?? 'Herói')
      : (data.units[garrison.defId]?.name ?? garrison.defId)
    : null
  const fest = !city.isVassal ? data.festivals[tribe.festivalId] : undefined
  const canInvokeFest = Boolean(fest && city.festivalUsedInEra < player.era && city.festivalTurnsRemaining === 0)

  return (
    <div class="city-folio">
      <AzulejoCorner position="tl" size={22} />
      <AzulejoCorner position="tr" size={22} />

      {/* Cabeçalho com brasão/bandeira do estado, nome da cidade e população */}
      <header class="city-folio-header">
        <div class="city-folio-id">
          <div class="city-crest-frame">
            <StateFlag uf={tribe.code} width={34} height={24} />
          </div>
          <div>
            <h3 class="city-folio-name">
              {city.name}
              {city.isCapital && <span class="city-capital-mark" title="Capital do Estado">★</span>}
            </h3>
            <div class="city-folio-sub">
              <span>{tribe.name}</span>
              <span>·</span>
              <span>Integridade {city.hp}/{city.maxHp}</span>
              {city.maxWallHp > 0 && <span>· Muralha {city.wallHp}/{city.maxWallHp}</span>}
              {city.fortificationLevel > 0 && <span>· Fort. Nv.{city.fortificationLevel}</span>}
              {city.isVassal && <span class="city-vassal-tag">· Vassala</span>}
            </div>
          </div>
        </div>
        <div class="city-pop-medallion" data-hint={`População ${city.population}|Cada habitante trabalha um hexágono produtivo no território da cidade.`}>
          <span class="city-pop-num num-tabular">{city.population}</span>
          <span class="city-pop-lbl">Hab.</span>
        </div>
      </header>

      {/* Aviso discreto de guarnição militar ativa */}
      {garrison && garrisonName && (
        <div class="city-garrison-line">
          <span class="city-garrison-dot" aria-hidden="true" />
          <span>
            Guarnição ativa: <strong>{garrisonName}</strong> (HP {garrison.hp}/{garrison.maxHp}) — protege a cidade em combate
          </span>
        </div>
      )}

      {/* Foco da cidade: decide quais hexágonos a população trabalha */}
      {!city.isVassal && (
        <section class="city-focus-row" role="group" aria-label="Foco da cidade">
          <span class="city-focus-label" data-hint="Foco da Cidade|A população escolhe os hexágonos pelo foco: o rendimento escolhido pesa 2,5 vezes mais. Equilibrado mantém a escolha padrão.">
            Foco
          </span>
          {(
            [
              ['equilibrado', 'Equilíbrio'],
              ['comida', 'Comida'],
              ['producao', 'Produção'],
              ['ouro', 'Ouro'],
              ['ciencia', 'Ciência'],
            ] as const
          ).map(([fVal, fLabel]) => {
            const active = (city.focus ?? 'equilibrado') === fVal
            return (
              <button
                key={fVal}
                type="button"
                class={`city-focus-btn is-${fVal}${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onCommand({ type: 'SET_CITY_FOCUS', playerId: player.id, cityId: city.id, focus: fVal })}
              >
                {fLabel}
              </button>
            )
          })}
        </section>
      )}

      {/* Três barras temáticas de status: Comida, Produção e Estabilidade (sem cards aninhados) */}
      <section class="city-meters-section" aria-label="Indicadores da Cidade">
        {/* Barra 1: Comida / Crescimento */}
        <div class="city-meter-row">
          <div class="city-meter-labels">
            <span class="city-meter-title">Comida e Crescimento</span>
            <span class="city-meter-val num-tabular">
              {city.foodStored}/{city.foodNeeded} · <strong>+{cityYields.food}/t</strong> · {foodTurns === 1 ? 'cresce no próx. turno' : `${foodTurns} turnos`}
            </span>
          </div>
          <div
            class="meter-track meter-food"
            role="progressbar"
            aria-label={`Crescimento de ${city.name}`}
            aria-valuenow={city.foodStored}
            aria-valuemin={0}
            aria-valuemax={city.foodNeeded}
          >
            <div class="meter-fill" style={{ width: `${foodPct}%` }} />
          </div>
        </div>

        {/* Barra 2: Produção e Andamento da Obra Atual */}
        <div class="city-meter-row" data-panel="city-production-progress">
          <div class="city-meter-labels">
            <span class="city-meter-title">
              {cur ? (
                <>
                  {kindLabel[cur.kind] ?? t(data, 'panel.production')}:{' '}
                  <strong class="city-prod-highlight">{curName}</strong>
                </>
              ) : (
                <>Produção: <strong class="city-prod-idle">Ociosa</strong></>
              )}
            </span>
            <span class="city-meter-val num-tabular">
              {cur ? (
                <>
                  {cur.progress}/{cur.totalCost} ({curPct}%) · <strong>+{cityYields.production}/t</strong> ·{' '}
                  <em class="city-eta-text">{curTurnsLeft === 1 ? 'pronto no próx. turno' : `${curTurnsLeft} turnos`}</em>
                </>
              ) : (
                <>+{cityYields.production} Produção/t disponíveis</>
              )}
            </span>
          </div>
          <div class="city-prod-bar-wrap">
            {cur && <ProductionItemIcon kind={cur.kind} unitDef={curUnitDef} />}
            <div
              class="meter-track meter-prod"
              role="progressbar"
              aria-label={cur ? `Andamento de ${curName}` : 'Produção ociosa'}
              aria-valuenow={cur?.progress ?? 0}
              aria-valuemin={0}
              aria-valuemax={cur?.totalCost ?? 100}
            >
              <div class="meter-fill" style={{ width: `${cur ? curPct : 0}%` }} />
            </div>
            {cur && (
              <button
                type="button"
                class="btn-brass-inline"
                disabled={!canAffordBuy}
                data-hint={`Acelerar com Ouro (${buyGoldCost} ouro)|Conclui imediatamente "${curName}" usando o tesouro do Estado (saldo atual: ${player.gold} ouro).`}
                onClick={() => onCommand({ type: 'BUY_PRODUCTION', playerId: player.id, cityId: city.id })}
              >
                <BuyGoldCmdIcon size={18} />
                <span>Comprar {buyGoldCost} ouro</span>
              </button>
            )}
          </div>
        </div>

        {/* Barra 3: Estabilidade + Rendimentos de Ouro/Ciência */}
        <div class="city-meter-row">
          <div class="city-meter-labels">
            <span class="city-meter-title">Estabilidade · {stab.label}</span>
            <span class="city-meter-val num-tabular">
              {city.stability >= 0 ? `+${city.stability}` : city.stability} · Ouro <strong>+{cityYields.gold}/t</strong> · Ciência <strong>+{cityYields.science}/t</strong>
            </span>
          </div>
          <div
            class={`meter-track meter-stability tone-${stab.tone}`}
            role="meter"
            aria-label={`Estabilidade de ${city.name}: ${stab.label}`}
            aria-valuenow={city.stability}
            aria-valuemin={-5}
            aria-valuemax={12}
          >
            <div class="meter-fill" style={{ width: `${stab.pct}%` }} />
          </div>
        </div>
      </section>

      {/* Maravilhas construídas + ações especiais de cidade conquistada / bombardeio */}
      {(city.wonders.length > 0 || bombardTarget || (!city.isCapital && city.originalOwnerId !== player.id)) && (
        <div class="city-special-strip">
          {city.wonders.length > 0 && (
            <div class="city-wonders-line">
              Maravilhas: <strong>{city.wonders.map(wid => data.wonders[wid]?.name ?? wid).join(', ')}</strong>
            </div>
          )}
          <div class="city-special-actions">
            {bombardTarget && (
              <button
                type="button"
                class="btn btn-danger"
                data-hint="Bombardeio da Muralha|Dispara das fortificações da cidade contra o inimigo ao alcance sem sofrer contra-ataque."
                onClick={() => onCommand({ type: 'CITY_BOMBARD', playerId: player.id, cityId: city.id, targetUnitId: bombardTarget.id })}
              >
                Bombardear {data.units[bombardTarget.defId]?.name ?? 'Inimigo'}
              </button>
            )}
            {!city.isCapital && city.originalOwnerId !== player.id && (
              <button
                type="button"
                class="btn"
                data-hint={
                  city.isVassal
                    ? 'Anexar Cidade|Assume controle direto da produção e dos rendimentos.'
                    : 'Tornar Vassala|Aumenta estabilidade em troca de pagar tributo reduzido.'
                }
                onClick={() =>
                  onCommand({
                    type: 'ANNEX_OR_VASSAL',
                    playerId: player.id,
                    cityId: city.id,
                    mode: city.isVassal ? 'anexar' : 'vassala',
                  })
                }
              >
                {city.isVassal ? 'Anexar cidade' : 'Tornar vassala'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cartão Editorial Ilustrado de Festa Regional (ex.: Carnaval de Olinda e Recife) */}
      {fest && (
        <section class={`festival-broadside ${city.festivalTurnsRemaining > 0 ? 'is-active' : ''}`} aria-label={`Evento Regional: ${fest.name}`}>
          <FestivalArtBanner region={tribe.region} festivalId={fest.id} />
          <div class="festival-broadside-body">
            <div class="festival-kicker">
              {city.festivalTurnsRemaining > 0
                ? `Festa em celebração · ${city.festivalTurnsRemaining} turnos restantes`
                : `Evento Regional · Era ${player.era}`}
            </div>
            <h4 class="festival-title">{fest.name}</h4>
            <div class="festival-bonuses num-tabular">
              <span>{fest.duration} turnos</span>
              <span>·</span>
              <span>+{fest.goldBonus} ouro/t</span>
              <span>·</span>
              <span>+{fest.stabilityBonus} estabilidade</span>
            </div>
          </div>
          <div class="festival-broadside-cta">
            <button
              type="button"
              class={`btn-wax-seal ${city.festivalTurnsRemaining > 0 ? 'is-celebrating' : ''}`}
              disabled={!canInvokeFest}
              data-hint={`Festa Regional: ${fest.name}|${fest.description} (${fest.duration} turnos · +${fest.goldBonus} Ouro/t · +${fest.stabilityBonus} Estabilidade)`}
              onClick={() => onCommand({ type: 'START_FESTIVAL', playerId: player.id, cityId: city.id })}
            >
              <FestivalCmdIcon size={18} />
              <span>
                {city.festivalTurnsRemaining > 0
                  ? 'Em festa'
                  : canInvokeFest
                    ? 'Celebrar'
                    : `Usada Era ${player.era}`}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Fila / Catálogo de Produção com miniaturas, custo e turnos restantes */}
      <section class="city-roster-section" aria-label="Escolher produção da cidade">
        <div class="city-roster-heading">
          <span>Fila de Produção</span>
          <span class="city-roster-hint">Selecione uma unidade ou obra</span>
        </div>

        <div class="prod-ledger-list">
          {data.unitList
            .filter(
              u =>
                u.era <= state.maxEra &&
                (!u.naval || canBuildNaval) &&
                (!u.uniqueToTribe || u.uniqueToTribe === player.tribeId) &&
                (!u.requiredTech || player.completedTechs.includes(u.requiredTech)),
            )
            .map(u => {
              const itemCost = getProductionCost(player, 'unit', u.id, data) ?? u.cost
              const isActive = cur?.kind === 'unit' && cur.id === u.id
              const estTurns = estimateTurns(itemCost)
              return (
                <div key={u.id} class={`prod-ledger-row ${isActive ? 'is-producing' : ''}`}>
                  <ProductionItemIcon kind="unit" unitDef={u} />
                  <div class="prod-ledger-info">
                    <div class="prod-ledger-name">{u.name}</div>
                    <div class="prod-ledger-meta num-tabular">
                      {itemCost} Prod · {isActive ? `${curTurnsLeft} ${curTurnsLeft === 1 ? 'turno rest.' : 'turnos rest.'}` : `${estTurns} ${estTurns === 1 ? 'turno' : 'turnos'}`}
                      {u.strength > 0 ? ` · Força ${u.strength}` : ''}
                    </div>
                    {isActive && (
                      <div
                        class="prod-mini-track"
                        role="progressbar"
                        aria-label={`Andamento de ${u.name}`}
                        aria-valuenow={curPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div class="prod-mini-fill" style={{ width: `${curPct}%` }} />
                      </div>
                    )}
                  </div>
                  {isActive ? (
                    <span class="prod-active-seal num-tabular">Em curso · {curPct}%</span>
                  ) : (
                    <button
                      type="button"
                      class="prod-order-btn"
                      data-hint={`${u.name} (${itemCost} Prod · ${estTurns}t)|Força ${u.strength}${u.rangedStrength ? ` · Distância ${u.rangedStrength} (alc. ${u.range})` : ''} · Mov ${u.movement} · HP ${u.maxHp}${u.upkeep ? ` · Manut. ${u.upkeep} ouro/t` : ''}. ${u.description}`}
                      onClick={() =>
                        onCommand({
                          type: 'SET_PRODUCTION',
                          playerId: player.id,
                          cityId: city.id,
                          kind: 'unit',
                          itemId: u.id,
                        })
                      }
                    >
                      Produzir
                    </button>
                  )}
                </div>
              )
            })}

          {data.buildingList
            .filter(
              b =>
                b.era <= state.maxEra &&
                !city.buildings.includes(b.id) &&
                (!b.uniqueToTribe || b.uniqueToTribe === player.tribeId) &&
                (!b.requiredTech || player.completedTechs.includes(b.requiredTech)),
            )
            .map(b => {
              const itemCost = getProductionCost(player, 'building', b.id, data) ?? b.cost
              const isActive = cur?.kind === 'building' && cur.id === b.id
              const estTurns = estimateTurns(itemCost)
              return (
                <div key={b.id} class={`prod-ledger-row ${isActive ? 'is-producing' : ''}`}>
                  <ProductionItemIcon kind="building" />
                  <div class="prod-ledger-info">
                    <div class="prod-ledger-name">{b.name}</div>
                    <div class="prod-ledger-meta num-tabular">
                      {itemCost} Prod · {isActive ? `${curTurnsLeft}t rest.` : `${estTurns} ${estTurns === 1 ? 'turno' : 'turnos'}`}
                      {formatYieldsSummary(b.yields) ? ` · ${formatYieldsSummary(b.yields)}` : ''}
                    </div>
                    {isActive && (
                      <div
                        class="prod-mini-track"
                        role="progressbar"
                        aria-label={`Andamento de ${b.name}`}
                        aria-valuenow={curPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div class="prod-mini-fill" style={{ width: `${curPct}%` }} />
                      </div>
                    )}
                  </div>
                  {isActive ? (
                    <span class="prod-active-seal num-tabular">Em obra · {curPct}%</span>
                  ) : (
                    <button
                      type="button"
                      class="prod-order-btn"
                      data-hint={`${b.name} (${itemCost} Prod · ${estTurns}t)|${formatYieldsSummary(b.yields) || 'Infraestrutura'}${b.defenseBonus ? ` · +${b.defenseBonus} Def` : ''}${b.stabilityBonus ? ` · +${b.stabilityBonus} Estab.` : ''}. ${b.description}`}
                      onClick={() =>
                        onCommand({
                          type: 'SET_PRODUCTION',
                          playerId: player.id,
                          cityId: city.id,
                          kind: 'building',
                          itemId: b.id,
                        })
                      }
                    >
                      Construir
                    </button>
                  )}
                </div>
              )
            })}

          {data.districtList
            .filter(
              d =>
                d.id !== 'centro' &&
                !city.districts.some(x => x.type === d.id) &&
                (!d.requiredTech || player.completedTechs.includes(d.requiredTech)),
            )
            .map(d => {
              const bestTile = findBestDistrictTile(state, city, d.id, data)
              const adj = bestTile ? computeDistrictAdjacency(d.id, bestTile, state, data) : null
              const adjStr = adj
                ? [
                    adj.food ? `+${adj.food}C` : '',
                    adj.production ? `+${adj.production}P` : '',
                    adj.gold ? `+${adj.gold}O` : '',
                    adj.science ? `+${adj.science}Ci` : '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                : ''
              const itemCost = getProductionCost(player, 'district', d.id, data) ?? d.cost
              const isActive = cur?.kind === 'district' && cur.id === d.id
              const estTurns = estimateTurns(itemCost)
              return (
                <div key={d.id} class={`prod-ledger-row ${isActive ? 'is-producing' : ''}`}>
                  <ProductionItemIcon kind="district" />
                  <div class="prod-ledger-info">
                    <div class="prod-ledger-name">Distrito: {d.name}</div>
                    <div class="prod-ledger-meta num-tabular">
                      {itemCost} Prod · {isActive ? `${curTurnsLeft}t rest.` : `${estTurns}t`}
                      {adjStr ? ` · Adj. ${adjStr}` : ''}
                    </div>
                    {isActive && (
                      <div
                        class="prod-mini-track"
                        role="progressbar"
                        aria-label={`Andamento de ${d.name}`}
                        aria-valuenow={curPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div class="prod-mini-fill" style={{ width: `${curPct}%` }} />
                      </div>
                    )}
                  </div>
                  {isActive ? (
                    <span class="prod-active-seal num-tabular">Em obra · {curPct}%</span>
                  ) : (
                    <button
                      type="button"
                      class="prod-order-btn"
                      disabled={!bestTile}
                      data-hint={`Distrito: ${d.name} (${itemCost} Prod · ${estTurns}t)|${formatYieldsSummary(d.baseYields)}${adjStr ? ` · Bônus adjacência: ${adjStr}` : ''}. ${d.description}`}
                      onClick={() =>
                        bestTile &&
                        onCommand({
                          type: 'SET_PRODUCTION',
                          playerId: player.id,
                          cityId: city.id,
                          kind: 'district',
                          itemId: d.id,
                          targetCoord: bestTile,
                        })
                      }
                    >
                      {bestTile ? 'Erguer' : 'Sem hex'}
                    </button>
                  )}
                </div>
              )
            })}

          {data.wonderList
            .filter(w => w.era <= state.maxEra && (!w.requiredTech || player.completedTechs.includes(w.requiredTech)))
            .map(w => {
              const elig = canBuildWonderInCity(state, city, w.id, data)
              const itemCost = getProductionCost(player, 'wonder', w.id, data) ?? w.cost
              const isActive = cur?.kind === 'wonder' && cur.id === w.id
              const estTurns = estimateTurns(itemCost)
              return (
                <div key={w.id} class={`prod-ledger-row ${isActive ? 'is-producing' : ''}`}>
                  <ProductionItemIcon kind="wonder" />
                  <div class="prod-ledger-info">
                    <div class="prod-ledger-name">Maravilha: {w.name}</div>
                    <div class="prod-ledger-meta num-tabular">
                      {itemCost} Prod · {isActive ? `${curTurnsLeft}t rest.` : `${estTurns}t`} · {w.globalEffect}
                    </div>
                    {isActive && (
                      <div
                        class="prod-mini-track"
                        role="progressbar"
                        aria-label={`Andamento de ${w.name}`}
                        aria-valuenow={curPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div class="prod-mini-fill" style={{ width: `${curPct}%` }} />
                      </div>
                    )}
                  </div>
                  {isActive ? (
                    <span class="prod-active-seal num-tabular">Em obra · {curPct}%</span>
                  ) : (
                    <button
                      type="button"
                      class="prod-order-btn"
                      disabled={!elig.ok}
                      data-hint={`Maravilha: ${w.name} (${itemCost} Prod · ${estTurns}t)|${w.globalEffect} (+${w.victoryPoints} pts). ${w.description}`}
                      onClick={() =>
                        onCommand({
                          type: 'SET_PRODUCTION',
                          playerId: player.id,
                          cityId: city.id,
                          kind: 'wonder',
                          itemId: w.id,
                        })
                      }
                    >
                      {elig.ok ? 'Erguer' : 'Indisp.'}
                    </button>
                  )}
                </div>
              )
            })}
        </div>
      </section>
    </div>
  )
}
