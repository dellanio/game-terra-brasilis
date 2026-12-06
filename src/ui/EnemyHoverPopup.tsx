import { useMemo } from 'preact/hooks'
import type { AxialCoord, CombatPreview, GameData, GameState, PlayerState, UnitClass, UnitState } from '../core'
import { coordKey, getCityAt, getCityGarrisonMilitaryUnit, getMapGiftAt, MAP_GIFT_INFO, UNIT_PROMOTIONS } from '../core'
import { getHpTone } from './a11y'
import { StateFlag } from './StateFlag'

const UNIT_CLASS_LABELS: Record<UnitClass, string> = {
  infantaria: 'Infantaria',
  distancia: 'À Distância',
  cavalaria: 'Cavalaria',
  cerco: 'Cerco',
  naval: 'Naval',
  apoio: 'Apoio',
  heroi: 'Herói',
}

const RELIEF_LABELS: Record<string, string> = {
  plano: 'Planície',
  colina: 'Colina',
  serra: 'Serra',
  agua: 'Água',
}

const DIPLO_BADGE: Record<string, { label: string; tone: 'war' | 'peace' | 'ally' | 'open' }> = {
  guerra: { label: 'Em Guerra', tone: 'war' },
  paz: { label: 'Rival · Paz', tone: 'peace' },
  fronteiras_abertas: { label: 'Fronteiras Abertas', tone: 'open' },
  acordo_comercial: { label: 'Parceiro Comercial', tone: 'open' },
  alianca: { label: 'Aliado', tone: 'ally' },
}

const PROMO_NAME_BY_ID: Record<string, string> = (() => {
  const map: Record<string, string> = {}
  for (const list of Object.values(UNIT_PROMOTIONS)) {
    for (const p of list) {
      map[p.id] = p.name
    }
  }
  return map
})()

export interface EnemyHoverPopupProps {
  state: GameState
  humanPlayer: PlayerState
  data: GameData
  hoveredCoord: AxialCoord | null
  pointer: { x: number; y: number } | null
  selectedUnit: UnitState | null
  combatPreview: {
    targetName: string
    isGarrisonGuard: boolean
    targetHp: number
    targetMaxHp: number
    preview: CombatPreview
  } | null
  attackableKeys: ReadonlySet<string>
  computeDefenseBonusPct: (state: GameState, unit: UnitState, data: GameData) => number
}

