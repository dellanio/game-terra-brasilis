import {
  getCityGarrisonMilitaryUnit,
  getUnitAttackRange,
  previewCityAttack,
  previewUnitCombat,
  resolveUnitCombat,
} from './combat'
import { RELATION, adjustRelation, getStoredRelation } from './diplomacy'
import { computeCityYields } from './economy'
import {
  burnImprovement,
  getCityAt,
  getMilitaryUnitAt,
  getUnitName,
  getUnitReachableMap,
  handleUnitDeath,
  setDiplomacyBoth,
  spawnUnitInternal,
} from './engine'
import { coordKey, hexDistance, hexInRadius, hexNeighbors } from './hex'
import type { AxialCoord } from './hex'
import { NEUTRAL_OWNER_ID } from './types'
import type {
  CityState,
  EraNumber,
  GameData,
  GameEvent,
  GameState,
  PlayerState,
  UnitClass,
  UnitDef,
  UnitState,
} from './types'

// ============================================================
// Tensão e anti-snowball (Reforma 4X, seção 3.5)
// ============================================================

export const TENSION = {
  /** A coalizão pode se formar a partir de 40% dos turnos. */
  coalitionStartFraction: 0.4,
  /** Pontuação do líder ≥ 1,35× a do segundo. */
  coalitionLeadRatio: 1.35,
  /** A coalizão se desfaz quando a vantagem cai abaixo disto. */
  coalitionDissolveRatio: 1.15,
  /** Turnos até a coalizão poder ser renovada contra o mesmo líder. */
  coalitionRenewTurns: 12,
  /** Cada acampamento gera 1 unidade neutra a cada 8 turnos, no máximo 2 vivas. */
  raiderSpawnInterval: 8,
  raiderMaxAlivePerCamp: 2,
  /** Alcance em que o saqueador enxerga alvos e distância máxima que se afasta do acampamento. */
  raiderSight: 5,
  raiderLeash: 6,
  /** Invasão Estrangeira em 55% dos turnos, com aviso 3 turnos antes. */
  invasionFraction: 0.55,
  invasionWarningTurns: 3,
  invasionUnits: { facil: 3, normal: 3, dificil: 4 },
  /** Saque: parcela do ouro levada quando a cidade alvo cai. */
  sackGoldFraction: 0.25,
  sackGoldFlat: 20,
} as const

/** Coalizão e Invasão valem para partidas com 3+ jogadores e 30+ turnos, fora dos capítulos com objetivo roteirizado. */
export function isTensionEnabled(state: GameState): boolean {
  return state.players.length >= 3 && state.maxTurns >= 30 && !state.victoryTypes.includes('cenario')
}

export function getCoalitionStartTurn(state: GameState): number {
  return Math.ceil(state.maxTurns * TENSION.coalitionStartFraction)
}

export function getInvasionLandTurn(state: GameState): number {
  return Math.round(state.maxTurns * TENSION.invasionFraction)
}

export function isNeutralUnit(unit: UnitState): boolean {
  return unit.ownerId === NEUTRAL_OWNER_ID
}

/** Chamado uma vez na virada de cada turno, depois que o último jogador encerra o seu. */
export function processTensionOnNewTurn(state: GameState, data: GameData, events: GameEvent[]): void {
  expirePendingProposals(state)
  updateRelationsOverTime(state)
  if (isTensionEnabled(state)) updateCoalition(state, events)
  spawnRaidersFromCamps(state, data, events)
  if (isTensionEnabled(state)) updateInvasion(state, data, events)
  runNeutralPhase(state, data, events)
}

function expirePendingProposals(state: GameState): void {
  if (!state.pendingProposals || state.pendingProposals.length === 0) return
  state.pendingProposals = state.pendingProposals.filter(pr => pr.expiresTurn >= state.turn)
}

