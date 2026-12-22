import type { DistrictType, ImprovementType } from '../../core/types'
import type { ModelBuilder } from './ModelBuilder'
import { PAL } from './ModelBuilder'

/**
 * Distritos e melhorias de terreno em escala de maquete: ocupam o hexágono (raio útil ~0,72).
 * Regra de composição: o que é ALTO fica no fundo (-Z) e nas laterais; o centro e a frente só têm coisa
 * baixa, para a peça de uma unidade parada ali continuar legível.
 */

export type BuildEra = 'antiga' | 'moderna'

export function buildEraFor(era: number): BuildEra {
  return era >= 5 ? 'moderna' : 'antiga'
}

function flag(b: ModelBuilder, x: number, z: number, h: number, primary: string, secondary: string): void {
  b.cyl(0.012, 0.016, h, 5, PAL.woodDark, { x, z })
  b.box(0.2, 0.13, 0.014, primary, { x: x + 0.105, y: h - 0.15, z, shade: 0.2 })
  b.box(0.2, 0.035, 0.018, secondary, { x: x + 0.105, y: h - 0.105, z, shade: 0 })
}

function crate(b: ModelBuilder, x: number, z: number, s = 0.08, color: string = PAL.woodLight): void {
  b.box(s, s, s, color, { x, z, ry: x * 5 })
}

function rows(b: ModelBuilder, color: string, h: number, opts: { x0: number; x1: number; z0: number; z1: number; n: number; soil?: string }): void {
  const w = opts.x1 - opts.x0
  b.box(w + 0.06, 0.014, opts.z1 - opts.z0 + 0.08, opts.soil ?? '#8d6238', { x: (opts.x0 + opts.x1) / 2, z: (opts.z0 + opts.z1) / 2 })
  for (let i = 0; i < opts.n; i += 1) {
    const z = opts.z0 + ((i + 0.5) / opts.n) * (opts.z1 - opts.z0)
    const clumps = Math.round(w / 0.1)
    for (let k = 0; k < clumps; k += 1) b.cone(0.036, h * (0.85 + ((i * 3 + k * 5) % 4) * 0.08), 5, color, { x: opts.x0 + ((k + 0.5) / clumps) * w, y: 0.01, z })
  }
}

