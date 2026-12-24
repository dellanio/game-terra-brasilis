import type { AxialCoord, CityState, Command, GameData, GameState, PlayerState, TribeDef, UnitDef, UnitState } from '../core'
import {
  canBuildWonderInCity,
  computeCityYields,
  computeDistrictAdjacency,
  findBestDistrictTile,
  getBuyProductionCost,
  getCityGarrisonMilitaryUnit,
  getProductionCost,
  getProductionName,
} from '../core'
import { Glyph, ProductionItemIcon } from './ArtIcons'
import type { GlyphName } from './ArtIcons'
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

  const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`)
  const turnsText = (n: number) => `${n} ${n === 1 ? 'turno' : 'turnos'}`

  type OrderKind = 'unit' | 'building' | 'district' | 'wonder'
  interface ProductionOption {
    kind: OrderKind
    id: string
    name: string
    cost: number
    note: string
    hint: string
    /** Motivo de não poder começar agora */
    blocked?: string
    unitDef?: UnitDef
    targetCoord?: AxialCoord
  }
  const costOf = (kind: OrderKind, id: string, base: number) => getProductionCost(player, kind, id, data) ?? base
  const techOk = (tech?: string | null) => !tech || player.completedTechs.includes(tech)

  const units: ProductionOption[] = data.unitList
    .filter(
      u =>
        u.era <= state.maxEra &&
        (!u.naval || canBuildNaval) &&
        (!u.uniqueToTribe || u.uniqueToTribe === player.tribeId) &&
        techOk(u.requiredTech),
    )
    .map(u => ({
      kind: 'unit',
      id: u.id,
      name: u.name,
      cost: costOf('unit', u.id, u.cost),
      note: u.strength > 0 ? `Força ${u.strength}${u.rangedStrength ? ` · Distância ${u.rangedStrength}` : ''}` : 'Civil',
      hint: `Força ${u.strength}${u.rangedStrength ? ` · Distância ${u.rangedStrength} (alcance ${u.range})` : ''} · Movimento ${u.movement} · Vida ${u.maxHp}${u.upkeep ? ` · Manutenção ${u.upkeep} ouro por turno` : ''}. ${u.description}`,
      unitDef: u,
    }))

  const buildings: ProductionOption[] = data.buildingList
    .filter(
      b =>
        b.era <= state.maxEra &&
        !city.buildings.includes(b.id) &&
        (!b.uniqueToTribe || b.uniqueToTribe === player.tribeId) &&
        techOk(b.requiredTech),
    )
    .map(b => ({
      kind: 'building',
      id: b.id,
      name: b.name,
      cost: costOf('building', b.id, b.cost),
      note: formatYieldsSummary(b.yields) || (b.defenseBonus ? `+${b.defenseBonus} defesa` : 'Infraestrutura'),
      hint: `${formatYieldsSummary(b.yields) || 'Infraestrutura'}${b.defenseBonus ? ` · +${b.defenseBonus} defesa` : ''}${b.stabilityBonus ? ` · +${b.stabilityBonus} estabilidade` : ''}. ${b.description}`,
    }))

  const districts: ProductionOption[] = data.districtList
    .filter(d => d.id !== 'centro' && !city.districts.some(x => x.type === d.id) && techOk(d.requiredTech))
    .map(d => {
      const bestTile = findBestDistrictTile(state, city, d.id, data)
      const adj = bestTile ? computeDistrictAdjacency(d.id, bestTile, state, data) : null
      const adjStr = adj ? formatYieldsSummary({ food: adj.food ?? 0, production: adj.production ?? 0, gold: adj.gold ?? 0, science: adj.science ?? 0 }) : ''
      return {
        kind: 'district',
        id: d.id,
        name: d.name,
        cost: costOf('district', d.id, d.cost),
        note: bestTile ? (adjStr ? `Vizinhança ${adjStr}` : formatYieldsSummary(d.baseYields)) : 'Sem hexágono livre',
        hint: `${formatYieldsSummary(d.baseYields)}${adjStr ? ` · Bônus de vizinhança: ${adjStr}` : ''}. ${d.description}`,
        blocked: bestTile ? undefined : 'Sem hexágono livre no território',
        targetCoord: bestTile ?? undefined,
      }
    })

  const wonders: ProductionOption[] = data.wonderList
    .filter(w => w.era <= state.maxEra && techOk(w.requiredTech))
    .map(w => ({
      kind: 'wonder',
      id: w.id,
      name: w.name,
      cost: costOf('wonder', w.id, w.cost),
      note: w.globalEffect,
      hint: `${w.globalEffect} (+${w.victoryPoints} pontos). ${w.description}`,
      blocked: canBuildWonderInCity(state, city, w.id, data).ok ? undefined : 'Indisponível nesta cidade',
    }))

  const groups: Array<{ label: string; items: ProductionOption[] }> = [
    { label: 'Unidades', items: units },
    { label: 'Edifícios', items: buildings },
    { label: 'Distritos', items: districts },
    { label: 'Maravilhas', items: wonders },
  ].filter(g => g.items.length > 0)

  const yieldsRow: Array<[GlyphName, string, number, string]> = [
    ['food', 'food', cityYields.food, 'Comida'],
    ['prod', 'prod', cityYields.production, 'Produção'],
    ['gold', 'gold', cityYields.gold, 'Ouro'],
    ['science', 'science', cityYields.science, 'Ciência'],
  ]

  const defense = [
    `Integridade ${city.hp}/${city.maxHp}`,
    city.maxWallHp > 0 ? `Muralha ${city.wallHp}/${city.maxWallHp}` : '',
    city.fortificationLevel > 0 ? `Fortificação nível ${city.fortificationLevel}` : '',
    garrison && garrisonName ? `Guarnição: ${garrisonName} (${garrison.hp}/${garrison.maxHp})` : '',
  ].filter(Boolean)

  return (
    <div class="city-folio">
      <header class="city-head">
        <span class="city-head-pop num-tabular" data-hint={`População ${city.population}|Cada habitante trabalha um hexágono do território.`}>
          {city.population}
          <span class="sr-only"> habitantes</span>
        </span>
        <div class="city-head-copy">
          <h3 class="city-head-name">
            <StateFlag uf={tribe.code} width={22} height={15} />
            {city.name}
            {city.isCapital && <Glyph name="star" size={14} className="city-head-star" />}
          </h3>
          <div class="city-head-sub" data-hint={`Defesa de ${city.name}|${defense.join(' · ')}.`}>
            {city.isVassal ? 'Vassala · ' : ''}
            {defense.join(' · ')}
          </div>
        </div>
      </header>

      <dl class="city-yields num-tabular">
        {yieldsRow.map(([glyph, tone, value, label]) => (
          <div key={tone} class={`is-${tone}`} data-hint={`${label}|${signed(value)} por turno nesta cidade.`}>
            <dt><Glyph name={glyph} size={18} /><span class="sr-only">{label}</span></dt>
            <dd>{signed(value)}</dd>
          </div>
        ))}
        <div
          class={`is-stab tone-${stab.tone}`}
          data-hint={`Estabilidade: ${stab.label}|${signed(city.stability)}. Vai de -5 a +12; cidades instáveis rendem menos e podem se rebelar.`}
        >
          <dt><Glyph name="people" size={18} /><span class="sr-only">Estabilidade</span></dt>
          <dd>{signed(city.stability)}</dd>
        </div>
      </dl>

      <section class="city-now" data-panel="city-production-progress" aria-label="Produção atual">
        {cur ? (
          <>
            <ProductionItemIcon kind={cur.kind} unitDef={curUnitDef} />
            <div class="city-now-copy">
              <div class="city-now-title">
                <strong>{curName}</strong>
                <span class="num-tabular">{turnsText(curTurnsLeft)}</span>
              </div>
              <div
                class="tb-bar is-prod"
                role="progressbar"
                aria-label={`Andamento de ${curName}`}
                aria-valuenow={cur.progress}
                aria-valuemin={0}
                aria-valuemax={cur.totalCost}
              >
                <span class="tb-bar-fill" style={{ width: `${curPct}%` }} />
              </div>
            </div>
            <button
              type="button"
              class="btn city-buy"
              disabled={!canAffordBuy}
              aria-label={`Concluir ${curName} por ${buyGoldCost} de ouro`}
              data-hint={`Concluir agora|Paga ${buyGoldCost} de ouro e termina ${curName} neste turno. No tesouro: ${player.gold}.`}
              onClick={() => onCommand({ type: 'BUY_PRODUCTION', playerId: player.id, cityId: city.id })}
            >
              <Glyph name="gold" size={18} />
              <span class="num-tabular">{buyGoldCost}</span>
            </button>
          </>
        ) : (
          <div class="city-now-idle">
            <Glyph name="alert" size={18} />
            <span><strong>Nada em produção.</strong> Escolha abaixo o que a cidade vai fazer.</span>
          </div>
        )}
        <div class="city-growth">
          <span>Próximo habitante</span>
          <div
            class="tb-bar is-food"
            role="progressbar"
            aria-label={`Crescimento de ${city.name}`}
            aria-valuenow={city.foodStored}
            aria-valuemin={0}
            aria-valuemax={city.foodNeeded}
          >
            <span class="tb-bar-fill" style={{ width: `${foodPct}%` }} />
          </div>
          <span class="num-tabular">{turnsText(foodTurns)}</span>
        </div>
      </section>

      {!city.isVassal && (
        <div class="segmented city-focus" role="group" aria-label="Foco da cidade" data-hint="Foco da cidade|A população escolhe os hexágonos pelo foco: o rendimento escolhido pesa 2,5 vezes mais.">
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
                class={active ? 'is-active' : ''}
                aria-pressed={active}
                onClick={() => onCommand({ type: 'SET_CITY_FOCUS', playerId: player.id, cityId: city.id, focus: fVal })}
              >
                {fLabel}
              </button>
            )
          })}
        </div>
      )}

      {(city.wonders.length > 0 || bombardTarget || (!city.isCapital && city.originalOwnerId !== player.id)) && (
        <div class="city-special">
          {city.wonders.length > 0 && (
            <span>Maravilhas: <strong>{city.wonders.map(wid => data.wonders[wid]?.name ?? wid).join(', ')}</strong></span>
          )}
          {bombardTarget && (
            <button
              type="button"
              class="btn btn-danger btn-compact"
              data-hint="Bombardeio da muralha|Dispara das fortificações contra o inimigo ao alcance, sem sofrer contra-ataque."
              onClick={() => onCommand({ type: 'CITY_BOMBARD', playerId: player.id, cityId: city.id, targetUnitId: bombardTarget.id })}
            >
              Bombardear {data.units[bombardTarget.defId]?.name ?? 'inimigo'}
            </button>
          )}
          {!city.isCapital && city.originalOwnerId !== player.id && (
            <button
              type="button"
              class="btn btn-compact"
              data-hint={
                city.isVassal
                  ? 'Anexar cidade|Assume controle direto da produção e dos rendimentos.'
                  : 'Tornar vassala|Aumenta a estabilidade em troca de um tributo reduzido.'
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
      )}

      {fest && (
        <button
          type="button"
          class={`city-fest${city.festivalTurnsRemaining > 0 ? ' is-active' : ''}`}
          disabled={!canInvokeFest}
          data-hint={`${fest.name}|${fest.description} Dura ${fest.duration} turnos: +${fest.goldBonus} ouro por turno e +${fest.stabilityBonus} estabilidade. Uma vez por Era.`}
          onClick={() => onCommand({ type: 'START_FESTIVAL', playerId: player.id, cityId: city.id })}
        >
          <Glyph name="festival" size={20} />
          <span class="city-fest-name">{fest.name}</span>
          <span class="city-fest-state num-tabular">
            {city.festivalTurnsRemaining > 0
              ? `${turnsText(city.festivalTurnsRemaining)} restantes`
              : canInvokeFest
                ? 'Celebrar'
                : 'Já celebrada nesta Era'}
          </span>
        </button>
      )}

      <section class="prod-catalog" aria-label="Escolher produção da cidade">
        {groups.map(g => (
          <div key={g.label} class="prod-group" role="group" aria-label={g.label}>
            <h4 class="prod-group-title">{g.label}</h4>
            {g.items.map(o => {
              const isActive = cur?.kind === o.kind && cur.id === o.id
              const est = isActive ? curTurnsLeft : estimateTurns(o.cost)
              return (
                <button
                  key={o.id}
                  type="button"
                  class={`prod-option${isActive ? ' is-active' : ''}`}
                  disabled={Boolean(o.blocked) && !isActive}
                  aria-pressed={isActive}
                  aria-label={`Produzir ${o.name}: ${turnsText(est)}, ${o.cost} de produção`}
                  data-hint={`${o.name}|${o.blocked ? `${o.blocked}. ` : ''}${o.hint}`}
                  onClick={() => {
                    if (isActive) return
                    onCommand({
                      type: 'SET_PRODUCTION',
                      playerId: player.id,
                      cityId: city.id,
                      kind: o.kind,
                      itemId: o.id,
                      ...(o.targetCoord ? { targetCoord: o.targetCoord } : {}),
                    })
                  }}
                >
                  <ProductionItemIcon kind={o.kind} unitDef={o.unitDef} />
                  <span class="prod-option-copy">
                    <strong>{o.name}</strong>
                    <span>{isActive ? `Em produção · ${curPct}%` : o.note}</span>
                  </span>
                  <span class="prod-option-cost num-tabular">
                    <strong>{turnsText(est)}</strong>
                    <span><Glyph name="prod" size={12} /> {o.cost}</span>
                  </span>
                </button>
              )
            })}
          </div>
        ))}
      </section>
    </div>
  )
}