/** Comércio aproxima (+10 a cada 10 turnos de acordo) e a paz cura o ressentimento (1 por turno). */
function updateRelationsOverTime(state: GameState): void {
  const alive = state.players.filter(p => p.alive)
  for (let i = 0; i < alive.length; i += 1) {
    for (let j = i + 1; j < alive.length; j += 1) {
      const a = alive[i]!
      const b = alive[j]!
      const relA = a.diplomacy[b.id]
      const relB = b.diplomacy[a.id]
      if (!relA || !relB) continue
      if (relA.status === 'acordo_comercial') {
        const turns = (relA.dealTurns ?? 0) + 1
        relA.dealTurns = turns
        relB.dealTurns = turns
        if (turns % RELATION.tradeInterval === 0) adjustRelation(state, a.id, b.id, RELATION.tradePerTenTurns)
      }
      if (relA.status !== 'guerra' && getStoredRelation(state, a.id, b.id) < 0) {
        adjustRelation(state, a.id, b.id, RELATION.peaceRecoveryPerTurn)
      }
    }
  }
}

// ------------------------------------------------------------
// Coalizão contra o líder isolado
// ------------------------------------------------------------

function rankedAlive(state: GameState): PlayerState[] {
  return state.players.filter(p => p.alive).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}

function updateCoalition(state: GameState, events: GameEvent[]): void {
  const ranking = rankedAlive(state)
  const leader = ranking[0]
  const second = ranking[1]
  if (!leader || !second) {
    state.coalition = null
    return
  }
  const ratio = leader.score / Math.max(1, second.score)
  const current = state.coalition ?? null

  if (current) {
    const stillLeader = current.leaderId === leader.id
    if (!stillLeader || ratio < TENSION.coalitionDissolveRatio) {
      const oldLeader = state.players.find(p => p.id === current.leaderId)
      const msg = `A Coalizão contra ${oldLeader?.name ?? 'o antigo líder'} se desfez: a disputa voltou a ficar equilibrada.`
      events.push({ type: 'COALITION_FORMED', message: msg, payload: { leaderId: current.leaderId, dissolved: true } })
      state.log.push({ turn: state.turn, kind: 'diplomacy', tag: 'coalizao', text: msg })
      state.coalition = null
    }
  }

  if (state.turn < getCoalitionStartTurn(state)) return
  if (ratio < TENSION.coalitionLeadRatio) return
  const active = state.coalition ?? null
  if (active && active.leaderId === leader.id && state.turn - active.formedTurn < TENSION.coalitionRenewTurns) return

  const members = state.players.filter(p => p.alive && !p.isHuman && p.id !== leader.id)
  if (members.length === 0) return
  for (const m of members) {
    adjustRelation(state, m.id, leader.id, RELATION.coalitionAgainstLeader)
  }
  for (let i = 0; i < members.length; i += 1) {
    for (let j = i + 1; j < members.length; j += 1) {
      const a = members[i]!
      const b = members[j]!
      adjustRelation(state, a.id, b.id, RELATION.coalitionAmongMembers)
      if (a.diplomacy[b.id]?.status === 'guerra') setDiplomacyBoth(state, a.id, b.id, 'paz')
    }
  }
  state.coalition = { leaderId: leader.id, formedTurn: state.turn, memberIds: members.map(m => m.id) }
  const msg = `Coalizão contra ${leader.name}! Com ${leader.score} pontos contra ${second.score} do segundo colocado, os outros Estados fizeram as pazes entre si e se uniram contra o líder.`
  events.push({
    type: 'COALITION_FORMED',
    message: msg,
    payload: { leaderId: leader.id, memberIds: members.map(m => m.id), ratio: Math.round(ratio * 100) / 100 },
  })
  state.log.push({ turn: state.turn, kind: 'diplomacy', tag: 'coalizao', text: msg, playerId: leader.id })
}

// ------------------------------------------------------------
// Unidades neutras: saqueadores vivos e Invasão Estrangeira
// ------------------------------------------------------------

