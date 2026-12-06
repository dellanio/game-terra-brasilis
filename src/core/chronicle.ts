import type {
  Command,
  GameData,
  GameState,
  ScenarioDef,
  VictoryType,
} from './types'
import { applyCommand, createGameFromScenario } from './engine'
import type { CreateGameOptions } from './engine'

export interface EndgameChronicle {
  readonly paperName: string
  readonly editionLabel: string
  readonly headline: string
  readonly subheadline: string
  readonly leadParagraph: string
  readonly highlights: readonly string[]
  readonly cordelTitle: string
  readonly cordelStanzas: readonly (readonly string[])[]
  readonly warPointsAwarded: number
}

export function narrateUnitBattle(params: {
  attackerTribe: string
  defenderTribe: string
  attackerUnit: string
  defenderUnit: string
  defenderKilled: boolean
  isRival: boolean
  turn: number
}): string {
  const { attackerTribe, defenderTribe, attackerUnit, defenderUnit, defenderKilled, isRival, turn } = params
  if (isRival && defenderKilled) {
    return `CLÁSSICO PEGANDO FOGO NO TURNO ${turn}! ${attackerUnit} de ${attackerTribe} parte pra cima, derruba ${defenderUnit} de ${defenderTribe} e incendeia a arquibancada estadual! Haja coração!`
  }
  if (defenderKilled) {
    return `OLHA O LANCE! ${attackerUnit} (${attackerTribe}) avança sem pedir licença, limpa o terreno e derruba ${defenderUnit} (${defenderTribe})! É bola na rede no tabuleiro!`
  }
  if (isRival) {
    return `RIVALIDADE HISTÓRICA! ${attackerTribe} e ${defenderTribe} dividem cada palmo no meio de campo — ${attackerUnit} acerta em cheio ${defenderUnit}!`
  }
  return `Choque quente na fronteira! ${attackerUnit} (${attackerTribe}) pressiona ${defenderUnit} (${defenderTribe}) em busca da vantagem!`
}

export function narrateCityCapture(params: {
  capturerTribe: string
  cityName: string
  formerOwner: string
  isCapital: boolean
  turn: number
}): string {
  const { capturerTribe, cityName, formerOwner, isCapital, turn } = params
  if (isCapital) {
    return `É GOOOOOL DE PLACA NO TURNO ${turn}! ${capturerTribe} invade a área, derruba a defesa de ${formerOwner} e toma a capital ${cityName}! A torcida vai à loucura!`
  }
  return `VIRADA NA FRONTEIRA! ${capturerTribe} crava a bandeira em ${cityName}, tirando a praça das mãos de ${formerOwner}!`
}

export function narrateFestival(tribeName: string, festivalName: string, cityName: string): string {
  return `ABRE ALAS EM ${cityName.toUpperCase()}! ${tribeName} levanta as bandeirinhas e puxa o ${festivalName} — o mapa inteiro ouve o tambor!`
}

export function narrateEnchanted(enchantedName: string, tribeName: string, actionLabel: string): string {
  return `FORÇA DA MATA EM CAMPO! ${tribeName} ${actionLabel} com ${enchantedName} e muda o destino do bioma!`
}

const VICTORY_LABELS: Record<VictoryType, string> = {
  dominacao: 'Dominação Territorial',
  economica: 'Hegemonia Econômica',
  guardiao: 'Guardião da Floresta em Pé',
  pontuacao: 'Consagração nos Pontos',
  cenario: 'Cumprimento do Objetivo Histórico',
}

