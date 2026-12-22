import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  coordKey,
  getUnitAttackRange,
  getUnitReachableMap,
  hexDistance,
  previewUnitCombat,
  recomputeFogForPlayer,
  setDiplomacyBoth,
} from '../src/core'
import { away, data, makeArena, put, tileAt } from './reforma-helpers'

/** Reforma 4X, seção 3.2 — Combate. */
describe('Reforma 3.2 — triângulo de classes', () => {
  it('infantaria ganha +30% contra cavalaria', () => {
    const a = makeArena('r32-inf-cav')
    const inf = put(a.state, 0, 'guerreiro_borduna', a.center)
    const cav = put(a.state, 1, 'batedor_montado', a.ring[0]!)
    const vsCav = previewUnitCombat(a.state, inf, cav, data)
    delete a.state.units[cav.id]
    const other = put(a.state, 1, 'guerreiro_borduna', a.ring[0]!)
    const vsInf = previewUnitCombat(a.state, inf, other, data)
    expect(vsCav.attackerModifiers.join(' ')).toContain('Infantaria contra cavalaria +30%')
    expect(vsCav.attackerStrength / vsInf.attackerStrength).toBeCloseTo(1.3, 1)
  })

  it('cavalaria ganha +30% contra distância e contra cerco', () => {
    const a = makeArena('r32-cav')
    const cav = put(a.state, 0, 'batedor_montado', a.center)
    const base = previewUnitCombat(a.state, cav, put(a.state, 1, 'guerreiro_borduna', a.ring[0]!), data)
    const vsRanged = previewUnitCombat(a.state, cav, put(a.state, 1, 'arqueiro', a.ring[1]!), data)
    const vsSiege = previewUnitCombat(a.state, cav, put(a.state, 1, 'ariete', a.ring[2]!), data)
    expect(vsRanged.attackerModifiers.join(' ')).toContain('Cavalaria contra distância +30%')
    expect(vsSiege.attackerModifiers.join(' ')).toContain('Cavalaria contra cerco +30%')
    expect(base.attackerModifiers.join(' ')).not.toContain('Cavalaria contra')
    // Os aliados do defensor não flanqueiam o atacante: a diferença é só o triângulo
    expect(vsRanged.attackerStrength / base.attackerStrength).toBeCloseTo(1.3, 1)
    expect(vsSiege.attackerStrength / base.attackerStrength).toBeCloseTo(1.3, 1)
  })

  it('distância ganha +25% contra infantaria só em terreno aberto', () => {
    const a = makeArena('r32-dist')
    const archer = put(a.state, 0, 'arqueiro', a.center)
    const target = put(a.state, 1, 'guerreiro_borduna', away(a, 2))
    const open = previewUnitCombat(a.state, archer, target, data)
    expect(open.canAttack).toBe(true)
    expect(open.attackerModifiers.join(' ')).toContain('Distância contra infantaria em campo aberto +25%')

    const tile = tileAt(a.state, target.coord)
    tile.relief = 'colina'
    expect(previewUnitCombat(a.state, archer, target, data).attackerModifiers.join(' ')).not.toContain('campo aberto')
    tile.relief = 'plano'
    tile.nativeForest = true
    expect(previewUnitCombat(a.state, archer, target, data).attackerModifiers.join(' ')).not.toContain('campo aberto')
    tile.nativeForest = false
    tile.fortLevel = 1
    expect(previewUnitCombat(a.state, archer, target, data).attackerModifiers.join(' ')).not.toContain('campo aberto')
    tile.fortLevel = 0
    const again = previewUnitCombat(a.state, archer, target, data)
    expect(again.attackerStrength).toBe(open.attackerStrength)
  })

  it('cerco perde 30% contra unidades', () => {
    const a = makeArena('r32-cerco')
    const ram = put(a.state, 0, 'ariete', a.center)
    const target = put(a.state, 1, 'guerreiro_borduna', a.ring[0]!)
    const p = previewUnitCombat(a.state, ram, target, data)
    expect(p.attackerModifiers.join(' ')).toContain('Cerco contra unidades -30%')
    expect(p.attackerStrength).toBeCloseTo(data.units.ariete!.strength * 0.7, 0)
  })

  it('o contra-ataque usa 80% da força do defensor e leva o triângulo em conta', () => {
    const a = makeArena('r32-contra')
    const att = put(a.state, 0, 'guerreiro_borduna', a.center)
    const def = put(a.state, 1, 'guerreiro_borduna', a.ring[0]!)
    const mirror = previewUnitCombat(a.state, att, def, data)
    expect(mirror.defenderCounterStrength! / mirror.defenderStrength).toBeCloseTo(0.8, 2)
    // Forças iguais: quem ataca primeiro leva menos dano do que causa
    expect(mirror.expectedAttackerDamage).toBeLessThan(mirror.expectedDefenderDamage)

    // Cavalaria atacando infantaria: o defensor contra-ataca com 80% × 1,3
    const cav = put(a.state, 0, 'batedor_montado', a.ring[1]!)
    const def2 = put(a.state, 1, 'guerreiro_borduna', away(a, -1))
    delete a.state.units[att.id]
    delete a.state.units[def.id]
    cav.coord = { ...a.center }
    const p = previewUnitCombat(a.state, cav, def2, data)
    expect(p.defenderCounterStrength! / p.defenderStrength).toBeCloseTo(0.8 * 1.3, 2)
  })
})

