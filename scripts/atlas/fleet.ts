import {
  Carving,
  black,
  blue,
  bone,
  cream,
  gold,
  green,
  gunmetal,
  ink,
  iron,
  leather,
  navy,
  oak,
  red,
  sand,
  sides,
  silver,
  walnut,
  wood,
  yellow,
} from './carving'
import type { Point } from './carving'

const sails: Record<string, [string, string, number, number, number]> = {
  caravela: [walnut, red, 2, 10, 0],
  nau: [oak, navy, 2, 11, 5],
  galeao: [walnut, red, 3, 19, 7],
  fragata: [ink, bone, 3, 5, 9],
  lanchao_juliano: [wood, cream, 2, 3, 3],
}
export function sailboat(b: Carving, id: string) {
  const [body, stripe, n, h, guns] = sails[id]
  const l = 123,
    w = id === 'fragata' ? 32 : 39
  b.hull(l, w, 21, body, { deck: oak })
  b.hull(l + 1, w + 1, 6, stripe, { y: 15, deck: oak })
  b.hull(l + 2, w + 2, 2, gold, { y: 20, deck: oak })
  b.block(body, 0, 22 + h / 2, -44, 29, h, 31)
  b.block(gold, 0, 22 + h, -44, 30, 2, 32)
  for (let i = -2; i <= 2; i++) b.block(navy, i * 5, 22 + h * 0.55, -60, 4, h * 0.56, 1)
  for (const s of sides) {
    for (let i = 0; i < guns; i++) {
      const z = -30 + (60 * i) / (guns - 1)
      b.block(ink, (s * w) / 2, 18, z, 2, 4, 5)
      b.bar(gunmetal, 1.5, [(s * w) / 2, 18, z], [s * (w / 2 + 4), 18, z])
    }
    b.path(gold, 1, [s * w * 0.36, 24, -60], [s * w * 0.5, 24, -23], [s * w * 0.5, 24, 14], [0, 26, 61])
  }
  b.bar(walnut, 2, [0, 20, 48], [0, 33, 77])
  for (let i = 0; i < n; i++) {
    const z = n === 2 ? i * 50 - 25 : (i - 1) * 39
    const y = (n === 2 ? i === 0 : i === 1) ? 106 : 88
    const top = id === 'lanchao_juliano' ? y - 12 : y
    b.bar(walnut, 2.1, [0, 18, z], [0, top + 5, z], 1.2)
    b.raw(
      [
        [0, top + 5, z],
        [0, top - 2, z],
        [2, top, -17 + z],
      ],
      red,
    )
    for (const s of sides) b.bar(walnut, 0.5, [0, top - 7, z], [s * 17, 22, z - 9])
    const count = id === 'caravela' ? 1 : 2
    for (let j = 0; j < count; j++) {
      const floor = 29 + (i === 0 ? h : 0) + (j === 1 ? 28 : 0)
      const ceil = j === count - 1 ? top - 6 : floor + 26
      const a = j === 0 ? 24 : 17
      const color = j === 1 && i === 0 ? (id === 'lanchao_juliano' ? red : navy) : bone
      if (count === 1) {
        b.bar(walnut, 1.5, [0, ceil, z - 4], [0, floor, z + 42])
        const a: Point = [-5, ceil, z - 3],
          c: Point = [-9, floor, z - 10],
          d: Point = [6, floor, z + 44],
          mid: Point = [10, floor + 12, z + 15]
        b.raw([a, mid, d, a, c, mid, c, d, mid], cream)
        b.path(oak, 0.8, a, c, d, a)
      } else {
        // Vergas oblíquas e pano abaulado, com costuras seguindo a barriga da vela.
        const pt = (s: number, v: number): Point => [
          s * a * (1 - v * 0.09),
          floor + (ceil - floor) * v,
          z + s * a * 0.56 + 2 + 8 * Math.sin(v * Math.PI),
        ]
        b.bar(walnut, 1.1, pt(-1.14, 1), pt(1.14, 1))
        for (let k = 0; k < 4; k++) {
          const p = k / 4,
            q = p + 0.25
          b.raw([pt(-1, p), pt(1, p), pt(1, q), pt(-1, p), pt(1, q), pt(-1, q)], color)
          for (const s of [-0.95, 0, 0.95]) b.bar(color === bone ? cream : gold, 0.42, pt(s, p), pt(s, q))
        }
      }
    }
  }
}

