import type { ModelBuilder } from './ModelBuilder'
import { PAL } from './ModelBuilder'

/**
 * Miniaturas procedurais das unidades, no mesmo traço cabeçudo das GLB (cabeça ~1/3 da altura, mãos
 * grandes, arma grossa) para as duas famílias conviverem no tabuleiro. Frente de ação em +Z, pés em y = 0.
 * As cores do estado entram na farda, na faixa e no estandarte: `P` = primária, `S` = secundária.
 */
export interface KitColors {
  readonly primary: string
  readonly secondary: string
}

type Paint = string
const paint = (c: Paint, k: KitColors): string => (c === 'P' ? k.primary : c === 'S' ? k.secondary : c)

export type Hat =
  | 'none' | 'palha' | 'couro' | 'morriao' | 'barretina' | 'quepe' | 'pith' | 'capacete' | 'boina' | 'cocar' | 'lenco' | 'tricornio' | 'marinheiro' | 'obra' | 'feltro' | 'gorro'

export type Tool =
  | 'none' | 'borduna' | 'lanca' | 'lanca_longa' | 'mosquete' | 'baioneta' | 'fuzil' | 'besta' | 'facao' | 'espada' | 'machado' | 'picareta' | 'marreta' | 'arco' | 'teodolito' | 'pa' | 'tubo' | 'remo'

export type Extra = 'escudo' | 'escudo_madeira' | 'mochila' | 'penacho' | 'cartucheira' | 'capa' | 'barba' | 'tigela' | 'rolo' | 'bandoleira' | 'aljava' | 'fardo'

export interface FigureLook {
  readonly skin?: string
  readonly shirt: Paint
  readonly pants: Paint
  readonly boots?: string | null
  readonly sash?: Paint | null
  readonly hat: Hat
  readonly hatColor?: Paint
  readonly tool: Tool
  readonly extras?: readonly Extra[]
  readonly bareChest?: boolean
}

const SKIN = { indigena: '#b8713f', negra: '#6d4327', parda: '#a86a40', branca: '#e0a878' } as const
export { SKIN }

function hat(b: ModelBuilder, kind: Hat, c: string, y: number, k: KitColors): void {
  // `y` = topo do crânio
  const brow = y - 0.12
  switch (kind) {
    case 'palha':
      b.cyl(0.25, 0.27, 0.02, 12, c, { y: brow })
      b.cyl(0.11, 0.15, 0.12, 9, c, { y: brow + 0.018 })
      b.cyl(0.152, 0.156, 0.03, 9, k.primary, { y: brow + 0.02, shade: 0 })
      break
    case 'couro': // aba quebrada para cima, do vaqueiro
      b.cyl(0.21, 0.19, 0.025, 10, c, { y: brow })
      b.prism([[0.1, 0], [0.13, 0], [0.12, 0.13], [0.1, 0.12]], 0.26, c, { y: brow })
      b.dome(0.155, c, { y: brow + 0.02, sy: 0.85, sides: 9 })
      b.box(0.05, 0.05, 0.02, k.secondary, { y: brow + 0.05, z: 0.13, shade: 0 })
      break
    case 'feltro': // chapéu largo de bandeirante
      b.cyl(0.26, 0.25, 0.022, 11, c, { y: brow, rx: -0.08 })
      b.cyl(0.12, 0.155, 0.11, 9, c, { y: brow + 0.015 })
      b.cyl(0.157, 0.16, 0.028, 9, k.secondary, { y: brow + 0.02, shade: 0 })
      break
    case 'morriao':
      b.dome(0.17, c, { y: brow, sy: 0.95, sides: 10 })
      b.prism([[-0.16, 0], [0.16, 0], [0.1, 0.09], [0, 0.12], [-0.1, 0.09]], 0.022, c, { y: brow + 0.1 })
      b.prism([[-0.27, 0.07], [-0.17, 0], [0.17, 0], [0.27, 0.07], [0.17, 0.028], [-0.17, 0.028]], 0.3, c, { y: brow - 0.01 })
      break
    case 'barretina':
      b.cyl(0.165, 0.145, 0.2, 10, c, { y: brow })
      b.cyl(0.168, 0.168, 0.03, 10, k.secondary, { y: brow + 0.17, shade: 0 })
      b.box(0.2, 0.018, 0.09, '#1d1b1b', { y: brow, z: 0.15 })
      b.box(0.06, 0.07, 0.02, PAL.gold, { y: brow + 0.06, z: 0.15 })
      b.cone(0.034, 0.15, 6, k.primary, { y: brow + 0.19, z: 0.1 })
      break
    case 'quepe':
      b.cyl(0.14, 0.166, 0.15, 10, c, { y: brow, z: -0.005, rx: 0.06 })
      b.cyl(0.17, 0.17, 0.032, 10, k.primary, { y: brow, z: 0, shade: 0 })
      b.box(0.19, 0.016, 0.1, '#1d1b1b', { y: brow - 0.004, z: 0.16, rx: 0.15 })
      break
    case 'pith':
      b.cyl(0.2, 0.225, 0.03, 11, c, { y: brow - 0.01 })
      b.dome(0.165, c, { y: brow + 0.01, sy: 0.95, sides: 10 })
      b.cyl(0.17, 0.172, 0.03, 10, k.primary, { y: brow + 0.018, shade: 0 })
      break
    case 'capacete':
      b.dome(0.185, c, { y: brow - 0.03, sy: 0.95, sides: 10 })
      b.cyl(0.187, 0.195, 0.025, 10, c, { y: brow - 0.035 })
      b.cyl(0.19, 0.19, 0.026, 10, k.primary, { y: brow - 0.004, shade: 0 })
      break
    case 'boina':
      b.ball(0.18, c, { y: brow - 0.01, sy: 0.4, x: 0.03, detail: 8 })
      b.box(0.045, 0.045, 0.02, PAL.gold, { x: -0.07, y: brow + 0.04, z: 0.145 })
      break
    case 'cocar': {
      b.dome(0.17, '#1f1510', { y: brow - 0.015, sy: 0.9, sides: 9, rx: -0.15 })
      b.cyl(0.162, 0.162, 0.04, 10, k.secondary, { y: brow - 0.01, shade: 0 })
      for (let i = 0; i < 9; i += 1) {
        const a = Math.PI + ((i - 4) / 4) * 1.35
        const up = 0.2 + Math.cos((i - 4) / 2.2) * 0.07
        b.rod([Math.sin(a) * 0.14, brow, Math.cos(a) * 0.12], [Math.sin(a) * 0.24, brow + up, Math.cos(a) * 0.17], 0.03, i % 3 === 0 ? k.primary : i % 3 === 1 ? c : k.secondary, 4, 0.008)
      }
      break
    }
    case 'lenco':
      b.dome(0.168, c, { y: brow - 0.01, sy: 0.85, sides: 9 })
      b.ball(0.04, c, { y: brow - 0.02, z: -0.17, detail: 5 })
      b.rod([0, brow, -0.17], [0.06, brow - 0.13, -0.21], 0.024, c, 4, 0.01)
      break
    case 'tricornio':
      b.cyl(0.24, 0.17, 0.07, 3, c, { y: brow, ry: 0 })
      b.dome(0.15, c, { y: brow + 0.03, sy: 0.8, sides: 8 })
      b.box(0.045, 0.07, 0.02, k.secondary, { x: -0.1, y: brow + 0.03, z: 0.11, shade: 0 })
      break
    case 'marinheiro':
      b.cyl(0.175, 0.15, 0.1, 11, c, { y: brow + 0.045 })
      b.cyl(0.158, 0.158, 0.035, 11, k.primary, { y: brow + 0.015, shade: 0 })
      b.rod([-0.03, brow + 0.02, -0.15], [-0.05, brow - 0.13, -0.18], 0.014, k.primary, 4)
      break
    case 'obra':
      b.dome(0.175, c, { y: brow - 0.01, sy: 0.9, sides: 10 })
      b.box(0.26, 0.018, 0.13, c, { y: brow - 0.012, z: 0.13 })
      b.box(0.04, 0.02, 0.28, c, { y: brow + 0.135 })
      break
    case 'gorro':
      b.dome(0.165, c, { y: brow - 0.01, sy: 0.9, sides: 9 })
      b.cone(0.09, 0.14, 7, c, { y: brow + 0.09, z: -0.06, rx: -0.6 })
      break
    case 'none':
      b.dome(0.163, '#2a1c14', { y: brow - 0.02, sy: 0.95, sides: 9, rx: -0.2 })
      break
  }
}

