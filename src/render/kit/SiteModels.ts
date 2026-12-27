import type { FreePeopleType, MapGiftKind } from '../../core/types'
import { PAL, type ModelBuilder } from './ModelBuilder'

/**
 * Lugares do mapa que não são de nenhum Estado: povos livres, acampamentos de saqueadores e presentes de
 * exploração. Mesma linguagem das cidades (`CityModels`), uma geometria por lugar.
 */
const RED = '#a5392c'
const CREAM = '#efe2c4'

const fire = (b: ModelBuilder, x: number, z: number): void => {
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2
    b.ball(0.022, '#8c8479', { x: x + Math.cos(a) * 0.065, z: z + Math.sin(a) * 0.065, sy: 0.7, detail: 4 })
  }
  b.rod([x - 0.05, 0.01, z - 0.03], [x + 0.04, 0.045, z + 0.03], 0.012, PAL.woodDark)
  b.rod([x + 0.05, 0.01, z - 0.03], [x - 0.04, 0.045, z + 0.03], 0.012, PAL.woodDark)
  b.cone(0.034, 0.11, 5, '#f08a2c', { x, y: 0.02, z, shade: 0 })
  b.cone(0.018, 0.075, 5, '#ffd36b', { x: x + 0.012, y: 0.025, z: z + 0.012, shade: 0 })
}

const basket = (b: ModelBuilder, x: number, z: number, fruit: string): void => {
  b.cyl(0.05, 0.036, 0.06, 8, PAL.thatchDark, { x, z })
  for (const [dx, dz] of [[-0.018, 0], [0.018, 0.012], [0, -0.02]] as const) b.ball(0.02, fruit, { x: x + dx, y: 0.05, z: z + dz, detail: 4 })
}

export function buildFreePeople(b: ModelBuilder, type: FreePeopleType): void {
  if (type === 'missao') {
    // Capela caiada com cruzeiro no adro
    b.box(0.3, 0.27, 0.42, PAL.lime, { x: -0.06, z: -0.1 })
    b.at(-0.06, 0.27, -0.1, Math.PI / 2, 1, () => b.gable(0.48, 0.38, 0.17, PAL.tile))
    b.box(0.32, 0.4, 0.05, PAL.lime, { x: -0.06, z: 0.125 })
    b.at(-0.06, 0.4, 0.125, Math.PI / 2, 1, () => b.gable(0.05, 0.32, 0.11, PAL.lime))
    b.box(0.09, 0.16, 0.012, PAL.woodDark, { x: -0.06, z: 0.155 })
    b.box(0.07, 0.07, 0.012, '#3a4a55', { x: -0.06, y: 0.27, z: 0.155 })
    // Sineira ao lado
    b.box(0.12, 0.42, 0.12, PAL.lime, { x: 0.17, z: 0.08 })
    b.box(0.13, 0.08, 0.06, '#3b2c1f', { x: 0.17, y: 0.3, z: 0.08, shade: 0 })
    b.ball(0.024, '#c79a3a', { x: 0.17, y: 0.31, z: 0.115, detail: 5 })
    b.cone(0.1, 0.11, 4, PAL.tile, { x: 0.17, y: 0.42, z: 0.08, ry: Math.PI / 4 })
    b.box(0.13, 0.05, 0.13, '#b9ad97', { x: 0.36, z: 0.36 })
    b.box(0.026, 0.3, 0.026, PAL.wood, { x: 0.36, y: 0.05, z: 0.36 })
    b.box(0.14, 0.026, 0.026, PAL.wood, { x: 0.36, y: 0.25, z: 0.36 })
    b.at(-0.44, 0, 0.26, 0.5, 1, () => {
      b.box(0.2, 0.1, 0.16, '#b98a56')
      b.gable(0.26, 0.24, 0.11, PAL.thatch, { y: 0.1 })
    })
    return
  }
  if (type === 'quilombo') {
    // Paliçada com porteira, casas de pau a pique e roça no meio
    const n = 26
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2
      if (Math.abs(a - Math.PI / 2) < 0.3) continue
      const h = 0.17 + (i % 3) * 0.015
      b.cyl(0.02, 0.026, h, 5, i % 2 ? PAL.wood : PAL.woodDark, { x: Math.cos(a) * 0.6, z: Math.sin(a) * 0.55 })
      b.cone(0.02, 0.035, 5, PAL.woodLight, { x: Math.cos(a) * 0.6, y: h, z: Math.sin(a) * 0.55 })
    }
    for (const x of [-0.17, 0.17]) b.cyl(0.026, 0.03, 0.32, 6, PAL.woodDark, { x, z: 0.53 })
    b.box(0.42, 0.035, 0.05, PAL.wood, { y: 0.3, z: 0.53 })
    for (const [x, z, r, s] of [[-0.27, -0.13, 0.35, 1.1], [0.24, -0.2, -0.4, 1.15], [0.3, 0.17, -1.1, 0.85]] as const) {
      b.at(x, 0, z, r, s, () => {
        b.box(0.26, 0.13, 0.19, '#b07a48')
        b.box(0.07, 0.1, 0.012, PAL.woodDark, { z: 0.1 })
        b.gable(0.34, 0.29, 0.14, PAL.thatch, { y: 0.13 })
      })
    }
    // Mastro com a flâmula vermelha
    b.cyl(0.014, 0.018, 0.62, 5, PAL.woodDark, { x: -0.02, z: -0.3 })
    b.box(0.17, 0.09, 0.008, RED, { x: 0.075, y: 0.5, z: -0.3, shade: 0 })
    for (let i = 0; i < 4; i += 1) b.cone(0.03, 0.1, 5, '#7fae3e', { x: -0.36 + i * 0.075, z: 0.2 })
    fire(b, 0, 0.08)
    return
  }
  // Aldeia: maloca grande, ocas compridas e o terreiro
  b.cyl(0.54, 0.56, 0.014, 20, '#b99767', { shade: 0 })
  b.at(-0.06, 0, -0.17, 0, 1, () => {
    b.cyl(0.22, 0.25, 0.13, 12, PAL.thatchDark)
    b.cone(0.31, 0.3, 12, PAL.thatch, { y: 0.11 })
    b.cone(0.09, 0.1, 8, PAL.thatchDark, { y: 0.35 })
    b.box(0.09, 0.11, 0.03, '#3b2c1f', { z: 0.235, shade: 0 })
  })
  b.at(0.35, 0, 0.0, 1.15, 1, () => {
    b.barrel(0.32, 0.12, PAL.thatch, { sy: 1.35, sides: 8 })
    b.box(0.012, 0.1, 0.07, '#3b2c1f', { x: 0.16, shade: 0 })
  })
  b.at(-0.38, 0, 0.17, 0.7, 0.9, () => {
    b.barrel(0.3, 0.12, PAL.thatchDark, { sy: 1.3, sides: 8 })
    b.box(0.012, 0.1, 0.07, '#3b2c1f', { x: 0.15, shade: 0 })
  })
  // Mastros pintados de urucum e jenipapo
  for (const [x, z] of [[0.13, 0.3], [-0.12, 0.36]] as const) {
    b.cyl(0.02, 0.024, 0.3, 6, CREAM, { x, z })
    b.cyl(0.022, 0.024, 0.05, 6, RED, { x, y: 0.08, z, shade: 0 })
    b.cyl(0.021, 0.022, 0.05, 6, '#26201c', { x, y: 0.17, z, shade: 0 })
    b.cone(0.045, 0.07, 5, RED, { x, y: 0.29, z })
  }
  fire(b, 0.02, 0.2)
  basket(b, 0.3, 0.32, '#d9782f')
}