export function canoe(b: Carving, id: string) {
  const light = id === 'canoa',
    river = id === 'canoeiro_araguaia',
    col = light ? leather : river ? walnut : red
  b.loft(
    walnut,
    [
      [0, 9, 57],
      [6, 13, 66],
      [14, 15, 74],
    ],
    16,
  )
  b.loft(
    col,
    [
      [8, 14, 70],
      [15, 16, 76],
      [17, 14, 74],
    ],
    16,
  )
  b.loft(
    oak,
    [
      [17, 13, 72],
      [17.6, 13, 71],
    ],
    16,
  )
  for (const s of sides) {
    b.leaf(col, [0, 10, s * 65], [0, 25, s * 79], 6)
    for (let i = -4; i <= 4; i++) {
      const x = (z: number) => s * (16.2 - 0.0017 * z * z)
      const z = i * 9
      b.raw(
        [
          [x(z - 4), 15, z - 4],
          [x(z), 9, z],
          [x(z + 4), 15, z + 4],
        ],
        river ? yellow : cream,
      )
    }
  }
  const n = light ? 2 : 3
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * 37,
      s = i === 1 ? -1 : 1
    const archer = !light && i === 2
    const y = archer ? 41 : 23
    const skin = '#af5e33'
    b.bar(navy, 6, [0, 17, z], [0, y - 4, z], 5)
    b.bar(skin, 6, [0, y - 6, z], [0, y + 5, z], 8)
    b.oval(skin, 0, y + 12, z, 7, 8, 7, 6)
    b.dome(8, ink, { y: y + 13, z })
    b.cyl(8.2, 8.2, 2.4, 9, light ? red : blue, { y: y + 14, z })
    for (const j of sides) b.oval(black, j * 3, y + 12, z + 6, 0.9, 1.2, 1, 5)
    if (!light)
      for (let j = -2; j <= 2; j++)
        b.leaf(river ? yellow : i === 0 ? red : blue, [j * 2, y + 16, z], [j * 6, y + 30 - Math.abs(j) * 2, z - 4], 2.3)
    if (archer) {
      b.bar(skin, 2.8, [0, y + 2, z], [0, y + 4, z + 16])
      b.bar(skin, 2.3, [-5, y + 1, z], [-3, y + 7, z + 5])
      b.bar(skin, 2.3, [4, y + 1, z], [4, y + 6, z + 10])
      if (river) {
        b.bar(walnut, 1, [0, 18, z + 15], [0, 78, z + 15])
        b.bar(silver, 3, [0, 77, z + 15], [0, 87, z + 15], 0.1)
      } else {
        b.path(sand, 1.4, [0, y - 13, z + 11], [0, y + 5, z + 19], [0, y + 23, z + 11])
        b.path(bone, 0.4, [0, y - 13, z + 11], [0, y + 5, z], [0, y + 23, z + 11])
      }
    } else {
      b.bar(oak, 1.7, [s * 6, y + 9, z + 9], [s * 28, 7, z - 9])
      b.bar(oak, 3.6, [s * 24, 13, z - 5], [s * 32, 2, z - 14])
      b.bar(skin, 2.4, [s * 5, y + 2, z], [s * 13, y, z + 4])
      b.bar(skin, 2.4, [-s * 6, y + 2, z], [s * 6, y + 9, z + 9])
    }
  }
}

