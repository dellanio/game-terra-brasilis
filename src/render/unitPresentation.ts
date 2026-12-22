export type UnitHpTier = 'high' | 'mid' | 'low'

export const UNIT_HP_COLORS: Readonly<Record<UnitHpTier, string>> = {
  high: '#4ee87a',
  mid: '#ffe047',
  low: '#ff6464',
}

export const UNIT_BASE_DISC_RADIUS = 0.58
export const UNIT_BASE_RIM_COLOR = '#F4E9D2'
/** Aro das peças do próprio jogador: separa dois estados de cor parecida (Amazonas e Bahia são azuis) */
export const UNIT_BASE_RIM_OWN_COLOR = '#E3A92F'
/** Raio horizontal máximo que o modelo pode ocupar parado (apótema do hexágono = 0,866). */
export const UNIT_MAX_FOOTPRINT_RADIUS = 0.8

/**
 * Cidade em escala de maquete: o casario ocupa o hexágono (raio útil ~0,85 R) e o edifício principal é o
 * ponto mais alto. Medidas em raios de hexágono, no espaço da cidade (antes do recuo de guarnição).
 */
export const CITY_PLAZA_RADIUS = 0.9
export const CITY_PLAZA_HEIGHT = 0.045
/** Altura do edifício principal: castelo na capital, casa grande nas demais */
export const CITY_MAIN_HEIGHT_CAPITAL = 1.5
export const CITY_MAIN_HEIGHT_TOWN = 0.84
/** Posição Z do edifício principal dentro da cidade (negativo = fundo do hexágono) */
export const CITY_MAIN_Z = -0.06
/** Cidade murada (forte 3+): o casario encolhe para caber dentro da muralha */
export const CITY_WALLED_FORT_LEVEL = 3
export const CITY_WALLED_SHRINK = 0.9

export interface UnitHpVisual {
  readonly ratio: number
  readonly pct: number
  readonly tier: UnitHpTier
  readonly color: string
}

export interface HexPlacementOffset {
  readonly offsetX: number
  readonly offsetZ: number
  readonly yLift: number
}

export interface CityPresentationTransform {
  readonly offsetX: number
  readonly offsetZ: number
  readonly scale: number
}

/**
 * Classifica e escolhe a cor nítida (verde, amarelo ou vermelho claro)
 * da barra de vida usando os mesmos limiares de acessibilidade da UI:
 * > 60% verde claro, 30%–60% amarelo claro, < 30% vermelho claro.
 */
export function getUnitHpVisual(hp: number, maxHp: number): UnitHpVisual {
  const safeMax = Math.max(1, maxHp)
  const ratio = Math.max(0, Math.min(1, hp / safeMax))
  const pct = ratio * 100
  const tier: UnitHpTier = pct > 60 ? 'high' : pct >= 30 ? 'mid' : 'low'
  return {
    ratio,
    pct,
    tier,
    color: UNIT_HP_COLORS[tier],
  }
}

/** 0 = inteira, 1 = fumaça, 2 = focos de fogo, 3 = em chamas e chamuscada */
export type CityDamageTier = 0 | 1 | 2 | 3

export function getCityDamageTier(hp: number, maxHp: number): CityDamageTier {
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)))
  if (ratio > 0.8) return 0
  if (ratio > 0.55) return 1
  return ratio > 0.3 ? 2 : 3
}

/**
 * Quando há unidade(s) guarnecida(s) no tile da cidade, a maquete da cidade recua um pouco para o fundo do
 * hexágono (-Z) e encolhe 14%: a guarnição fica no vértice da frente, diante da abertura da muralha, sem
 * cobrir o edifício principal. Os valores mantêm a muralha recuada dentro do hexágono.
 */
export function getCityPresentationTransform(hasGarrisonedUnits: boolean): CityPresentationTransform {
  if (!hasGarrisonedUnits) {
    return { offsetX: 0, offsetZ: 0, scale: 1 }
  }
  return { offsetX: 0, offsetZ: -0.14, scale: 0.86 }
}