describe('Reforma 3.2 — trégua', () => {
  it('rejeita ATTACK_UNIT e ATTACK_CITY contra quem está em trégua, sem mudar o estado', () => {
    const a = makeArena('r32-tregua', { atWar: false })
    const [p0, p1] = [a.state.players[0]!, a.state.players[1]!]
    setDiplomacyBoth(a.state, p0.id, p1.id, 'paz')
    p0.diplomacy[p1.id]!.peaceCooldown = 5
    p1.diplomacy[p0.id]!.peaceCooldown = 5
    const att = put(a.state, 0, 'guerreiro_borduna', a.center)
    const def = put(a.state, 1, 'guerreiro_borduna', a.ring[0]!)
    const res = applyCommand(a.state, { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: att.id, defenderId: def.id }, data)
    expect(res.error).toContain('Trégua')
    expect(res.state).toBe(a.state)
    expect(res.state.players[0]!.diplomacy[p1.id]!.status).toBe('paz')

    const enemyCity = Object.values(a.state.cities).find(c => c.ownerId === p1.id)!
    const cityRes = applyCommand(a.state, { type: 'ATTACK_CITY', playerId: p0.id, attackerId: att.id, cityId: enemyCity.id }, data)
    expect(cityRes.error).toContain('Trégua')

    // Sem trégua (prazo vencido) o mesmo ataque é aceito e abre a guerra
    p0.diplomacy[p1.id]!.peaceCooldown = 0
    p1.diplomacy[p0.id]!.peaceCooldown = 0
    const ok = applyCommand(a.state, { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: att.id, defenderId: def.id }, data)
    expect(ok.error).toBeUndefined()
    expect(ok.state.players[0]!.diplomacy[p1.id]!.status).toBe('guerra')
  })
})

