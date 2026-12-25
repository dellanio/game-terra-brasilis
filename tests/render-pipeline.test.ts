import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { halton, markAsOverlay, OVERLAY_LAYER } from '../src/render/PostProcessingPipeline'
import { PAL, surfaceForColor } from '../src/render/kit/ModelBuilder'
import { installAtmosphere } from '../src/render/pbr/atmosphere'
import { buildDetailData, installSurfaceDetail, SURFACE } from '../src/render/pbr/surfaceDetail'

describe('superfícies PBR', () => {
  it('dá a cada tinta da paleta o seu material', () => {
    expect(surfaceForColor(PAL.iron)[0]).toBe(SURFACE.metal)
    expect(surfaceForColor(PAL.iron)[1]).toBeGreaterThan(0.5)
    expect(surfaceForColor(PAL.wood)).toEqual([SURFACE.wood, 0, 0.78])
    expect(surfaceForColor('#123456')[0]).toBe(SURFACE.cloth)
    // Rugosidade 0 no atributo significa "use a do material": nenhuma tinta pode cair nisso
    for (const hex of Object.values(PAL)) expect(surfaceForColor(hex)[2]).toBeGreaterThan(0)
  })

  it('gera mapas que emendam nas bordas', () => {
    const n = 64
    const data = buildDetailData(n)
    const layers = Object.keys(SURFACE).length
    expect(data.length).toBe(n * n * 4 * layers)
    const at = (l: number, x: number, y: number): number => data[(l * n * n + y * n + x) * 4 + 2]!
    for (let l = 0; l < layers; l += 1) {
      let seam = 0
      let inner = 0
      for (let y = 0; y < n; y += 1) {
        seam += Math.abs(at(l, 0, y) - at(l, n - 1, y))
        for (let x = 1; x < n; x += 1) inner = Math.max(inner, Math.abs(at(l, x, y) - at(l, x - 1, y)))
      }
      // O salto médio na emenda não passa do maior salto entre vizinhos de dentro
      expect(seam / n).toBeLessThanOrEqual(inner)
    }
  })

  it('alcança os trechos do shader padrão do three uma única vez', () => {
    installAtmosphere()
    installSurfaceDetail()
    const before = THREE.ShaderChunk.color_fragment
    installSurfaceDetail()
    expect(THREE.ShaderChunk.color_fragment).toBe(before)
    for (const chunk of ['begin_vertex', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps'] as const) {
      expect(THREE.ShaderChunk[chunk]).toContain('TB_DETAIL')
      expect(THREE.ShaderLib.standard.vertexShader + THREE.ShaderLib.standard.fragmentShader).toContain(`#include <${chunk}>`)
    }
    expect(THREE.ShaderChunk.fog_fragment).toContain('tbAtmosphere')
  })
})

describe('compositor', () => {
  it('espalha o deslocamento de subpixel pelo pixel inteiro, com média no centro', () => {
    const xs = Array.from({ length: 8 }, (_, i) => halton(i + 1, 2))
    expect(new Set(xs).size).toBe(8)
    expect(Math.min(...xs)).toBeGreaterThan(0)
    expect(Math.max(...xs)).toBeLessThan(1)
    expect(xs.reduce((a, b) => a + b, 0) / 8).toBeCloseTo(0.5, 0)
  })

  it('tira barras e números da camada que recebe efeitos', () => {
    const bar = new THREE.Group()
    bar.add(new THREE.Mesh())
    markAsOverlay(bar)
    expect(bar.children[0]!.layers.isEnabled(OVERLAY_LAYER)).toBe(true)
    expect(bar.children[0]!.layers.isEnabled(0)).toBe(false)
  })
})
