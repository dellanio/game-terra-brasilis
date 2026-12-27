import { describe, expect, it } from 'vitest'
import { loadGameData } from '../src/core'
import { RESOURCE_ICONS } from '../src/render/resourceIcons'

describe('ícones de recurso no mapa', () => {
  it('cada recurso do jogo tem um ícone próprio', () => {
    const ids = Object.keys(loadGameData().resources)
    expect(ids.length).toBeGreaterThan(0)
    expect(ids.filter(id => !RESOURCE_ICONS[id])).toEqual([])
    expect(new Set(ids.map(id => RESOURCE_ICONS[id])).size).toBe(ids.length)
  })
})
