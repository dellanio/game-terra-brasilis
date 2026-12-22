import type { ModelBuilder } from './ModelBuilder'
import { PAL } from './ModelBuilder'

/** As 7 Maravilhas, cada uma com a própria silhueta. Cabem num raio de ~0,42 e passam de 0,5 de altura. */
export function buildWonder(b: ModelBuilder, id: string, accent: string): void {
  // Plataforma de ouro velho: o sinal comum de "isto é uma Maravilha"
  b.cyl(0.44, 0.47, 0.05, 8, PAL.gold)
  b.cyl(0.41, 0.41, 0.012, 8, '#f1e2b8', { y: 0.05, shade: 0 })
  b.at(0, 0.06, 0, 0, 1, () => {
    switch (id) {
      case 'estrada_real_maravilha': {
        // Marco de pedra, calçamento subindo o morro e chafariz
        b.cone(0.36, 0.34, 7, '#8fae4c', { x: 0.05, z: -0.12 })
        b.cone(0.24, 0.42, 6, '#7a9a42', { x: -0.17, z: -0.18 })
        const path: Array<[number, number, number]> = [[-0.02, 0.01, 0.36], [0.13, 0.03, 0.27], [0.21, 0.08, 0.13], [0.1, 0.18, 0.02], [0.02, 0.28, -0.08]]
        for (let i = 0; i < path.length - 1; i += 1) {
          const [ax, ay, az] = path[i]!
          const [bx, by, bz] = path[i + 1]!
          for (let k = 0; k < 3; k += 1) {
            const t = k / 3
            b.box(0.1, 0.035, 0.08, k % 2 ? '#d8cbb0' : '#bfae8f', { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z: az + (bz - az) * t, ry: i * 0.6 })
          }
        }
        b.box(0.1, 0.05, 0.1, PAL.stone, { x: -0.17, z: 0.17 })
        b.box(0.065, 0.42, 0.065, '#cdbf9f', { x: -0.17, y: 0.05, z: 0.17 })
        b.cone(0.055, 0.1, 4, accent, { x: -0.17, y: 0.47, z: 0.17, ry: Math.PI / 4 })
        break
      }
      case 'porto_santos': {
        // Cais com navio, guindastes de pórtico e pilhas de sacas e contêineres
        b.box(0.72, 0.02, 0.3, PAL.water, { z: 0.15, shade: 0 })
        b.box(0.74, 0.07, 0.28, PAL.concrete, { z: -0.15 })
        b.at(0, 0.01, 0.15, Math.PI / 2, 1, () => {
          b.hull(0.66, 0.17, 0.12, '#a33a2c', { deck: '#d9c9a5' })
          b.box(0.12, 0.13, 0.09, '#fbf7ea', { y: 0.12, z: -0.22 })
          b.cyl(0.028, 0.03, 0.1, 8, PAL.ironDark, { y: 0.25, z: -0.22 })
          for (let i = 0; i < 3; i += 1) b.box(0.11, 0.06, 0.08, ['#e0a52e', '#3f82b0', '#5a9a4c'][i]!, { y: 0.12, z: -0.08 + i * 0.1 })
        })
        for (const x of [-0.2, 0.16]) {
          for (const dz of [-0.2, -0.05]) for (const dx of [-0.05, 0.05]) b.rod([x + dx, 0.07, dz], [x, 0.45, dz * 0.6 - 0.05], 0.013, '#e8a92e')
          b.rod([x, 0.45, -0.22], [x, 0.5, 0.24], 0.018, '#e8a92e')
          b.rod([x, 0.49, 0.18], [x, 0.3, 0.18], 0.006, PAL.ironDark)
        }
        break
      }
      case 'elevador_lacerda': {
        // Duas torres art déco, passarela para a cidade alta e a encosta
        b.box(0.62, 0.34, 0.2, '#6f9a45', { z: -0.24 })
        b.box(0.62, 0.02, 0.2, '#e9d9b0', { y: 0.34, z: -0.24 })
        b.box(0.14, 0.62, 0.12, '#f7efd8', { x: -0.02, z: 0.16 })
        b.box(0.04, 0.6, 0.13, '#d8c48f', { x: -0.02, z: 0.165 })
        b.box(0.17, 0.05, 0.15, '#e3d3a6', { x: -0.02, y: 0.62, z: 0.16 })
        b.box(0.1, 0.07, 0.09, '#f7efd8', { x: -0.02, y: 0.67, z: 0.16 })
        b.box(0.1, 0.07, 0.34, '#f7efd8', { x: -0.02, y: 0.45, z: -0.04 })
        b.box(0.106, 0.026, 0.33, PAL.glassDark, { x: -0.02, y: 0.475, z: -0.04, shade: 0 })
        b.box(0.12, 0.42, 0.1, '#f2e6c4', { x: -0.02, z: -0.1 })
        for (const [x, c] of [[-0.24, '#4f97c9'], [0.17, '#e58a76'], [0.27, '#f0c04f']] as const) {
          b.box(0.09, 0.1, 0.09, c, { x, y: 0.36, z: -0.25 })
          b.gable(0.1, 0.11, 0.04, PAL.tile, { x, y: 0.46, z: -0.25 })
        }
        b.box(0.24, 0.07, 0.12, '#f7efd8', { x: 0.2, z: 0.18 })
        b.hip(0.27, 0.15, 0.05, 0.12, PAL.tile, { x: 0.2, y: 0.07, z: 0.18 })
        break
      }
      case 'teatro_amazonas': {
        // Fachada rosa, colunata e a cúpula verde, amarela e azul
        b.box(0.66, 0.06, 0.5, '#e9dcc0')
        b.box(0.54, 0.24, 0.36, '#e39a92', { y: 0.06 })
        b.box(0.57, 0.025, 0.39, '#fff6e6', { y: 0.3 })
        b.box(0.24, 0.3, 0.1, '#e39a92', { y: 0.06, z: 0.2 })
        for (let i = 0; i < 4; i += 1) b.cyl(0.014, 0.016, 0.22, 6, '#fff6e6', { x: -0.09 + i * 0.06, y: 0.06, z: 0.265 })
        b.gable(0.1, 0.28, 0.08, '#fff6e6', { y: 0.36, z: 0.21, ry: Math.PI / 2 })
        for (const x of [-0.2, 0.2]) for (const y of [0.1, 0.2]) b.box(0.05, 0.065, 0.012, '#fff6e6', { x, y, z: 0.182 })
        b.cyl(0.17, 0.18, 0.1, 14, '#fff6e6', { y: 0.32, z: -0.03 })
        b.dome(0.19, '#2f8f5b', { y: 0.42, z: -0.03, sy: 1.05, sides: 14 })
        for (let i = 0; i < 7; i += 1) {
          const a = (i / 7) * Math.PI * 2
          b.rod([Math.cos(a) * 0.19, 0.44, -0.03 + Math.sin(a) * 0.19], [Math.cos(a) * 0.1, 0.6, -0.03 + Math.sin(a) * 0.1], 0.014, i % 2 ? '#f0c23a' : '#2f6fb0')
        }
        b.cyl(0.03, 0.04, 0.07, 8, '#fff6e6', { y: 0.6, z: -0.03 })
        b.cone(0.035, 0.08, 8, PAL.gold, { y: 0.67, z: -0.03 })
        break
      }
      case 'madeira_mamore': {
        // Locomotiva sobre a ponte de trilhos no meio da mata
        for (const [x, z, s] of [[-0.3, -0.22, 1], [-0.1, -0.29, 1.25], [0.13, -0.27, 1.05], [0.31, -0.18, 0.85]] as const) {
          b.cyl(0.018 * s, 0.025 * s, 0.2 * s, 5, PAL.woodDark, { x, z })
          b.ball(0.1 * s, PAL.leafDark, { x, y: 0.15 * s, z, detail: 5, smooth: false })
        }
        b.box(0.8, 0.03, 0.17, '#a08e74', { z: 0.08 })
        for (let i = 0; i < 9; i += 1) b.box(0.035, 0.018, 0.17, PAL.woodDark, { x: -0.36 + i * 0.09, y: 0.03, z: 0.08 })
        for (const z of [0.03, 0.13]) b.box(0.8, 0.018, 0.014, '#c3c7ca', { y: 0.045, z })
        b.cyl(0.075, 0.075, 0.32, 12, '#2d3338', { x: 0.06, y: 0.0, z: 0.08, rz: Math.PI / 2, smooth: true })
        break
      }
      case 'usina_itaipu': {
        // Barragem de gravidade com vertedouro e condutos brancos
        b.box(0.78, 0.2, 0.2, '#3f9ab8', { z: -0.27, shade: 0.2 })
        b.prism([[-0.05, 0.42], [0.04, 0.42], [0.2, 0], [-0.08, 0]], 0.8, '#cfcec4', { z: -0.1 })
        b.box(0.8, 0.03, 0.12, '#e9e7dc', { y: 0.42, z: -0.105 })
        for (let i = 0; i < 6; i += 1) {
          const x = -0.32 + i * 0.105
          b.rod([x, 0.38, -0.045], [x, 0.03, 0.13], 0.034, '#fbfaf4', 8)
        }
        b.prism([[0.0, 0.36], [0.05, 0.36], [0.26, 0.02], [0.1, 0.02]], 0.13, '#eaf8fc', { x: 0.32, z: -0.08, shade: 0 })
        b.box(0.78, 0.018, 0.22, PAL.water, { z: 0.28, shade: 0 })
        b.box(0.5, 0.09, 0.08, '#b9b8ae', { x: -0.1, z: 0.17 })
        b.ball(0.045, '#ffffff', { x: 0.32, z: 0.21, detail: 5, shade: 0 })
        b.ball(0.035, '#ffffff', { x: 0.26, z: 0.24, detail: 5, shade: 0 })
        for (const x of [-0.25, 0.05]) {
          b.rod([x - 0.03, 0.45, -0.1], [x, 0.64, -0.1], 0.007, PAL.iron)
          b.rod([x + 0.03, 0.45, -0.1], [x, 0.64, -0.1], 0.007, PAL.iron)
          b.box(0.13, 0.01, 0.01, PAL.iron, { x, y: 0.58, z: -0.1 })
        }
        break
      }
      case 'plano_piloto': {
        // Congresso: torres gêmeas, cúpula e cuia sobre a laje, espelho d'água
        b.box(0.78, 0.02, 0.62, '#b85f3a')
        b.box(0.5, 0.014, 0.12, PAL.water, { y: 0.02, z: 0.23, shade: 0 })
        b.box(0.74, 0.08, 0.26, '#fbfaf5', { y: 0.02, z: 0 })
        b.box(0.7, 0.035, 0.264, PAL.glassDark, { y: 0.04, z: 0, shade: 0 })
        for (const x of [-0.045, 0.045]) {
          b.box(0.065, 0.56, 0.12, '#fbfaf5', { x, y: 0.02, z: -0.2 })
          b.box(0.055, 0.5, 0.126, PAL.glassDark, { x, y: 0.05, z: -0.2, shade: 0.4 })
        }
        b.box(0.03, 0.03, 0.09, '#fbfaf5', { y: 0.32, z: -0.2 })
        b.dome(0.11, '#ffffff', { x: -0.23, y: 0.1, sy: 0.62, sides: 14 })
        b.dome(0.14, '#ffffff', { x: 0.23, y: 0.1, sy: 0.55, up: true, sides: 14 })
        break
      }
      default: {
        b.cyl(0.05, 0.11, 0.5, 4, '#efe2c0')
        b.cone(0.08, 0.14, 4, PAL.gold, { y: 0.5 })
      }
    }
    if (id === 'madeira_mamore') {
      // Detalhes da locomotiva em cima do trilho
      b.box(0.15, 0.17, 0.15, '#9c2f28', { x: -0.17, y: 0.09, z: 0.08 })
      b.box(0.19, 0.022, 0.18, '#2d3338', { x: -0.17, y: 0.26, z: 0.08 })
      b.box(0.08, 0.06, 0.156, PAL.window, { x: -0.17, y: 0.17, z: 0.08, shade: 0 })
      b.cyl(0.05, 0.026, 0.15, 9, '#2d3338', { x: 0.16, y: 0.22, z: 0.08 })
      b.dome(0.036, PAL.gold, { x: 0.04, y: 0.225, z: 0.08, sides: 8 })
      b.prism([[-0.07, 0], [0.07, 0], [0, 0.09]], 0.05, '#9c2f28', { x: 0.25, y: 0.055, z: 0.08 })
      for (const x of [-0.18, -0.07, 0.05, 0.15]) for (const z of [0.0, 0.16]) b.cyl(0.044, 0.044, 0.016, 10, '#9c2f28', { x, y: 0.098, z, rx: Math.PI / 2 })
      b.ball(0.06, '#f4efe6', { x: 0.14, y: 0.38, z: 0.07, detail: 5, shade: 0.2 })
      b.ball(0.08, '#fbf7ee', { x: 0.06, y: 0.45, z: 0.05, detail: 5, shade: 0.2 })
    }
  })
}