export function buildRaiderCamp(b: ModelBuilder): void {
  const canvas = '#6e2a22'
  const tent = (x: number, z: number, r: number, s: number): void => {
    b.at(x, 0, z, r, s, () => {
      b.gable(0.36, 0.34, 0.27, canvas)
      b.prism([[-0.06, 0], [0.06, 0], [0, 0.2]], 0.006, '#1b1411', { x: 0.182, shade: 0 })
      b.rod([-0.2, 0.265, 0], [0.22, 0.28, 0], 0.012, PAL.woodDark)
      for (const s2 of [-1, 1]) b.rod([0.18, 0, s2 * 0.16], [0.18, 0.3, s2 * -0.016], 0.011, PAL.woodDark)
    })
  }
  tent(-0.2, -0.14, 0.9, 1.15)
  tent(0.27, -0.12, 2.2, 0.95)
  // Estacas viradas para fora
  for (let i = 0; i < 9; i += 1) {
    const a = 0.45 + (i / 9) * Math.PI * 1.55 + Math.PI * 0.72
    b.rod([Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5], [Math.cos(a) * 0.63, 0.17, Math.sin(a) * 0.63], 0.02, PAL.wood, 5, 0.004)
  }
  // Estandarte preto rasgado
  b.cyl(0.014, 0.018, 0.72, 5, PAL.woodDark, { x: 0.02, z: -0.3 })
  b.rod([-0.08, 0.66, -0.3], [0.14, 0.66, -0.3], 0.01, PAL.woodDark)
  b.box(0.18, 0.2, 0.008, '#211c1a', { x: 0.03, y: 0.455, z: -0.3, shade: 0 })
  b.ball(0.034, CREAM, { x: 0.03, y: 0.54, z: -0.294, sz: 0.3, detail: 6, shade: 0 })
  b.box(0.036, 0.024, 0.008, CREAM, { x: 0.03, y: 0.522, z: -0.292, shade: 0 })
  fire(b, 0.04, 0.2)
  b.cyl(0.055, 0.055, 0.12, 9, PAL.wood, { x: -0.31, z: 0.24 })
  b.cyl(0.057, 0.057, 0.014, 9, PAL.iron, { x: -0.31, y: 0.08, z: 0.24 })
  b.box(0.13, 0.1, 0.11, PAL.woodLight, { x: 0.33, z: 0.22, ry: 0.4 })
}