export function warship(b: Carving, id: string) {
  const carrier = id === 'porta_avioes',
    big = id === 'couracado',
    small = id === 'corveta',
    sub = id === 'submarino'
  const c = big ? bone : iron
  if (sub) {
    b.oval(gunmetal, 0, 14, 0, 16, 14, 71, 14)
    b.loft(
      ink,
      [
        [16, 12, 46],
        [27, 10, 38],
        [30, 7, 26],
      ],
      12,
    )
    b.block(iron, 0, 35, -7, 12, 14, 23)
    b.block(red, 0, 40, -7, 12.5, 3, 24)
    b.path(gold, 1.6, [0, 40, -5], [0, 55, -5], [0, 55, 3])
    b.block(iron, 0, 17, -54, 40, 3, 12)
    b.block(gunmetal, 0, 18, -54, 3, 26, 12)
    for (const s of sides) for (let i = 0; i < 5; i++) b.block(blue, s * 10, 25, i * 8 - 16, 2, 2, 4)
    return
  }
  b.hull(140, 34, 20, red)
  b.hull(148, 40, 18, c, { y: 7, deck: big ? wood : gunmetal })
  for (const s of sides) {
    b.path(silver, 0.8, [s * 14, 25, -74], [s * 20, 25, -33], [s * 20, 25, 18], [s * 11, 25, 53], [0, 25, 74])
    b.block(green, s * 19.4, 19, 0, 2, 9, 9, 0, 0.785)
    b.block(yellow, s * 20.6, 19, 0, 1, 6, 6, 0, 0.785)
    b.block(navy, s * 21.2, 19, 0, 0.8, 3, 3)
  }
  const x = carrier ? 14 : 0
  b.block(c, x, 32, 7, carrier ? 16 : 24, 16, 32)
  b.block(ink, x, 39, 7, carrier ? 17 : 25, 5, 32)
  b.block(silver, x, 43, 7, carrier ? 18 : 26, 4, 33)
  for (let i = 0; i < 5; i++) b.block(iron, x - 9 + 4.5 * i, 39, 23, 1, 5, 1)
  b.bar(iron, 3, [x, 44, 6], [x, 68, 6], 1)
  b.block(gunmetal, x, 59, 6, 24, 2, 2)
  b.block(silver, x, 67, 6, 15, 5, 2)
  b.oval(gold, x, 51, 14, 4)
  if (carrier) {
    b.block(ink, 0, 26, 0, 56, 4, 148)
    for (const s of sides) b.block(sand, s * 24, 28, 0, 1, 1, 147)
    for (let i = -6; i <= 6; i++) b.block(bone, -10, 28, i * 11, 2, 1, 6)
    for (const z of [-35, 23]) {
      b.bar(bone, 3, [-11, 31, z - 11], [-11, 31, z + 16], 0.5)
      b.raw(
        [
          [-25, 31, z - 7],
          [4, 31, z - 7],
          [-11, 32, z + 8],
        ],
        silver,
      )
      b.leaf(bone, [-11, 31, z - 9], [-11, 38, z - 11], 3)
    }
    return
  }
  for (let i = 0; i < (small ? 1 : 2); i++) {
    b.cyl(5, 7, 20, 8, c, { y: 25, z: -17 - 14 * i })
    b.cyl(5, 5, 4, 8, gunmetal, { y: 45, z: -17 - 14 * i })
  }
  for (const s of sides) {
    for (let j = 0; j < 8; j++) b.disk(gunmetal, s * 19, 19, 9 * j - 34, 1.5, 3, 6)
    if (s < 0 && small) {
      b.oval(iron, 0, 34, -46, 7, 6, 10)
      b.bar(gunmetal, 3, [0, 34, -46], [0, 39, -68], 1)
      b.block(ink, 0, 42, -46, 36, 1, 2)
      b.block(ink, 0, 42, -46, 2, 1, 36)
    } else {
      b.cyl(8, 10, 8, 9, gunmetal, { y: 25, z: s * 41 })
      for (const j of sides) b.bar(iron, 1.5, [j * 3, 31, s * 44], [j * 3, 36, s * 66])
    }
  }
}