export function EnemyHoverPopup({
  state,
  humanPlayer,
  data,
  hoveredCoord,
  pointer,
  selectedUnit,
  combatPreview,
  attackableKeys,
  computeDefenseBonusPct,
}: EnemyHoverPopupProps) {
  const target = useMemo(() => {
    if (!hoveredCoord) return null
    const k = coordKey(hoveredCoord)
    const fogLevel = humanPlayer.fog[k] ?? 0
    if (fogLevel <= 0) return null

    const tile = state.tiles[k] ?? null

    // 1. Unidade inimiga/rival visível (fog === 2)
    if (fogLevel >= 2) {
      const enemyUnits = Object.values(state.units).filter(
        u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k,
      )
      if (enemyUnits.length > 0) {
        // Prioriza unidade militar ou herói se houver mais de uma na casa
        const primary =
          enemyUnits.find(u => u.isHero || (data.units[u.defId]?.strength ?? 0) > 0) ?? enemyUnits[0]!
        const cityHere = getCityAt(state, hoveredCoord)
        return {
          kind: 'unit' as const,
          unit: primary,
          extraCount: enemyUnits.length - 1,
          cityHere: cityHere && cityHere.ownerId !== humanPlayer.id ? cityHere : null,
          tile,
          fogLevel,
        }
      }
    }

    // 2. Cidade de outro Estado visível (fog >= 1)
    const enemyCity = getCityAt(state, hoveredCoord)
    if (enemyCity && enemyCity.ownerId !== humanPlayer.id) {
      const garrison = fogLevel >= 2 ? getCityGarrisonMilitaryUnit(state, enemyCity, data) : null
      return {
        kind: 'city' as const,
        city: enemyCity,
        garrison,
        tile,
        fogLevel,
      }
    }

    // 3. Acampamento de Saqueadores visível (fog >= 1)
    const camp = Object.values(state.raiderCamps).find(rc => coordKey(rc.coord) === k)
    if (camp) {
      return {
        kind: 'raider' as const,
        camp,
        tile,
        fogLevel,
      }
    }

    // 4. Encantado ativo visível não pactuado com o jogador (fog >= 2)
    if (fogLevel >= 2) {
      const enc = Object.values(state.enchanted).find(
        e => e.active && coordKey(e.coord) === k && e.pactOwnerId !== humanPlayer.id,
      )
      if (enc) {
        return {
          kind: 'enchanted' as const,
          enchanted: enc,
          tile,
          fogLevel,
        }
      }
    }

    // 5. Povo Livre hostil ou aliado a rival (fog >= 1)
    const fp = Object.values(state.freePeoples).find(
      item => !item.defeated && coordKey(item.coord) === k && item.allyId !== humanPlayer.id,
    )
    if (fp) {
      const rel = fp.relations[humanPlayer.id] ?? 0
      if (rel < 0 || Boolean(fp.allyId)) {
        return {
          kind: 'free_people' as const,
          fp,
          relation: rel,
          tile,
          fogLevel,
        }
      }
    }

    // 6. Presente de exploração descoberto (fog >= 1)
    const gift = getMapGiftAt(state, hoveredCoord)
    if (gift) {
      return {
        kind: 'gift' as const,
        gift,
        tile,
        fogLevel,
      }
    }

    return null
  }, [state, humanPlayer, data, hoveredCoord])

  if (!target || !pointer) return null

  // Posicionamento inteligente próximo ao ponteiro sem sair da janela
  const popWidth = 312
  const popEstHeight = combatPreview ? 320 : 240
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900
  const margin = 14
  const preferRight = pointer.x + 22 + popWidth <= vw - margin
  const left = preferRight
    ? Math.min(vw - popWidth - margin, pointer.x + 22)
    : Math.max(margin, pointer.x - popWidth - 18)
  const top = Math.max(
    68,
    Math.min(vh - popEstHeight - margin, pointer.y - 24),
  )

  const k = hoveredCoord ? coordKey(hoveredCoord) : ''
  const isAttackableNow = Boolean(selectedUnit && attackableKeys.has(k))
  const biomeDef = target.tile ? data.biomes[target.tile.biome] : undefined
  const terrainLabel = target.tile
    ? `${biomeDef?.name ?? target.tile.biome}${target.tile.relief !== 'plano' ? ` · ${RELIEF_LABELS[target.tile.relief] ?? target.tile.relief}` : ''}`
    : null

  const renderCombatBlock = () => {
    if (!combatPreview || !selectedUnit) return null
    const myName = selectedUnit.isHero
      ? (data.heroes[selectedUnit.heroId ?? '']?.name ?? 'Herói')
      : (data.units[selectedUnit.defId]?.name ?? selectedUnit.defId)
    const canAttack = combatPreview.preview.canAttack && isAttackableNow
    const hasNumbers = combatPreview.preview.attackerStrength > 0 || combatPreview.preview.defenderStrength > 0
    const lethal = canAttack && combatPreview.preview.expectedDefenderDamage >= combatPreview.targetHp
    const alreadySpentAttack = Boolean(selectedUnit.hasAttacked && !selectedUnit.extraAttackAvailable)
    const combatTagLabel = canAttack
      ? (lethal ? 'Golpe letal!' : 'Pode atacar')
      : alreadySpentAttack
        ? 'Sem ataque'
        : 'Fora de alcance'
    return (
      <div class={`enemy-popup-combat${canAttack ? '' : ' is-muted'}`}>
        <div class="enemy-popup-combat-head">
          <span>Combate vs {myName}</span>
          <span class={`enemy-popup-combat-tag${canAttack ? (lethal ? ' is-lethal' : ' is-ready') : ''}`}>
            {combatTagLabel}
          </span>
        </div>
        {canAttack && hasNumbers ? (
          <div class="enemy-popup-combat-stats num-tabular">
            <span>Força: {combatPreview.preview.attackerStrength} × {combatPreview.preview.defenderStrength}</span>
            <span>
              Dano: <strong>-{combatPreview.preview.expectedDefenderDamage} HP</strong>
              {combatPreview.preview.expectedAttackerDamage > 0
                ? ` · Revide: -${combatPreview.preview.expectedAttackerDamage} HP`
                : ' · Sem revide'}
            </span>
          </div>
        ) : (
          <div class="enemy-popup-combat-reason">
            {combatPreview.preview.reason ?? 'Aproxime sua unidade para atacar.'}
          </div>
        )}
      </div>
    )
  }

  if (target.kind === 'unit') {
    const { unit, extraCount, cityHere } = target
    const owner = state.players.find(p => p.id === unit.ownerId)
    const tribe = owner ? data.tribes[owner.tribeId] : undefined
    const unitDef = data.units[unit.defId]
    const heroDef = unit.isHero && unit.heroId ? data.heroes[unit.heroId] : undefined
    const displayName = heroDef ? heroDef.name : (unitDef?.name ?? unit.defId)
    const unitClass: UnitClass = unit.isHero ? 'heroi' : (unitDef?.unitClass ?? 'infantaria')
    const diploRec = owner ? humanPlayer.diplomacy[owner.id] : undefined
    const diploStatus = diploRec?.status ?? 'paz'
    const diplo = DIPLO_BADGE[diploStatus] ?? DIPLO_BADGE.paz!
    const hpPct = Math.max(0, Math.min(100, Math.round((unit.hp / Math.max(1, unit.maxHp)) * 100)))
    const hpTone = getHpTone(unit.hp, unit.maxHp)
    const defBonus = computeDefenseBonusPct(state, unit, data)
    const strengthVal = heroDef ? heroDef.strength : (unitDef?.strength ?? 0)
    const rangedVal = unitDef?.rangedStrength ?? 0
    const rangeVal = unitDef?.range ?? 1

    const statuses: string[] = []
    if (unit.fortified) statuses.push('Fortificado (+20%)')
    if (unit.embarked) statuses.push('Embarcado')
    if (unit.confusedTurns && unit.confusedTurns > 0) statuses.push(`Confuso (${unit.confusedTurns}t)`)
    if (unit.immobilizedTurns && unit.immobilizedTurns > 0) statuses.push(`Imobilizado (${unit.immobilizedTurns}t)`)
    if (cityHere) statuses.push(`Guarnição de ${cityHere.name}`)
    for (const promoId of unit.promotions) {
      statuses.push(PROMO_NAME_BY_ID[promoId] ?? promoId)
    }

    const desc = heroDef ? `${heroDef.abilityName}: ${heroDef.abilityDescription}` : (unitDef?.description ?? '')

    return (
      <div
        class={`enemy-hover-popup is-tone-${diplo.tone}`}
        role="tooltip"
        data-enemy-popup="unit"
        style={{ left: `${left}px`, top: `${top}px` }}
      >
        <div class="enemy-popup-head">
          <span class="enemy-popup-flag" aria-hidden="true">
            <StateFlag uf={tribe?.code ?? 'BR'} width={22} height={15} />
          </span>
          <div class="enemy-popup-titles">
            <strong class="enemy-popup-name">{displayName}</strong>
            <span class="enemy-popup-sub">
              {tribe?.name ?? owner?.name ?? 'Inimigo'} · {UNIT_CLASS_LABELS[unitClass]} · Nv. {unit.level}
            </span>
          </div>
          <span class={`enemy-popup-badge is-${diplo.tone}`}>
            {diploRec?.peaceCooldown && diploStatus === 'paz' ? `Trégua (${diploRec.peaceCooldown}t)` : diplo.label}
          </span>
        </div>

        <div class="enemy-popup-hp-row">
          <span class="enemy-popup-hp-label">Vida</span>
          <div class={`tb-bar enemy-popup-hp-bar ${hpTone}`} aria-hidden="true">
            <div class="tb-bar-fill" style={{ width: `${hpPct}%` }} />
          </div>
          <span class="enemy-popup-hp-val num-tabular">
            {unit.hp}/{unit.maxHp}
          </span>
        </div>

        <div class="enemy-popup-stats num-tabular">
          <div class="enemy-popup-stat">
            <span class="enemy-popup-stat-k">{rangedVal > 0 ? 'Ataque / Dist.' : 'Força'}</span>
            <strong class="enemy-popup-stat-v">
              {rangedVal > 0 ? `${strengthVal} / ${rangedVal}` : strengthVal}
            </strong>
          </div>
          <div class="enemy-popup-stat">
            <span class="enemy-popup-stat-k">Bônus Def.</span>
            <strong class="enemy-popup-stat-v">{defBonus >= 0 ? `+${defBonus}%` : `${defBonus}%`}</strong>
          </div>
          <div class="enemy-popup-stat">
            <span class="enemy-popup-stat-k">{rangeVal > 1 ? 'Mov. / Alc.' : 'Movimento'}</span>
            <strong class="enemy-popup-stat-v">
              {rangeVal > 1 ? `${unit.movement}/${unit.maxMovement} · ${rangeVal}` : `${unit.movement}/${unit.maxMovement}`}
            </strong>
          </div>
        </div>

        {(statuses.length > 0 || terrainLabel || extraCount > 0) && (
          <div class="enemy-popup-chips">
            {terrainLabel && <span class="enemy-popup-chip">{terrainLabel}</span>}
            {statuses.map(st => (
              <span key={st} class="enemy-popup-chip is-accent">
                {st}
              </span>
            ))}
            {extraCount > 0 && (
              <span class="enemy-popup-chip">+{extraCount} outra unidade na casa</span>
            )}
          </div>
        )}

        {desc && <p class="enemy-popup-desc">{desc}</p>}
        {renderCombatBlock()}
      </div>
    )
  }

  if (target.kind === 'city') {
    const { city, garrison, fogLevel } = target
    const owner = state.players.find(p => p.id === city.ownerId)
    const tribe = owner ? data.tribes[owner.tribeId] : undefined
    const diploRec = owner ? humanPlayer.diplomacy[owner.id] : undefined
    const diploStatus = diploRec?.status ?? 'paz'
    const diplo = DIPLO_BADGE[diploStatus] ?? DIPLO_BADGE.paz!
    const hpPct = Math.max(0, Math.min(100, Math.round((city.hp / Math.max(1, city.maxHp)) * 100)))
    const hpTone = getHpTone(city.hp, city.maxHp)
    const garrisonName = garrison
      ? garrison.isHero
        ? (data.heroes[garrison.heroId ?? '']?.name ?? 'Herói')
        : (data.units[garrison.defId]?.name ?? garrison.defId)
      : null
    const garrisonStr = garrison
      ? garrison.isHero
        ? (data.heroes[garrison.heroId ?? '']?.strength ?? 0)
        : (data.units[garrison.defId]?.strength ?? 0)
      : 0

    return (
      <div
        class={`enemy-hover-popup is-tone-${diplo.tone}`}
        role="tooltip"
        data-enemy-popup="city"
        style={{ left: `${left}px`, top: `${top}px` }}
      >
        <div class="enemy-popup-head">
          <span class="enemy-popup-flag" aria-hidden="true">
            <StateFlag uf={tribe?.code ?? 'BR'} width={22} height={15} />
          </span>
          <div class="enemy-popup-titles">
            <strong class="enemy-popup-name">
              {city.name}
              {city.isCapital ? ' ★' : ''}
            </strong>
            <span class="enemy-popup-sub">
              {tribe?.name ?? owner?.name ?? 'Estado Rival'} · Pop. {city.population}
              {owner ? ` · Era ${owner.era}` : ''}
            </span>
          </div>
          <span class={`enemy-popup-badge is-${diplo.tone}`}>{diplo.label}</span>
        </div>

        <div class="enemy-popup-hp-row">
          <span class="enemy-popup-hp-label">Cidade</span>
          <div class={`tb-bar enemy-popup-hp-bar ${hpTone}`} aria-hidden="true">
            <div class="tb-bar-fill" style={{ width: `${hpPct}%` }} />
          </div>
          <span class="enemy-popup-hp-val num-tabular">
            {city.hp}/{city.maxHp}
          </span>
        </div>

        {city.maxWallHp > 0 && (
          <div class="enemy-popup-hp-row">
            <span class="enemy-popup-hp-label">Muralha</span>
            <div class="tb-bar enemy-popup-hp-bar hp-mid" aria-hidden="true">
              <div
                class="tb-bar-fill"
                style={{ width: `${Math.round((city.wallHp / Math.max(1, city.maxWallHp)) * 100)}%` }}
              />
            </div>
            <span class="enemy-popup-hp-val num-tabular">
              {city.wallHp}/{city.maxWallHp}
            </span>
          </div>
        )}

        <div class="enemy-popup-chips">
          {terrainLabel && <span class="enemy-popup-chip">{terrainLabel}</span>}
          {city.fortificationLevel > 0 && (
            <span class="enemy-popup-chip is-accent">Fortificação Nv. {city.fortificationLevel}</span>
          )}
          {fogLevel >= 2 ? (
            garrison && garrisonName ? (
              <span class="enemy-popup-chip is-accent">
                Guarnição: {garrisonName} ({garrison.hp}/{garrison.maxHp} · Força {garrisonStr})
              </span>
            ) : (
              <span class="enemy-popup-chip">Sem guarnição militar</span>
            )
          ) : (
            <span class="enemy-popup-chip">Última observação (fora da visão direta)</span>
          )}
        </div>

        {renderCombatBlock()}
      </div>
    )
  }

  if (target.kind === 'raider') {
    const { camp } = target
    const hpPct = Math.max(0, Math.min(100, Math.round((camp.hp / Math.max(1, camp.maxHp)) * 100)))
    const title = camp.kind === 'pirata' ? 'Acampamento Pirata' : 'Acampamento Contrabandista'
    return (
      <div
        class="enemy-hover-popup is-tone-war"
        role="tooltip"
        data-enemy-popup="raider"
        style={{ left: `${left}px`, top: `${top}px` }}
      >
        <div class="enemy-popup-head">
          <div class="enemy-popup-titles">
            <strong class="enemy-popup-name">{title}</strong>
            <span class="enemy-popup-sub">Ameaça de Saqueadores{terrainLabel ? ` · ${terrainLabel}` : ''}</span>
          </div>
          <span class="enemy-popup-badge is-war">Hostil</span>
        </div>
        <div class="enemy-popup-hp-row">
          <span class="enemy-popup-hp-label">Base</span>
          <div class={`tb-bar enemy-popup-hp-bar ${getHpTone(camp.hp, camp.maxHp)}`} aria-hidden="true">
            <div class="tb-bar-fill" style={{ width: `${hpPct}%` }} />
          </div>
          <span class="enemy-popup-hp-val num-tabular">
            {camp.hp}/{camp.maxHp}
          </span>
        </div>
        <p class="enemy-popup-desc">
          Hostil a todos os estados: ameaça unidades e rotas comerciais próximas. Mova uma unidade sobre a casa para destruir e saquear ouro.
        </p>
      </div>
    )
  }

  if (target.kind === 'enchanted') {
    const { enchanted } = target
    const def = data.enchanted[enchanted.defId]
    const pactOwner = enchanted.pactOwnerId ? state.players.find(p => p.id === enchanted.pactOwnerId) : null
    const pactTribe = pactOwner ? data.tribes[pactOwner.tribeId] : undefined
    const hpPct = Math.max(0, Math.min(100, Math.round((enchanted.hp / Math.max(1, enchanted.maxHp)) * 100)))
    return (
      <div
        class="enemy-hover-popup is-tone-war"
        role="tooltip"
        data-enemy-popup="enchanted"
        style={{ left: `${left}px`, top: `${top}px` }}
      >
        <div class="enemy-popup-head">
          <div class="enemy-popup-titles">
            <strong class="enemy-popup-name">{def?.name ?? enchanted.defId}</strong>
            <span class="enemy-popup-sub">
              {def?.isBoss ? 'Chefe Folclórico' : 'Encantado'}{terrainLabel ? ` · ${terrainLabel}` : ''}
            </span>
          </div>
          <span class="enemy-popup-badge is-war">
            {pactTribe ? `Pacto: ${pactTribe.code}` : 'Selvagem'}
          </span>
        </div>
        <div class="enemy-popup-hp-row">
          <span class="enemy-popup-hp-label">Vida</span>
          <div class={`tb-bar enemy-popup-hp-bar ${getHpTone(enchanted.hp, enchanted.maxHp)}`} aria-hidden="true">
            <div class="tb-bar-fill" style={{ width: `${hpPct}%` }} />
          </div>
          <span class="enemy-popup-hp-val num-tabular">
            {enchanted.hp}/{enchanted.maxHp}
          </span>
        </div>
        {def && (
          <div class="enemy-popup-chips">
            <span class="enemy-popup-chip is-accent num-tabular">Força {def.strength}</span>
          </div>
        )}
        {def?.mechanicDescription && <p class="enemy-popup-desc">{def.mechanicDescription}</p>}
      </div>
    )
  }

  if (target.kind === 'gift') {
    const { gift } = target
    const info = MAP_GIFT_INFO[gift.kind]
    return (
      <div
        class="enemy-hover-popup is-tone-gift"
        role="tooltip"
        data-enemy-popup="gift"
        style={{ left: `${left}px`, top: `${top}px` }}
      >
        <div class="enemy-popup-head">
          <div class="enemy-popup-titles">
            <strong class="enemy-popup-name">{info.name}</strong>
            <span class="enemy-popup-sub">
              {info.subtitle}{terrainLabel ? ` · ${terrainLabel}` : ''}
            </span>
          </div>
          <span class="enemy-popup-badge is-gift">Presente</span>
        </div>
        <div class="enemy-popup-chips">
          <span class="enemy-popup-chip is-accent">Ouro · Ciência · Impulso · Mapa · Reforço</span>
        </div>
        <p class="enemy-popup-desc">{info.description}</p>
      </div>
    )
  }

  // Povo Livre hostil ou aliado a rival
  const { fp, relation } = target
  const allyPlayer = fp.allyId ? state.players.find(p => p.id === fp.allyId) : null
  const allyTribe = allyPlayer ? data.tribes[allyPlayer.tribeId] : undefined
  const hpPct = Math.max(0, Math.min(100, Math.round((fp.hp / Math.max(1, fp.maxHp)) * 100)))
  const typeLabel = fp.type === 'quilombo' ? 'Quilombo' : fp.type === 'missao' ? 'Missão' : 'Aldeia Livre'
  return (
    <div
      class={`enemy-hover-popup ${relation < 0 ? 'is-tone-war' : 'is-tone-peace'}`}
      role="tooltip"
      data-enemy-popup="free_people"
      style={{ left: `${left}px`, top: `${top}px` }}
    >
      <div class="enemy-popup-head">
        <div class="enemy-popup-titles">
          <strong class="enemy-popup-name">{fp.name}</strong>
          <span class="enemy-popup-sub">
            {typeLabel}{terrainLabel ? ` · ${terrainLabel}` : ''}
          </span>
        </div>
        <span class={`enemy-popup-badge ${relation < 0 ? 'is-war' : 'is-peace'}`}>
          {relation < 0 ? `Hostil (${relation})` : allyTribe ? `Aliado: ${allyTribe.code}` : 'Independente'}
        </span>
      </div>
      <div class="enemy-popup-hp-row">
        <span class="enemy-popup-hp-label">Defesa</span>
        <div class={`tb-bar enemy-popup-hp-bar ${getHpTone(fp.hp, fp.maxHp)}`} aria-hidden="true">
          <div class="tb-bar-fill" style={{ width: `${hpPct}%` }} />
        </div>
        <span class="enemy-popup-hp-val num-tabular">
          {fp.hp}/{fp.maxHp}
        </span>
      </div>
      <p class="enemy-popup-desc">
        {relation < 0
          ? 'Povo livre hostil ao seu estado. Você pode comerciar para melhorar relações ou atacar.'
          : allyTribe
            ? `Atualmente aliado a ${allyTribe.name}.`
            : 'Povo livre independente.'}
      </p>
    </div>
  )
}