export function buildGift(b: ModelBuilder, kind: MapGiftKind): void {
  const gold = '#d9a93f'
  if (kind === 'oferenda_mata') {
    // Laje de pedra com moringa, cuias e folhas
    b.cyl(0.3, 0.34, 0.07, 9, '#8d8a7a')
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * Math.PI * 2
      b.at(Math.cos(a) * 0.25, 0.07, Math.sin(a) * 0.25, -a, 1, () => b.cone(0.045, 0.17, 4, i % 2 ? '#3f8a45' : '#5ba34d', { rz: -1.25, x: 0.05 }))
    }
    b.ball(0.13, '#b4562f', { y: 0.07, sy: 0.95, detail: 10 })
    b.cyl(0.05, 0.075, 0.08, 10, '#b4562f', { y: 0.28 })
    b.cyl(0.068, 0.052, 0.025, 10, '#8f3f20', { y: 0.355 })
    b.cyl(0.133, 0.133, 0.022, 14, CREAM, { y: 0.185, shade: 0 })
    for (const [x, z, c] of [[0.19, 0.1, '#e0b13c'], [-0.17, 0.14, '#c9402f']] as const) {
      b.dome(0.062, '#7a4a28', { x, y: 0.07, z, up: true })
      for (const [dx, dz] of [[-0.02, 0], [0.02, 0.01], [0, -0.02]] as const) b.ball(0.024, c, { x: x + dx, y: 0.11, z: z + dz, detail: 4 })
    }
    return
  }
  if (kind === 'marco_navegador') {
    // Padrão de pedra com a cruz e uma arca encostada
    b.cyl(0.2, 0.24, 0.06, 8, '#a89f8b', { x: -0.06, z: -0.06 })
    b.cyl(0.07, 0.085, 0.42, 8, '#d8cfb9', { x: -0.06, y: 0.06, z: -0.06 })
    b.box(0.19, 0.14, 0.13, '#e3dac4', { x: -0.06, y: 0.48, z: -0.06 })
    b.box(0.09, 0.09, 0.01, '#2f5d8a', { x: -0.06, y: 0.505, z: 0.008, shade: 0 })
    b.box(0.034, 0.17, 0.034, '#d8cfb9', { x: -0.06, y: 0.62, z: -0.06 })
    b.box(0.13, 0.034, 0.034, '#d8cfb9', { x: -0.06, y: 0.7, z: -0.06 })
    b.at(0.2, 0, 0.16, -0.5, 0.72, () => chest(b, '#2d5474', gold))
    return
  }
  if (kind === 'fardo_tropeiro') {
    // Bruacas de couro, manta enrolada e cabaça
    for (const s of [-1, 1]) {
      b.box(0.2, 0.22, 0.32, '#8a5530', { x: s * 0.13, rz: s * 0.06 })
      b.box(0.215, 0.07, 0.335, '#6d3f22', { x: s * 0.13, y: 0.185 })
      for (const z of [-0.09, 0.09]) b.box(0.02, 0.17, 0.03, '#4a2a17', { x: s * 0.238, y: 0.05, z })
      for (const z of [-0.09, 0.09]) b.box(0.012, 0.03, 0.036, gold, { x: s * 0.25, y: 0.09, z, shade: 0 })
    }
    b.cyl(0.07, 0.07, 0.42, 10, RED, { y: 0.05, z: 0, rx: Math.PI / 2, x: 0, shade: 0.5 })
    b.at(0, 0.255, 0, 0, 1, () => {
      b.barrel(0.4, 0.085, '#b5452f', { sides: 8 })
      for (const x of [-0.13, 0, 0.13]) b.barrel(0.03, 0.09, CREAM, { x, sides: 8, shade: 0 })
    })
    b.ball(0.055, '#c99a4b', { x: 0.1, z: 0.24, detail: 7 })
    b.ball(0.032, '#c99a4b', { x: 0.1, y: 0.09, z: 0.24, detail: 6 })
    return
  }
  chest(b, PAL.wood, gold)
  for (const [x, z] of [[0.26, 0.17], [0.31, 0.1], [0.21, 0.22]] as const) b.cyl(0.032, 0.032, 0.014, 9, '#efc65a', { x, z, shade: 0 })
}

/** Arca de tampa abaulada com cintas e fecho */
function chest(b: ModelBuilder, wood: string, metal: string): void {
  b.box(0.44, 0.2, 0.28, wood)
  b.barrel(0.44, 0.14, wood, { y: 0.2, sides: 8, sy: 0.85 })
  b.box(0.455, 0.022, 0.295, '#3a2415', { y: 0.19, shade: 0 })
  for (const x of [-0.15, 0.15]) {
    b.box(0.04, 0.2, 0.292, metal, { x, shade: 0.4 })
    b.barrel(0.04, 0.147, metal, { x, y: 0.2, sides: 8, sy: 0.85, shade: 0.4 })
  }
  b.box(0.07, 0.085, 0.02, metal, { y: 0.155, z: 0.145, shade: 0.3 })
  b.box(0.018, 0.03, 0.006, '#2a1a10', { y: 0.175, z: 0.157, shade: 0 })
}