/**
 * Ponto do mundo (relativo ao centro do hexágono) onde a placa DOM da cidade se apoia: logo acima do topo do
 * edifício principal, para a placa nunca cobrir o castelo.
 */
export function getCityPlateAnchor(params: {
  readonly isCapital: boolean
  readonly fortLevel: number
  readonly hasGarrison: boolean
}): { readonly yOffset: number; readonly zOffset: number } {
  const tf = getCityPresentationTransform(params.hasGarrison)
  const shrink = params.fortLevel >= CITY_WALLED_FORT_LEVEL ? CITY_WALLED_SHRINK : 1
  const mainHeight = params.isCapital ? CITY_MAIN_HEIGHT_CAPITAL : CITY_MAIN_HEIGHT_TOWN
  return {
    yOffset: (CITY_PLAZA_HEIGHT + mainHeight * shrink) * tf.scale + 0.1,
    zOffset: tf.offsetZ + CITY_MAIN_Z * shrink * tf.scale,
  }
}

/**
 * Calcula o deslocamento dentro do hexágono (apótema = 0.866 em HEX_RADIUS = 1.0)
 * para garantir que unidades em tiles de cidade nunca fiquem ocultas dentro da
 * arquitetura da cidade nem invadam hexágonos vizinhos.
 */
export function getUnitHexOffset(params: {
  readonly hasCityOnTile: boolean
  readonly indexInHex: number
  readonly countInHex: number
}): HexPlacementOffset {
  const { hasCityOnTile, indexInHex, countInHex } = params
  const count = Math.max(1, countInHex)
  const idx = Math.max(0, Math.min(count - 1, indexInHex))

  if (hasCityOnTile) {
    // Guarnição na borda da frente (vértice +Z do hexágono), diante da abertura da muralha
    if (count === 1) {
      return { offsetX: 0, offsetZ: 0.56, yLift: 0.04 }
    }
    if (count === 2) {
      return idx === 0
        ? { offsetX: -0.27, offsetZ: 0.5, yLift: 0.04 }
        : { offsetX: 0.27, offsetZ: 0.5, yLift: 0.04 }
    }
    const t = count > 1 ? idx / (count - 1) : 0.5
    const offsetX = -0.36 + t * 0.72
    const offsetZ = 0.46 + (1 - Math.abs(t - 0.5) * 2) * 0.12
    return { offsetX, offsetZ, yLift: 0.04 }
  }

  if (count === 1) {
    return { offsetX: 0, offsetZ: 0, yLift: 0 }
  }
  if (count === 2) {
    return idx === 0
      ? { offsetX: -0.34, offsetZ: 0.14, yLift: 0 }
      : { offsetX: 0.34, offsetZ: -0.14, yLift: 0 }
  }
  const angle = (idx / count) * Math.PI * 2 + 0.35
  return {
    offsetX: Math.cos(angle) * 0.32,
    offsetZ: Math.sin(angle) * 0.32,
    yLift: 0,
  }
}

/**
 * Escala da unidade inteira (disco de base incluído) conforme a lotação do hexágono, calculada para que o
 * disco de 0,58 R nunca passe da aresta para o hexágono vizinho: sozinha em campo aberto fica em 1;
 * guarnecida ou empilhada encolhe o bastante para caber ao lado das outras.
 */
export function getUnitHexScale(params: {
  readonly hasCityOnTile: boolean
  readonly countInHex: number
}): number {
  const count = Math.max(1, params.countInHex)
  if (params.hasCityOnTile) {
    // Escala reduzida: a guarnição é um detalhe à frente da cidade, não cobre o edifício principal
    if (count === 1) return 0.46
    if (count === 2) return 0.4
    return 0.32
  }
  if (count === 1) return 1
  if (count === 2) return 0.62
  return 0.5
}