/** Arma apoiada na mão direita (x > 0). Devolve onde a mão esquerda segura, se segura. */
function tool(b: ModelBuilder, kind: Tool, k: KitColors): [number, number, number] | null {
  const hx = 0.24
  switch (kind) {
    case 'borduna':
      b.rod([hx, 0.3, 0.08], [hx + 0.05, 0.98, 0.16], 0.026, PAL.woodDark, 6, 0.055)
      b.cyl(0.05, 0.045, 0.04, 6, k.secondary, { x: hx + 0.02, y: 0.56, z: 0.11 })
      return null
    case 'lanca':
    case 'lanca_longa': {
      const top = kind === 'lanca' ? 1.18 : 1.4
      b.rod([hx, 0.02, 0.1], [hx, top, 0.12], 0.018, PAL.wood)
      b.cone(0.045, 0.16, 4, '#cfd6da', { x: hx, y: top, z: 0.12 })
      b.box(0.02, 0.09, 0.13, k.primary, { x: hx, y: top - 0.11, z: 0.055, shade: 0 })
      return null
    }
    case 'mosquete':
    case 'baioneta':
    case 'fuzil': {
      const modern = kind === 'fuzil'
      const len = modern ? 0.36 : 0.52
      b.rod([0.13, 0.4, -0.02], [0.08, 0.5, 0.16], 0.035, modern ? '#2c3030' : PAL.wood, 5, 0.026)
      b.rod([0.08, 0.5, 0.16], [0.04, 0.56, 0.16 + len], 0.02, modern ? '#2c3030' : PAL.ironDark)
      if (modern) b.box(0.03, 0.09, 0.045, '#2c3030', { x: 0.075, y: 0.41, z: 0.2 })
      else b.rod([0.08, 0.485, 0.16], [0.05, 0.53, 0.42], 0.024, PAL.wood)
      if (kind === 'baioneta') b.rod([0.04, 0.565, 0.16 + len], [0.025, 0.59, 0.37 + len], 0.014, '#dfe6ea', 4, 0.003)
      return [0.055, 0.5, 0.33]
    }
    case 'besta':
      b.rod([0.12, 0.42, 0], [0.05, 0.52, 0.42], 0.03, PAL.wood)
      b.rod([0.05, 0.53, 0.38], [-0.17, 0.53, 0.26], 0.02, PAL.woodDark, 5, 0.01)
      b.rod([0.05, 0.53, 0.38], [0.27, 0.53, 0.26], 0.02, PAL.woodDark, 5, 0.01)
      b.rod([-0.17, 0.53, 0.26], [0.27, 0.53, 0.26], 0.006, '#efe4c8', 3)
      b.rod([0.07, 0.55, 0.2], [0.045, 0.56, 0.5], 0.011, '#dfe6ea', 4)
      return [0.07, 0.47, 0.24]
    case 'arco':
      for (const [a, c] of [[[0.02, 1.0, 0.24], [0.0, 0.76, 0.36]], [[0.0, 0.76, 0.36], [0, 0.5, 0.38]], [[0, 0.5, 0.38], [0.0, 0.26, 0.24]]] as const) b.rod(a, c, 0.02, PAL.woodDark)
      b.rod([0.02, 1.0, 0.24], [0, 0.26, 0.24], 0.005, '#efe4c8', 3)
      b.rod([0.02, 0.6, 0.12], [0, 0.62, 0.5], 0.01, PAL.woodLight, 4)
      b.cone(0.024, 0.06, 4, '#cfd6da', { y: 0.59, z: 0.53, rx: Math.PI / 2 })
      return [0, 0.6, 0.36]
    case 'facao':
      b.rod([hx, 0.42, 0.12], [hx, 0.5, 0.15], 0.024, PAL.woodDark)
      b.box(0.016, 0.34, 0.07, '#dfe6ea', { x: hx, y: 0.5, z: 0.17, rx: 0.3 })
      return null
    case 'espada':
      b.box(0.1, 0.02, 0.04, PAL.gold, { x: hx, y: 0.47, z: 0.13 })
      b.rod([hx, 0.4, 0.11], [hx + 0.03, 0.96, 0.24], 0.018, '#dfe6ea', 4, 0.006)
      return null
    case 'machado':
      b.rod([hx, 0.28, 0.1], [hx, 0.86, 0.14], 0.02, PAL.wood)
      b.box(0.026, 0.13, 0.13, '#b9c1c6', { x: hx, y: 0.74, z: 0.2 })
      return null
    case 'picareta':
      b.rod([hx, 0.2, 0.1], [hx, 0.92, 0.14], 0.02, PAL.wood)
      b.rod([hx, 0.9, 0.14], [hx, 0.82, 0.34], 0.026, PAL.iron, 5, 0.006)
      b.rod([hx, 0.9, 0.14], [hx, 0.82, -0.06], 0.026, PAL.iron, 5, 0.012)
      return null
    case 'marreta':
      b.rod([hx, 0.24, 0.1], [hx, 0.88, 0.14], 0.02, PAL.wood)
      b.box(0.09, 0.1, 0.19, PAL.iron, { x: hx, y: 0.84, z: 0.14 })
      return null
    case 'pa':
      b.rod([hx, 0.24, 0.1], [hx, 0.95, 0.14], 0.019, PAL.wood)
      b.box(0.12, 0.17, 0.022, PAL.iron, { x: hx, y: 0.07, z: 0.095 })
      return null
    case 'remo':
      b.rod([hx, 0.1, 0.1], [hx, 0.98, 0.14], 0.018, PAL.wood)
      b.box(0.11, 0.26, 0.022, k.primary, { x: hx, y: 0.88, z: 0.14 })
      return null
    case 'teodolito':
      for (const a of [0.4, 2.5, 4.6]) b.rod([0.34 + Math.cos(a) * 0.12, 0, 0.18 + Math.sin(a) * 0.12], [0.34, 0.5, 0.18], 0.013, PAL.wood, 4)
      b.cyl(0.05, 0.05, 0.05, 8, PAL.gold, { x: 0.34, y: 0.49, z: 0.18 })
      b.rod([0.34, 0.58, 0.06], [0.34, 0.6, 0.32], 0.03, '#d7a53a', 7, 0.038)
      return null
    case 'tubo':
      return null
    case 'none':
      return null
  }
}

