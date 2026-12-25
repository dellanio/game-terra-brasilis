import { describe, expect, it } from 'vitest'
import { loadGameData } from '../src/core'
import { gestureDuration, GESTURES, maxCombatDuration, resolveCombatStyle, resolveFall, samplePose, STYLES } from '../src/render/combatStyle'

const data = loadGameData()
const styleOf = (id: string) => resolveCombatStyle(data.units[id]!, { ranged: data.units[id]!.range > 1 })

describe('estilos de combate', () => {
  it('cada arma pedida tem golpe próprio', () => {
    const armas = ['guerreiro_borduna', 'lanceiro', 'arqueiro', 'arcabuzeiro', 'bombarda', 'dragao', 'blindado', 'caravela'].map(styleOf)
    expect(new Set(armas.map(s => s.gesture)).size).toBe(armas.length)
  })

  it('toda unidade que combate resolve um golpe coerente com o alcance', () => {
    for (const def of Object.values(data.units)) {
      const style = resolveCombatStyle(def, { ranged: def.range > 1 })
      expect(style.shot !== null, def.id).toBe(def.range > 1)
      // Atirador colado no alvo não dispara projétil quando a regra diz corpo a corpo
      expect(resolveCombatStyle(def, { ranged: false }).shot, def.id).toBeNull()
      if (def.naval) expect(resolveFall(def), def.id).toBe('navio')
    }
  })

  it('arma de fogo não aparece antes da pólvora, nem flecha na era moderna', () => {
    for (const def of Object.values(data.units).filter(d => d.range > 1)) {
      const { shot } = styleOf(def.id)
      if (def.era === 1) expect(['flecha', 'virote'], def.id).toContain(shot)
      if (def.era >= 4) expect(shot, def.id).not.toBe('flecha')
    }
  })

  it('golpe com morte cabe em cerca de 1,2 s', () => {
    for (const style of Object.values(STYLES)) expect(maxCombatDuration(style), style.id).toBeLessThanOrEqual(1.25)
  })

  it('todo gesto termina em repouso, com o impacto dentro dele', () => {
    for (const [id, gesture] of Object.entries(GESTURES)) {
      const dur = gestureDuration(id as keyof typeof GESTURES)
      expect(gesture.impact, id).toBeLessThan(dur)
      const pose = samplePose(gesture, dur, { off: 0, y: 0, rx: 0, ry: 0, rz: 0, sy: 1 })
      expect(Object.values(pose).map(v => Math.round(v * 1000) / 1000), id).toEqual([0, 0, 0, 0, 0, 1])
    }
  })
})
