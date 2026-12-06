import { previewCityAttack, previewUnitCombat } from './combat'
import { getAvailablePromotionsForUnit } from './combat'
import {
  applyCommand,
  canBuildWonderInCity,
  canFoundCityAt,
  findBestDistrictTile,
  getAvailableTechsForPlayer,
  getCityAt,
  getProductionCost,
  getTechCostForPlayer,
  getUnitReachableMap,
} from './engine'
import { coordKey, hexDistance, hexNeighbors } from './hex'
import type { AxialCoord } from './hex'
import { nextRandom } from './rng'
import type {
  CityState,
  Command,
  DifficultyLevel,
  GameData,
  GameEvent,
  GameState,
  ImprovementType,
  PlayerState,
  UnitState,
} from './types'

export interface AiDifficultyWeights {
  aggression: number
  expansion: number
  scienceWeight: number
  economyWeight: number
  noise: number
}

export const AI_DIFFICULTY_WEIGHTS: Record<DifficultyLevel, AiDifficultyWeights> = {
  facil: { aggression: 0.75, expansion: 0.8, scienceWeight: 0.8, economyWeight: 0.8, noise: 10 },
  normal: { aggression: 1.0, expansion: 1.0, scienceWeight: 1.0, economyWeight: 1.0, noise: 4 },
  dificil: { aggression: 1.28, expansion: 1.22, scienceWeight: 1.2, economyWeight: 1.2, noise: 1 },
}

interface ScoredCmd {
  command: Command
  score: number
}

/**
 * Executa o turno completo de um jogador IA usando exclusivamente `applyCommand`,
 * respeitando a névoa de guerra (`player.fog[k] === 2` para visão atual).
 */
export function executeAiTurn(
  initialState: GameState,
  playerId: string,
  data: GameData,
): { state: GameState; events: GameEvent[]; commands: Command[] } {
  let state = initialState
  const events: GameEvent[] = []
  const commands: Command[] = []

  const runCmd = (cmd: Command): boolean => {
    const res = applyCommand(state, cmd, data)
    if (res.error) return false
    state = res.state
    events.push(...res.events)
    commands.push(cmd)
    return true
  }

  const getPlayer = () => state.players.find(p => p.id === playerId)
  const playerStart = getPlayer()
  if (!playerStart || !playerStart.alive || state.phase !== 'playing') {
    return { state, events, commands }
  }

  const weights = AI_DIFFICULTY_WEIGHTS[playerStart.difficulty] ?? AI_DIFFICULTY_WEIGHTS.normal
  let seed = (state.rngState ^ (state.turn * 2654435761)) >>> 0
  const rand = (): number => {
    const r = nextRandom(seed)
    seed = r.nextState
    return r.value
  }

  // 1. Escolher tecnologia se nenhuma estiver ativa
  if (!playerStart.currentTechId) {
    const techCmd = pickBestTech(state, playerStart, data, weights, rand)
    if (techCmd) runCmd(techCmd)
  }

  // 2. Diplomacia baseada apenas em oponentes visíveis na névoa
  const pAfterTech = getPlayer()
  if (pAfterTech && state.phase === 'playing') {
    for (const cmd of planDiplomacy(state, pAfterTech, weights)) {
      runCmd(cmd)
    }
  }

  // 3. Configurar produção em cidades ociosas (e comprar unidade em emergência)
  const pForProd = getPlayer()
  if (pForProd && state.phase === 'playing') {
    const myCities = Object.values(state.cities).filter(c => c.ownerId === playerId && !c.isVassal)
    const myUnits = Object.values(state.units).filter(u => u.ownerId === playerId)
    for (const city of myCities) {
      if (!city.currentProduction) {
        const prodCmd = pickCityProduction(state, pForProd, city, myCities.length, myUnits.length, data, weights, rand)
        if (prodCmd) runCmd(prodCmd)
      }
      // Se tiver ouro sobrando e cidade ameaçada ou sem tropas, tenta comprar produção
      const latestPlayer = getPlayer()
      const latestCity = state.cities[city.id]
      if (latestPlayer && latestCity?.currentProduction && latestPlayer.gold >= 95 && myUnits.length < myCities.length * 2 + 1) {
        runCmd({ type: 'BUY_PRODUCTION', playerId, cityId: city.id })
      }
    }
  }

  // 4. Bombardeio de cidades com fortificação contra inimigos visíveis no alcance
  const pBombard = getPlayer()
  if (pBombard && state.phase === 'playing') {
    const myCities = Object.values(state.cities).filter(
      c => c.ownerId === playerId && c.fortificationLevel >= 1 && !c.hasBombardedThisTurn,
    )
    for (const city of myCities) {
      const range = city.fortificationLevel >= 2 ? 2 : 1
      const target = Object.values(state.units)
        .filter(
          u =>
            u.ownerId !== playerId &&
            (pBombard.fog[coordKey(u.coord)] ?? 0) === 2 &&
            hexDistance(city.coord, u.coord) <= range,
        )
        .sort((a, b) => a.hp - b.hp)[0]
      if (target) {
        runCmd({ type: 'CITY_BOMBARD', playerId, cityId: city.id, targetUnitId: target.id })
      }
    }
  }

  // 5. Agir com cada unidade própria (reavaliando névoa a cada passo!)
  const unitIds = Object.values(state.units)
    .filter(u => u.ownerId === playerId)
    .map(u => u.id)

  for (const unitId of unitIds) {
    if (state.phase !== 'playing') break
    const unit = state.units[unitId]
    const player = getPlayer()
    if (!unit || !player || !player.alive) continue
    executeSingleUnitAi(state, player, unit, data, weights, rand, runCmd)
  }

  // 6. Encerrar turno obrigatoriamente pelo mesmo comando do jogador
  if (state.phase === 'playing' && state.players[state.activePlayerIndex]?.id === playerId) {
    runCmd({ type: 'END_TURN', playerId })
  }

  return { state, events, commands }
}