export function buildDistrict(b: ModelBuilder, type: DistrictType, era: BuildEra, primary: string, secondary: string): void {
  const modern = era === 'moderna'
  // Terreiro comum, com meio-fio na cor do estado: separa distrito de melhoria à primeira vista
  b.cyl(0.79, 0.81, 0.022, 6, primary, { shade: 0.2 })
  b.cyl(0.74, 0.75, 0.034, 6, modern ? '#bdbbb2' : '#cdb287', { shade: 0.2 })
  b.at(0, 0.03, 0, 0, 1, () => {
    switch (type) {
      case 'engenho': {
        if (modern) {
          b.box(0.62, 0.24, 0.3, '#e4dcc8', { z: -0.36 })
          b.gable(0.66, 0.36, 0.13, '#7f9a6b', { y: 0.24, z: -0.36 })
          for (const x of [0.36, 0.52]) {
            b.cyl(0.085, 0.085, 0.46, 10, '#e6e9e6', { x, z: -0.12 })
            b.dome(0.088, primary, { x, y: 0.46, z: -0.12 })
          }
        } else {
          b.box(0.5, 0.2, 0.28, PAL.lime, { x: -0.06, z: -0.36 })
          b.hip(0.62, 0.4, 0.18, 0.26, PAL.tile, { x: -0.06, y: 0.2, z: -0.36 })
          b.box(0.08, 0.46, 0.08, PAL.brick, { x: 0.13, z: -0.44 })
          // Roda d'água
          b.cyl(0.19, 0.19, 0.05, 14, PAL.wood, { x: 0.36, y: 0.13, z: -0.3, rx: Math.PI / 2 })
          for (let i = 0; i < 8; i += 1) {
            const a = (i / 8) * Math.PI * 2
            b.box(0.05, 0.03, 0.1, PAL.woodDark, { x: 0.36 + Math.cos(a) * 0.19, y: 0.16 + Math.sin(a) * 0.19, z: -0.3, rz: a })
          }
          b.box(0.3, 0.012, 0.16, PAL.water, { x: 0.45, z: -0.27, shade: 0 })
        }
        rows(b, '#9cc24a', 0.13, { x0: -0.56, x1: -0.22, z0: -0.04, z1: 0.36, n: 4 })
        rows(b, '#9cc24a', 0.13, { x0: 0.24, x1: 0.56, z0: 0.02, z1: 0.36, n: 3 })
        break
      }
      case 'porto': {
        b.box(0.94, 0.014, 0.5, PAL.water, { z: 0.24, shade: 0 })
        b.box(0.56, 0.2, 0.24, modern ? '#cfd3d0' : '#e9d9b4', { x: -0.1, z: -0.4 })
        if (modern) b.barrel(0.6, 0.15, '#5f86a0', { x: -0.1, y: 0.19, z: -0.4, sy: 0.7 })
        else b.hip(0.66, 0.34, 0.14, 0.34, PAL.tile, { x: -0.1, y: 0.2, z: -0.4 })
        b.box(0.9, 0.05, 0.16, modern ? PAL.concrete : PAL.wood, { z: -0.1 })
        b.box(0.16, 0.05, 0.42, modern ? PAL.concrete : PAL.woodLight, { x: -0.36, z: 0.14 })
        const beam = modern ? '#e8a92e' : PAL.wood
        b.box(0.05, 0.5, 0.05, beam, { x: 0.38, z: -0.2 })
        b.rod([0.38, 0.5, -0.2], [0.22, 0.56, 0.16], 0.02, beam)
        b.rod([0.23, 0.55, 0.13], [0.23, 0.3, 0.13], 0.006, PAL.ironDark)
        crate(b, 0.23, 0.13, 0.09, secondary)
        b.at(0.46, 0.01, 0.2, 0.1, 1, () => {
          b.hull(0.42, 0.16, 0.1, modern ? '#a33a2c' : PAL.woodDark, { deck: PAL.woodLight })
          if (modern) {
            b.box(0.09, 0.1, 0.09, '#fbf7ea', { y: 0.1, z: -0.11 })
            b.box(0.08, 0.05, 0.1, '#3f82b0', { y: 0.1, z: 0.03 })
          } else {
            b.cyl(0.01, 0.012, 0.36, 5, PAL.wood, { y: 0.08 })
            b.raw([[0, 0.42, 0], [0, 0.14, -0.02], [0, 0.14, 0.19]], '#fff3d6', { shade: 0.2 })
          }
        })
        for (const [x, z] of [[-0.46, -0.12], [-0.12, -0.12], [0.02, -0.08]] as const) crate(b, x, z, 0.075, modern ? '#5a9a4c' : PAL.woodLight)
        break
      }
      case 'quartel': {
        if (modern) {
          b.box(0.5, 0.18, 0.24, '#8a9468', { x: -0.14, z: -0.4 })
          b.barrel(0.54, 0.15, '#68764c', { x: -0.14, y: 0.17, z: -0.4, sy: 0.75 })
          b.cyl(0.008, 0.014, 0.6, 5, '#d8dadb', { x: 0.52, z: -0.12 })
          b.dome(0.09, '#e8ecec', { x: 0.44, y: 0.2, z: -0.34, up: true })
          b.box(0.12, 0.2, 0.12, PAL.concrete, { x: 0.44, z: -0.34 })
        } else {
          b.box(0.6, 0.2, 0.2, '#efdcb2', { x: -0.06, z: -0.42 })
          for (let i = 0; i < 5; i += 1) b.box(0.055, 0.12, 0.012, PAL.window, { x: -0.28 + i * 0.11, z: -0.316 })
          b.hip(0.68, 0.3, 0.13, 0.42, primary, { x: -0.06, y: 0.2, z: -0.42 })
          b.cyl(0.09, 0.11, 0.42, 8, PAL.stone, { x: 0.46, z: -0.3 })
          b.cyl(0.12, 0.12, 0.05, 8, PAL.stoneDark, { x: 0.46, y: 0.42, z: -0.3 })
        }
        // Barracas de campanha e bonecos de treino
        for (const [x, z] of [[-0.52, 0.04], [-0.46, 0.26]] as const) b.gable(0.2, 0.19, 0.15, modern ? '#7c8658' : '#f3e6c6', { x, z, ry: 0.5 })
        for (const [x, z] of [[0.46, 0.08], [0.4, 0.28]] as const) {
          b.cyl(0.014, 0.014, 0.18, 5, PAL.woodDark, { x, z })
          b.box(0.13, 0.022, 0.022, PAL.woodDark, { x, y: 0.11, z })
          b.ball(0.035, '#d9b45a', { x, y: 0.15, z, detail: 5 })
        }
        flag(b, 0.2, -0.26, 0.56, primary, secondary)
        break
      }
      case 'oficina': {
        if (modern) {
          b.box(0.66, 0.2, 0.36, PAL.brick, { x: -0.06, z: -0.32 })
          for (let i = 0; i < 4; i += 1) b.prism([[-0.18, 0], [0.18, 0], [-0.18, 0.13]], 0.16, i % 2 ? '#7f8a90' : '#98a3a8', { x: -0.3 + i * 0.16, y: 0.2, z: -0.32 })
          b.box(0.5, 0.06, 0.012, PAL.glass, { x: -0.06, y: 0.08, z: -0.137, shade: 0 })
          for (const [x, h] of [[0.4, 0.7], [0.53, 0.56]] as const) {
            b.cyl(0.04, 0.055, h, 9, PAL.brick, { x, z: -0.26 })
            b.cyl(0.045, 0.045, 0.05, 9, '#f3ead8', { x, y: h - 0.12, z: -0.26 })
          }
          b.cyl(0.08, 0.08, 0.13, 10, '#8f9aa0', { x: 0.48, z: 0.06 })
        } else {
          b.box(0.42, 0.2, 0.28, '#b78a5c', { x: -0.14, z: -0.36 })
          b.gable(0.5, 0.4, 0.18, PAL.tileDark, { x: -0.14, y: 0.2, z: -0.36 })
          b.box(0.16, 0.52, 0.16, PAL.stoneDark, { x: 0.22, z: -0.38 })
          b.box(0.19, 0.04, 0.19, PAL.stone, { x: 0.22, y: 0.52, z: -0.38 })
          b.box(0.1, 0.1, 0.02, '#ff9a3c', { x: 0.22, y: 0.02, z: -0.295, shade: 0 })
          b.cyl(0.05, 0.06, 0.07, 7, PAL.woodDark, { x: 0.42, z: -0.08 })
          b.prism([[-0.03, 0], [0.03, 0], [0.04, 0.05], [-0.04, 0.05]], 0.13, PAL.iron, { x: 0.42, y: 0.07, z: -0.08 })
        }
        for (let i = 0; i < 5; i += 1) b.cyl(0.03, 0.03, 0.26, 6, i % 2 ? PAL.wood : PAL.woodLight, { x: -0.5 + (i % 3) * 0.06 + (i > 2 ? 0.03 : 0), y: -0.1 + (i > 2 ? 0.05 : 0), z: 0.1, rx: Math.PI / 2 })
        b.cone(0.1, 0.09, 7, '#4a4a4e', { x: 0.44, z: 0.24 })
        break
      }
      case 'liceu': {
        b.box(0.72, 0.05, 0.38, PAL.stone, { z: -0.32 })
        b.box(0.6, 0.24, 0.26, modern ? '#e9e6dc' : '#f6e3bd', { y: 0.05, z: -0.35 })
        for (let i = 0; i < 7; i += 1) b.cyl(0.018, 0.021, 0.24, 7, '#fffaf0', { x: -0.27 + i * 0.09, y: 0.05, z: -0.175 })
        b.box(0.66, 0.03, 0.36, '#fffaf0', { y: 0.29, z: -0.31 })
        if (modern) {
          b.cyl(0.13, 0.14, 0.08, 12, '#e9e6dc', { y: 0.32, z: -0.34 })
          b.dome(0.15, '#5f93b0', { y: 0.4, z: -0.34, sides: 12 })
          b.box(0.03, 0.03, 0.2, '#fffaf0', { x: 0.03, y: 0.5, z: -0.28, rx: -0.6 })
        } else {
          b.gable(0.3, 0.3, 0.12, '#3f6fa8', { y: 0.32, z: -0.2, ry: Math.PI / 2 })
          b.hip(0.64, 0.3, 0.12, 0.4, '#3f6fa8', { y: 0.32, z: -0.36 })
          b.box(0.08, 0.2, 0.08, '#f6e3bd', { y: 0.36, z: -0.38 })
          b.cone(0.07, 0.1, 4, secondary, { y: 0.56, z: -0.38, ry: Math.PI / 4 })
        }
        // Jardim botânico em canteiros
        for (const x of [-0.46, 0.46]) {
          b.box(0.22, 0.02, 0.36, '#7fae4a', { x, z: 0.12 })
          for (const z of [0.0, 0.13, 0.25]) b.ball(0.05, z === 0.13 ? '#d9628a' : PAL.leafDark, { x, y: 0.015, z, detail: 5 })
          b.cyl(0.012, 0.018, 0.24, 5, PAL.wood, { x: x * 1.18, z: -0.1 })
          for (let i = 0; i < 5; i += 1) {
            const a = (i / 5) * Math.PI * 2
            b.rod([x * 1.18, 0.24, -0.1], [x * 1.18 + Math.cos(a) * 0.1, 0.21, -0.1 + Math.sin(a) * 0.1], 0.02, PAL.leaf, 4, 0.004)
          }
        }
        break
      }
      default:
        b.box(0.3, 0.2, 0.3, PAL.lime)
    }
  })
}

