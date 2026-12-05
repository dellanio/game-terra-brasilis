import { computeGuardianMetrics } from './economy'
import { coordKey, hexDistance } from './hex'
import type {
  GameData,
  GameEvent,
  GameState,
  ScenarioDatedEvent,
  ScenarioDef,
  ScenarioObjective,
} from './types'

export interface ObjectiveProgress {
  readonly id: string
  readonly description: string
  readonly primary: boolean
  readonly current: number
  readonly target: number
  readonly completed: boolean
}

export interface TutorialStepProgress {
  readonly index: number
  readonly text: string
  readonly done: boolean
  readonly active: boolean
}

export function evaluateSingleObjective(
  state: GameState,
  obj: ScenarioObjective,
  data: GameData,
): ObjectiveProgress {
  const player = state.players[0]
  if (!player) {
    return {
      id: obj.id,
      description: obj.description,
      primary: obj.primary,
      current: 0,
      target: obj.targetCount,
      completed: false,
    }
  }

  let current = 0
  const myCities = Object.values(state.cities).filter(c => c.ownerId === player.id)

  switch (obj.kind) {
    case 'found_cities':
      current = myCities.length
      break
    case 'ally_free_people':
      current = Object.values(state.freePeoples).filter(fp => !fp.defeated && fp.allyId === player.id).length
      break
    case 'pact_enchanted':
      current = Object.values(state.enchanted).filter(
        e => e.pactOwnerId === player.id || e.capturedBy === player.id,
      ).length
      break
    case 'capture_city':
      current = player.feats.citiesCaptured
      break
    case 'defeat_tribe':
      current = state.players.filter(p => p.id !== player.id && !p.alive).length
      break
    case 'survive_turns': {
      const hasCapital = myCities.some(c => c.isCapital) || myCities.length > 0
      current = hasCapital ? state.turn : 0
      break
    }
    case 'accumulate_gold':
      current = player.gold
      break
    case 'build_improvement':
      current = Object.values(state.tiles).filter(
        t =>
          t.ownerId === player.id &&
          Boolean(t.improvement) &&
          (!obj.targetId || t.improvement === obj.targetId || (obj.targetId === 'mina' && t.improvement === 'garimpo')),
      ).length
      break
    case 'build_building':
      current = myCities.reduce(
        (sum, c) => sum + c.buildings.filter(b => !obj.targetId || b === obj.targetId).length,
        0,
      )
      break
    case 'build_district':
      current = myCities.reduce(
        (sum, c) =>
          sum + c.districts.filter(d => d.type !== 'centro' && (!obj.targetId || d.type === obj.targetId)).length,
        0,
      )
      break
    case 'build_wonder':
      current = myCities.reduce(
        (sum, c) => sum + c.wonders.filter(w => !obj.targetId || w === obj.targetId).length,
        0,
      )
      break
    case 'connect_trade':
      current = state.tradeRoutes.filter(r => r.ownerId === player.id && !r.blocked).length
      break
    case 'research_tech':
      current = obj.targetId
        ? player.completedTechs.includes(obj.targetId)
          ? 1
          : 0
        : player.completedTechs.length
      break
    case 'preserve_forest':
      current = computeGuardianMetrics(state, player.id).preservedNativeTiles
      break
    case 'win_battles':
      current = player.feats.battlesWon
      break
  }

  // Preserva objetivos já alcançados anteriormente (exceto sobreviver que exige manter capital)
  const previouslyDone = Boolean(state.completedObjectives[obj.id])
  const completed =
    obj.kind === 'survive_turns'
      ? current >= obj.targetCount && myCities.length > 0
      : previouslyDone || current >= obj.targetCount

  void data
  return {
    id: obj.id,
    description: obj.description,
    primary: obj.primary,
    current: Math.min(obj.targetCount, current),
    target: obj.targetCount,
    completed,
  }
}

export function evaluateScenarioObjectives(
  state: GameState,
  scenario: ScenarioDef | undefined,
  data: GameData,
): ObjectiveProgress[] {
  if (!scenario?.objectives || scenario.objectives.length === 0) return []
  const list = scenario.objectives.map(obj => evaluateSingleObjective(state, obj, data))
  for (const item of list) {
    if (item.completed) {
      state.completedObjectives[item.id] = true
    }
  }
  return list
}

export function computeEarnedStars(state: GameState, scenario: ScenarioDef | undefined, data: GameData): number {
  if (!scenario?.objectives || scenario.objectives.length === 0) return 0
  if (state.winnerId !== state.players[0]?.id) return 0
  const results = evaluateScenarioObjectives(state, scenario, data)
  return Math.min(3, results.filter(r => r.completed).length)
}

