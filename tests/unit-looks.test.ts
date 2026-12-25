import { describe, expect, it } from 'vitest'
import { loadGameData } from '../src/core'
import { ModelBuilder } from '../src/render/kit/ModelBuilder'
import { buildUnitLook, resolveUnitLook, UNIT_LOOKS } from '../src/render/unitLooks'

const data = loadGameData()
const units = Object.values(data.units)
const unique = new Set(Object.values(data.tribes).map(t => t.uniqueUnitId))
const colors = { primary: '#1d4e89', secondary: '#d63230' }

describe('visual das 67 unidades', () => {
  it('toda unidade tem linha própria na tabela, e nenhuma linha sobra', () => {
    expect(units).toHaveLength(67)
    expect(units.filter(u => !UNIT_LOOKS[u.id]).map(u => u.id)).toEqual([])
    expect(Object.keys(UNIT_LOOKS).filter(id => !data.units[id])).toEqual([])
  })

  it('nenhuma unidade aparece com visual de outra era', () => {
    const wrong = units.filter(u => {
      const [min, max] = UNIT_LOOKS[u.id]!.eras
      return u.era < min || u.era > max
    })
    expect(wrong.map(u => u.id)).toEqual([])
  })

  it('não há dois visuais iguais', () => {
    expect(new Set(units.map(u => UNIT_LOOKS[u.id]!.label)).size).toBe(67)
    const bodies = units.map(u => {
      const l = UNIT_LOOKS[u.id]!
      const b = new ModelBuilder()
      buildUnitLook(b, l, colors, false)
      return `${l.base ?? ''}|${l.tint ?? ''}|${b.triangles}|${l.kit?.toString() ?? ''}|${l.label}`
    })
    expect(new Set(bodies).size).toBe(67)
  })

  it('as 27 únicas dos estados levam estandarte ou corpo exclusivo', () => {
    expect(unique.size).toBe(27)
    for (const id of unique) {
      const l = UNIT_LOOKS[id!]!
      expect(Boolean(l.standard) || !l.base, id).toBe(true)
    }
  })

  it('peças procedurais ficam em até 2.500 triângulos, reserva incluída', () => {
    for (const u of units)
      for (const reserve of [false, true]) {
        const b = new ModelBuilder()
        buildUnitLook(b, UNIT_LOOKS[u.id]!, colors, reserve)
        expect(b.triangles, `${u.id} reserva=${reserve}`).toBeLessThanOrEqual(2500)
      }
  })

  it('unidade desconhecida cai no visual da classe e da era', () => {
    const l = resolveUnitLook({ id: 'nova', unitClass: 'infantaria', era: 6, naval: false })
    expect(l).toBe(UNIT_LOOKS.infantaria_selva)
  })
})