/** Tronco, cabeça, braços e chapéu. `seated` = montado (sem pernas em pé). */
export function figure(b: ModelBuilder, f: FigureLook, k: KitColors, seated = false): void {
  const skin = f.skin ?? SKIN.parda
  const shirt = paint(f.shirt, k)
  const pants = paint(f.pants, k)
  const has = (e: Extra): boolean => f.extras?.includes(e) ?? false
  if (!seated) {
    for (const x of [-0.075, 0.075]) {
      b.cyl(0.06, 0.055, 0.22, 7, pants, { x, y: 0.07 })
      if (f.boots === null) b.box(0.085, 0.05, 0.15, skin, { x, y: 0, z: 0.03 })
      else b.box(0.1, 0.1, 0.16, f.boots ?? '#3a2618', { x, z: 0.025 })
    }
  }
  // Tronco levemente cônico, com barra da camisa e cinturão
  b.cyl(0.125, 0.155, 0.29, 9, f.bareChest ? skin : shirt, { y: 0.26, smooth: true })
  b.cyl(0.162, 0.17, 0.06, 9, f.bareChest ? pants : shirt, { y: 0.24 })
  b.cyl(0.16, 0.164, 0.035, 9, f.sash === undefined || f.sash === null ? '#4a2f1c' : paint(f.sash, k), { y: 0.3, shade: 0.2 })
  if (f.sash) {
    // Banda a tiracolo na cor do estado: legível de cima
    b.rod([-0.11, 0.53, 0.075], [0.11, 0.31, 0.145], 0.026, paint(f.sash, k), 4)
    b.rod([-0.11, 0.53, -0.075], [0.11, 0.31, -0.145], 0.026, paint(f.sash, k), 4)
  }
  // Cabeça grande, olhos e nariz
  b.ball(0.165, skin, { y: 0.53, detail: 9, sy: 0.98, shade: 0.5 })
  for (const x of [-0.058, 0.058]) b.ball(0.022, '#20140d', { x, y: 0.665, z: 0.138, detail: 4, shade: 0 })
  b.ball(0.022, skin, { y: 0.625, z: 0.152, detail: 4 })
  if (has('barba')) b.ball(0.115, '#2e1f15', { y: 0.525, z: 0.075, sy: 0.75, sz: 0.85, detail: 7 })
  else b.box(0.075, 0.016, 0.016, '#5a3020', { y: 0.6, z: 0.147, shade: 0 })
  hat(b, f.hat, paint(f.hatColor ?? PAL.woodDark, k), 0.85, k)

  const grip = tool(b, f.tool, k)
  const sleeve = f.bareChest ? skin : shirt
  const twoHands = grip !== null || f.tool === 'none'
  const right: [number, number, number] = grip ? [0.12, 0.42, 0.06] : f.tool === 'none' ? [0.2, 0.33, 0.1] : [0.24, 0.45, 0.12]
  const left: [number, number, number] = grip ?? (has('escudo') || has('escudo_madeira') ? [-0.24, 0.42, 0.12] : [-0.21, 0.33, 0.06])
  b.rod([0.125, 0.52, 0], right, 0.052, sleeve, 6, 0.042)
  b.rod([-0.125, 0.52, 0], left, 0.052, sleeve, 6, 0.042)
  for (const h of [right, left]) b.ball(0.046, skin, { x: h[0], y: h[1] - 0.046, z: h[2], detail: 5 })
  void twoHands

  if (has('escudo')) {
    b.cyl(0.17, 0.17, 0.03, 12, paint('P', k), { x: -0.27, y: 0.41, z: 0.16, rx: Math.PI / 2 })
    b.cyl(0.1, 0.1, 0.04, 10, paint('S', k), { x: -0.27, y: 0.405, z: 0.17, rx: Math.PI / 2 })
    b.ball(0.04, PAL.gold, { x: -0.27, y: 0.385, z: 0.19, detail: 5 })
  }
  if (has('escudo_madeira')) {
    b.box(0.22, 0.36, 0.035, PAL.wood, { x: -0.26, y: 0.24, z: 0.17 })
    b.box(0.225, 0.07, 0.04, paint('P', k), { x: -0.26, y: 0.38, z: 0.17, shade: 0 })
  }
  if (has('mochila')) {
    b.box(0.22, 0.22, 0.12, '#7a6a48', { y: 0.31, z: -0.18 })
    b.cyl(0.045, 0.045, 0.25, 7, '#a08d62', { x: 0, y: 0.43, z: -0.18, rz: Math.PI / 2 })
  }
  if (has('rolo')) b.cyl(0.055, 0.055, 0.28, 7, paint('S', k), { y: 0.36, z: -0.17, rz: Math.PI / 2 })
  if (has('fardo')) {
    b.box(0.24, 0.26, 0.16, '#c9b07a', { y: 0.32, z: -0.2 })
    b.box(0.25, 0.03, 0.17, PAL.woodDark, { y: 0.44, z: -0.2 })
  }
  if (has('capa')) b.prism([[-0.12, 0.33], [-0.09, 0.33], [-0.17, 0], [-0.24, 0]], 0.3, paint('P', k), { y: 0.2 })
  if (has('cartucheira')) for (let i = 0; i < 5; i += 1) b.box(0.022, 0.045, 0.02, PAL.gold, { x: -0.1 + i * 0.045, y: 0.29, z: 0.155 - Math.abs(i - 2) * 0.008 })
  if (has('bandoleira')) {
    b.rod([0.11, 0.53, 0.08], [-0.11, 0.31, 0.148], 0.02, '#fbf6e6', 4)
    b.rod([-0.11, 0.53, 0.08], [0.11, 0.31, 0.148], 0.02, '#fbf6e6', 4)
  }
  if (has('aljava')) {
    b.rod([-0.06, 0.3, -0.16], [0.08, 0.56, -0.18], 0.05, PAL.wood, 6)
    for (const d of [-0.02, 0.02, 0.05]) b.rod([0.08 + d, 0.55, -0.18], [0.12 + d, 0.7, -0.19], 0.008, paint('S', k), 3)
  }
  if (has('tigela')) b.cyl(0.055, 0.035, 0.06, 7, '#8d9296', { x: -0.2, y: 0.24, z: 0.1 })
  if (has('penacho')) b.rod([0.05, 0.84, -0.05], [0.12, 1.08, -0.14], 0.04, paint('S', k), 5, 0.01)
}

