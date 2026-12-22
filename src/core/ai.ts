import {
  getAvailablePromotionsForUnit,
  getCityGarrisonMilitaryUnit,
  getUnitAttackRange,
  previewCityAttack,
  previewUnitCombat,
} from './combat'
import { loadGameData } from './data/registry'
import { evaluateProposal, getMilitaryPower, getRelation, getWarWeariness, hasCommonEnemy } from './diplomacy'
import {
  IMPROVEMENT_RULES,
  canBuildImprovementAt,
  computeCityStability,
  computeGuardianMetrics,
  getPlayerAvailableResources,
} from './economy'
import {
  applyCommand,
  canBuildWonderInCity,
  canFoundCityAt,
  findBestDistrictTile,
  getAvailableTechsForPlayer,
  getBuyProductionCost,
  getCityAt,
  getProductionCost,
  getTechCostForPlayer,
  getUnitProductionBlocker,
  getUnitReachableMap,
  isHostileTo,
} from './engine'
import { coordKey, hexDistance, hexNeighbors } from './hex'
import type { AxialCoord } from './hex'
import { nextRandom } from './rng'
import type {
  CityFocus,
  CityState,
  Command,
  DifficultyLevel,
  GameData,
  GameEvent,
  GameState,
  ImprovementType,
  PlayerState,
  RegionId,
  UnitState,
} from './types'

// ============================================================
// Personalidades e dificuldade (Reforma 4X, seção 3.4)
// ============================================================

export type AiPersonalityId = 'caudilho' | 'barao' | 'guardiao' | 'festeiro' | 'desbravador'

export interface AiPersonality {
  readonly id: AiPersonalityId
  readonly name: string
  readonly region: RegionId
  readonly description: string
  /** Pesos próprios: 1,0 é o neutro. */
  readonly aggression: number
  readonly expansion: number
  readonly science: number
  readonly commerce: number
  readonly preservation: number
}

/** Cinco personalidades, uma por região do Brasil. */
export const AI_PERSONALITIES: Record<RegionId, AiPersonality> = {
  sul: {
    id: 'caudilho',
    name: 'Caudilho',
    region: 'sul',
    description: 'Guerra de cavalaria e tropas de mulas: ataca vizinho fraco, vive do caminho das tropas e não se importa com a mata.',
    aggression: 1.1,
    expansion: 1.25,
    science: 1.1,
    commerce: 1.4,
    preservation: 0.7,
  },
  sudeste: {
    id: 'barao',
    name: 'Barão',
    region: 'sudeste',
    description: 'Ouro e hegemonia: rotas comerciais, mercados e acordos.',
    aggression: 0.85,
    expansion: 1.0,
    science: 1.1,
    commerce: 1.45,
    preservation: 0.7,
  },
  norte: {
    id: 'guardiao',
    name: 'Guardião',
    region: 'norte',
    description: 'Floresta e defesa: preserva a mata, faz pactos e se entrincheira.',
    aggression: 0.75,
    expansion: 0.8,
    science: 1.0,
    commerce: 1.05,
    preservation: 1.6,
  },
  nordeste: {
    id: 'festeiro',
    name: 'Festeiro',
    region: 'nordeste',
    description: 'Festas, estabilidade e pontuação: cidades contentes e maravilhas.',
    aggression: 0.9,
    expansion: 0.9,
    science: 1.05,
    commerce: 1.0,
    preservation: 1.0,
  },
  centro_oeste: {
    id: 'desbravador',
    name: 'Desbravador',
    region: 'centro_oeste',
    description: 'Expansão: mais colonos, mais cidades, mais mapa descoberto.',
    aggression: 1.0,
    expansion: 1.45,
    science: 0.95,
    commerce: 1.0,
    preservation: 0.8,
  },
}

/** Personalidade de IA de um jogador (pela região da tribo). Vale também para ler o estilo de um rival. */
export function getAiPersonality(
  state: GameState,
  playerId: string,
  data: GameData = loadGameData(),
): AiPersonality {
  const player = state.players.find(p => p.id === playerId)
  const region = player ? data.tribes[player.tribeId]?.region : undefined
  return AI_PERSONALITIES[region ?? 'nordeste'] ?? AI_PERSONALITIES.nordeste
}

export interface AiDifficultyWeights {
  aggression: number
  expansion: number
  scienceWeight: number
  economyWeight: number
  /** Ruído nas escolhas: quanto maior, mais a IA erra. */
  noise: number
  /** Teto de cidades enquanto a estabilidade for ≥ 2. */
  maxCities: number
  /** Guerras iniciadas ao mesmo tempo. */
  maxWars: number
}

/** A dificuldade agora é comportamento: ruído 10 / 4 / 1, teto de 3 / 5 / 7 cidades e 1 / 1 / 2 guerras. */
export const AI_DIFFICULTY_WEIGHTS: Record<DifficultyLevel, AiDifficultyWeights> = {
  facil: { aggression: 1.0, expansion: 1.0, scienceWeight: 1.0, economyWeight: 1.0, noise: 10, maxCities: 3, maxWars: 1 },
  normal: { aggression: 1.0, expansion: 1.0, scienceWeight: 1.0, economyWeight: 1.0, noise: 4, maxCities: 5, maxWars: 1 },
  dificil: { aggression: 1.0, expansion: 1.0, scienceWeight: 1.0, economyWeight: 1.0, noise: 1, maxCities: 7, maxWars: 2 },
}

/** Números livres da IA (ajustados pela simulação de balanceamento). */
export const AI_TUNING = {
  /** Nota mínima para declarar guerra a um alvo. */
  warThreshold: 30,
  warMinTurn: 10,
  warMinArmy: 3,
  /** Só declara guerra com vantagem de força sobre o que enxerga do alvo. */
  warPowerRatio: 1.4,
  /** Peso da tropa que a névoa esconde na estimativa de força do alvo (em unidades médias das minhas). */
  unseenArmyFactor: 1.0,
  /** Com o exército desejado completo, a nota das unidades militares cai para esta fração: sobra produção para construir. */
  fullArmyMilitaryFactor: 0.45,
  /** Parcela da meta de ouro do Guardião a partir da qual qualquer personalidade passa a poupar. */
  guardianHoardFraction: 0.75,
  /** Estabilidade mínima para continuar fundando cidades. */
  expansionMinStability: 2,
  /** Festa quando a estabilidade cai abaixo disto (o Festeiro festeja antes). */
  festivalStability: 3,
  festivalStabilityFesteiro: 5,
  /** Distância em que um inimigo visível faz a cidade pedir guarnição. */
  garrisonThreatRange: 4,
  /** Parcela máxima do exército presa em guarda permanente (capital sempre; em guerra, todas as cidades). */
  standingGarrisonShare: 0.5,
  /** Quanto do traço agressivo entra no tamanho do exército desejado. */
  armySizeAggressionShare: 0.5,
  /** Ouro que a IA guarda depois de comprar produção civil (o Barão guarda metade). */
  developmentBuyReserve: 80,
  /** Relação mínima para a IA propor comércio e aliança. */
  tradeProposalRelation: 20,
  allianceProposalRelation: 40,
} as const