export function generateEndgameChronicle(state: GameState, data: GameData): EndgameChronicle {
  const winner =
    state.players.find(p => p.id === state.winnerId)
    ?? [...state.players].sort((a, b) => b.score - a.score)[0]!
  const runnerUp = [...state.players]
    .filter(p => p.id !== winner.id)
    .sort((a, b) => b.score - a.score)[0]

  const tribe = data.tribes[winner.tribeId]
  const hero = tribe ? data.heroes[tribe.heroId] : undefined
  const festival = tribe ? data.festivals[tribe.festivalId] : undefined
  const vType: VictoryType = state.victoryType ?? 'pontuacao'

  const winnerCities = Object.values(state.cities).filter(c => c.ownerId === winner.id)
  const wonders = winnerCities.flatMap(c => c.wonders.map(wId => data.wonders[wId]?.name ?? wId))
  const recipes = winner.discoveredRecipes.map(rId => data.recipes[rId]?.name ?? rId)
  const pacts = Object.values(state.enchanted)
    .filter(e => e.pactOwnerId === winner.id || e.capturedBy === winner.id)
    .map(e => data.enchanted[e.defId]?.name ?? e.defId)

  const rivalBeaten = runnerUp && tribe?.rivalTribeIds.includes(runnerUp.tribeId)

  let headline = `${winner.name.toUpperCase()} CONQUISTA A TERRA BRASILIS!`
  if (vType === 'guardiao') {
    headline = `FLORESTA EM PÉ VENCE: ${winner.name.toUpperCase()} É O GUARDIÃO DO BRASIL!`
  } else if (vType === 'economica') {
    headline = `OURO E ROTAS: ${winner.name.toUpperCase()} DOMINA O MERCADO NACIONAL!`
  } else if (vType === 'dominacao') {
    headline = `HEGEMONIA TOTAL: BANDEIRA DE ${winner.name.toUpperCase()} TOMA AS CAPITAIS!`
  } else if (vType === 'cenario') {
    headline = `HISTÓRIA ESCRITA: ${winner.name.toUpperCase()} CUMPRE A MISSÃO NO TURNO ${state.turn}!`
  }

  const subheadline =
    `Vitória por ${VICTORY_LABELS[vType]} no turno ${state.turn} (${winner.score} pontos)${
      runnerUp ? ` à frente de ${runnerUp.name} (${runnerUp.score} pts)` : ''
    }${rivalBeaten ? ' — em clássico histórico de rivalidade!' : '.'}`

  const parts: string[] = [
    `Sob o comando de ${hero?.name ?? 'suas lideranças'}, ${winner.name} encerrou a campanha na Era ${winner.era} controlando ${winnerCities.length} ${winnerCities.length === 1 ? 'cidade' : 'cidades'} e ${winner.completedTechs.length} tecnologias pesquisadas.`,
  ]
  if (wonders.length > 0) {
    parts.push(`O marco arquitetônico ficou por conta de ${wonders.join(', ')}.`)
  }
  if (pacts.length > 0) {
    parts.push(`Nas matas e rios, firmou respeito com ${pacts.join(', ')}.`)
  }
  if (recipes.length > 0) {
    parts.push(`Na cozinha regional, a tropa celebrou com ${recipes.slice(0, 3).join(', ')}.`)
  }
  if (winner.feats.battlesWon > 0) {
    parts.push(`Em campo, foram ${winner.feats.battlesWon} batalhas vencidas e ${winner.feats.citiesCaptured} praças tomadas.`)
  }

  const highlights = state.log
    .filter(e => e.narratorText || e.kind === 'city' || e.kind === 'enchanted' || e.kind === 'festival' || e.kind === 'victory')
    .slice(-6)
    .map(e => `T${e.turn}: ${e.narratorText ?? e.text}`)

  // Cordel de 4 estrofes (4 versos rimados por estrofe) gerado a partir dos eventos reais
  const capName = tribe?.capitalName ?? winner.name
  const heroName = hero?.name ?? 'o povo valente'
  const festName = festival?.name ?? 'a grande festa'
  const rivalName = runnerUp?.name ?? 'todo o sertão'

  const cordelStanzas: string[][] = [
    [
      `De ${capName} partiu o estandarte,`,
      `No mapa inteiro se fez escutar,`,
      `Com ${heroName} na linha de frente,`,
      `${winner.name} nasceu pra brilhar.`,
    ],
    [
      wonders.length > 0
        ? `Ergueu ${wonders[0]} com grande primor,`
        : `Trilhou os biomas com raça e saber,`,
      pacts.length > 0
        ? `Ouviu ${pacts[0]} no som da floresta,`
        : `Cruzou rio grande e serra fechada,`,
      recipes.length > 0
        ? `Cozinhou ${recipes[0]} pra dar novo vigor,`
        : `Tocou ${festName} em noite de festa,`,
      `Mostrando ao Brasil o seu bem-querer.`,
    ],
    [
      `Diante de ${rivalName} não vacilou,`,
      `Foram ${winner.feats.battlesWon} embates de pura emoção,`,
      `Em ${state.turn} turnos a história mudou,`,
      `Com ${winnerCities.length} praças em forte união.`,
    ],
    [
      vType === 'guardiao'
        ? `Guardou a floresta, colheu seu tesouro,`
        : vType === 'economica'
          ? `Fechou as estradas de prata e de ouro,`
          : `Cravou sua marca na terra varonil,`,
      `Subiu no placar com ${winner.score} pontos na mão,`,
      `Do Oiapoque ao Chuí ressoa o coro:`,
      `Salve ${winner.name}, campeã do Brasil!`,
    ],
  ]

  const baseWarPoints = Math.max(10, Math.round(winner.score / 5))
  const warPointsAwarded = rivalBeaten ? Math.round(baseWarPoints * 1.5) : baseWarPoints

  return {
    paperName: 'GAZETA DA TERRA BRASILIS',
    editionLabel: `Edição Especial · Turno ${state.turn} · Era ${winner.era}`,
    headline,
    subheadline,
    leadParagraph: parts.join(' '),
    highlights,
    cordelTitle: `Folheto da Vitória de ${winner.name}`,
    cordelStanzas,
    warPointsAwarded,
  }
}