// ------------------------------------------------------------------ montados

export function horse(b: ModelBuilder, coat: string, mane: string, k: KitColors, mule = false): void {
  for (const [x, z, lean] of [[-0.075, 0.2, 0.12], [0.075, 0.2, -0.05], [-0.075, -0.2, -0.1], [0.075, -0.2, 0.08]] as const) {
    b.rod([x, 0.32, z], [x, 0.05, z + lean], 0.045, coat, 6, 0.045)
    b.cyl(0.036, 0.042, 0.06, 6, '#2b1d14', { x, y: 0, z: z + lean })
  }
  b.ball(0.16, coat, { y: 0.26, sz: 1.95, sy: 0.95, detail: 9, shade: 0.7 })
  b.rod([0, 0.42, 0.2], [0, 0.66, 0.36], 0.105, coat, 8, 0.07)
  b.rod([0, 0.7, 0.32], [0, 0.6, 0.52], 0.075, coat, 7, 0.05)
  b.ball(0.05, coat, { y: 0.545, z: 0.52, detail: 5 })
  for (const x of [-0.045, 0.045]) {
    b.cone(0.024, mule ? 0.14 : 0.08, 4, coat, { x, y: 0.73, z: 0.32 })
    b.ball(0.014, '#1d120c', { x: x * 1.45, y: 0.655, z: 0.4, detail: 4, shade: 0 })
  }
  for (let i = 0; i < 4; i += 1) b.box(0.035, 0.09, 0.075, mane, { y: 0.48 + i * 0.062, z: 0.13 + i * 0.05, rx: -0.5 })
  b.rod([0, 0.44, -0.28], [0, 0.2, -0.42], 0.04, mane, 5, 0.018)
  // Manta na cor do estado
  b.box(0.335, 0.03, 0.26, k.primary, { y: 0.55, shade: 0.2 })
  for (const x of [-0.165, 0.165]) {
    b.box(0.02, 0.18, 0.26, k.primary, { x, y: 0.39, shade: 0.2 })
    b.box(0.024, 0.03, 0.262, k.secondary, { x, y: 0.39, shade: 0 })
  }
}

export function mounted(b: ModelBuilder, f: FigureLook, coat: string, mane: string, k: KitColors): void {
  horse(b, coat, mane, k)
  const pants = paint(f.pants, k)
  for (const x of [-1, 1]) {
    b.rod([x * 0.09, 0.58, 0], [x * 0.2, 0.42, 0.08], 0.05, pants, 6)
    b.rod([x * 0.2, 0.42, 0.08], [x * 0.2, 0.26, 0.04], 0.042, f.boots === null ? (f.skin ?? SKIN.parda) : (f.boots ?? '#3a2618'), 6)
  }
  b.at(0, 0.34, -0.02, 0, 0.84, () => figure(b, f, k, true))
}

export function packMule(b: ModelBuilder, k: KitColors): void {
  horse(b, '#8a6a4c', '#3b2a1e', k, true)
  for (const x of [-0.24, 0.24]) {
    b.box(0.15, 0.2, 0.28, '#c9a86a', { x, y: 0.36 })
    b.box(0.155, 0.025, 0.285, PAL.woodDark, { x, y: 0.45 })
  }
  b.cyl(0.075, 0.075, 0.34, 8, k.secondary, { y: 0.43, rz: Math.PI / 2 })
  b.box(0.2, 0.12, 0.2, PAL.wood, { y: 0.66 })
}

// ------------------------------------------------------------------ navios

function sail(b: ModelBuilder, y: number, z: number, w: number, h: number, color: string, belly = 0.09): void {
  // Pano enfunado: três faixas horizontais curvas
  const rows = [[0, 0], [0.33, 1], [0.7, 0.9], [1, 0.15]] as const
  for (let i = 0; i < 3; i += 1) {
    const [t0, k0] = rows[i]!
    const [t1, k1] = rows[i + 1]!
    for (const s of [-1, 1]) {
      const a = [0, y + t0 * h, z + k0 * belly * 1.25]
      const c = [0, y + t1 * h, z + k1 * belly * 1.25]
      const d = [(s * w * (1 - t0 * 0.18)) / 2, y + t0 * h, z + k0 * belly * 0.45]
      const e = [(s * w * (1 - t1 * 0.18)) / 2, y + t1 * h, z + k1 * belly * 0.45]
      b.raw(s > 0 ? [a, d, e, a, e, c] : [a, e, d, a, c, e], color, { shade: 0.25 })
    }
  }
  b.rod([-w * 0.54, y + h, z], [w * 0.54, y + h, z], 0.014, PAL.woodDark)
  b.rod([-w * 0.56, y, z], [w * 0.56, y, z], 0.014, PAL.woodDark)
}

export interface SailLook {
  readonly length: number
  readonly beam: number
  readonly height: number
  readonly masts: number
  readonly castle: number
  readonly guns: number
  readonly hull: string
  readonly stripe: string
  readonly sails: string
}