/** Unidade genérica (sem tribo, terrestre, de combate) da classe pedida, da era mais alta até `era`. */
export function pickNeutralUnitDef(data: GameData, era: number, unitClass: UnitClass): UnitDef | undefined {
  const pool = data.unitList.filter(
    u =>
      u.unitClass === unitClass &&
      !u.uniqueToTribe &&
      !u.naval &&
      !u.canFoundCity &&
      (u.strength > 0 || u.rangedStrength > 0) &&
      u.era <= era,
  )
  return pool.sort((a, b) => b.era - a.era || a.id.localeCompare(b.id))[0]
}

function isFreeLand(state: GameState, coord: AxialCoord): boolean {
  const t = state.tiles[coordKey(coord)]
  if (!t || t.biome === 'agua' || t.relief === 'serra') return false
  if (getCityAt(state, coord)) return false
  return !Object.values(state.units).some(u => coordKey(u.coord) === coordKey(coord))
}

function spawnRaidersFromCamps(state: GameState, data: GameData, events: GameEvent[]): void {
  const worldEra = state.economicCycle.activeEra
  const camps = Object.values(state.raiderCamps).sort((a, b) => a.id.localeCompare(b.id))
  for (const camp of camps) {
    if (camp.lastSpawnTurn === undefined) {
      camp.lastSpawnTurn = state.turn
      continue
    }
    if (state.turn - camp.lastSpawnTurn < TENSION.raiderSpawnInterval) continue
    const alive = Object.values(state.units).filter(u => u.campId === camp.id && isNeutralUnit(u)).length
    if (alive >= TENSION.raiderMaxAlivePerCamp) continue
    const def = pickNeutralUnitDef(data, worldEra, 'infantaria')
    const spot = hexNeighbors(camp.coord)
      .filter(nb => isFreeLand(state, nb))
      .sort((a, b) => coordKey(a).localeCompare(coordKey(b)))[0]
    if (!def || !spot) continue
    const unit = spawnUnitInternal(state, NEUTRAL_OWNER_ID, def.id, spot, data)
    unit.campId = camp.id
    camp.lastSpawnTurn = state.turn
    const who = camp.kind === 'pirata' ? 'piratas' : 'contrabandistas'
    const msg = `Saqueadores: um bando de ${who} deixou o acampamento em (${camp.coord.q}, ${camp.coord.r}).`
    events.push({ type: 'RAIDERS_ACTED', message: msg, coord: spot, payload: { campId: camp.id, unitId: unit.id, action: 'spawn' } })
    state.log.push({ turn: state.turn, kind: 'event', tag: 'saqueadores', text: msg, coord: spot })
  }
}

function isCoastalCity(state: GameState, city: CityState): boolean {
  return hexNeighbors(city.coord).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua')
}

function pickInvasionTarget(state: GameState, data: GameData): { player: PlayerState; city: CityState } | null {
  for (const player of rankedAlive(state)) {
    const coastal = Object.values(state.cities).filter(c => c.ownerId === player.id && isCoastalCity(state, c))
    if (coastal.length === 0) continue
    const richest = coastal
      .map(city => ({ city, gold: computeCityYields(city, state, player, data).gold }))
      .sort((a, b) => b.gold - a.gold || b.city.population - a.city.population || a.city.id.localeCompare(b.city.id))[0]!
    return { player, city: richest.city }
  }
  return null
}