export interface DeterministicReplayPayload {
  readonly version: number
  readonly scenarioId: string
  readonly seed: string
  readonly playerTribeId: string
  readonly aiTribeIds: readonly string[]
  readonly difficulty: CreateGameOptions['difficulty']
  readonly commands: readonly Command[]
}

export function exportReplayPayload(state: GameState): DeterministicReplayPayload {
  const player = state.players[0]!
  const aiTribeIds = state.players.slice(1).map(p => p.tribeId)
  return {
    version: 1,
    scenarioId: state.scenarioId,
    seed: state.seed,
    playerTribeId: player.tribeId,
    aiTribeIds,
    difficulty: player.difficulty,
    commands: state.commandHistory,
  }
}

/**
 * Reexecuta deterministicamente todos os comandos salvos a partir do cenário e semente originais.
 * Garante: mesma semente + mesmos comandos = exatamente o mesmo estado final.
 */
export function replayFromPayload(
  payload: DeterministicReplayPayload,
  data: GameData,
  scenarioOverride?: ScenarioDef,
): { state: GameState; appliedCount: number; errors: string[] } {
  const scenario = scenarioOverride ?? data.scenarios[payload.scenarioId]
  if (!scenario) {
    throw new Error(`Cenário "${payload.scenarioId}" não encontrado para replay.`)
  }
  let state = createGameFromScenario(
    scenario,
    {
      seed: payload.seed,
      playerTribeId: payload.playerTribeId,
      aiTribeIds: [...payload.aiTribeIds],
      difficulty: payload.difficulty,
    },
    data,
  )
  const errors: string[] = []
  let appliedCount = 0
  for (const cmd of payload.commands) {
    if (state.phase === 'ended') break
    const res = applyCommand(state, cmd, data)
    if (res.error) {
      errors.push(`Comando #${appliedCount} (${cmd.type}): ${res.error}`)
      break
    }
    state = res.state
    appliedCount += 1
  }
  return { state, appliedCount, errors }
}