export function sailingShip(b: ModelBuilder, s: SailLook, k: KitColors): void {
  const { length: L, beam: B, height: H } = s
  b.hull(L, B, H, s.hull, { stern: 0.85, deck: PAL.woodLight })
  // Cinta de portinholas dos dois bordos
  for (const x of [-1, 1]) {
    b.box(0.012, H * 0.28, L * 0.66, s.stripe, { x: x * B * 0.475, y: H * 0.56, z: -L * 0.08, rz: x * -0.1, shade: 0 })
    for (let i = 0; i < s.guns; i += 1) {
      const z = -L * 0.34 + (i / Math.max(1, s.guns - 1)) * L * 0.52
      b.cyl(0.014, 0.018, 0.09, 5, PAL.ironDark, { x: x * (B * 0.5 + 0.015), y: H * 0.64, z, rz: Math.PI / 2 })
    }
  }
  // Castelo de popa em degraus e gurupés
  if (s.castle > 0) {
    b.box(B * 0.84, s.castle, L * 0.24, s.hull, { y: H, z: -L * 0.38 })
    b.box(B * 0.88, 0.03, L * 0.25, k.secondary, { y: H + s.castle, z: -L * 0.38, shade: 0 })
    b.box(B * 0.6, s.castle * 0.42, 0.012, '#f6cf6a', { y: H + s.castle * 0.3, z: -L * 0.503, shade: 0 })
    b.box(B * 0.6, 0.05, L * 0.12, s.hull, { y: H, z: L * 0.3 })
  }
  b.rod([0, H, L * 0.42], [0, H + 0.13, L * 0.66], 0.018, PAL.wood)
  const zs = s.masts === 3 ? [L * 0.25, -L * 0.03, -L * 0.3] : s.masts === 2 ? [L * 0.16, -L * 0.18] : [0]
  zs.forEach((z, i) => {
    const main = s.masts === 1 || (s.masts === 3 ? i === 1 : i === 0)
    const mh = main ? 0.8 : 0.66
    b.cyl(0.014, 0.022, mh, 6, PAL.wood, { y: H, z })
    sail(b, H + 0.13, z + 0.02, B * (main ? 1.75 : 1.45), mh * 0.43, s.sails)
    if (mh > 0.5) sail(b, H + 0.13 + mh * 0.47, z + 0.02, B * (main ? 1.25 : 1.05), mh * 0.26, main ? k.primary : s.sails, 0.06)
    b.box(0.012, 0.055, 0.13, i === 0 ? k.secondary : k.primary, { y: H + mh, z: z - 0.065, shade: 0 })
  })
}

/** Jangada de paus roliços com vela triangular. */
export function raft(b: ModelBuilder, k: KitColors): void {
  for (let i = 0; i < 6; i += 1) b.rod([-0.17 + i * 0.068, 0.05, -0.46], [-0.15 + i * 0.06, 0.07, 0.46], 0.036, i % 2 ? PAL.woodLight : PAL.wood, 6)
  b.box(0.22, 0.1, 0.1, PAL.wood, { y: 0.08, z: -0.26 })
  b.rod([0, 0.08, 0.16], [0, 1.08, 0.02], 0.02, PAL.woodDark)
  b.rod([0, 0.24, 0.12], [0, 0.36, -0.52], 0.014, PAL.woodDark)
  b.raw([[0, 1.05, 0.03], [0, 0.26, 0.12], [0.1, 0.62, -0.2], [0.1, 0.62, -0.2], [0, 0.26, 0.12], [0, 0.38, -0.5], [0, 1.05, 0.03], [0.1, 0.62, -0.2], [0, 0.38, -0.5]], '#fff6e0', { shade: 0.2 })
  b.raw([[0.03, 0.52, 0.05], [0.05, 0.4, 0.04], [0.09, 0.52, -0.3], [0.09, 0.52, -0.3], [0.05, 0.4, 0.04], [0.06, 0.4, -0.34]], k.primary, { shade: 0 })
  b.at(-0.08, 0.08, -0.12, 0, 0.5, () => figure(b, { skin: SKIN.parda, shirt: 'S', pants: '#f3ead6', boots: null, hat: 'palha', hatColor: '#e2bf6e', tool: 'lanca' }, k))
}

/** Canoa indígena com remadores e arqueiro (canoas únicas). */
export function warCanoe(b: ModelBuilder, k: KitColors, archer: boolean): void {
  b.hull(1.18, 0.27, 0.13, '#7a4a26', { stern: 0.35, deck: '#4a2c16' })
  for (const x of [-1, 1]) b.box(0.012, 0.045, 0.52, k.primary, { x: x * 0.128, y: 0.07, rz: x * -0.2, shade: 0 })
  b.cone(0.055, 0.2, 5, k.secondary, { y: 0.12, z: 0.55 })
  const crew: FigureLook = { skin: SKIN.indigena, shirt: 'P', pants: 'P', boots: null, hat: 'cocar', hatColor: '#f4f1e6', tool: 'remo', bareChest: true }
  b.at(0, 0.0, -0.32, 0, 0.56, () => figure(b, crew, k, true))
  b.at(0, 0.0, -0.03, 0, 0.56, () => figure(b, crew, k, true))
  b.at(0, 0.02, 0.27, 0, 0.6, () => figure(b, { ...crew, tool: archer ? 'arco' : 'lanca', extras: ['aljava'] }, k, true))
}

export function barge(b: ModelBuilder, k: KitColors): void {
  b.hull(1.0, 0.4, 0.15, '#7a4a26', { stern: 0.95, deck: PAL.woodLight })
  b.box(0.3, 0.16, 0.22, PAL.wood, { y: 0.15, z: -0.3 })
  b.barrel(0.34, 0.15, k.primary, { y: 0.29, z: -0.3, sy: 0.7 })
  for (const [x, z, c] of [[-0.09, 0, '#c9a86a'], [0.09, 0.02, PAL.wood], [0, 0.19, '#d8c08a'], [-0.08, 0.17, PAL.woodDark]] as const) b.box(0.15, 0.13, 0.15, c, { x, y: 0.15, z, ry: x * 2 })
  b.cyl(0.055, 0.055, 0.13, 8, PAL.woodDark, { x: 0.1, y: 0.15, z: 0.21 })
  b.box(0.16, 0.11, 0.15, k.secondary, { y: 0.28, z: 0.06 })
  b.cyl(0.012, 0.016, 0.62, 5, PAL.wood, { y: 0.15, z: -0.13 })
  b.box(0.012, 0.13, 0.22, k.primary, { y: 0.62, z: -0.24, shade: 0 })
}

