import { ModelBuilder, PAL } from '../../src/render/kit/ModelBuilder'

export type Point = [number, number, number]
type Ring = [y: number, width: number, depth: number, z?: number, x?: number]
export const { wood, woodDark: walnut, woodLight: oak, gold, iron, ironDark: gunmetal } = PAL
export const ink = '#201d29',
  navy = '#284480',
  blue = '#24679c',
  bone = '#fff0cc',
  red = '#c93227',
  green = '#26734b',
  mint = '#199797',
  sand = '#e3ac50',
  leather = '#8d4223',
  cream = '#ebd5a3',
  silver = '#a7b5c5',
  black = '#20191b',
  sienna = '#542d21',
  olive = '#607647',
  yellow = '#ffc441'
export const sides = [-1, 1]

/** Perfis da talha em centímetros. Largura e profundidade são raios. Frente em +Z. */
export class Carving extends ModelBuilder {
  loft(color: string, rings: Ring[], n = 10) {
    const triangles: Point[] = []
    const rows = rings.map(([y, w, d, z = 0, x = 0]) =>
      Array.from({ length: n }, (_, i): Point => {
        const a = ((i + 0.5) * 2 * Math.PI) / n
        return [x + w * Math.sin(a), y, z + d * Math.cos(a)]
      }),
    )
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      for (let t = 1; t < rows.length; t++) {
        const a = rows[t - 1],
          b = rows[t]
        triangles.push(a[i], a[j], b[i], b[i], a[j], b[j])
      }
      if (i > 0 && j > 0) {
        const a = rows[0],
          b = rows[rows.length - 1]
        triangles.push(a[0], a[j], a[i], b[0], b[i], b[j])
      }
    }
    this.raw(triangles, color)
  }

  oval(c: string, x: number, y: number, z: number, w: number, h = w, d = w, n = 6) {
    this.ball(1, c, { x, y: y - h, z, sx: w, sy: h, sz: d, detail: n - 1, smooth: false })
  }
  block(c: string, x: number, y: number, z: number, w: number, h: number, d: number, rz = 0, rx = 0, ry = 0) {
    this.box(w, h, d, c, { x, y: y - h / 2, z, rz, rx, ry })
  }
  bar(c: string, r: number, p: Point, q: Point, r2 = r, n = r < 1.61 ? 4 : 5) {
    this.rod(p, q, r, c, n, r2)
  }
  path(c: string, r: number, ...ps: Point[]) {
    for (let i = 1; i < ps.length; i++) this.bar(c, r, ps[i - 1], ps[i])
  }
  // As plumas, hojas y llamas se pliegan sobre un nervio en relieve.
  leaf(c: string, p: Point, q: Point, w: number) {
    const [x, y, z] = p,
      [u, v, t] = q
    const m = Math.hypot(u - x, v - y) || 1
    const k = ((v - y) * w) / m,
      l = ((x - u) * w) / m
    const a: Point = [x + 0.46 * (u - x) - k, y + 0.46 * (v - y) - l, (z + t) / 2]
    const b: Point = [a[0] + 2 * k, a[1] + 2 * l, a[2]]
    const h: Point = [a[0] + k, a[1] + l, a[2] + w * 0.65]
    this.raw([p, b, h, b, q, h, q, a, h, a, p, h, p, a, b, a, q, b], c)
  }
  disk(c: string, x: number, y: number, z: number, r: number, h: number, n = 10) {
    this.bar(c, r, [x, y, z - h / 2], [x, y, z + h / 2], r, n)
  }
  zig(c: string, x: number, y: number, z: number, w: number, h: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = x - w / 2 + (i * w) / count
      this.raw(
        [
          [a, y + h, z],
          [a + w / count / 2, y, z + 0.3],
          [a + w / count, y + h, z],
        ],
        c,
      )
    }
  }
}