interface ScoredCmd {
  command: Command
  score: number
}

interface AiCtx {
  readonly data: GameData
  readonly weights: AiDifficultyWeights
  readonly pers: AiPersonality
  readonly rand: () => number
  readonly playerIndex: number
  /** Guardando ouro para a Vitória Guardião (calculado uma vez por turno). */
  readonly hoarding: boolean
}

function isMilitary(u: UnitState, data: GameData): boolean {
  if (u.isHero) return false
  const def = data.units[u.defId]
  return Boolean(def && (def.strength > 0 || def.rangedStrength > 0) && !def.canFoundCity && !def.tradeType && (def.buildCharges ?? 0) === 0)
}

function sees(player: PlayerState, coord: AxialCoord): boolean {
  return (player.fog[coordKey(coord)] ?? 0) === 2
}

function knows(player: PlayerState, coord: AxialCoord): boolean {
  return (player.fog[coordKey(coord)] ?? 0) >= 1
}

/** Só existe para a IA quem ela enxerga: unidade visível agora ou cidade já explorada. */
function knowsPlayer(state: GameState, player: PlayerState, otherId: string): boolean {
  return (
    Object.values(state.units).some(u => u.ownerId === otherId && sees(player, u.coord)) ||
    Object.values(state.cities).some(c => c.ownerId === otherId && knows(player, c.coord))
  )
}

/** Força do rival estimada com o que está à vista mais uma suposição para o que a névoa esconde. */
function estimateKnownPower(state: GameState, player: PlayerState, otherId: string, data: GameData): number {
  let power = 10
  let seen = 0
  for (const u of Object.values(state.units)) {
    if (u.ownerId !== otherId || !sees(player, u.coord)) continue
    if (u.isHero) {
      power += 20
      continue
    }
    const def = data.units[u.defId]
    if (!def) continue
    const str = Math.max(def.strength, def.rangedStrength)
    if (str <= 0) continue
    seen += 1
    power += str * (0.5 + 0.5 * (u.hp / Math.max(1, u.maxHp)))
  }
  let knownCities = 0
  for (const c of Object.values(state.cities)) {
    if (c.ownerId === otherId && knows(player, c.coord)) {
      power += 18
      knownCities += 1
    }
  }
  // O que a névoa esconde não é zero: todo rival tem ao menos a capital, e supõe-se o exército que a própria IA
  // manteria (2 por cidade + 2), medido pela força média das próprias unidades. Sem isso todo mundo se achava mais
  // forte que o vizinho de quem só tinha visto um batedor e declarava guerra no turno 10.
  if (knownCities === 0) power += 18
  const hidden = Math.max(0, Math.max(1, knownCities) * 2 + 2 - seen)
  if (hidden > 0) {
    let own = 0
    let ownCount = 0
    for (const u of Object.values(state.units)) {
      if (u.ownerId !== player.id || u.isHero) continue
      const def = data.units[u.defId]
      const str = def ? Math.max(def.strength, def.rangedStrength) : 0
      if (str <= 0) continue
      own += str
      ownCount += 1
    }
    power += hidden * (ownCount > 0 ? own / ownCount : 12) * AI_TUNING.unseenArmyFactor
  }
  return power
}

function nearestKnownDistance(state: GameState, player: PlayerState, otherId: string): number {
  const mine = Object.values(state.cities).filter(c => c.ownerId === player.id)
  let best = 99
  for (const c of Object.values(state.cities)) {
    if (c.ownerId !== otherId || !knows(player, c.coord)) continue
    for (const m of mine) best = Math.min(best, hexDistance(m.coord, c.coord))
  }
  if (best === 99) {
    for (const u of Object.values(state.units)) {
      if (u.ownerId !== otherId || !sees(player, u.coord)) continue
      for (const m of mine) best = Math.min(best, hexDistance(m.coord, u.coord))
    }
  }
  return best
}

/** A IA guarda ouro quando está perto da Vitória Guardião (líder em floresta em pé). */
function isHoardingForGuardian(state: GameState, player: PlayerState, pers: AiPersonality): boolean {
  if (!state.victoryTypes.includes('guardiao')) return false
  const m = computeGuardianMetrics(state, player.id)
  if (!m.isLeader || m.preservedNativeTiles < 5 || m.preservedRatio < 0.6) return false
  if (pers.preservation >= 1.2) return true
  return m.gold >= m.goldGoal * AI_TUNING.guardianHoardFraction
}