function updateInvasion(state: GameState, data: GameData, events: GameEvent[]): void {
  if (!state.invasion) {
    const landTurn = getInvasionLandTurn(state)
    const late = state.turn > landTurn
    state.invasion = {
      warnTurn: landTurn - TENSION.invasionWarningTurns,
      landTurn,
      // Save antigo carregado depois da data: a invasão não acontece retroativamente
      warned: late,
      landed: late,
      targetPlayerId: null,
      targetCityId: null,
    }
  }
  const inv = state.invasion
  if (inv.landed) return

  if (!inv.warned && state.turn >= inv.warnTurn) {
    inv.warned = true
    const target = pickInvasionTarget(state, data)
    if (!target) {
      inv.landed = true
      const msg = 'Invasão Estrangeira: uma esquadra rondou a costa, mas não achou cidade litorânea onde desembarcar.'
      events.push({ type: 'INVASION_WARNING', message: msg, payload: { cancelled: true } })
      state.log.push({ turn: state.turn, kind: 'event', tag: 'invasao_aviso', text: msg })
      return
    }
    inv.targetPlayerId = target.player.id
    inv.targetCityId = target.city.id
    const turnsLeft = Math.max(1, inv.landTurn - state.turn)
    const msg = `Invasão Estrangeira à vista! Uma esquadra desembarca em ${turnsLeft} turnos junto a ${target.city.name}, de ${target.player.name}.`
    events.push({
      type: 'INVASION_WARNING',
      message: msg,
      coord: target.city.coord,
      payload: { targetPlayerId: target.player.id, targetCityId: target.city.id, landTurn: inv.landTurn },
    })
    state.log.push({
      turn: state.turn,
      kind: 'event',
      tag: 'invasao_aviso',
      text: msg,
      playerId: target.player.id,
      coord: target.city.coord,
    })
  }

  if (inv.warned && state.turn >= inv.landTurn) {
    inv.landed = true
    const city = inv.targetCityId ? state.cities[inv.targetCityId] : undefined
    const owner = city ? state.players.find(p => p.id === city.ownerId) : undefined
    if (!city || !owner) return
    const difficulty = (state.players.find(p => p.isHuman) ?? state.players[0])?.difficulty ?? 'normal'
    const count = TENSION.invasionUnits[difficulty] ?? 3
    const era: EraNumber = owner.era
    const classes: UnitClass[] = ['infantaria', 'distancia', 'infantaria', 'cerco']
    const spots = hexInRadius(city.coord, 2)
      .filter(c => hexDistance(c, city.coord) >= 1 && isFreeLand(state, c))
      .map(c => ({
        coord: c,
        dist: hexDistance(c, city.coord),
        coastal: hexNeighbors(c).some(nb => state.tiles[coordKey(nb)]?.biome === 'agua'),
      }))
      .sort(
        (a, b) =>
          Number(b.coastal) - Number(a.coastal) || a.dist - b.dist || coordKey(a.coord).localeCompare(coordKey(b.coord)),
      )
    let landed = 0
    for (let i = 0; i < count && i < spots.length; i += 1) {
      const def = pickNeutralUnitDef(data, era, classes[i % classes.length]!) ?? pickNeutralUnitDef(data, era, 'infantaria')
      if (!def) continue
      const unit = spawnUnitInternal(state, NEUTRAL_OWNER_ID, def.id, spots[i]!.coord, data)
      unit.invader = true
      unit.invasionTargetCityId = city.id
      landed += 1
    }
    const msg = `Invasão Estrangeira! ${landed} unidades desembarcaram junto a ${city.name}, de ${owner.name}.`
    events.push({
      type: 'INVASION_LANDED',
      message: msg,
      coord: city.coord,
      payload: { targetPlayerId: owner.id, targetCityId: city.id, units: landed },
    })
    state.log.push({ turn: state.turn, kind: 'event', tag: 'invasao', text: msg, playerId: owner.id, coord: city.coord })
  }
}

/** As unidades neutras agem em ordem de id, com o PRNG do estado nos combates. */
export function runNeutralPhase(state: GameState, data: GameData, events: GameEvent[]): void {
  const ids = Object.values(state.units)
    .filter(isNeutralUnit)
    .map(u => u.id)
    .sort()
  for (const id of ids) {
    const unit = state.units[id]
    if (!unit) continue
    unit.movement = unit.maxMovement
    unit.hasAttacked = false
    unit.fortified = false
    actNeutralUnit(state, unit, data, events)
  }
}