export function processScenarioDatedEvents(
  state: GameState,
  scenario: ScenarioDef | undefined,
  data: GameData,
  events: GameEvent[],
): void {
  if (!scenario?.datedEvents || scenario.datedEvents.length === 0) return
  const player = state.players[0]
  if (!player) return

  for (const dEvt of scenario.datedEvents) {
    if (state.turn < dEvt.turn || state.triggeredEvents.includes(dEvt.id)) continue
    state.triggeredEvents.push(dEvt.id)
    applyDatedEventEffect(state, dEvt, player.id, data)
    const msg = `[${dEvt.title}] ${dEvt.description}`
    events.push({ type: 'SCENARIO_EVENT', message: msg, payload: { eventId: dEvt.id, title: dEvt.title } })
    state.log.push({ turn: state.turn, kind: 'event', text: msg, playerId: player.id })
  }
}

function applyDatedEventEffect(
  state: GameState,
  dEvt: ScenarioDatedEvent,
  humanId: string,
  data: GameData,
): void {
  const player = state.players.find(p => p.id === humanId)
  if (!player) return

  switch (dEvt.effect) {
    case 'gold_delta':
      player.gold = Math.max(0, player.gold + (dEvt.value ?? 0))
      break
    case 'stability_delta':
      for (const c of Object.values(state.cities)) {
        if (c.ownerId === humanId) {
          c.stability = Math.max(-5, Math.min(12, c.stability + (dEvt.value ?? 0)))
        }
      }
      break
    case 'unlock_tech':
      if (dEvt.targetId && data.technologies[dEvt.targetId] && !player.completedTechs.includes(dEvt.targetId)) {
        player.completedTechs.push(dEvt.targetId)
      }
      break
    case 'cycle_shift':
      if (state.economicCycle.nextEra !== null) {
        state.economicCycle.nextShiftTurn = state.turn + 1
      }
      break
    case 'diplomacy_war':
      for (const other of state.players) {
        if (other.id === humanId || !other.alive) continue
        if (!dEvt.targetId || other.tribeId === dEvt.targetId || other.id === dEvt.targetId) {
          player.diplomacy[other.id] = { status: 'guerra', warTurns: 1, peaceCooldown: 0 }
          other.diplomacy[humanId] = { status: 'guerra', warTurns: 1, peaceCooldown: 0 }
        }
      }
      break
    case 'diplomacy_peace':
      for (const other of state.players) {
        if (other.id === humanId || !other.alive) continue
        player.diplomacy[other.id] = { status: 'paz', warTurns: 0, peaceCooldown: 8 }
        other.diplomacy[humanId] = { status: 'paz', warTurns: 0, peaceCooldown: 8 }
      }
      break
    case 'spawn_raiders': {
      const cap = Object.values(state.cities).find(c => c.ownerId === humanId)
      if (!cap) break
      const candidate = Object.values(state.tiles).find(
        t =>
          t.biome !== 'agua' &&
          t.relief !== 'serra' &&
          hexDistance(t, cap.coord) >= 3 &&
          hexDistance(t, cap.coord) <= 6 &&
          !Object.values(state.raiderCamps).some(rc => coordKey(rc.coord) === coordKey(t)) &&
          !Object.values(state.cities).some(c => coordKey(c.coord) === coordKey(t)),
      )
      if (candidate) {
        const rcId = `rc_evt_${state.nextEntityId++}`
        state.raiderCamps[rcId] = {
          id: rcId,
          coord: { q: candidate.q, r: candidate.r },
          hp: 40,
          maxHp: 40,
          kind: 'contrabandista',
        }
      }
      break
    }
    case 'message_only':
    default:
      break
  }
}

export function evaluateTutorialSteps(
  state: GameState,
  scenario: ScenarioDef | undefined,
): TutorialStepProgress[] {
  if (!scenario?.tutorialSteps || scenario.tutorialSteps.length === 0) return []
  const player = state.players[0]
  if (!player) return []

  const moved = state.commandHistory.some(c => c.playerId === player.id && c.type === 'MOVE_UNIT')
  const techPicked = Boolean(player.currentTechId) || player.completedTechs.length > 0
  const founded = Object.values(state.cities).filter(c => c.ownerId === player.id).length >= 2
  const allied = Object.values(state.freePeoples).some(fp => !fp.defeated && fp.allyId === player.id)
  const pacted = Object.values(state.enchanted).some(e => e.pactOwnerId === player.id || e.capturedBy === player.id)

  const flags = [moved, techPicked, founded, allied, pacted]
  let foundActive = false

  return scenario.tutorialSteps.map((text, index) => {
    const done = flags[index] ?? false
    const active = !done && !foundActive
    if (active) foundActive = true
    return { index, text, done, active }
  })
}