describe('Reforma 3.2 — as oito promoções com efeito próprio', () => {
  it('guarda_mata: +25% de defesa só em floresta em pé', () => {
    const a = makeArena('r32-guarda')
    const att = put(a.state, 0, 'guerreiro_borduna', a.center)
    const def = put(a.state, 1, 'guerreiro_borduna', a.ring[0]!)
    def.promotions.push('guarda_mata')
    expect(previewUnitCombat(a.state, att, def, data).defenderModifiers.join(' ')).not.toContain('Guarda da Mata')
    const before = previewUnitCombat(a.state, att, def, data).defenderStrength
    tileAt(a.state, def.coord).nativeForest = true
    const inForest = previewUnitCombat(a.state, att, def, data)
    expect(inForest.defenderModifiers.join(' ')).toContain('Guarda da Mata +25%')
    expect(inForest.defenderStrength).toBeGreaterThan(before)
    tileAt(a.state, def.coord).deforested = true
    expect(previewUnitCombat(a.state, att, def, data).defenderModifiers.join(' ')).not.toContain('Guarda da Mata')
  })

  it('saraivada: atinge 1 inimigo adjacente ao alvo com 40% do dano', () => {
    const a = makeArena('r32-saraivada')
    const p0 = a.state.players[0]!
    const archer = put(a.state, 0, 'arqueiro', a.center)
    archer.promotions.push('saraivada')
    const target = put(a.state, 1, 'guerreiro_borduna', away(a, 2))
    const neighbor = put(a.state, 1, 'guerreiro_borduna', away(a, 3))
    const res = applyCommand(a.state, { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: archer.id, defenderId: target.id }, data)
    expect(res.error).toBeUndefined()
    const main = target.maxHp - res.state.units[target.id]!.hp
    const splash = neighbor.maxHp - res.state.units[neighbor.id]!.hp
    expect(main).toBeGreaterThan(0)
    expect(splash).toBe(Math.max(1, Math.round(main * 0.4)))

    // Sem a promoção o vizinho não é atingido
    const b = makeArena('r32-saraivada')
    const archer2 = put(b.state, 0, 'arqueiro', b.center)
    const target2 = put(b.state, 1, 'guerreiro_borduna', away(b, 2))
    const neighbor2 = put(b.state, 1, 'guerreiro_borduna', away(b, 3))
    const res2 = applyCommand(b.state, { type: 'ATTACK_UNIT', playerId: b.state.players[0]!.id, attackerId: archer2.id, defenderId: target2.id }, data)
    expect(res2.state.units[neighbor2.id]!.hp).toBe(neighbor2.maxHp)
  })

  it('flanco: o bônus de flanqueamento dobra', () => {
    const a = makeArena('r32-flanco')
    const cav = put(a.state, 0, 'batedor_montado', a.center)
    const def = put(a.state, 1, 'guerreiro_borduna', a.ring[0]!)
    const none = previewUnitCombat(a.state, cav, def, data).attackerStrength
    // Aliado adjacente ao alvo (do outro lado)
    const allySpot = away(a, 2)
    expect(hexDistance(allySpot, def.coord)).toBe(1)
    put(a.state, 0, 'guerreiro_borduna', allySpot)
    const normal = previewUnitCombat(a.state, cav, def, data)
    expect(normal.attackerModifiers.join(' ')).toContain('Flanqueamento +10%')
    cav.promotions.push('flanco')
    const doubled = previewUnitCombat(a.state, cav, def, data)
    expect(doubled.attackerModifiers.join(' ')).toContain('Manobra de Flanco +20%')
    expect((doubled.attackerStrength - none) / (normal.attackerStrength - none)).toBeCloseTo(2, 1)
  })

  it('resistencia: cura +10 de vida por turno, mesmo sem fortificar', () => {
    const a = makeArena('r32-resistencia', { atWar: false })
    const p0 = a.state.players[0]!
    const withPromo = put(a.state, 0, 'batedor_montado', a.center)
    const plain = put(a.state, 0, 'batedor_montado', a.ring[0]!)
    withPromo.promotions.push('resistencia')
    withPromo.hp = 30
    plain.hp = 30
    const res = applyCommand(a.state, { type: 'END_TURN', playerId: p0.id }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.units[withPromo.id]!.hp - res.state.units[plain.id]!.hp).toBe(10)
  })

  it('artilheiro: +1 de alcance', () => {
    const a = makeArena('r32-artilheiro')
    const archer = put(a.state, 0, 'arqueiro', a.center)
    const target = put(a.state, 1, 'guerreiro_borduna', away(a, 3))
    const base = getUnitAttackRange(archer, data)
    expect(previewUnitCombat(a.state, archer, target, data).canAttack).toBe(false)
    archer.promotions.push('artilheiro')
    expect(getUnitAttackRange(archer, data)).toBe(base + 1)
    expect(previewUnitCombat(a.state, archer, target, data).canAttack).toBe(true)
  })

  it('trinchera: fortificar dá +40% em vez de +20%', () => {
    const a = makeArena('r32-trinchera')
    const att = put(a.state, 0, 'guerreiro_borduna', a.center)
    const def = put(a.state, 1, 'ariete', a.ring[0]!)
    const open = previewUnitCombat(a.state, att, def, data).defenderStrength
    def.fortified = true
    const normal = previewUnitCombat(a.state, att, def, data)
    expect(normal.defenderModifiers.join(' ')).toContain('Fortificado +20%')
    def.promotions.push('trinchera')
    const trench = previewUnitCombat(a.state, att, def, data)
    expect(trench.defenderModifiers.join(' ')).toContain('Trincheira +40%')
    expect((trench.defenderStrength - open) / (normal.defenderStrength - open)).toBeCloseTo(2, 1)
  })

  it('batedor_nato: +1 de visão e floresta sem custo extra de movimento', () => {
    const a = makeArena('r32-batedor', { atWar: false })
    const p0 = a.state.players[0]!
    const scout = put(a.state, 0, 'batedor', a.center)
    const visible = () => Object.values(p0.fog).filter(v => v === 2).length
    const before = visible()
    for (const c of a.ring) tileAt(a.state, c).nativeForest = true
    for (const c of a.ring) tileAt(a.state, c).biome = 'amazonia'
    scout.promotions.push('batedor_nato')
    recomputeFogForPlayer(a.state, p0, data)
    expect(visible()).toBeGreaterThan(before)
    // O custo da floresta é medido numa unidade sem passo de mata próprio
    delete a.state.units[scout.id]
    const walker = put(a.state, 0, 'lanceiro', a.center)
    const costBefore = getUnitReachableMap(a.state, walker, data).get(coordKey(a.ring[0]!))!.cost
    walker.promotions.push('batedor_nato')
    const costAfter = getUnitReachableMap(a.state, walker, data).get(coordKey(a.ring[0]!))!.cost
    expect(costBefore).toBeGreaterThan(1)
    expect(costAfter).toBe(1)
  })

  it('marcha_rapida: +1 de movimento ao receber a promoção pelo comando', () => {
    const a = makeArena('r32-marcha', { atWar: false })
    const p0 = a.state.players[0]!
    const scout = put(a.state, 0, 'batedor', a.center)
    scout.level = 2
    const res = applyCommand(a.state, { type: 'PROMOTE_UNIT', playerId: p0.id, unitId: scout.id, promotionId: 'marcha_rapida' }, data)
    expect(res.error).toBeUndefined()
    expect(res.state.units[scout.id]!.maxMovement).toBe(scout.maxMovement + 1)
  })

  it('promoções de efeito próprio não somam o +12% genérico de força', () => {
    const a = makeArena('r32-generico')
    const att = put(a.state, 0, 'guerreiro_borduna', a.center)
    const def = put(a.state, 1, 'guerreiro_borduna', a.ring[0]!)
    const base = previewUnitCombat(a.state, att, def, data).attackerStrength
    att.promotions.push('guarda_mata')
    expect(previewUnitCombat(a.state, att, def, data).attackerStrength).toBe(base)
    att.promotions.push('assalto')
    expect(previewUnitCombat(a.state, att, def, data).attackerStrength).toBeGreaterThan(base)
  })
})