interface NeutralTarget {
  coord: AxialCoord
  dist: number
  unit?: UnitState
  improvementKey?: string
}

function findRaiderTarget(state: GameState, unit: UnitState): NeutralTarget | null {
  const camp = unit.campId ? state.raiderCamps[unit.campId] : undefined
  const inLeash = (c: AxialCoord) => !camp || hexDistance(c, camp.coord) <= TENSION.raiderLeash
  const targets: NeutralTarget[] = []
  for (const u of Object.values(state.units)) {
    if (isNeutralUnit(u)) continue
    const dist = hexDistance(unit.coord, u.coord)
    if (dist > TENSION.raiderSight || !inLeash(u.coord)) continue
    targets.push({ coord: u.coord, dist, unit: u })
  }
  for (const c of hexInRadius(unit.coord, TENSION.raiderSight)) {
    const k = coordKey(c)
    const t = state.tiles[k]
    if (!t || !t.improvement || !t.ownerId || !inLeash(c)) continue
    targets.push({ coord: { q: t.q, r: t.r }, dist: hexDistance(unit.coord, c), improvementKey: k })
  }
  targets.sort(
    (a, b) =>
      a.dist - b.dist ||
      Number(Boolean(b.unit)) - Number(Boolean(a.unit)) ||
      (a.unit?.id ?? a.improvementKey ?? '').localeCompare(b.unit?.id ?? b.improvementKey ?? ''),
  )
  return targets[0] ?? null
}

function moveNeutralToward(state: GameState, unit: UnitState, target: AxialCoord, data: GameData): boolean {
  const current = hexDistance(unit.coord, target)
  const reach = getUnitReachableMap(state, unit, data)
  let best: { coord: AxialCoord; dist: number; cost: number; key: string } | null = null
  for (const [k, step] of reach.entries()) {
    const t = state.tiles[k]
    if (!t || t.biome === 'agua') continue
    if (getMilitaryUnitAt(state, step.coord)) continue
    const dist = hexDistance(step.coord, target)
    if (dist >= current) continue
    if (
      !best ||
      dist < best.dist ||
      (dist === best.dist && (step.cost < best.cost || (step.cost === best.cost && k < best.key)))
    ) {
      best = { coord: { q: step.coord.q, r: step.coord.r }, dist, cost: step.cost, key: k }
    }
  }
  if (!best) return false
  unit.coord = best.coord
  unit.movement = Math.max(0, unit.movement - best.cost)
  return true
}

function neutralLabel(unit: UnitState): string {
  return unit.invader ? 'Invasão Estrangeira' : 'Saqueadores'
}

function neutralAttackUnit(
  state: GameState,
  unit: UnitState,
  defender: UnitState,
  data: GameData,
  events: GameEvent[],
): void {
  const attName = getUnitName(unit, data)
  const defName = getUnitName(defender, data)
  const defOwner = state.players.find(p => p.id === defender.ownerId)
  const defCoord = { ...defender.coord }
  const res = resolveUnitCombat(state, unit, defender, data)
  unit.hasAttacked = true
  unit.movement = 0
  let msg = `${neutralLabel(unit)}: ${attName} atacou ${defName} de ${defOwner?.name ?? 'um Estado'} (dano: ${res.defenderDamage}, contra-ataque: ${res.attackerDamage}).`
  if (res.defenderKilled) {
    handleUnitDeath(state, defender, data)
    msg = `${neutralLabel(unit)}: ${attName} destruiu ${defName} de ${defOwner?.name ?? 'um Estado'}!`
  }
  if (res.attackerKilled) {
    handleUnitDeath(state, unit, data)
    if (defOwner) defOwner.feats.battlesWon += 1
    msg += ` ${attName} caiu no contra-ataque.`
  }
  events.push({
    type: 'RAIDERS_ACTED',
    message: msg,
    coord: defCoord,
    payload: {
      action: 'attack',
      attackerId: unit.id,
      defenderId: defender.id,
      attackerDamage: res.attackerDamage,
      defenderDamage: res.defenderDamage,
      defenderKilled: res.defenderKilled,
      attackerKilled: res.attackerKilled,
      invader: Boolean(unit.invader),
    },
  })
  if (res.defenderKilled || res.attackerKilled) {
    state.log.push({
      turn: state.turn,
      kind: 'battle',
      tag: unit.invader ? 'invasao' : 'saqueadores',
      text: msg,
      playerId: defOwner?.id,
      coord: defCoord,
    })
  }
}