function turret(b: ModelBuilder, y: number, z: number, s: number, dir: 1 | -1, barrels = 2, steel = '#7f8b92'): void {
  b.cyl(0.075 * s, 0.085 * s, 0.07 * s, 8, steel, { y, z })
  const xs = barrels === 1 ? [0] : [-0.026 * s, 0.026 * s]
  for (const x of xs) b.rod([x, y + 0.045 * s, z + dir * 0.05 * s], [x, y + 0.07 * s, z + dir * 0.23 * s], 0.014 * s, '#3b4349')
}

export function gunboat(b: ModelBuilder, k: KitColors): void {
  // Monitor fluvial a vapor: casco baixo, rodas de pás, chaminé alta
  b.hull(1.04, 0.32, 0.14, '#3a3f42', { stern: 0.85, deck: PAL.woodLight })
  b.box(0.24, 0.14, 0.42, '#f2e8d0', { y: 0.14, z: -0.14 })
  b.box(0.28, 0.025, 0.48, k.primary, { y: 0.28, z: -0.14, shade: 0.2 })
  for (const x of [-1, 1]) {
    b.cyl(0.14, 0.14, 0.07, 12, k.secondary, { x: x * 0.2, y: 0.09, z: -0.12, rz: Math.PI / 2 })
    b.cyl(0.05, 0.05, 0.08, 8, PAL.woodDark, { x: x * 0.2, y: 0.085, z: -0.12, rz: Math.PI / 2 })
  }
  b.cyl(0.045, 0.055, 0.42, 9, '#26292b', { y: 0.29, z: -0.08 })
  b.cyl(0.062, 0.05, 0.05, 9, k.primary, { y: 0.68, z: -0.08 })
  b.box(0.13, 0.11, 0.1, '#f2e8d0', { y: 0.3, z: 0.06 })
  turret(b, 0.14, 0.27, 1.15, 1, 1, '#5b656b')
  b.rod([0, 0.3, -0.32], [0, 0.62, -0.36], 0.01, PAL.wood)
  b.box(0.012, 0.1, 0.17, k.primary, { y: 0.52, z: -0.44, shade: 0 })
}

export function submarine(b: ModelBuilder, k: KitColors): void {
  b.ball(0.15, '#39444c', { y: 0, sz: 3.7, sy: 0.92, detail: 11 })
  b.box(0.15, 0.03, 0.8, '#2a3338', { y: 0.255 })
  b.box(0.13, 0.22, 0.26, '#39444c', { y: 0.27, z: 0.04 })
  b.box(0.134, 0.06, 0.264, k.primary, { y: 0.39, z: 0.04, shade: 0 })
  b.box(0.136, 0.025, 0.266, k.secondary, { y: 0.36, z: 0.04, shade: 0 })
  b.rod([0, 0.48, 0.06], [0, 0.76, 0.06], 0.014, '#8a969c')
  b.box(0.03, 0.04, 0.07, '#8a969c', { y: 0.74, z: 0.08 })
  b.box(0.36, 0.022, 0.1, '#2a3338', { y: 0.36, z: 0.06 })
  b.box(0.36, 0.022, 0.1, '#2a3338', { y: 0.12, z: -0.47 })
  b.box(0.024, 0.24, 0.12, '#2a3338', { y: 0.06, z: -0.48 })
}

export function escort(b: ModelBuilder, k: KitColors, destroyer: boolean): void {
  const L = destroyer ? 1.24 : 1.02
  b.hull(L, 0.27, 0.16, '#93a0a6', { stern: 0.85, deck: '#6d787d' })
  b.hull(L * 0.98, 0.262, 0.05, '#8e2f26', { stern: 0.85 })
  b.box(0.19, 0.15, destroyer ? 0.3 : 0.24, '#b4bfc3', { y: 0.16, z: 0.02 })
  b.box(0.195, 0.035, destroyer ? 0.2 : 0.16, '#2c4654', { y: 0.25, z: 0.075, shade: 0 })
  b.box(0.15, 0.09, 0.15, '#b4bfc3', { y: 0.31, z: 0.02 })
  b.rod([0, 0.38, 0], [0, 0.78, -0.03], 0.016, '#5d686e')
  b.box(0.2, 0.016, 0.025, '#5d686e', { y: 0.62, z: -0.02 })
  turret(b, 0.16, L * 0.27, 1.1, 1, destroyer ? 2 : 1)
  if (destroyer) {
    for (const z of [-0.17, -0.3]) {
      b.cyl(0.05, 0.06, 0.2, 8, '#7f8b92', { y: 0.16, z })
      b.cyl(0.052, 0.052, 0.045, 8, k.primary, { y: 0.31, z, shade: 0 })
    }
    turret(b, 0.16, -0.45, 1, -1)
  } else {
    // Corveta: convoo com helicóptero e lançador de mísseis
    b.box(0.2, 0.1, 0.13, '#b4bfc3', { y: 0.16, z: -0.17 })
    b.cyl(0.095, 0.095, 0.008, 12, '#3f4a50', { y: 0.16, z: -0.34, shade: 0 })
    b.ball(0.04, k.primary, { y: 0.175, z: -0.33, sz: 1.6, detail: 5 })
    b.rod([0, 0.21, -0.38], [0, 0.21, -0.48], 0.012, k.primary)
    b.box(0.26, 0.008, 0.02, '#2b3236', { y: 0.265, z: -0.33 })
    b.box(0.02, 0.008, 0.26, '#2b3236', { y: 0.265, z: -0.33 })
    for (const x of [-0.05, 0.05]) b.rod([x, 0.18, 0.17], [x * 1.6, 0.27, 0.24], 0.02, k.secondary)
  }
  for (const x of [-1, 1]) b.box(0.01, 0.05, 0.1, k.primary, { x: x * 0.13, y: 0.08, z: L * 0.25, ry: x * -0.18, shade: 0 })
  b.box(0.01, 0.08, 0.14, k.primary, { y: 0.69, z: -0.11, shade: 0 })
}

