export type UnitHpTier = 'high' | 'mid' | 'low'

export const UNIT_HP_COLORS: Readonly<Record<UnitHpTier, string>> = {
  high: '#4ee87a',
  mid: '#ffe047',
  low: '#ff6464',
}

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

/**
 * Quando há unidade(s) guarnecida(s) no tile da cidade, a maquete da cidade
 * recua ligeiramente para o fundo do hexágono (-Z) e reduz sutilmente a escala,
 * abrindo uma praça frontal livre para o sprite 3D da unidade ficar 100% visível.
 */
export function getCityPresentationTransform(hasGarrisonedUnits: boolean): CityPresentationTransform {
  if (!hasGarrisonedUnits) {
    return { offsetX: 0, offsetZ: 0, scale: 1 }
  }
  return { offsetX: 0, offsetZ: -0.22, scale: 0.8 }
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
    if (count === 1) {
      return { offsetX: 0.06, offsetZ: 0.54, yLift: 0.04 }
    }
    if (count === 2) {
      return idx === 0
        ? { offsetX: -0.3, offsetZ: 0.5, yLift: 0.04 }
        : { offsetX: 0.3, offsetZ: 0.5, yLift: 0.04 }
    }
    const t = count > 1 ? idx / (count - 1) : 0.5
    const offsetX = -0.38 + t * 0.76
    const offsetZ = 0.48 + (1 - Math.abs(t - 0.5) * 2) * 0.08
    return { offsetX, offsetZ, yLift: 0.04 }
  }

  if (count === 1) {
    return { offsetX: 0, offsetZ: 0, yLift: 0 }
  }
  if (count === 2) {
    return idx === 0
      ? { offsetX: -0.26, offsetZ: 0.16, yLift: 0 }
      : { offsetX: 0.26, offsetZ: -0.1, yLift: 0 }
  }
  const angle = (idx / count) * Math.PI * 2 + 0.35
  return {
    offsetX: Math.cos(angle) * 0.32,
    offsetZ: Math.sin(angle) * 0.32,
    yLift: 0,
  }
}