/**
 * Executa o turno completo de um jogador IA usando exclusivamente `applyCommand`,
 * com as mesmas regras do jogador e respeitando a névoa de guerra.
 * Comando rejeitado nunca trava o turno: a IA segue para a próxima decisão.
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

  let seed = (state.rngState ^ (state.turn * 2654435761)) >>> 0
  const rand = (): number => {
    const r = nextRandom(seed)
    seed = r.nextState
    return r.value
  }
  const ctx: AiCtx = {
    data,
    weights: AI_DIFFICULTY_WEIGHTS[playerStart.difficulty] ?? AI_DIFFICULTY_WEIGHTS.normal,
    pers: getAiPersonality(state, playerId, data),
    rand,
    playerIndex: state.players.findIndex(p => p.id === playerId),
    hoarding: isHoardingForGuardian(state, playerStart, getAiPersonality(state, playerId, data)),
  }
  const stillMyTurn = () => state.phase === 'playing' && state.players[state.activePlayerIndex]?.id === playerId

  // 1. Tecnologia conforme a personalidade
  if (!playerStart.currentTechId) {
    const techCmd = pickBestTech(state, playerStart, ctx)
    if (techCmd) runCmd(techCmd)
  }

  // 2. Diplomacia: paz ao perder, guerra com alvo, comércio e aliança com quem se dá bem
  const pDiplo = getPlayer()
  if (pDiplo && stillMyTurn()) {
    for (const cmd of planDiplomacy(state, pDiplo, ctx)) {
      if (!stillMyTurn()) break
      runCmd(cmd)
    }
  }

  // 3. Cozinha regional: prepara receita quando tem os dois ingredientes
  const pCook = getPlayer()
  if (pCook && stillMyTurn()) {
    const cook = pickRecipe(state, pCook, ctx)
    if (cook) runCmd(cook)
  }

  // 4. Cidades: foco, festa, produção e compra de emergência
  const pForProd = getPlayer()
  if (pForProd && stillMyTurn()) {
    const myCities = Object.values(state.cities).filter(c => c.ownerId === playerId && !c.isVassal)
    const hoarding = ctx.hoarding
    for (const cityRef of myCities) {
      if (!stillMyTurn()) break
      const pNow = getPlayer()
      const city = state.cities[cityRef.id]
      if (!pNow || !city || city.ownerId !== playerId) continue
      const threatened = isCityThreatened(state, pNow, city)
      const atWar = Object.values(pNow.diplomacy).some(d => d.status === 'guerra')

      const focus = chooseCityFocus(state, pNow, city, ctx, atWar, threatened, hoarding)
      if ((city.focus ?? 'equilibrado') !== focus) {
        runCmd({ type: 'SET_CITY_FOCUS', playerId, cityId: city.id, focus })
      }

      const festLimit = ctx.pers.id === 'festeiro' ? AI_TUNING.festivalStabilityFesteiro : AI_TUNING.festivalStability
      if (
        computeCityStability(city, state, pNow, data) < festLimit &&
        city.festivalTurnsRemaining <= 0 &&
        city.festivalUsedInEra < pNow.era &&
        !(threatened && city.currentProduction?.kind === 'unit')
      ) {
        runCmd({ type: 'START_FESTIVAL', playerId, cityId: city.id })
      }

      const cityNow = state.cities[city.id]
      if (cityNow && !cityNow.currentProduction) {
        const cityCount = Object.values(state.cities).filter(c => c.ownerId === playerId && !c.isVassal).length
        const militaryCount = Object.values(state.units).filter(u => u.ownerId === playerId && isMilitary(u, data)).length
        const prodCmd = pickCityProduction(state, getPlayer() ?? pNow, cityNow, cityCount, militaryCount, ctx, atWar, threatened)
        if (prodCmd) runCmd(prodCmd)
      }

      // Compra de emergência: cidade ameaçada ou exército abaixo do mínimo
      const latestPlayer = getPlayer()
      const latestCity = state.cities[city.id]
      if (latestPlayer && latestCity?.currentProduction) {
        const militaryCount = Object.values(state.units).filter(u => u.ownerId === playerId && isMilitary(u, data)).length
        const armyLow = militaryCount < myCities.length * 2 + 1
        const wantsBuy = threatened ? latestCity.currentProduction.kind === 'unit' : armyLow && !hoarding
        if (wantsBuy && latestPlayer.gold >= 95) {
          runCmd({ type: 'BUY_PRODUCTION', playerId, cityId: city.id })
        }
      }

      // Compra de desenvolvimento: ouro parado vira construção, distrito, colono ou trabalhador.
      // Quem está poupando para a Vitória Guardião não compra, e ninguém gasta a reserva de emergência.
      const richPlayer = getPlayer()
      const item = state.cities[city.id]?.currentProduction
      if (richPlayer && item && !hoarding && !threatened) {
        const itemDef = item.kind === 'unit' ? data.units[item.id] : undefined
        const civil = item.kind !== 'unit' || !itemDef || (itemDef.strength <= 0 && itemDef.rangedStrength <= 0)
        const remaining = Math.max(1, item.totalCost - item.progress)
        const reserve = ctx.pers.commerce >= 1.4 ? AI_TUNING.developmentBuyReserve / 2 : AI_TUNING.developmentBuyReserve
        if (civil && richPlayer.gold >= getBuyProductionCost(richPlayer, remaining, data) + reserve) {
          runCmd({ type: 'BUY_PRODUCTION', playerId, cityId: city.id })
        }
      }
    }
  }

  // 5. Bombardeio das cidades fortificadas contra hostis visíveis no alcance
  const pBombard = getPlayer()
  if (pBombard && stillMyTurn()) {
    const myCities = Object.values(state.cities).filter(
      c => c.ownerId === playerId && c.fortificationLevel >= 1 && !c.hasBombardedThisTurn,
    )
    for (const city of myCities) {
      const range = city.fortificationLevel >= 2 ? 2 : 1
      const target = Object.values(state.units)
        .filter(
          u =>
            u.ownerId !== playerId &&
            isHostileTo(pBombard, u.ownerId) &&
            sees(pBombard, u.coord) &&
            hexDistance(city.coord, u.coord) <= range,
        )
        .sort((a, b) => a.hp - b.hp || a.id.localeCompare(b.id))[0]
      if (target) {
        runCmd({ type: 'CITY_BOMBARD', playerId, cityId: city.id, targetUnitId: target.id })
      }
    }
  }

  // 6. Unidades: guarnição primeiro, depois cada uma age (reavaliando a névoa a cada passo)
  const pUnits = getPlayer()
  const garrisonOrders = pUnits && stillMyTurn() ? planGarrisons(state, pUnits, data) : new Map<string, string>()
  const unitIds = Object.values(state.units)
    .filter(u => u.ownerId === playerId)
    .map(u => u.id)

  for (const unitId of unitIds) {
    if (!stillMyTurn()) break
    const unit = state.units[unitId]
    const player = getPlayer()
    if (!unit || !player || !player.alive || unit.ownerId !== playerId) continue
    executeSingleUnitAi(state, player, unit, ctx, runCmd, garrisonOrders.get(unit.id), () => state)
  }

  // 7. Encerrar turno obrigatoriamente pelo mesmo comando do jogador
  if (stillMyTurn()) {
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

const PERSONALITY_TECHS: Record<AiPersonalityId, readonly string[]> = {
  caudilho: ['extrativismo', 'tropeirismo', 'metalurgia'],
  barao: ['engenho_acucar', 'tropeirismo', 'mineracao'],
  guardiao: ['sanitarismo', 'guerra_selva', 'palicada_tech'],
  festeiro: ['ceramica', 'cartografia'],
  desbravador: ['trilhas', 'cartografia', 'navegacao'],
}

/** Quanto a personalidade valoriza uma tecnologia: o ramo pesa pelo traço e cada estilo tem as suas preferidas. */
export function getAiTechPriority(pers: AiPersonality, techId: string, branch: string): number {
  let bonus = 0
  if (branch === 'militar') bonus += 12 * pers.aggression
  if (branch === 'economia') bonus += 12 * pers.commerce
  if (branch === 'infraestrutura') bonus += 12 * pers.expansion
  if (PERSONALITY_TECHS[pers.id].includes(techId)) bonus += 8
  return bonus
}