function pickNeutralUnitAttack(state: GameState, unit: UnitState, data: GameData): UnitState | null {
  const range = getUnitAttackRange(unit, data)
  let best: { target: UnitState; score: number } | null = null
  for (const other of Object.values(state.units)) {
    if (isNeutralUnit(other)) continue
    if (hexDistance(unit.coord, other.coord) > range) continue
    const preview = previewUnitCombat(state, unit, other, data)
    if (!preview.canAttack) continue
    const kills = preview.expectedDefenderDamage >= other.hp
    // Saqueador não se suicida: só ataca se sobrevive ao contra-ataque ou se mata o alvo
    if (preview.expectedAttackerDamage >= unit.hp && !kills) continue
    const score = preview.expectedDefenderDamage - preview.expectedAttackerDamage * 0.7 + (kills ? 40 : 0)
    if (!best || score > best.score || (score === best.score && other.id < best.target.id)) {
      best = { target: other, score }
    }
  }
  return best?.target ?? null
}

function sackCity(state: GameState, city: CityState, unit: UnitState, events: GameEvent[]): void {
  const owner = state.players.find(p => p.id === city.ownerId)
  const loot = owner ? Math.min(owner.gold, Math.round(owner.gold * TENSION.sackGoldFraction) + TENSION.sackGoldFlat) : 0
  if (owner) owner.gold -= loot
  if (city.population > 1) city.population -= 1
  if (city.currentProduction) city.currentProduction.progress = 0
  city.hp = 40
  city.wallHp = 0
  // Depois do saque a esquadra reembarca: os invasores desta cidade somem do mapa
  for (const u of Object.values(state.units)) {
    if (isNeutralUnit(u) && u.invader && (u.invasionTargetCityId === city.id || u.id === unit.id)) {
      delete state.units[u.id]
    }
  }
  const msg = `Invasão Estrangeira: ${city.name} foi saqueada! ${owner?.name ?? 'O Estado'} perdeu ${loot} de ouro e 1 habitante, e a esquadra reembarcou.`
  events.push({
    type: 'RAIDERS_ACTED',
    message: msg,
    coord: city.coord,
    payload: { action: 'sack', cityId: city.id, loot, invader: true },
  })
  state.log.push({ turn: state.turn, kind: 'city', tag: 'invasao', text: msg, playerId: owner?.id, coord: city.coord })
}

function neutralAttackCity(
  state: GameState,
  unit: UnitState,
  city: CityState,
  data: GameData,
  events: GameEvent[],
): boolean {
  const garrison = getCityGarrisonMilitaryUnit(state, city, data)
  if (garrison) {
    const preview = previewUnitCombat(state, unit, garrison, data)
    if (!preview.canAttack) return false
    neutralAttackUnit(state, unit, garrison, data, events)
    return true
  }
  const preview = previewCityAttack(state, unit, city, data)
  if (!preview.canAttack) return false
  let remaining = preview.expectedDefenderDamage
  if (city.wallHp > 0) {
    const wallDmg = Math.min(city.wallHp, remaining)
    city.wallHp -= wallDmg
    remaining = Math.max(0, remaining - Math.round(wallDmg * 0.6))
  }
  city.hp = Math.max(0, city.hp - remaining)
  unit.hp = Math.max(0, unit.hp - preview.expectedAttackerDamage)
  unit.hasAttacked = true
  unit.movement = 0
  const attName = getUnitName(unit, data)
  if (city.hp <= 0) {
    sackCity(state, city, unit, events)
    return true
  }
  events.push({
    type: 'RAIDERS_ACTED',
    message: `Invasão Estrangeira: ${attName} atacou ${city.name} (HP restante: ${city.hp}).`,
    coord: city.coord,
    payload: { action: 'attack_city', attackerId: unit.id, cityId: city.id, invader: true },
  })
  if (unit.hp <= 0) {
    handleUnitDeath(state, unit, data)
    const owner = state.players.find(p => p.id === city.ownerId)
    if (owner) owner.feats.battlesWon += 1
  }
  return true
}

