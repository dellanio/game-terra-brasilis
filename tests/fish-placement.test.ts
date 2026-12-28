import { describe, expect, it } from 'vitest'
import { createGameFromScenario, hexKey, hexNeighbors, loadGameData } from '../src/core'

const data = loadGameData()

describe('peixe no mapa', () => {
  it('só nasce no mar ou em terra de margem, nunca na serra', () => {
    let onLand = 0
    for (const mapType of ['brasil_historico', 'aleatorio'] as const) {
      const scenario = { ...data.scenarios.m2_mvp!, mapType }
      for (let i = 0; i < 6; i += 1) {
        const { tiles } = createGameFromScenario(scenario, { seed: `peixe-${i}` }, data)
        for (const t of Object.values(tiles)) {
          if (t.resource !== 'peixe' || t.biome === 'agua') continue
          onLand += 1
          expect(t.relief).not.toBe('serra')
          const nearWater =
            t.navigableRiver ||
            hexNeighbors(t).some(n => {
              const o = tiles[hexKey(n.q, n.r)]
              return Boolean(o && (o.biome === 'agua' || o.navigableRiver))
            })
          expect(nearWater, `${t.q},${t.r}`).toBe(true)
        }
      }
    }
    // O pescado ribeirinho continua existindo
    expect(onLand).toBeGreaterThan(0)
  })
})