/**
 * Executa todos os turnos pendentes de jogadores IA até voltar ao jogador humano ou fim de partida.
 */
export function runAllPendingAiTurns(
  initialState: GameState,
  data: GameData,
): { state: GameState; events: GameEvent[]; commands: Command[] } {
  let state = initialState
  const events: GameEvent[] = []
  const commands: Command[] = []
  let safety = 0

  while (state.phase === 'playing' && safety < 32) {
    const active = state.players[state.activePlayerIndex]
    if (!active || active.isHuman) break
    const res = executeAiTurn(state, active.id, data)
    state = res.state
    events.push(...res.events)
    commands.push(...res.commands)
    safety += 1
  }

  return { state, events, commands }
}

function pickBestTech(
  state: GameState,
  player: PlayerState,
  data: GameData,
  weights: AiDifficultyWeights,
  rand: () => number,
): Command | null {
  const avail = getAvailableTechsForPlayer(state, player, data)
  const scored: ScoredCmd[] = []
  for (const techId of avail) {
    const tech = data.technologies[techId]
    if (!tech) continue
    const cost = getTechCostForPlayer(state, player, techId, data)
    let score = (7 - tech.era) * 18 * weights.scienceWeight - cost * 0.25
    if (tech.branch === 'militar') score += 10 * weights.aggression
    if (tech.branch === 'economia') score += 10 * weights.economyWeight
    if (tech.branch === 'infraestrutura') score += 10 * weights.expansion
    if (player.techImpulses.includes(techId)) score += 16
    score += rand() * weights.noise
    scored.push({ command: { type: 'SELECT_TECH', playerId: player.id, techId }, score })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored[0]?.command ?? null
}

function planDiplomacy(state: GameState, player: PlayerState, weights: AiDifficultyWeights): Command[] {
  const cmds: Command[] = []
  const myMilitary = Object.values(state.units).filter(u => {
    if (u.ownerId !== player.id) return false
    const def = dataUnitStrength(u, state)
    return def > 0
  }).length

  for (const other of state.players) {
    if (other.id === player.id || !other.alive) continue
    const rel = player.diplomacy[other.id]?.status ?? 'neutro'
    const peaceCd = player.diplomacy[other.id]?.peaceCooldown ?? 0
    if (rel === 'guerra' || rel === 'alianca' || (rel === 'paz' && peaceCd > 0)) continue

    // Névoa de guerra estrita: só age diplomaticamente se enxerga unidade ou cidade do alvo
    const seesOther =
      Object.values(state.units).some(u => u.ownerId === other.id && (player.fog[coordKey(u.coord)] ?? 0) === 2) ||
      Object.values(state.cities).some(c => c.ownerId === other.id && (player.fog[coordKey(c.coord)] ?? 0) >= 1)
    if (!seesOther) continue

    const minArmy = weights.aggression >= 1.2 ? 2 : 3
    if (myMilitary >= minArmy && state.turn >= 3) {
      cmds.push({ type: 'DIPLOMACY_ACTION', playerId: player.id, targetPlayerId: other.id, action: 'guerra' })
    }
  }
  return cmds
}

function dataUnitStrength(u: UnitState, _state: GameState): number {
  return u.isHero ? 25 : u.buildCharges > 0 ? 0 : 12
}

function pickCityProduction(
  state: GameState,
  player: PlayerState,
  city: CityState,
  cityCount: number,
  unitCount: number,
  data: GameData,
  weights: AiDifficultyWeights,
  rand: () => number,
): Command | null {
  const candidates: ScoredCmd[] = []
  const cityTile = state.tiles[coordKey(city.coord)]
  const canBuildNaval = Boolean(
    cityTile?.navigableRiver ||
    hexNeighbors(city.coord).some(nb => {
      const nt = state.tiles[coordKey(nb)]
      return nt && (nt.biome === 'agua' || nt.navigableRiver)
    }),
  )
  const activeTradeCount = state.tradeRoutes.filter(r => r.ownerId === player.id).length

  for (const u of data.unitList) {
    if (u.naval && !canBuildNaval) continue
    const cost = getProductionCost(player, 'unit', u.id, data)
    if (cost === null) continue

    let score = 18
    if (u.canFoundCity) {
      const hasSettler = Object.values(state.units).some(
        x => x.ownerId === player.id && data.units[x.defId]?.canFoundCity,
      )
      score = !hasSettler && cityCount < 3 && state.turn < state.maxTurns - 12 ? 58 * weights.expansion : 2
    } else if ((u.buildCharges ?? 0) > 0) {
      const hasWorker = Object.values(state.units).some(
        x => x.ownerId === player.id && x.buildCharges > 0,
      )
      score = !hasWorker ? 36 * weights.economyWeight : 4
    } else if (u.tradeType) {
      const hasTrader = Object.values(state.units).some(
        x => x.ownerId === player.id && Boolean(data.units[x.defId]?.tradeType),
      )
      const otherCityExists = Object.values(state.cities).some(c => c.id !== city.id && (player.fog[coordKey(c.coord)] ?? 0) >= 1)
      score = !hasTrader && otherCityExists && activeTradeCount < cityCount + 1 ? 44 * weights.economyWeight : 3
    } else {
      const deficit = Math.max(0, cityCount * 3 + 2 - unitCount)
      const power = Math.max(u.strength, u.rangedStrength)
      score = (24 + power * 1.4 + deficit * 9 - cost * 0.25) * weights.aggression
      if (u.uniqueToTribe === player.tribeId) score += 10
      if (u.naval && canBuildNaval) {
        const ownShips = Object.values(state.units).filter(
          x => x.ownerId === player.id && data.units[x.defId]?.naval && !data.units[x.defId]?.tradeType,
        ).length
        if (ownShips < Math.max(1, Math.floor(cityCount))) score += 14
        if (u.navalRole === 'capital' || u.navalRole === 'porta_avioes') score += 6
      }
    }
    score += rand() * weights.noise
    candidates.push({
      command: { type: 'SET_PRODUCTION', playerId: player.id, cityId: city.id, kind: 'unit', itemId: u.id },
      score,
    })
  }

  for (const b of data.buildingList) {
    if (city.buildings.includes(b.id)) continue
    const cost = getProductionCost(player, 'building', b.id, data)
    if (cost === null) continue
    const yieldVal =
      b.yields.food * 6 +
      b.yields.production * 7 +
      b.yields.gold * 4 +
      b.yields.science * 6 +
      (b.defenseBonus ?? 0) * 2 +
      (b.stabilityBonus ?? 0) * 3
    let score = (16 + yieldVal - cost * 0.2) * weights.economyWeight
    if (unitCount < 2) score -= 18 // Prioriza defesa mínima primeiro
    score += rand() * weights.noise
    candidates.push({
      command: { type: 'SET_PRODUCTION', playerId: player.id, cityId: city.id, kind: 'building', itemId: b.id },
      score,
    })
  }

  // Distritos com adjacência
  for (const d of data.districtList) {
    if (d.id === 'centro' || city.districts.some(x => x.type === d.id)) continue
    const cost = getProductionCost(player, 'district', d.id, data)
    if (cost === null) continue
    const bestTile = findBestDistrictTile(state, city, d.id, data)
    if (!bestTile) continue
    const score = (36 - cost * 0.12) * weights.economyWeight + rand() * weights.noise
    candidates.push({
      command: { type: 'SET_PRODUCTION', playerId: player.id, cityId: city.id, kind: 'district', itemId: d.id, targetCoord: bestTile },
      score,
    })
  }

  // Maravilhas Nacionais elegíveis
  if (city.isCapital && unitCount >= 2) {
    for (const w of data.wonderList) {
      const cost = getProductionCost(player, 'wonder', w.id, data)
      if (cost === null) continue
      if (!canBuildWonderInCity(state, city, w.id, data).ok) continue
      const score = (42 + w.victoryPoints * 0.5 - cost * 0.15) * weights.economyWeight + rand() * weights.noise
      candidates.push({
        command: { type: 'SET_PRODUCTION', playerId: player.id, cityId: city.id, kind: 'wonder', itemId: w.id },
        score,
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates[0]?.command ?? null
}

function executeSingleUnitAi(
  state: GameState,
  player: PlayerState,
  unit: UnitState,
  data: GameData,
  weights: AiDifficultyWeights,
  rand: () => number,
  runCmd: (cmd: Command) => boolean,
): void {
  const def = unit.isHero ? null : data.units[unit.defId]

  // 1. Colono: fundar cidade ou buscar bom local fora da distância mínima
  if (def?.canFoundCity) {
    if (canFoundCityAt(state, unit.coord).ok) {
      runCmd({ type: 'FOUND_CITY', playerId: player.id, unitId: unit.id })
      return
    }
    const reach = getUnitReachableMap(state, unit, data)
    let best: { coord: AxialCoord; score: number } | null = null
    for (const [k, step] of reach.entries()) {
      const tile = state.tiles[k]
      if (!tile || tile.biome === 'agua' || tile.relief === 'serra') continue
      let score = tile.resource ? 15 : 5
      if (tile.riverEdges.length > 0 || tile.navigableRiver) score += 8
      if (canFoundCityAt(state, step.coord).ok) score += 45
      score += rand() * weights.noise
      if (!best || score > best.score) best = { coord: step.coord, score }
    }
    if (best) {
      runCmd({ type: 'MOVE_UNIT', playerId: player.id, unitId: unit.id, to: best.coord })
    }
    return
  }

  // 2. Trabalhador: construir melhoria ou mover para hexágono próprio sem melhoria
  if (unit.buildCharges > 0) {
    const here = state.tiles[coordKey(unit.coord)]
    if (here && here.ownerId === player.id && !here.improvement && !here.cityId && here.biome !== 'agua' && here.relief !== 'serra') {
      const imp = chooseImprovement(here.biome, here.relief, here.resource, player, data)
      if (runCmd({ type: 'BUILD_IMPROVEMENT', playerId: player.id, unitId: unit.id, improvement: imp })) {
        return
      }
    }
    const reach = getUnitReachableMap(state, unit, data)
    let best: { coord: AxialCoord; score: number } | null = null
    for (const [k, step] of reach.entries()) {
      const tile = state.tiles[k]
      if (!tile || tile.ownerId !== player.id || tile.improvement || tile.cityId || tile.biome === 'agua' || tile.relief === 'serra') {
        continue
      }
      const score = 20 + (tile.resource ? 15 : 0) + rand() * 3
      if (!best || score > best.score) best = { coord: step.coord, score }
    }
    if (best) {
      runCmd({ type: 'MOVE_UNIT', playerId: player.id, unitId: unit.id, to: best.coord })
    }
    return
  }

  // 2b. Unidade comercial (Tropa de Mulas / Barcaça): abre rota comercial com melhor destino conhecido
  if (def?.tradeType) {
    const myCities = Object.values(state.cities).filter(c => c.ownerId === player.id)
    const fromCity = myCities.sort((a, b) => hexDistance(a.coord, unit.coord) - hexDistance(b.coord, unit.coord))[0]
    if (fromCity) {
      const targets = Object.values(state.cities).filter(c => {
        if (c.id === fromCity.id) return false
        if ((player.fog[coordKey(c.coord)] ?? 0) < 1) return false
        if (c.ownerId !== player.id && player.diplomacy[c.ownerId]?.status === 'guerra') return false
        return true
      })
      const bestTarget = targets.sort((a, b) => {
        const extA = a.ownerId !== player.id ? 10 : 0
        const extB = b.ownerId !== player.id ? 10 : 0
        return (extB + hexDistance(fromCity.coord, b.coord)) - (extA + hexDistance(fromCity.coord, a.coord))
      })[0]
      if (bestTarget) {
        runCmd({
          type: 'START_TRADE_ROUTE',
          playerId: player.id,
          unitId: unit.id,
          fromCityId: fromCity.id,
          toCityId: bestTarget.id,
        })
        return
      }
    }
    return
  }

  // 2c. Habilidade ativa de Herói nível 3+ quando disponível
  if (unit.isHero && unit.level >= 3 && (unit.abilityCooldownRemaining ?? 0) === 0) {
    runCmd({ type: 'USE_HERO_ABILITY', playerId: player.id, heroUnitId: unit.id })
  }

  // 2c2. Promoções e modernização de unidades veteranas
  if (!unit.isHero) {
    const availPromos = getAvailablePromotionsForUnit(unit, data)
    if (availPromos.length > 0) {
      runCmd({ type: 'PROMOTE_UNIT', playerId: player.id, unitId: unit.id, promotionId: availPromos[0]!.id })
    }
    if (def?.upgradesTo && player.gold >= 90) {
      const nextDef = data.units[def.upgradesTo]
      if (nextDef && (!nextDef.requiredTech || player.completedTechs.includes(nextDef.requiredTech))) {
        runCmd({ type: 'UPGRADE_UNIT', playerId: player.id, unitId: unit.id })
      }
    }
  }

  // 2d. Interação diplomática com Povos Livres visíveis próximos
  for (const fp of Object.values(state.freePeoples)) {
    if (fp.defeated || fp.allyId === player.id) continue
    if ((player.fog[coordKey(fp.coord)] ?? 0) < 1) continue
    if (hexDistance(unit.coord, fp.coord) <= 2) {
      if (player.gold >= 35) {
        runCmd({ type: 'INTERACT_FREE_PEOPLE', playerId: player.id, freePeopleId: fp.id, action: 'aliar', unitId: unit.id })
      } else if (player.gold >= 15 && (fp.relations[player.id] ?? 0) < 35) {
        runCmd({ type: 'INTERACT_FREE_PEOPLE', playerId: player.id, freePeopleId: fp.id, action: 'comerciar', unitId: unit.id })
      }
      break
    }
  }

  // Unidades militares e heróis: enxergam APENAS o que está dentro da névoa do jogador!
  const visibleEnemyUnits = Object.values(state.units).filter(
    u => u.ownerId !== player.id && (player.fog[coordKey(u.coord)] ?? 0) === 2,
  )
  const visibleEnemyCities = Object.values(state.cities).filter(
    c => c.ownerId !== player.id && (player.fog[coordKey(c.coord)] ?? 0) >= 1,
  )

  // Se estiver muito ferida e sem alvo letal imediato, fortifica para curar
  if (unit.hp < unit.maxHp * 0.35) {
    const killShot = pickBestAttack(state, player, unit, visibleEnemyUnits, visibleEnemyCities, data, weights)
    if (!killShot || killShot.score < 55) {
      runCmd({ type: 'FORTIFY_UNIT', playerId: player.id, unitId: unit.id })
      return
    }
  }

  // Ataque oportuno antes de mover
  const directAttack = pickBestAttack(state, player, unit, visibleEnemyUnits, visibleEnemyCities, data, weights)
  if (directAttack && directAttack.score > 14) {
    runCmd(directAttack.command)
    return
  }

  // Movimento tático (aproximar inimigo/cidade visível ou explorar névoa desconhecida)
  const reach = getUnitReachableMap(state, unit, data)
  const range = unit.isHero ? 1 : (def?.range ?? 1)
  const visibleGifts = Object.values(state.mapGifts ?? {}).filter(
    g => (player.fog[coordKey(g.coord)] ?? 0) >= 1,
  )
  const visibleGiftKeys = new Set(visibleGifts.map(g => coordKey(g.coord)))
  let bestMove: { coord: AxialCoord; score: number } | null = null

  for (const [k, step] of reach.entries()) {
    const tile = state.tiles[k]
    if (!tile) continue
    let score = 0

    // Coletar presente de exploração visível ao alcance ou aproximar-se dele
    if (visibleGiftKeys.has(k)) {
      score += 28 * weights.expansion
    } else if (visibleGifts.length > 0) {
      for (const g of visibleGifts) {
        const before = hexDistance(unit.coord, g.coord)
        if (before > 4) continue
        const after = hexDistance(step.coord, g.coord)
        if (after < before) score += (before - after) * 9 * weights.expansion
      }
    }

    // Exploração de névoa desconhecida (fog === 0)
    let unknownNearby = 0
    for (const nb of hexNeighbors(step.coord)) {
      const nk = coordKey(nb)
      if (state.tiles[nk] && (player.fog[nk] ?? 0) === 0) unknownNearby += 1
    }
    score += unknownNearby * 10 * weights.expansion

    // Aproximação a cidades inimigas já conhecidas na névoa
    for (const ec of visibleEnemyCities) {
      const before = hexDistance(unit.coord, ec.coord)
      const after = hexDistance(step.coord, ec.coord)
      if (after < before) score += (before - after) * 22 * weights.aggression
      if (after <= range) score += 28 * weights.aggression
    }

    // Aproximação a unidades inimigas visíveis agora
    for (const eu of visibleEnemyUnits) {
      const before = hexDistance(unit.coord, eu.coord)
      const after = hexDistance(step.coord, eu.coord)
      if (after < before) score += (before - after) * 16 * weights.aggression
      if (after <= range) score += 20 * weights.aggression
    }

    // Terreno defensivo vantajoso
    if (tile.relief === 'colina') score += 4
    if (tile.nativeForest) score += 3

    // Se ainda não viu ninguém, caminha para longe da própria capital para descobrir o mapa
    if (visibleEnemyCities.length === 0 && visibleEnemyUnits.length === 0) {
      const myCap = Object.values(state.cities).find(c => c.ownerId === player.id)
      if (myCap) {
        const dBefore = hexDistance(unit.coord, myCap.coord)
        const dAfter = hexDistance(step.coord, myCap.coord)
        if (dAfter > dBefore) score += 6 * weights.expansion
      }
    }

    score += rand() * weights.noise
    if (!bestMove || score > bestMove.score) {
      bestMove = { coord: step.coord, score }
    }
  }

  let movedUnit: UnitState = unit
  if (bestMove && bestMove.score > 2) {
    if (runCmd({ type: 'MOVE_UNIT', playerId: player.id, unitId: unit.id, to: bestMove.coord })) {
      movedUnit = { ...unit, coord: bestMove.coord }
    }
  }

  // Ataque após movimento (recalcula alvos visíveis a partir da posição movida)
  const postAttack = pickBestAttack(
    state,
    player,
    movedUnit,
    visibleEnemyUnits,
    visibleEnemyCities,
    data,
    weights,
  )
  if (postAttack && postAttack.score > 8) {
    runCmd(postAttack.command)
  } else if (movedUnit === unit) {
    runCmd({ type: 'FORTIFY_UNIT', playerId: player.id, unitId: unit.id })
  }
}

function pickBestAttack(
  state: GameState,
  player: PlayerState,
  unit: UnitState,
  visibleEnemyUnits: UnitState[],
  visibleEnemyCities: CityState[],
  data: GameData,
  weights: AiDifficultyWeights,
): ScoredCmd | null {
  const candidates: ScoredCmd[] = []

  for (const enemy of visibleEnemyUnits) {
    const preview = previewUnitCombat(state, unit, enemy, data)
    if (!preview.canAttack) continue
    const killBonus = preview.expectedDefenderDamage >= enemy.hp ? 48 : 0
    const deathPenalty = preview.expectedAttackerDamage >= unit.hp ? -36 : 0
    // Prioridade tática para eliminar guarnição que protege uma cidade inimiga
    const cityHere = getCityAt(state, enemy.coord)
    const garrisonBonus = cityHere && cityHere.ownerId === enemy.ownerId ? 26 : 0
    const score =
      (20 + preview.expectedDefenderDamage - preview.expectedAttackerDamage * 0.75 + killBonus + deathPenalty + garrisonBonus) *
      weights.aggression
    candidates.push({
      command: { type: 'ATTACK_UNIT', playerId: player.id, attackerId: unit.id, defenderId: enemy.id },
      score,
    })
  }

  for (const city of visibleEnemyCities) {
    const preview = previewCityAttack(state, unit, city, data)
    if (!preview.canAttack) continue
    const captureBonus = preview.expectedDefenderDamage >= city.hp ? 90 : 0
    const deathPenalty = preview.expectedAttackerDamage >= unit.hp ? -28 : 0
    const score =
      (28 + preview.expectedDefenderDamage - preview.expectedAttackerDamage * 0.55 + captureBonus + deathPenalty) *
      weights.aggression
    candidates.push({
      command: { type: 'ATTACK_CITY', playerId: player.id, attackerId: unit.id, cityId: city.id },
      score,
    })
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates[0] ?? null
}

function chooseImprovement(
  biome: string,
  relief: string,
  resource: string | undefined,
  player: PlayerState,
  data: GameData,
): ImprovementType {
  if (resource && data.resources[resource]?.improvementRequired) {
    const req = data.resources[resource]!.improvementRequired!
    if (req !== 'poco_petroleo' && req !== 'forte_isolado') return req
  }
  if (relief === 'colina' && player.completedTechs.includes('mineracao')) return 'mina'
  if (resource === 'ouro' || resource === 'diamante') return 'garimpo'
  if (resource === 'acucar') return 'engenho'
  if (resource === 'borracha') return 'seringal'
  if (resource === 'madeira' || resource === 'pau_brasil') return 'serraria'
  if (biome === 'pampa' || resource === 'gado' || resource === 'cavalos') return 'curral'
  if (biome === 'cerrado' && player.completedTechs.includes('engenho_acucar')) return 'fazenda'
  return 'roca'
}