function pickBestTech(state: GameState, player: PlayerState, ctx: AiCtx): Command | null {
  const { data, weights, pers, rand } = ctx
  const avail = getAvailableTechsForPlayer(state, player, data)
  const scored: ScoredCmd[] = []
  for (const techId of avail) {
    const tech = data.technologies[techId]
    if (!tech) continue
    const cost = getTechCostForPlayer(state, player, techId, data)
    let score = (7 - tech.era) * 18 * weights.scienceWeight * pers.science - cost * 0.25
    score += getAiTechPriority(pers, techId, tech.branch)
    if (player.techImpulses.includes(techId)) score += 16
    // Sem Roça de Mandioca o Trabalhador quase não tem o que fazer
    if (techId === 'roca_mandioca') score += 10
    score += rand() * weights.noise
    scored.push({ command: { type: 'SELECT_TECH', playerId: player.id, techId }, score })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored[0]?.command ?? null
}

function planDiplomacy(state: GameState, player: PlayerState, ctx: AiCtx): Command[] {
  const { data, weights, pers, rand } = ctx
  const cmds: Command[] = []
  const others = state.players.filter(p => p.alive && p.id !== player.id)
  const wars = others.filter(o => player.diplomacy[o.id]?.status === 'guerra')
  const myPower = getMilitaryPower(state, player.id, data)
  const myArmy = Object.values(state.units).filter(u => u.ownerId === player.id && isMilitary(u, data)).length
  const coalition = state.coalition ?? null
  const iAmMember = Boolean(coalition?.memberIds.includes(player.id))
  const phase = state.turn + ctx.playerIndex

  // Paz quando está perdendo, cansada, com guerras demais ou distraída do líder da coalizão
  let warsAfterPeace = wars.length
  for (const other of wars) {
    const theirPower = estimateKnownPower(state, player, other.id, data)
    const weariness = getWarWeariness(state, player.id, other.id)
    const losing = myPower < theirPower * 0.8
    // Quem está ganhando não larga o osso só por cansaço
    const winning = myPower >= theirPower * 1.5
    const tooMany = wars.length > weights.maxWars
    const distracted = iAmMember && coalition?.leaderId !== other.id
    const cadence = other.isHuman ? phase % 4 === 0 : phase % 2 === 0
    // Com outra IA, sonda antes: proposta que seria recusada nem é enviada
    const wouldAccept = other.isHuman || evaluateProposal(state, player.id, other.id, 'paz', data).accepted
    if ((losing || (weariness >= 4 && !winning) || tooMany || distracted) && cadence && wouldAccept) {
      cmds.push({ type: 'DIPLOMACY_ACTION', playerId: player.id, targetPlayerId: other.id, action: 'paz' })
      warsAfterPeace -= 1
    }
  }

  // Guerra com alvo: proximidade, fraqueza, relação e rivalidade; no máximo N guerras por vez
  if (warsAfterPeace < weights.maxWars && wars.length < weights.maxWars && myArmy >= AI_TUNING.warMinArmy && state.turn >= AI_TUNING.warMinTurn) {
    let best: { id: string; score: number } | null = null
    for (const other of others) {
      const rel = player.diplomacy[other.id]
      const status = rel?.status ?? 'paz'
      if (status === 'guerra' || status === 'alianca') continue
      if (status === 'paz' && (rel?.peaceCooldown ?? 0) > 0) continue
      if (!knowsPlayer(state, player, other.id)) continue
      const dist = nearestKnownDistance(state, player, other.id)
      const proximity = Math.max(-20, Math.min(30, (14 - dist) * 3))
      const theirPower = estimateKnownPower(state, player, other.id, data)
      if (myPower < theirPower * AI_TUNING.warPowerRatio) continue
      const weakness = Math.max(-30, Math.min(30, (myPower / Math.max(10, theirPower) - 1) * 25))
      const relation = getRelation(state, player.id, other.id, data)
      const tribe = data.tribes[player.tribeId]
      const rivalry = tribe?.rivalTribeIds.includes(other.tribeId) ? 6 : 0
      const coalitionBonus = iAmMember && coalition?.leaderId === other.id ? 35 : 0
      const pactPenalty = status === 'acordo_comercial' || status === 'fronteiras_abertas' ? 20 : 0
      const score =
        (proximity + weakness - relation * 0.4 + rivalry + coalitionBonus - pactPenalty) * pers.aggression * weights.aggression +
        (rand() - 0.5) * weights.noise
      if (!best || score > best.score) best = { id: other.id, score }
    }
    if (best && best.score >= AI_TUNING.warThreshold) {
      cmds.push({ type: 'DIPLOMACY_ACTION', playerId: player.id, targetPlayerId: best.id, action: 'guerra' })
      return cmds
    }
  }

  // Comércio com quem tem relação ≥ 20 e aliança com quem tem relação ≥ 40 e inimigo em comum
  if (phase % 3 === 0) {
    for (const other of others) {
      const status = player.diplomacy[other.id]?.status ?? 'paz'
      if (status === 'guerra' || status === 'alianca') continue
      if (!knowsPlayer(state, player, other.id)) continue
      if (other.isHuman && phase % 6 !== 0) continue
      const relation = getRelation(state, player.id, other.id, data)
      if (relation >= AI_TUNING.allianceProposalRelation && hasCommonEnemy(state, player.id, other.id)) {
        cmds.push({ type: 'DIPLOMACY_ACTION', playerId: player.id, targetPlayerId: other.id, action: 'alianca' })
      } else if (status === 'paz' && relation >= AI_TUNING.tradeProposalRelation / Math.max(0.8, pers.commerce)) {
        cmds.push({ type: 'DIPLOMACY_ACTION', playerId: player.id, targetPlayerId: other.id, action: 'comercio' })
      }
    }
  }
  return cmds
}

function pickRecipe(state: GameState, player: PlayerState, ctx: AiCtx): Command | null {
  const { data, pers } = ctx
  if (player.activeDishes.length >= 2) return null
  const avail = new Set(getPlayerAvailableResources(state, player.id))
  const atWar = Object.values(player.diplomacy).some(d => d.status === 'guerra')
  let best: { ingredients: readonly [string, string]; score: number; id: string } | null = null
  for (const rec of data.recipeList) {
    if (!avail.has(rec.ingredients[0]) || !avail.has(rec.ingredients[1])) continue
    if (player.activeDishes.some(d => d.recipeId === rec.id)) continue
    let score = 10
    if (rec.effectType === 'stability') score += pers.id === 'festeiro' ? 14 : 8
    if (rec.effectType === 'trade_gold' || rec.effectType === 'port_gold') score += 8 * pers.commerce
    if (rec.effectType === 'science') score += 8 * pers.science
    if (rec.effectType === 'production' || rec.effectType === 'city_growth') score += 8
    if (rec.effectType === 'cavalry_strength' || rec.effectType === 'defense' || rec.effectType === 'movement') {
      score += atWar ? 10 * pers.aggression : 2
    }
    if (!player.discoveredRecipes.includes(rec.id)) score += 3
    if (!best || score > best.score || (score === best.score && rec.id < best.id)) {
      best = { ingredients: rec.ingredients, score, id: rec.id }
    }
  }
  return best ? { type: 'COOK_RECIPE', playerId: player.id, ingredients: best.ingredients } : null
}

function isCityThreatened(state: GameState, player: PlayerState, city: CityState): boolean {
  return Object.values(state.units).some(
    u =>
      u.ownerId !== player.id &&
      isHostileTo(player, u.ownerId) &&
      sees(player, u.coord) &&
      hexDistance(u.coord, city.coord) <= AI_TUNING.garrisonThreatRange,
  )
}

function chooseCityFocus(
  state: GameState,
  player: PlayerState,
  city: CityState,
  ctx: AiCtx,
  atWar: boolean,
  threatened: boolean,
  hoarding: boolean,
): CityFocus {
  const { pers, weights } = ctx
  if ((city.starvingTurns ?? 0) > 0) return 'comida'
  if (threatened) return 'producao'
  if (city.population < 3) return 'comida'
  if (hoarding) return 'ouro'
  const cityCount = Object.values(state.cities).filter(c => c.ownerId === player.id && !c.isVassal).length
  switch (pers.id) {
    case 'caudilho':
      // Em paz o Caudilho vive do caminho das tropas: cidade crescida vira praça de comércio
      return atWar ? 'producao' : city.population >= 4 ? 'ouro' : 'equilibrado'
    case 'barao':
      return city.population >= 4 ? 'ouro' : 'equilibrado'
    case 'guardiao':
      return 'equilibrado'
    case 'desbravador':
      return cityCount < weights.maxCities && city.isCapital ? 'producao' : 'equilibrado'
    default:
      return 'equilibrado'
  }
}

function pickCityProduction(
  state: GameState,
  player: PlayerState,
  city: CityState,
  cityCount: number,
  militaryCount: number,
  ctx: AiCtx,
  atWar: boolean,
  threatened: boolean,
): Command | null {
  const { data, weights, pers, rand } = ctx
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
  const minStability = Math.min(
    ...Object.values(state.cities)
      .filter(c => c.ownerId === player.id && !c.isVassal)
      .map(c => c.stability),
  )
  // O traço agressivo pesa pela metade no tamanho do exército: tropa demais deixava a cidade sem construções
  const armyTaste = 1 + (pers.aggression - 1) * AI_TUNING.armySizeAggressionShare
  const desiredArmy = Math.round(cityCount * 2 * armyTaste + 2 + (atWar ? 2 : 0) + (threatened ? 1 : 0))
  const deficit = Math.max(0, desiredArmy - militaryCount)

  for (const u of data.unitList) {
    if (u.naval && !canBuildNaval) continue
    const cost = getProductionCost(player, 'unit', u.id, data)
    if (cost === null) continue
    // Recurso estratégico: sem ele a unidade nem entra na fila
    if (getUnitProductionBlocker(state, player, u.id, data)) continue

    let score = 18
    if (u.canFoundCity) {
      const hasSettler = Object.values(state.units).some(
        x => x.ownerId === player.id && data.units[x.defId]?.canFoundCity,
      )
      const settlerQueued = Object.values(state.cities).some(
        c => c.ownerId === player.id && c.currentProduction?.kind === 'unit' && data.units[c.currentProduction.id]?.canFoundCity,
      )
      const canExpand =
        !hasSettler &&
        !settlerQueued &&
        !threatened &&
        cityCount < weights.maxCities &&
        minStability >= AI_TUNING.expansionMinStability &&
        militaryCount >= 1 &&
        state.turn < state.maxTurns - 12
      score = canExpand ? 58 * weights.expansion * pers.expansion : 2
    } else if ((u.buildCharges ?? 0) > 0) {
      const hasWorker = Object.values(state.units).some(
        x => x.ownerId === player.id && x.buildCharges > 0,
      )
      const canFarm = player.completedTechs.includes('roca_mandioca')
      score = !hasWorker && !threatened ? (canFarm ? 46 : 32) * weights.economyWeight : 4
    } else if (u.tradeType) {
      const hasTrader = Object.values(state.units).some(
        x => x.ownerId === player.id && Boolean(data.units[x.defId]?.tradeType),
      )
      const otherCityExists = Object.values(state.cities).some(c => c.id !== city.id && knows(player, c.coord))
      // Barão e Caudilho (tropeiros) mantêm uma rota a mais que as cidades que têm
      const routeCap = pers.commerce >= 1.2 ? cityCount + 1 : Math.max(1, cityCount)
      score = !hasTrader && otherCityExists && activeTradeCount < routeCap ? 44 * weights.economyWeight * pers.commerce : 3
    } else if (u.strength > 0 || u.rangedStrength > 0) {
      const power = Math.max(u.strength, u.rangedStrength)
      const wanted = deficit > 0 || threatened
      score =
        (20 + power * 1.4 + deficit * 9 - cost * 0.25) *
        weights.aggression *
        (wanted ? Math.max(1, pers.aggression) : AI_TUNING.fullArmyMilitaryFactor)
      // Gosto por classe só desempata quando a IA de fato precisa de tropa
      if (wanted) {
        if (u.uniqueToTribe === player.tribeId) score += 10
        if (pers.id === 'caudilho' && u.unitClass === 'cavalaria') score += 12
        if (pers.id === 'guardiao' && u.unitClass === 'distancia') score += 8
      }
      if (threatened && !u.naval) score += 25
      if (u.unitClass === 'cerco' && !atWar) score -= 14
      if (u.naval && canBuildNaval) {
        const ownShips = Object.values(state.units).filter(
          x => x.ownerId === player.id && data.units[x.defId]?.naval && !data.units[x.defId]?.tradeType,
        ).length
        if (ownShips < Math.max(1, Math.floor(cityCount))) score += 14
        else score -= 10
        if (u.navalRole === 'capital' || u.navalRole === 'porta_avioes') score += 6
      }
    } else {
      score = 6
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
    const stabilityWeight = pers.id === 'festeiro' ? 5 : city.stability < 3 ? 5 : 3
    const defenseWeight = pers.id === 'guardiao' ? 3.5 : atWar ? 3 : 2
    const yieldVal =
      b.yields.food * 6 +
      b.yields.production * 7 +
      b.yields.gold * 4 * pers.commerce +
      b.yields.science * 6 * pers.science +
      (b.defenseBonus ?? 0) * defenseWeight +
      (b.fortificationLevel ?? 0) * (pers.id === 'guardiao' || threatened ? 6 : 2) +
      (b.stabilityBonus ?? 0) * stabilityWeight -
      b.upkeep * 3
    let score = (16 + yieldVal - cost * 0.2) * weights.economyWeight
    if (militaryCount < 2) score -= 18 // Prioriza defesa mínima primeiro
    if (threatened && !b.fortificationLevel) score -= 14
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
    const score = (36 - cost * 0.12) * weights.economyWeight - (threatened ? 14 : 0) + rand() * weights.noise
    candidates.push({
      command: { type: 'SET_PRODUCTION', playerId: player.id, cityId: city.id, kind: 'district', itemId: d.id, targetCoord: bestTile },
      score,
    })
  }

  // Maravilhas Nacionais elegíveis
  if (city.isCapital && militaryCount >= 2 && !threatened) {
    for (const w of data.wonderList) {
      const cost = getProductionCost(player, 'wonder', w.id, data)
      if (cost === null) continue
      if (!canBuildWonderInCity(state, city, w.id, data).ok) continue
      const wonderTaste = pers.id === 'festeiro' ? 1.25 : pers.id === 'barao' ? 1.1 : 1
      const score = (42 + w.victoryPoints * 0.5 - cost * 0.15) * weights.economyWeight * wonderTaste + rand() * weights.noise
      candidates.push({
        command: { type: 'SET_PRODUCTION', playerId: player.id, cityId: city.id, kind: 'wonder', itemId: w.id },
        score,
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates[0]?.command ?? null
}

/** 1 guarnição por cidade ameaçada (inimigo visível a até 4 hexágonos), mais a guarda permanente. Devolve unidade -> cidade. */
function planGarrisons(state: GameState, player: PlayerState, data: GameData): Map<string, string> {
  const orders = new Map<string, string>()
  const mine = Object.values(state.cities)
    .filter(c => c.ownerId === player.id)
    .sort((a, b) => a.id.localeCompare(b.id))
  const threatened = mine.filter(c => isCityThreatened(state, player, c))
  // Guarda permanente: a capital sempre e, em guerra, todas as cidades, sem prender mais que metade do exército.
  // Sem isso a IA que saía para atacar perdia a capital dois turnos depois de alguém lhe declarar guerra.
  const army = Object.values(state.units).filter(
    u => u.ownerId === player.id && isMilitary(u, data) && !u.isHero && !data.units[u.defId]?.naval,
  ).length
  const atWar = Object.values(player.diplomacy).some(d => d.status === 'guerra')
  const standing = mine
    .filter(c => !threatened.includes(c) && (c.isCapital || atWar))
    .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, Math.floor(army * AI_TUNING.standingGarrisonShare) - threatened.length))
  for (const city of [...threatened, ...standing]) {
    const garrison = getCityGarrisonMilitaryUnit(state, city, data)
    if (garrison && !garrison.isHero) {
      orders.set(garrison.id, city.id)
      continue
    }
    const candidate = Object.values(state.units)
      .filter(u => u.ownerId === player.id && isMilitary(u, data) && !data.units[u.defId]?.naval && !orders.has(u.id))
      .map(u => ({ u, dist: hexDistance(u.coord, city.coord) }))
      .filter(x => x.dist <= 8)
      .sort((a, b) => a.dist - b.dist || a.u.id.localeCompare(b.u.id))[0]
    if (candidate) orders.set(candidate.u.id, city.id)
  }
  return orders
}

function moveToward(
  state: GameState,
  player: PlayerState,
  unit: UnitState,
  target: AxialCoord,
  data: GameData,
  runCmd: (cmd: Command) => boolean,
): boolean {
  const current = hexDistance(unit.coord, target)
  const reach = getUnitReachableMap(state, unit, data)
  let best: { coord: AxialCoord; dist: number; cost: number } | null = null
  for (const step of reach.values()) {
    const dist = hexDistance(step.coord, target)
    if (dist >= current) continue
    if (!best || dist < best.dist || (dist === best.dist && step.cost < best.cost)) {
      best = { coord: step.coord, dist, cost: step.cost }
    }
  }
  if (!best) return false
  return runCmd({ type: 'MOVE_UNIT', playerId: player.id, unitId: unit.id, to: best.coord })
}

function executeSingleUnitAi(
  state: GameState,
  player: PlayerState,
  unit: UnitState,
  ctx: AiCtx,
  runCmd: (cmd: Command) => boolean,
  garrisonCityId: string | undefined,
  latest: () => GameState,
): void {
  const { data, weights, pers, rand } = ctx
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

  // 2. Trabalhador: desmatar (quem não liga para a mata), melhorar ou ir até hexágono próprio melhorável
  if (unit.buildCharges > 0) {
    const here = state.tiles[coordKey(unit.coord)]
    if (here && here.ownerId === player.id && !here.cityId?.startsWith('__') && !here.district) {
      const wantsDeforest =
        here.nativeForest &&
        !here.deforested &&
        pers.preservation < 0.9 &&
        !ctx.hoarding &&
        Object.values(state.cities).some(c => c.ownerId === player.id && c.currentProduction) &&
        rand() < 1 - pers.preservation
      if (wantsDeforest && runCmd({ type: 'DEFOREST', playerId: player.id, unitId: unit.id })) {
        return
      }
      if (!here.improvement) {
        const imp = chooseImprovement(state, player, unit, unit.coord, data)
        if (imp && runCmd({ type: 'BUILD_IMPROVEMENT', playerId: player.id, unitId: unit.id, improvement: imp })) {
          return
        }
      }
    }
    const reach = getUnitReachableMap(state, unit, data)
    let best: { coord: AxialCoord; score: number } | null = null
    for (const [k, step] of reach.entries()) {
      const tile = state.tiles[k]
      if (!tile || tile.ownerId !== player.id || tile.improvement || tile.district || tile.biome === 'agua' || tile.relief === 'serra') {
        continue
      }
      if (!chooseImprovement(state, player, unit, step.coord, data)) continue
      const worked = tile.cityId ? state.cities[tile.cityId]?.workedTiles.includes(k) : false
      const score = 20 + (tile.resource ? 15 : 0) + (worked ? 6 : 0) + rand() * 3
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
        if (!knows(player, c.coord)) return false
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

  const hoarding = ctx.hoarding

  // 2c. Habilidade ativa de Herói nível 3+ quando disponível
  if (unit.isHero && unit.level >= 3 && (unit.abilityCooldownRemaining ?? 0) === 0) {
    runCmd({ type: 'USE_HERO_ABILITY', playerId: player.id, heroUnitId: unit.id })
  }

  // 2c2. Promoções (ofensivas para quem é agressivo, defensivas para quem defende) e modernização
  if (!unit.isHero) {
    const availPromos = getAvailablePromotionsForUnit(unit, data)
    if (availPromos.length > 0) {
      const wanted = pers.aggression >= 1 ? 'ofensiva' : 'defensiva'
      const promo = availPromos.find(p => p.branch === wanted) ?? availPromos[0]!
      runCmd({ type: 'PROMOTE_UNIT', playerId: player.id, unitId: unit.id, promotionId: promo.id })
    }
    if (def?.upgradesTo && player.gold >= 90 && !hoarding) {
      const nextDef = data.units[def.upgradesTo]
      if (
        nextDef &&
        (!nextDef.requiredTech || player.completedTechs.includes(nextDef.requiredTech)) &&
        !getUnitProductionBlocker(state, player, nextDef.id, data)
      ) {
        runCmd({ type: 'UPGRADE_UNIT', playerId: player.id, unitId: unit.id })
      }
    }
  }

  // 2d. Interação diplomática com Povos Livres visíveis próximos
  for (const fp of Object.values(state.freePeoples)) {
    if (fp.defeated || fp.allyId === player.id) continue
    if (!knows(player, fp.coord)) continue
    if (hexDistance(unit.coord, fp.coord) <= 2) {
      if (player.gold >= 35 && !hoarding) {
        runCmd({ type: 'INTERACT_FREE_PEOPLE', playerId: player.id, freePeopleId: fp.id, action: 'aliar', unitId: unit.id })
      } else if (player.gold >= 15 && (fp.relations[player.id] ?? 0) < 35 && !hoarding) {
        runCmd({ type: 'INTERACT_FREE_PEOPLE', playerId: player.id, freePeopleId: fp.id, action: 'comerciar', unitId: unit.id })
      }
      break
    }
  }

  // 2e. Quem preserva a mata busca pacto com os Encantados que encontra
  if (pers.preservation >= 1) {
    for (const enc of Object.values(state.enchanted)) {
      if (!enc.active || enc.pactOwnerId === player.id) continue
      if (data.enchanted[enc.defId]?.isBoss || data.enchanted[enc.defId]?.isGlobalEvent) continue
      if (!knows(player, enc.coord) || hexDistance(unit.coord, enc.coord) > 2) continue
      if (enc.pactOwnerId && pers.preservation < 1.2) continue
      runCmd({ type: 'INTERACT_ENCHANTED', playerId: player.id, enchantedId: enc.id, action: 'pacto', unitId: unit.id })
      break
    }
  }

  // Unidades militares e heróis: enxergam APENAS o que está dentro da névoa do jogador
  // e só atacam quem está em guerra com a tribo (ou unidades neutras hostis)
  const visibleEnemyUnits = Object.values(state.units).filter(
    u => u.ownerId !== player.id && isHostileTo(player, u.ownerId) && sees(player, u.coord),
  )
  const visibleEnemyCities = Object.values(state.cities).filter(
    c => c.ownerId !== player.id && isHostileTo(player, c.ownerId) && knows(player, c.coord),
  )
  const range = getUnitAttackRange(unit, data)
  const isRangedUnit = !unit.isHero && range > 1
  const ownCityHere = getCityAt(state, unit.coord)
  const inOwnCity = Boolean(ownCityHere && ownCityHere.ownerId === player.id)
  const atWar = Object.values(player.diplomacy).some(d => d.status === 'guerra')

  // Guarnição: a unidade designada vai até a cidade ameaçada e fica; à distância prefere ficar dentro
  const holdsCity =
    Boolean(garrisonCityId) ||
    (isRangedUnit && inOwnCity && (atWar || (ownCityHere ? isCityThreatened(state, player, ownCityHere) : false)))
  if (holdsCity) {
    const targetCity = garrisonCityId ? state.cities[garrisonCityId] : ownCityHere
    if (targetCity && targetCity.ownerId === player.id) {
      if (hexDistance(unit.coord, targetCity.coord) > 0) {
        moveToward(state, player, unit, targetCity.coord, data, runCmd)
        const moved = latest().units[unit.id]
        if (moved && hexDistance(moved.coord, targetCity.coord) > 0) {
          const strike = pickBestAttack(latest(), player, moved, visibleEnemyUnits, [], data, ctx)
          if (strike && strike.score > 14) runCmd(strike.command)
        }
        return
      }
      // Dentro da cidade: só ataca de longe (corpo a corpo avançaria e deixaria a cidade vazia)
      if (isRangedUnit) {
        const shot = pickBestAttack(state, player, unit, visibleEnemyUnits, visibleEnemyCities, data, ctx)
        if (shot && shot.score > 8) {
          runCmd(shot.command)
          return
        }
      }
      if (!unit.fortified) runCmd({ type: 'FORTIFY_UNIT', playerId: player.id, unitId: unit.id })
      return
    }
  }

  // Se estiver muito ferida e sem alvo letal imediato, fortifica para curar
  if (unit.hp < unit.maxHp * 0.35) {
    const killShot = pickBestAttack(state, player, unit, visibleEnemyUnits, visibleEnemyCities, data, ctx)
    if (!killShot || killShot.score < 55) {
      if (!unit.fortified) runCmd({ type: 'FORTIFY_UNIT', playerId: player.id, unitId: unit.id })
      return
    }
  }

  // Ataque oportuno antes de mover
  const directAttack = pickBestAttack(state, player, unit, visibleEnemyUnits, visibleEnemyCities, data, ctx)
  if (directAttack && directAttack.score > 14) {
    runCmd(directAttack.command)
    return
  }

  // Movimento tático (aproximar inimigo/cidade visível ou explorar névoa desconhecida)
  const reach = getUnitReachableMap(state, unit, data)
  const visibleGifts = Object.values(state.mapGifts ?? {}).filter(g => knows(player, g.coord))
  const visibleGiftKeys = new Set(visibleGifts.map(g => coordKey(g.coord)))
  const visibleCamps = Object.values(state.raiderCamps).filter(c => knows(player, c.coord))
  const aggression = weights.aggression * pers.aggression
  const expansion = weights.expansion * pers.expansion
  let bestMove: { coord: AxialCoord; score: number } | null = null

  for (const [k, step] of reach.entries()) {
    const tile = state.tiles[k]
    if (!tile) continue
    let score = 0

    // Coletar presente de exploração visível ao alcance ou aproximar-se dele
    if (visibleGiftKeys.has(k)) {
      score += 28 * expansion
    } else if (visibleGifts.length > 0) {
      for (const g of visibleGifts) {
        const before = hexDistance(unit.coord, g.coord)
        if (before > 4) continue
        const after = hexDistance(step.coord, g.coord)
        if (after < before) score += (before - after) * 9 * expansion
      }
    }

    // Acampamento de saqueadores conhecido: destruir vale ouro e para de gerar bandos
    {
      for (const camp of visibleCamps) {
        const before = hexDistance(unit.coord, camp.coord)
        if (before > 6) continue
        const after = hexDistance(step.coord, camp.coord)
        if (after === 0) score += 34
        else if (after < before) score += (before - after) * 8
      }
    }

    // Exploração de névoa desconhecida (fog === 0)
    let unknownNearby = 0
    for (const nb of hexNeighbors(step.coord)) {
      const nk = coordKey(nb)
      if (state.tiles[nk] && (player.fog[nk] ?? 0) === 0) unknownNearby += 1
    }
    score += unknownNearby * 10 * expansion

    // Aproximação a cidades inimigas já conhecidas na névoa
    for (const ec of visibleEnemyCities) {
      const before = hexDistance(unit.coord, ec.coord)
      const after = hexDistance(step.coord, ec.coord)
      if (after < before) score += (before - after) * 22 * aggression
      if (after <= range) score += 28 * aggression
    }

    // Aproximação a unidades inimigas visíveis agora
    for (const eu of visibleEnemyUnits) {
      const before = hexDistance(unit.coord, eu.coord)
      const after = hexDistance(step.coord, eu.coord)
      if (after < before) score += (before - after) * 16 * aggression
      if (after <= range) score += 20 * aggression
    }

    // Terreno defensivo vantajoso
    if (tile.relief === 'colina') score += 4
    if (tile.nativeForest && !tile.deforested) score += 3

    // Se ainda não viu ninguém, caminha para longe da própria capital para descobrir o mapa
    if (visibleEnemyCities.length === 0 && visibleEnemyUnits.length === 0) {
      const myCap = Object.values(state.cities).find(c => c.ownerId === player.id)
      if (myCap) {
        const dBefore = hexDistance(unit.coord, myCap.coord)
        const dAfter = hexDistance(step.coord, myCap.coord)
        if (dAfter > dBefore) score += 6 * expansion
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
      movedUnit = latest().units[unit.id] ?? { ...unit, coord: bestMove.coord }
    }
  }
  if (!latest().units[unit.id]) return

  // Ataque após movimento (recalcula alvos visíveis a partir da posição movida)
  const postAttack = pickBestAttack(
    latest(),
    player,
    movedUnit,
    visibleEnemyUnits,
    visibleEnemyCities,
    data,
    ctx,
  )
  if (postAttack && postAttack.score > 8) {
    runCmd(postAttack.command)
  } else if (movedUnit === unit && !unit.fortified) {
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
  ctx: AiCtx,
): ScoredCmd | null {
  const aggression = ctx.weights.aggression * Math.max(0.9, ctx.pers.aggression)
  const candidates: ScoredCmd[] = []

  for (const enemyRef of visibleEnemyUnits) {
    const enemy = state.units[enemyRef.id]
    if (!enemy) continue
    const preview = previewUnitCombat(state, unit, enemy, data)
    if (!preview.canAttack) continue
    const killBonus = preview.expectedDefenderDamage >= enemy.hp ? 48 : 0
    const deathPenalty = preview.expectedAttackerDamage >= unit.hp ? -36 : 0
    // Prioridade tática para eliminar guarnição que protege uma cidade inimiga
    const cityHere = getCityAt(state, enemy.coord)
    const garrisonBonus = cityHere && cityHere.ownerId === enemy.ownerId ? 26 : 0
    const score =
      (20 + preview.expectedDefenderDamage - preview.expectedAttackerDamage * 0.75 + killBonus + deathPenalty + garrisonBonus) *
      aggression
    candidates.push({
      command: { type: 'ATTACK_UNIT', playerId: player.id, attackerId: unit.id, defenderId: enemy.id },
      score,
    })
  }

  for (const cityRef of visibleEnemyCities) {
    const city = state.cities[cityRef.id]
    if (!city || city.ownerId === player.id) continue
    const preview = previewCityAttack(state, unit, city, data)
    if (!preview.canAttack) continue
    const captureBonus = preview.expectedDefenderDamage >= city.hp ? 90 : 0
    const deathPenalty = preview.expectedAttackerDamage >= unit.hp ? -28 : 0
    const score =
      (28 + preview.expectedDefenderDamage - preview.expectedAttackerDamage * 0.55 + captureBonus + deathPenalty) *
      aggression
    candidates.push({
      command: { type: 'ATTACK_CITY', playerId: player.id, attackerId: unit.id, cityId: city.id },
      score,
    })
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates[0] ?? null
}

const IMPROVEMENT_PRIORITY: readonly ImprovementType[] = [
  'poco_petroleo',
  'mina',
  'garimpo',
  'engenho',
  'seringal',
  'fazenda',
  'serraria',
  'curral',
  'salina',
  'roca',
]

/** Melhor melhoria válida para o hexágono (a pedida pelo recurso primeiro), ou `null` se nenhuma cabe. */
function chooseImprovement(
  state: GameState,
  player: PlayerState,
  unit: UnitState,
  coord: AxialCoord,
  data: GameData,
): ImprovementType | null {
  const tile = state.tiles[coordKey(coord)]
  if (!tile) return null
  const required = tile.resource ? data.resources[tile.resource]?.improvementRequired : undefined
  if (required && required !== 'forte_isolado' && IMPROVEMENT_RULES[required]) {
    if (canBuildImprovementAt(state, player, coord, required, data, unit).ok) return required
  }
  for (const imp of IMPROVEMENT_PRIORITY) {
    if (canBuildImprovementAt(state, player, coord, imp, data, unit).ok) return imp
  }
  return null
}