export function carrier(b: ModelBuilder, k: KitColors): void {
  b.hull(1.42, 0.34, 0.17, '#87949b', { stern: 0.9 })
  b.hull(1.38, 0.33, 0.05, '#8e2f26', { stern: 0.9 })
  // Convés de voo angulado
  b.raw([[-0.27, 0.19, -0.66], [-0.31, 0.19, 0.12], [-0.17, 0.19, 0.68], [-0.27, 0.19, -0.66], [-0.17, 0.19, 0.68], [0.17, 0.19, 0.7], [-0.27, 0.19, -0.66], [0.17, 0.19, 0.7], [0.25, 0.19, 0.1], [-0.27, 0.19, -0.66], [0.25, 0.19, 0.1], [0.23, 0.19, -0.68]], '#4c575d', { shade: 0 })
  b.box(0.42, 0.045, 1.2, '#6b777d', { y: 0.143 })
  for (let i = 0; i < 6; i += 1) b.box(0.018, 0.006, 0.11, '#f6e7b2', { x: -0.06, y: 0.191, z: -0.5 + i * 0.2, shade: 0 })
  b.box(0.36, 0.006, 0.035, k.primary, { y: 0.191, z: 0.58, shade: 0 })
  b.box(0.1, 0.22, 0.26, '#a9b4b9', { x: 0.17, y: 0.19, z: 0 })
  b.box(0.106, 0.035, 0.2, '#2c4654', { x: 0.17, y: 0.33, z: 0.035, shade: 0 })
  b.rod([0.17, 0.41, -0.03], [0.17, 0.68, -0.03], 0.013, '#5d686e')
  b.box(0.012, 0.1, 0.17, k.primary, { x: 0.17, y: 0.57, z: -0.12, shade: 0 })
  for (const [x, z, c] of [[-0.15, -0.44, k.primary], [-0.15, -0.2, k.secondary], [-0.17, 0.05, k.primary], [0.12, 0.34, k.secondary]] as const) {
    b.at(x, 0.2, z, 0.25, 1, () => {
      b.cone(0.026, 0.19, 5, '#e3e8ea', { y: -0.075, z: 0, rx: Math.PI / 2 })
      b.raw([[0, 0.024, 0.04], [-0.085, 0.024, -0.05], [0.085, 0.024, -0.05]], c, { shade: 0 })
      b.box(0.01, 0.045, 0.04, c, { y: 0.024, z: -0.07 })
    })
  }
}

// ------------------------------------------------------------------ máquinas

function wheel(b: ModelBuilder, x: number, z: number, r: number, color: string, spokes = true): void {
  b.cyl(r, r, 0.045, 14, color, { x, y: r - 0.0225, z, rz: Math.PI / 2 })
  b.cyl(r * 0.78, r * 0.78, 0.05, 12, spokes ? '#c9a368' : '#8d979c', { x, y: r - 0.025, z, rz: Math.PI / 2 })
  if (spokes) for (let i = 0; i < 3; i += 1) b.box(0.054, r * 1.6, 0.03, color, { x, y: r * 0.2, z, rx: (i * Math.PI) / 3 })
  b.cyl(r * 0.24, r * 0.24, 0.075, 8, PAL.ironDark, { x, y: r - 0.0375, z, rz: Math.PI / 2 })
}

export function ram(b: ModelBuilder, k: KitColors): void {
  for (const x of [-0.23, 0.23]) for (const z of [-0.27, 0.24]) wheel(b, x, z, 0.105, PAL.woodDark)
  b.box(0.42, 0.05, 0.72, PAL.wood, { y: 0.11 })
  for (const x of [-0.18, 0.18]) for (const z of [-0.29, 0.27]) b.box(0.045, 0.36, 0.045, PAL.woodDark, { x, y: 0.15, z })
  b.gable(0.78, 0.58, 0.22, PAL.wood, { y: 0.5, ry: Math.PI / 2 })
  b.gable(0.2, 0.6, 0.228, k.primary, { y: 0.503, ry: Math.PI / 2, shade: 0.2 })
  b.gable(0.05, 0.605, 0.232, k.secondary, { y: 0.503, z: 0.13, ry: Math.PI / 2, shade: 0 })
  b.cyl(0.08, 0.08, 0.92, 9, PAL.woodLight, { y: 0.28 - 0.46 + 0.02, z: 0.08, rx: Math.PI / 2 })
  b.cone(0.105, 0.2, 8, PAL.iron, { y: 0.2, z: 0.62, rx: Math.PI / 2 })
  for (const z of [-0.2, 0.2]) b.rod([0, 0.36, z], [0, 0.6, z], 0.012, '#d8c08a', 4)
}

export function fieldGun(b: ModelBuilder, k: KitColors, heavy: boolean): void {
  const c = heavy ? '#66724a' : '#6d7a63'
  const r = heavy ? 0.15 : 0.18
  if (heavy) {
    // Obuseiro autopropulsado: lagartas, cabine e cano comprido
    for (const x of [-0.23, 0.23]) {
      b.box(0.13, 0.15, 0.78, '#2f3430', { x, y: 0.02 })
      for (let i = 0; i < 5; i += 1) b.cyl(0.055, 0.055, 0.145, 8, '#59624a', { x, y: 0.02, z: -0.28 + i * 0.14, rz: Math.PI / 2 })
    }
    b.box(0.4, 0.13, 0.74, c, { y: 0.13 })
    b.box(0.4, 0.22, 0.36, c, { y: 0.26, z: -0.14 })
    b.box(0.41, 0.045, 0.37, k.primary, { y: 0.4, z: -0.14, shade: 0 })
    b.rod([0, 0.37, 0.02], [0, 0.72, 0.62], 0.052, '#4d573a', 8, 0.04)
    b.rod([0, 0.72, 0.62], [0, 0.77, 0.71], 0.062, '#2f3430', 8)
    b.box(0.09, 0.05, 0.1, '#2f3430', { x: 0.1, y: 0.48, z: -0.18 })
    b.rod([-0.14, 0.48, -0.28], [-0.14, 0.86, -0.32], 0.008, '#2f3430', 4)
    return
  }
  for (const x of [-0.25, 0.25]) wheel(b, x, 0.02, r, '#4c5548', false)
  b.rod([-0.25, r, 0.02], [0.25, r, 0.02], 0.026, PAL.ironDark)
  b.rod([-0.05, r, 0], [-0.17, 0.03, -0.52], 0.032, c)
  b.rod([0.05, r, 0], [0.17, 0.03, -0.52], 0.032, c)
  b.box(0.44, 0.27, 0.025, c, { y: 0.14, z: 0.09, rx: -0.15 })
  b.box(0.445, 0.05, 0.03, k.primary, { y: 0.32, z: 0.065, rx: -0.15, shade: 0 })
  b.rod([0, 0.27, -0.14], [0, 0.52, 0.52], 0.055, '#59655a', 9, 0.036)
  b.rod([0, 0.215, -0.02], [0, 0.4, 0.32], 0.03, PAL.ironDark, 6)
  b.box(0.14, 0.09, 0.1, '#7a6a3e', { x: 0.3, y: 0, z: -0.34 })
  for (let i = 0; i < 3; i += 1) b.cyl(0.02, 0.022, 0.13, 6, PAL.gold, { x: 0.27 + i * 0.035, y: 0.08, z: -0.34 })
}