export function buildImprovement(b: ModelBuilder, type: ImprovementType, era: BuildEra): void {
  const modern = era === 'moderna'
  switch (type) {
    case 'roca': {
      // Mandioca e milho em leiras, com rancho de palha
      rows(b, '#86bb3c', 0.13, { x0: -0.58, x1: -0.04, z0: 0.02, z1: 0.44, n: 4 })
      rows(b, '#d5c03e', 0.15, { x0: 0.1, x1: 0.58, z0: 0.06, z1: 0.42, n: 3 })
      for (const [x, z] of [[-0.12, -0.46], [0.12, -0.46], [-0.12, -0.3], [0.12, -0.3]] as const) b.cyl(0.014, 0.014, 0.17, 5, PAL.woodDark, { x: x - 0.22, z })
      b.gable(0.36, 0.32, 0.17, PAL.thatch, { x: -0.22, y: 0.16, z: -0.38 })
      break
    }
    case 'fazenda': {
      rows(b, '#e0b93c', 0.12, { x0: -0.6, x1: -0.1, z0: 0.0, z1: 0.46, n: 5, soil: '#a87a3e' })
      rows(b, '#7fae3e', 0.1, { x0: 0.08, x1: 0.58, z0: 0.04, z1: 0.44, n: 4 })
      b.box(0.34, 0.2, 0.24, modern ? '#c4473a' : PAL.lime, { x: -0.22, z: -0.4 })
      b.gable(0.42, 0.34, 0.16, modern ? '#e9e6dc' : PAL.tile, { x: -0.22, y: 0.2, z: -0.4 })
      b.box(0.09, 0.13, 0.012, PAL.woodDark, { x: -0.22, z: -0.275 })
      if (modern) {
        b.cyl(0.08, 0.08, 0.36, 10, '#dfe3e0', { x: 0.16, z: -0.42 })
        b.dome(0.084, '#b8c0c0', { x: 0.16, y: 0.36, z: -0.42 })
      } else {
        // Cata-vento
        b.cyl(0.012, 0.03, 0.42, 4, PAL.wood, { x: 0.2, z: -0.4 })
        for (let i = 0; i < 4; i += 1) b.box(0.034, 0.26, 0.01, '#fff3d6', { x: 0.2, y: 0.29, z: -0.375, rz: (i * Math.PI) / 4, shade: 0 })
      }
      break
    }
    case 'curral': {
      // Cerca, cocho e gado
      const n = 14
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2 + 0.2
        const c = ((i + 1) / n) * Math.PI * 2 + 0.2
        b.cyl(0.018, 0.02, 0.17, 5, PAL.woodDark, { x: Math.cos(a) * 0.6, z: Math.sin(a) * 0.52 })
        if (i !== 3) for (const y of [0.07, 0.135]) b.rod([Math.cos(a) * 0.6, y, Math.sin(a) * 0.52], [Math.cos(c) * 0.6, y, Math.sin(c) * 0.52], 0.011, PAL.woodLight, 4)
      }
      const cow = (x: number, z: number, r: number, body: string): void => {
        b.at(x, 0, z, r, 1, () => {
          for (const lx of [-0.035, 0.035]) for (const lz of [-0.07, 0.06]) b.cyl(0.013, 0.013, 0.07, 4, '#4a3526', { x: lx, z: lz })
          b.box(0.1, 0.095, 0.21, body, { y: 0.06 })
          b.ball(0.04, body, { y: 0.13, z: 0.05, detail: 5 })
          b.box(0.062, 0.07, 0.08, body, { y: 0.11, z: 0.13 })
          b.rod([-0.03, 0.175, 0.13], [-0.075, 0.215, 0.14], 0.009, '#f4ead2', 4)
          b.rod([0.03, 0.175, 0.13], [0.075, 0.215, 0.14], 0.009, '#f4ead2', 4)
        })
      }
      cow(-0.34, 0.02, 0.9, '#f4ead9')
      cow(0.36, -0.08, -0.7, '#a8623a')
      cow(0.02, -0.33, 1.7, '#e9d8bd')
      b.box(0.2, 0.05, 0.07, PAL.wood, { x: 0.36, z: 0.2 })
      break
    }
    case 'engenho': {
      rows(b, '#9ccb4c', 0.17, { x0: -0.6, x1: -0.16, z0: -0.02, z1: 0.42, n: 4 })
      rows(b, '#9ccb4c', 0.17, { x0: 0.2, x1: 0.6, z0: 0.04, z1: 0.4, n: 3 })
      b.box(0.36, 0.18, 0.24, PAL.lime, { x: -0.08, z: -0.42 })
      b.hip(0.46, 0.34, 0.15, 0.2, PAL.tile, { x: -0.08, y: 0.18, z: -0.42 })
      b.box(0.075, 0.42, 0.075, PAL.brick, { x: 0.2, z: -0.44 })
      b.cyl(0.13, 0.13, 0.04, 12, PAL.wood, { x: -0.36, y: 0.12, z: -0.32, rx: Math.PI / 2 })
      break
    }
    case 'mina': {
      // Boca de galeria no morro, trilho e vagonete
      b.cone(0.42, 0.42, 7, '#8c8479', { x: -0.06, z: -0.36 })
      b.cone(0.26, 0.28, 6, '#a39a8b', { x: 0.3, z: -0.36 })
      b.box(0.17, 0.19, 0.06, '#211b17', { x: -0.06, z: -0.045, shade: 0 })
      for (const x of [-0.16, 0.04]) b.box(0.035, 0.21, 0.09, PAL.wood, { x, z: -0.03 })
      b.box(0.27, 0.04, 0.1, PAL.woodLight, { x: -0.06, y: 0.2, z: -0.03 })
      for (const x of [-0.11, -0.01]) b.box(0.014, 0.014, 0.5, '#b7bcc0', { x, z: 0.24 })
      for (let i = 0; i < 6; i += 1) b.box(0.16, 0.008, 0.028, PAL.woodDark, { x: -0.06, z: 0.03 + i * 0.085 })
      b.box(0.13, 0.09, 0.15, PAL.iron, { x: -0.06, y: 0.035, z: 0.33 })
      b.cone(0.065, 0.06, 6, '#c9a94a', { x: -0.06, y: 0.115, z: 0.33 })
      b.cone(0.13, 0.12, 6, '#6d665c', { x: 0.42, z: 0.12 })
      if (modern) {
        for (const x of [0.2, 0.4]) b.rod([x, 0.1, -0.2], [0.3, 0.62, -0.26], 0.018, PAL.iron)
        b.cyl(0.07, 0.07, 0.025, 12, PAL.ironDark, { x: 0.3, y: 0.6, z: -0.24, rx: Math.PI / 2 })
      }
      break
    }
    case 'garimpo': {
      // Barranco cavado, água barrenta, calha e ouro
      b.cyl(0.4, 0.44, 0.03, 9, '#b98a4a', { x: -0.06, z: 0.06 })
      b.cyl(0.27, 0.27, 0.036, 9, '#9c8a52', { x: -0.06, z: 0.06, shade: 0 })
      b.prism([[-0.07, 0], [0.07, 0], [0.05, 0.03], [-0.05, 0.03]], 0.52, PAL.woodLight, { x: 0.34, y: 0.13, z: -0.12, rz: -0.32 })
      for (const [x, h] of [[0.16, 0.18], [0.5, 0.07]] as const) b.cyl(0.014, 0.014, h, 5, PAL.woodDark, { x, z: -0.12 })
      for (const [x, z, s] of [[-0.46, -0.28, 1], [-0.3, -0.4, 1.2], [-0.12, -0.44, 0.9]] as const) b.cone(0.15 * s, 0.17 * s, 6, '#c0935a', { x, z })
      for (const [x, z] of [[-0.4, -0.18], [-0.24, -0.28], [0.5, 0.06], [0.42, 0.14]] as const) b.ball(0.034, '#ffcf3a', { x, y: 0.03, z, detail: 4, smooth: false, shade: 0.2 })
      b.gable(0.26, 0.24, 0.17, '#e8dcc0', { x: 0.36, z: -0.42 })
      break
    }
    case 'seringal': {
      // Seringueiras com corte em espiral e tigela, e a casa de defumação
      for (const [x, z, s] of [[-0.48, -0.26, 1], [-0.14, -0.5, 1.15], [0.24, -0.44, 1.05], [0.54, -0.14, 0.95], [-0.54, 0.16, 0.85]] as const) {
        b.at(x, 0, z, x * 3, s, () => {
          b.cyl(0.032, 0.046, 0.4, 7, '#b9a58a')
          b.rod([-0.03, 0.24, 0.032], [0.032, 0.17, 0.032], 0.008, '#fdf8ec', 4)
          b.rod([-0.03, 0.18, 0.036], [0.034, 0.11, 0.034], 0.008, '#fdf8ec', 4)
          b.cyl(0.026, 0.018, 0.03, 6, '#8d9296', { x: 0.03, y: 0.075, z: 0.055 })
          b.ball(0.15, PAL.leafDark, { y: 0.34, detail: 5, smooth: false, sy: 0.8 })
          b.ball(0.1, '#4f8a3a', { x: 0.08, y: 0.4, z: 0.03, detail: 5, smooth: false })
        })
      }
      b.box(0.18, 0.11, 0.15, PAL.wood, { x: 0.46, z: 0.22 })
      b.gable(0.25, 0.24, 0.12, PAL.thatch, { x: 0.46, y: 0.11, z: 0.22 })
      for (const x of [-0.16, -0.06]) b.ball(0.045, '#3d3430', { x: x - 0.3, z: 0.38, detail: 5 })
      break
    }
    case 'serraria': {
      b.box(0.44, 0.02, 0.3, '#c9a468', { x: -0.06, z: -0.34 })
      for (const x of [-0.26, 0.14]) for (const z of [-0.46, -0.22]) b.cyl(0.018, 0.018, 0.23, 5, PAL.woodDark, { x, z })
      b.gable(0.54, 0.4, 0.15, modern ? '#8f9aa0' : PAL.woodLight, { x: -0.06, y: 0.22, z: -0.34 })
      b.box(0.34, 0.06, 0.1, PAL.wood, { x: -0.06, y: 0.02, z: -0.26 })
      b.cyl(0.085, 0.085, 0.012, 14, '#d5dade', { x: -0.02, y: 0.09, z: -0.26, rx: Math.PI / 2 })
      // Toras empilhadas e tábuas
      for (const [dx, y] of [[-0.08, 0], [0, 0], [0.08, 0], [-0.04, 0.066], [0.04, 0.066], [0, 0.132]] as const) b.cyl(0.04, 0.04, 0.32, 8, y ? '#a87040' : '#915e33', { x: 0.44 + dx, y: y - 0.12, z: 0.06, rx: Math.PI / 2 })
      for (let i = 0; i < 4; i += 1) b.box(0.28, 0.02, 0.1, i % 2 ? '#e0b878' : '#cfa463', { x: -0.44, y: i * 0.022, z: 0.18, ry: 0.4 })
      for (const [x, z] of [[-0.5, -0.12], [-0.2, 0.4], [0.2, 0.42]] as const) b.cyl(0.045, 0.055, 0.05, 7, '#c79a5e', { x, z })
      break
    }
    case 'salina': {
      // Tanques de evaporação e montes de sal
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 2; j += 1) {
        const x = -0.4 + i * 0.4
        const z = 0.05 + j * 0.27
        b.box(0.37, 0.03, 0.25, '#d9c9a4', { x, z })
        b.box(0.32, 0.034, 0.2, ['#8fd0dc', '#f0c4c4', '#c4e6ea'][(i + j) % 3]!, { x, z, shade: 0 })
      }
      for (const [x, z, s] of [[-0.42, -0.34, 1], [-0.1, -0.42, 1.25], [0.24, -0.34, 0.95]] as const) b.cone(0.16 * s, 0.22 * s, 9, '#ffffff', { x, z, shade: 0.35 })
      b.cyl(0.012, 0.03, 0.34, 4, PAL.wood, { x: 0.52, z: -0.3 })
      for (let i = 0; i < 4; i += 1) b.box(0.03, 0.24, 0.01, '#fff3d6', { x: 0.52, y: 0.22, z: -0.275, rz: (i * Math.PI) / 4, shade: 0 })
      break
    }
    case 'poco_petroleo': {
      b.box(0.5, 0.02, 0.36, '#8d8474', { x: -0.1, z: -0.28 })
      // Torre treliçada
      const top: [number, number, number] = [-0.24, 0.74, -0.36]
      for (const [dx, dz] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]] as const) b.rod([-0.24 + dx, 0, -0.36 + dz], [top[0] + dx * 0.2, top[1], top[2] + dz * 0.2], 0.015, PAL.ironDark, 4)
      for (const [y, s] of [[0.2, 0.2], [0.4, 0.14], [0.58, 0.09]] as const) b.box(s, 0.016, s, '#c4473a', { x: -0.24, y, z: -0.36 })
      b.box(0.09, 0.05, 0.09, '#e0a52e', { x: -0.24, y: 0.72, z: -0.36 })
      // Cavalo de pau
      b.at(0.3, 0, -0.08, -0.5, 1, () => {
        b.box(0.34, 0.025, 0.13, PAL.ironDark)
        b.rod([-0.06, 0.02, 0], [0, 0.23, 0], 0.017, '#c4473a')
        b.rod([0.06, 0.02, 0], [0, 0.23, 0], 0.017, '#c4473a')
        b.rod([-0.17, 0.2, 0], [0.18, 0.27, 0], 0.021, '#e0a52e')
        b.box(0.07, 0.11, 0.05, '#e0a52e', { x: 0.2, y: 0.21 })
        b.rod([0.22, 0.22, 0], [0.22, 0.02, 0], 0.006, PAL.ironDark, 4)
        b.cyl(0.055, 0.055, 0.05, 10, PAL.iron, { x: -0.15, y: 0.07, rx: Math.PI / 2 })
      })
      for (const [x, z] of [[-0.5, 0.16], [-0.38, 0.24]] as const) b.cyl(0.05, 0.05, 0.12, 9, '#2f3338', { x, z })
      break
    }
    case 'forte_isolado': {
      b.cyl(0.5, 0.56, 0.05, 5, '#b3a488', { ry: Math.PI })
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 2
        const c = ((i + 1) / 5) * Math.PI * 2 + Math.PI / 2
        const ax = Math.cos(a) * 0.56
        const az = Math.sin(a) * 0.56
        const cx = Math.cos(c) * 0.56
        const cz = Math.sin(c) * 0.56
        b.cyl(0.11, 0.135, 0.27, 5, '#d5c8ab', { x: ax, z: az })
        b.at((ax + cx) / 2, 0, (az + cz) / 2, -Math.atan2(cz - az, cx - ax), 1, () => {
          b.box(Math.hypot(cx - ax, cz - az) - 0.14, 0.2, 0.09, '#c4b697')
          for (const x of [-0.14, 0, 0.14]) b.box(0.07, 0.045, 0.1, '#e4d9c0', { x, y: 0.2 })
        })
        b.cyl(0.03, 0.036, 0.08, 6, PAL.lime, { x: ax, y: 0.27, z: az })
        b.dome(0.04, PAL.tile, { x: ax, y: 0.35, z: az, sides: 6 })
      }
      b.box(0.24, 0.16, 0.14, PAL.lime, { z: -0.3 })
      b.hip(0.3, 0.2, 0.09, 0.14, PAL.tile, { y: 0.16, z: -0.3 })
      break
    }
  }
}
