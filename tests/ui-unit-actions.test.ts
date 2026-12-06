import { describe, expect, it } from 'vitest'
import type { UnitDef, UnitState } from '../src/core'
import { getUnitTurnActionsSummary } from '../src/ui/unitActions'

const WARRIOR_DEF: UnitDef = {
  id: 'guerreiro_borduna',
  name: 'Guerreiro de Borduna',
  unitClass: 'infantaria',
  era: 1,
  cost: 25,
  upkeep: 1,
  maxHp: 100,
  strength: 18,
  rangedStrength: 0,
  range: 1,
  movement: 2,
  vision: 2,
  assetId: 'unit_guerreiro',
  description: 'Infantaria básica.',
}

const SETTLER_DEF: UnitDef = {
  id: 'colono',
  name: 'Colono',
  unitClass: 'apoio',
  era: 1,
  cost: 40,
  upkeep: 0,
  maxHp: 50,
  strength: 0,
  rangedStrength: 0,
  range: 0,
  movement: 2,
  vision: 2,
  canFoundCity: true,
  assetId: 'unit_colono',
  description: 'Funda cidades.',
}

function makeUnit(overrides: Partial<UnitState> = {}): UnitState {
  return {
    id: 'u1',
    defId: 'guerreiro_borduna',
    ownerId: 'p1',
    coord: { q: 0, r: 0 },
    hp: 100,
    maxHp: 100,
    movement: 2,
    maxMovement: 2,
    hasAttacked: false,
    fortified: false,
    embarked: false,
    xp: 0,
    level: 1,
    promotions: [],
    buildCharges: 0,
    isHero: false,
    ...overrides,
  }
}

describe('getUnitTurnActionsSummary', () => {
  it('calcula unidade militar pronta com movimento e ataque completos', () => {
    const res = getUnitTurnActionsSummary(makeUnit(), WARRIOR_DEF, 0)
    expect(res.isMilitary).toBe(true)
    expect(res.moveLeft).toBe(2)
    expect(res.moveTotal).toBe(2)
    expect(res.attacksLeft).toBe(1)
    expect(res.attacksTotal).toBe(1)
    expect(res.actionsLeft).toBe(3)
    expect(res.actionsTotal).toBe(3)
    expect(res.statusKind).toBe('ready')
    expect(res.badgeLabel).toBe('Pronta')
    expect(res.counterLabel).toBe('3/3 disponíveis')
  })

  it('indica claramente quando acabou o movimento mas ainda resta ataque disponível', () => {
    const res = getUnitTurnActionsSummary(makeUnit({ movement: 0, hasAttacked: false }), WARRIOR_DEF, 1)
    expect(res.statusKind).toBe('attack_only')
    expect(res.badgeLabel).toBe('Só ataque')
    expect(res.actionsLeft).toBe(1)
    expect(res.actionsTotal).toBe(3)
    expect(res.detailNote).toContain('1 alvo ao alcance')
  })

  it('indica claramente quando todas as ações do turno se esgotaram', () => {
    const res = getUnitTurnActionsSummary(makeUnit({ movement: 0, hasAttacked: true }), WARRIOR_DEF, 0)
    expect(res.statusKind).toBe('exhausted')
    expect(res.badgeLabel).toBe('Sem ações')
    expect(res.counterLabel).toBe('0/3 · Esgotadas')
    expect(res.hasAnyActionLeft).toBe(false)
    expect(res.detailNote).toContain('Todas as ações deste turno já foram usadas')
  })

  it('contabiliza ataque extra (2/2 e 1/2) corretamente', () => {
    const fullExtra = getUnitTurnActionsSummary(
      makeUnit({ extraAttackAvailable: true, hasAttacked: false }),
      WARRIOR_DEF,
      1,
    )
    expect(fullExtra.attacksLeft).toBe(2)
    expect(fullExtra.attacksTotal).toBe(2)
    expect(fullExtra.actionsLeft).toBe(4)
    expect(fullExtra.actionsTotal).toBe(4)

    const secondAttack = getUnitTurnActionsSummary(
      makeUnit({ movement: 0, extraAttackAvailable: true, hasAttacked: true }),
      WARRIOR_DEF,
      1,
    )
    expect(secondAttack.attacksLeft).toBe(1)
    expect(secondAttack.attacksTotal).toBe(2)
    expect(secondAttack.statusKind).toBe('attack_only')
  })

  it('trata fortificação e unidade civil corretamente', () => {
    const fort = getUnitTurnActionsSummary(makeUnit({ fortified: true, movement: 0 }), WARRIOR_DEF, 0)
    expect(fort.statusKind).toBe('fortified')
    expect(fort.badgeLabel).toBe('Fortificada')

    const civil = getUnitTurnActionsSummary(
      makeUnit({ defId: 'colono', movement: 0, maxMovement: 2 }),
      SETTLER_DEF,
      0,
    )
    expect(civil.isMilitary).toBe(false)
    expect(civil.attacksTotal).toBe(0)
    expect(civil.statusKind).toBe('exhausted')
    expect(civil.counterLabel).toBe('0/2 · Esgotadas')
  })
})