export function mortar(b: ModelBuilder, k: KitColors): void {
  b.cyl(0.11, 0.12, 0.025, 10, '#3c4540', { x: 0.17, z: 0.16 })
  b.rod([0.17, 0.03, 0.14], [0.13, 0.6, 0.36], 0.05, '#59655a', 9, 0.046)
  b.rod([0.13, 0.45, 0.31], [0.04, 0, 0.46], 0.014, PAL.ironDark, 4)
  b.rod([0.15, 0.45, 0.31], [0.25, 0, 0.46], 0.014, PAL.ironDark, 4)
  b.at(-0.15, 0, -0.1, 0.35, 0.86, () => figure(b, { skin: SKIN.parda, shirt: '#66724a', pants: '#525c3c', boots: '#2a2320', sash: 'P', hat: 'capacete', hatColor: '#5c6843', tool: 'none', extras: ['mochila'] }, k))
  b.cyl(0.024, 0.03, 0.13, 6, '#c9a23a', { x: 0.03, y: 0.3, z: 0.03 })
  b.box(0.17, 0.09, 0.12, '#6b6a3e', { x: 0.3, z: -0.2 })
}

export function supplyTrain(b: ModelBuilder, k: KitColors): void {
  // Locomotiva a vapor e vagão de mantimentos
  b.box(0.2, 0.05, 1.08, '#8d7a5e')
  for (const x of [-0.07, 0.07]) b.box(0.018, 0.02, 1.12, '#c3c9cc', { x, y: 0.05 })
  b.at(0, 0.05, 0.27, 0, 1, () => {
    b.cyl(0.105, 0.105, 0.34, 11, '#2d3338', { y: -0.0, z: 0.07, rx: Math.PI / 2, smooth: true })
    b.box(0.25, 0.27, 0.17, k.primary, { y: 0.09, z: -0.17 })
    b.box(0.3, 0.025, 0.22, '#23282b', { y: 0.36, z: -0.17 })
    b.box(0.255, 0.09, 0.09, '#f7dc8a', { y: 0.22, z: -0.17, shade: 0 })
    b.cyl(0.062, 0.03, 0.2, 9, '#2d3338', { y: 0.26, z: 0.17 })
    b.dome(0.045, PAL.gold, { y: 0.265, z: 0.03, sides: 8 })
    b.prism([[0, 0], [0.13, 0], [0, 0.1]], 0.22, k.secondary, { y: 0.03, z: 0.23 })
    for (const x of [-0.115, 0.115]) for (const z of [-0.16, 0.0, 0.14]) b.cyl(0.062, 0.062, 0.02, 11, k.secondary, { x, y: 0.055, z, rz: Math.PI / 2 })
  })
  b.at(0, 0.05, -0.3, 0, 1, () => {
    b.box(0.27, 0.13, 0.42, PAL.wood, { y: 0.08 })
    b.box(0.275, 0.03, 0.425, k.primary, { y: 0.15, shade: 0 })
    for (const [x, z, c] of [[-0.06, -0.1, '#e0c88e'], [0.06, -0.06, '#c9a86a'], [0, 0.09, PAL.woodLight]] as const) b.box(0.13, 0.11, 0.13, c, { x, y: 0.2, z, ry: x * 3 })
    for (const x of [-0.115, 0.115]) for (const z of [-0.13, 0.13]) b.cyl(0.052, 0.052, 0.02, 10, PAL.ironDark, { x, y: 0.04, z, rz: Math.PI / 2 })
  })
}

// ------------------------------------------------------------------ acessórios sobre as GLB

/** Estandarte do estado: marca toda unidade ÚNICA, atrás do ombro e acima da cabeça. */
export function standard(b: ModelBuilder, k: KitColors, x = -0.33, z = -0.2, h = 1.32): void {
  b.cyl(0.014, 0.02, h, 6, PAL.wood, { x, z })
  b.ball(0.034, PAL.gold, { x, y: h - 0.01, z, detail: 5 })
  b.box(0.3, 0.018, 0.018, PAL.woodDark, { x, y: h - 0.07, z: z + 0.012 })
  b.box(0.27, 0.2, 0.014, k.primary, { x, y: h - 0.27, z: z + 0.014, shade: 0.15 })
  b.raw([[x - 0.135, h - 0.27, z + 0.014], [x + 0.135, h - 0.27, z + 0.014], [x, h - 0.37, z + 0.014]], k.primary, { shade: 0 })
  b.box(0.27, 0.05, 0.02, k.secondary, { x, y: h - 0.17, z: z + 0.014, shade: 0 })
  b.cyl(0.05, 0.05, 0.022, 10, PAL.gold, { x, y: h - 0.257, z: z + 0.016, rx: Math.PI / 2 })
}

export function handCart(b: ModelBuilder, k: KitColors): void {
  // Carrinho do colono: a mudança para fundar cidade
  b.at(-0.36, 0, -0.18, 0.35, 1, () => {
    for (const x of [-0.13, 0.13]) wheel(b, x, 0, 0.095, PAL.woodDark)
    b.box(0.22, 0.12, 0.32, PAL.wood, { y: 0.1 })
    b.box(0.17, 0.12, 0.13, k.primary, { y: 0.2, z: -0.06 })
    b.ball(0.07, '#d9c08a', { y: 0.19, z: 0.07, detail: 6 })
  })
}

export function pikes(b: ModelBuilder, k: KitColors): void {
  // Terço: piques longos cruzados atrás do soldado
  for (const [x, lean] of [[-0.3, -0.08], [-0.2, 0.0], [0.24, 0.07]] as const) {
    b.rod([x, 0, -0.18], [x + lean, 1.42, -0.2], 0.014, PAL.wood)
    b.cone(0.034, 0.13, 4, '#dfe6ea', { x: x + lean, y: 1.4, z: -0.2 })
  }
  b.box(0.2, 0.12, 0.012, k.primary, { x: -0.18, y: 1.2, z: -0.2, shade: 0 })
}

export function ammoChest(b: ModelBuilder, k: KitColors): void {
  b.box(0.2, 0.13, 0.15, PAL.wood, { x: 0.34, z: -0.2 })
  b.box(0.205, 0.03, 0.155, k.primary, { x: 0.34, y: 0.1, z: -0.2, shade: 0 })
  for (const [x, y, z] of [[-0.36, 0, -0.16], [-0.28, 0, -0.22], [-0.33, 0.055, -0.19]] as const) b.ball(0.04, PAL.ironDark, { x, y, z, detail: 6 })
}
