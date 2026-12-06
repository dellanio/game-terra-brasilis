import { describe, expect, it } from 'vitest'
import { getHpTone } from '../src/ui/a11y'
import {
  getCityPresentationTransform,
  getUnitHexOffset,
  getUnitHpVisual,
  UNIT_HP_COLORS,
} from '../src/render/unitPresentation'

const HEX_APOTHEM = Math.sqrt(3) / 2 // 0.8660 em HEX_RADIUS = 1.0

describe('Apresentação 3D de unidade em cidade e barra de vida nítida', () => {
  it('classifica verde, amarelo e vermelho claros nos mesmos limiares de getHpTone', () => {
    const samples: Array<[number, number, 'high' | 'mid' | 'low']> = [
      [100, 100, 'high'],
      [61, 100, 'high'],
      [60, 100, 'mid'],
      [45, 100, 'mid'],
      [30, 100, 'mid'],
      [29, 100, 'low'],
      [10, 100, 'low'],
      [0, 100, 'low'],
    ]

    for (const [hp, maxHp, expectedTier] of samples) {
      const visual = getUnitHpVisual(hp, maxHp)
      expect(visual.tier).toBe(expectedTier)
      expect(visual.color).toBe(UNIT_HP_COLORS[expectedTier])
      expect(`hp-${visual.tier}`).toBe(getHpTone(hp, maxHp))
    }
  })

  it('recua a cidade e posiciona a unidade à frente quando ocupam o mesmo hexágono', () => {
    const cityEmpty = getCityPresentationTransform(false)
    expect(cityEmpty).toEqual({ offsetX: 0, offsetZ: 0, scale: 1 })

    const cityGarrisoned = getCityPresentationTransform(true)
    expect(cityGarrisoned.offsetZ).toBeLessThan(0)
    expect(cityGarrisoned.scale).toBeLessThan(1)

    const unitOffset = getUnitHexOffset({ hasCityOnTile: true, indexInHex: 0, countInHex: 1 })
    const cityFrontEdge = cityGarrisoned.offsetZ + 0.76 * cityGarrisoned.scale
    expect(unitOffset.offsetZ).toBeGreaterThan(cityFrontEdge)
    expect(Math.hypot(unitOffset.offsetX, unitOffset.offsetZ)).toBeLessThan(HEX_APOTHEM)
  })

  it('posiciona duas unidades guarnecidas lado a lado na frente da cidade dentro do hexágono', () => {
    const first = getUnitHexOffset({ hasCityOnTile: true, indexInHex: 0, countInHex: 2 })
    const second = getUnitHexOffset({ hasCityOnTile: true, indexInHex: 1, countInHex: 2 })

    expect(first.offsetZ).toBeGreaterThan(0.42)
    expect(second.offsetZ).toBeGreaterThan(0.42)
    expect(Math.abs(first.offsetX - second.offsetX)).toBeGreaterThanOrEqual(0.5)
    expect(Math.hypot(first.offsetX, first.offsetZ)).toBeLessThan(HEX_APOTHEM)
    expect(Math.hypot(second.offsetX, second.offsetZ)).toBeLessThan(HEX_APOTHEM)
  })

  it('mantém unidade isolada centralizada quando não há cidade no hexágono', () => {
    const openField = getUnitHexOffset({ hasCityOnTile: false, indexInHex: 0, countInHex: 1 })
    expect(openField).toEqual({ offsetX: 0, offsetZ: 0, yLift: 0 })
  })
})
