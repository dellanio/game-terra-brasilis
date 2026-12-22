/**
 * Doutrinas regionais (Reforma 4X, sprint 6): cada uma das cinco regiões muda UMA regra do jogo para todos os
 * estados que pertencem a ela. O bônus individual de cada estado continua valendo por cima.
 */
import type { GameData, PlayerState, RegionId } from './types'

export interface RegionalDoctrine {
  readonly region: RegionId
  readonly name: string
  /** Regra em uma frase, com os números. */
  readonly rule: string
}

/** Norte: floresta nativa em pé e trabalhada rende +1 comida e +0,5 ciência (era +1 antes do balanceamento, D20); cada desmatamento conta 2 de Ira. */
export const NORTE_FOREST_FOOD = 1
export const NORTE_FOREST_SCIENCE = 0.5
export const NORTE_DEFOREST_WRATH = 2
/** Nordeste: estabilidade acima de 4 rende 3,5% por ponto (teto 28%) em vez de 3% (teto 24%). Era 5% e 40% antes do balanceamento (D20). */
export const NORDESTE_STABILITY_BONUS_PER_POINT = 0.035
export const NORDESTE_STABILITY_BONUS_CAP = 0.28
/** Centro-Oeste: 2 cidades a mais antes de a expansão pesar na estabilidade. */
export const CENTRO_OESTE_EXTRA_FREE_CITIES = 2
/** Sudeste: comprar produção com ouro custa 35% menos. Era 25% antes do balanceamento (D20). */
export const SUDESTE_BUY_DISCOUNT = 0.35
/** Sul: o contra-ataque usa 150% da força do defensor (o normal é 80%). Era 100% antes do balanceamento (D20). */
export const SUL_COUNTER_ATTACK_FACTOR = 1.5

export const REGIONAL_DOCTRINES: Readonly<Record<RegionId, RegionalDoctrine>> = {
  norte: {
    region: 'norte',
    name: 'Mata em Pé',
    rule: 'Floresta nativa em pé rende +1 comida e +0,5 ciência (a cidade arredonda para baixo); cada desmatamento conta em dobro na Ira da Mata.',
  },
  nordeste: {
    region: 'nordeste',
    name: 'Festa e Resistência',
    rule: 'Estabilidade acima de 4 rende +3,5% de produção e ouro por ponto (teto +28%), em vez de +3% (teto +24%).',
  },
  centro_oeste: {
    region: 'centro_oeste',
    name: 'Marcha para o Oeste',
    rule: 'A expansão só pesa na estabilidade a partir da 5ª cidade (o normal é a partir da 3ª).',
  },
  sudeste: {
    region: 'sudeste',
    name: 'Praça Financeira',
    rule: 'Comprar produção com ouro custa 35% menos.',
  },
  sul: {
    region: 'sul',
    name: 'Fronteira Armada',
    rule: 'Suas unidades contra-atacam com 150% da força (o normal é 80%).',
  },
}

export function getPlayerRegion(player: PlayerState | undefined, data: GameData): RegionId | null {
  if (!player) return null
  return data.tribes[player.tribeId]?.region ?? null
}

export function getPlayerDoctrine(player: PlayerState | undefined, data: GameData): RegionalDoctrine | null {
  const region = getPlayerRegion(player, data)
  return region ? REGIONAL_DOCTRINES[region] : null
}

export function playerHasDoctrine(player: PlayerState | undefined, data: GameData, region: RegionId): boolean {
  return getPlayerRegion(player, data) === region
}