function actNeutralUnit(state: GameState, unit: UnitState, data: GameData, events: GameEvent[]): void {
  const range = getUnitAttackRange(unit, data)

  if (unit.invader) {
    const city = unit.invasionTargetCityId ? state.cities[unit.invasionTargetCityId] : undefined
    if (city && hexDistance(unit.coord, city.coord) <= range) {
      if (neutralAttackCity(state, unit, city, data, events)) return
    }
    const nearby = pickNeutralUnitAttack(state, unit, data)
    if (nearby) {
      neutralAttackUnit(state, unit, nearby, data, events)
      return
    }
    if (city) {
      moveNeutralToward(state, unit, city.coord, data)
      const alive = state.units[unit.id]
      if (alive && hexDistance(alive.coord, city.coord) <= range) {
        neutralAttackCity(state, alive, city, data, events)
      }
      return
    }
    // Sem cidade alvo (foi destruída ou saqueada): comporta-se como saqueador
  }

  const direct = pickNeutralUnitAttack(state, unit, data)
  if (direct) {
    neutralAttackUnit(state, unit, direct, data, events)
    return
  }
  // Pilhagem da melhoria em que está pisando
  const here = state.tiles[coordKey(unit.coord)]
  if (here && here.improvement && here.ownerId) {
    pillage(state, unit, data, events)
    return
  }
  const target = findRaiderTarget(state, unit)
  if (target) {
    moveNeutralToward(state, unit, target.coord, data)
    const after = pickNeutralUnitAttack(state, unit, data)
    if (after) {
      neutralAttackUnit(state, unit, after, data, events)
      return
    }
    const tile = state.tiles[coordKey(unit.coord)]
    if (tile && tile.improvement && tile.ownerId && unit.movement > 0) {
      pillage(state, unit, data, events)
    }
    return
  }
  // Sem alvo: volta para perto do acampamento
  const camp = unit.campId ? state.raiderCamps[unit.campId] : undefined
  if (camp && hexDistance(unit.coord, camp.coord) > 1) {
    moveNeutralToward(state, unit, camp.coord, data)
  }
}

function pillage(state: GameState, unit: UnitState, data: GameData, events: GameEvent[]): void {
  const tile = state.tiles[coordKey(unit.coord)]
  if (!tile || !tile.improvement) return
  const owner = state.players.find(p => p.id === tile.ownerId)
  burnImprovement(tile)
  unit.movement = 0
  const msg = `Saqueadores: ${getUnitName(unit, data)} destruiu a melhoria de ${owner?.name ?? 'um Estado'} em (${tile.q}, ${tile.r}).`
  events.push({
    type: 'RAIDERS_ACTED',
    message: msg,
    coord: { q: tile.q, r: tile.r },
    payload: { action: 'pillage', attackerId: unit.id, invader: Boolean(unit.invader) },
  })
  state.log.push({
    turn: state.turn,
    kind: 'event',
    tag: 'saqueadores',
    text: msg,
    playerId: owner?.id,
    coord: { q: tile.q, r: tile.r },
  })
}
