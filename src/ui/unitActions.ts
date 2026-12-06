import type { UnitDef, UnitState } from '../core'

export type UnitTurnActionStatus =
  | 'ready'
  | 'attack_only'
  | 'move_only'
  | 'fortified'
  | 'exhausted'

export interface UnitTurnActionsSummary {
  isMilitary: boolean
  moveLeft: number
  moveTotal: number
  attacksLeft: number
  attacksTotal: number
  actionsLeft: number
  actionsTotal: number
  immobilizedTurns: number
  statusKind: UnitTurnActionStatus
  badgeLabel: string
  counterLabel: string
  detailNote: string
  hasAnyActionLeft: boolean
}

export function getUnitTurnActionsSummary(
  unit: UnitState,
  unitDef: UnitDef | undefined,
  attackableCount = 0,
): UnitTurnActionsSummary {
  const isMilitary = Boolean(
    unit.isHero || (unitDef && (unitDef.strength > 0 || unitDef.rangedStrength > 0)),
  )
  const immobilizedTurns = Math.max(0, unit.immobilizedTurns ?? 0)
  const moveLeft = immobilizedTurns > 0 ? 0 : Math.max(0, unit.movement)
  const moveTotal = Math.max(unit.maxMovement, moveLeft, 1)

  const attacksTotal = isMilitary ? (unit.extraAttackAvailable ? 2 : 1) : 0
  const attacksLeft = isMilitary
    ? unit.extraAttackAvailable
      ? unit.hasAttacked
        ? 1
        : 2
      : unit.hasAttacked
        ? 0
        : 1
    : 0

  const actionsTotal = moveTotal + attacksTotal
  const actionsLeft = moveLeft + attacksLeft
  const hasAnyActionLeft = actionsLeft > 0

  let statusKind: UnitTurnActionStatus
  if (unit.fortified) {
    statusKind = 'fortified'
  } else if (!hasAnyActionLeft) {
    statusKind = 'exhausted'
  } else if (isMilitary && moveLeft <= 0 && attacksLeft > 0) {
    statusKind = 'attack_only'
  } else if (isMilitary && moveLeft > 0 && attacksLeft <= 0) {
    statusKind = 'move_only'
  } else {
    statusKind = 'ready'
  }

  let badgeLabel: string
  let counterLabel: string
  let detailNote: string

  if (statusKind === 'fortified') {
    badgeLabel = 'Fortificada'
    counterLabel = isMilitary && attacksLeft > 0
      ? `Em defesa · ${attacksLeft}/${attacksTotal} atq.`
      : `Em defesa · 0/${actionsTotal}`
    detailNote = isMilitary && attacksLeft > 0
      ? 'Fortificada (+20% Defesa e cura no fim do turno). Atacar encerra a fortificação.'
      : 'Fortificada (+20% Defesa e cura ao fim do turno).'
  } else if (statusKind === 'exhausted') {
    badgeLabel = 'Sem ações'
    counterLabel = `0/${actionsTotal} · Esgotadas`
    detailNote = immobilizedTurns > 0
      ? `Imobilizada por ${immobilizedTurns} ${immobilizedTurns === 1 ? 'turno' : 'turnos'} e sem ataques restantes.`
      : 'Todas as ações deste turno já foram usadas.'
  } else if (statusKind === 'attack_only') {
    badgeLabel = 'Só ataque'
    counterLabel = `${actionsLeft}/${actionsTotal} disponível`
    if (attackableCount > 0) {
      detailNote = `Sem movimento restante — pode atacar (${attackableCount} ${attackableCount === 1 ? 'alvo' : 'alvos'} ao alcance).`
    } else if (immobilizedTurns > 0) {
      detailNote = `Imobilizada (${immobilizedTurns}t), mas ainda tem ${attacksLeft}/${attacksTotal} ataque.`
    } else {
      detailNote = `Sem movimento restante — ainda tem ${attacksLeft}/${attacksTotal} ataque, mas nenhum alvo ao alcance.`
    }
  } else if (statusKind === 'move_only') {
    badgeLabel = 'Só movimento'
    counterLabel = `${actionsLeft}/${actionsTotal} ${actionsLeft === 1 ? 'disponível' : 'disponíveis'}`
    detailNote = `Ataque já usado neste turno — ainda pode mover (${moveLeft}/${moveTotal}).`
  } else {
    badgeLabel = 'Pronta'
    counterLabel = `${actionsLeft}/${actionsTotal} ${actionsLeft === 1 ? 'disponível' : 'disponíveis'}`
    if (isMilitary) {
      detailNote = attackableCount > 0
        ? `Pode mover (${moveLeft}/${moveTotal}) ou atacar (${attackableCount} ${attackableCount === 1 ? 'alvo' : 'alvos'} ao alcance).`
        : `Pode mover (${moveLeft}/${moveTotal}) e atacar (${attacksLeft}/${attacksTotal}).`
    } else {
      detailNote = `Pode mover (${moveLeft}/${moveTotal}) neste turno.`
    }
  }

  return {
    isMilitary,
    moveLeft,
    moveTotal,
    attacksLeft,
    attacksTotal,
    actionsLeft,
    actionsTotal,
    immobilizedTurns,
    statusKind,
    badgeLabel,
    counterLabel,
    detailNote,
    hasAnyActionLeft,
  }
}
