import {
  Carving,
  black,
  bone,
  cream,
  gold,
  green,
  ink,
  mint,
  olive,
  red,
  sand,
  sienna,
  sides,
  walnut,
  wood,
  yellow,
} from './carving'
import { person } from './people'

export function spirit(b: Carving, id: string) {
  const pink = '#f47b90',
    purple = '#782875',
    skin = '#ae5c31',
    flame = '#f65b15'
  switch (id) {
    case 'curupira':
      person(b, ['fire', 'staff', skin, red, flame, 'paint bare', green])
      for (let i = -3; i <= 3; i++) b.leaf(i % 2 ? green : olive, [i * 4, 39, 12], [i * 7, 21, 16], 4)
      for (const s of sides) b.leaf(green, [0, 62, 10], [22 * s, 54, 7], 6)
      break
    case 'saci':
      b.at(0, 9, 0, 0, 1, () => person(b, ['saci', 'none', '#713419', red, red, 'bare', red], false, true))
      b.path('#713419', 7, [0, 43, 0], [11, 32, 11], [1, 20, 0])
      for (let i = 0; i < 4; i++)
        b.loft(i % 2 ? cream : sand, [
          [i * 7, 3 + 4 * i, 3 + 4 * i],
          [8 + i * 7, 13 + 4 * i, 13 + 4 * i, 0, i % 2 ? 3 : -3],
          [10 + i * 7, 6 + 4 * i, 6 + 4 * i],
        ])
      break
    case 'iara':
      b.at(-7, -11, 0, 0, 1, () => person(b, ['bare', 'none', skin, mint, gold, 'braid', green], false, true))
      b.loft(mint, [
        [0, 24, 20],
        [8, 31, 21],
        [20, 22, 16, 0, -6],
        [29, 15, 10, 0, -7],
      ])
      b.bar(green, 12, [16, 11, 2], [40, 18, 2], 9)
      b.bar(mint, 9, [40, 18, 2], [45, 34, 1], 6)
      for (const s of sides) b.leaf(mint, [45, 31, 1], [45 + s * 16, 54, 1], 9)
      for (let i = 0; i < 6; i++) b.oval(cream, -19 + Math.sin(i) * 5, 70 + Math.cos(i) * 5, 7, 3)
      break
    case 'boitata':
      for (let i = 0; i < 18; i++) {
        const a = i * 0.349
        b.oval(i % 2 ? flame : red, Math.cos(a) * 32, 11, Math.sin(a) * 29, 12, 11, 12)
        if (i % 3 === 0)
          b.leaf(yellow, [Math.cos(a) * 32, 13, Math.sin(a) * 29], [Math.cos(a) * 45, 37, Math.sin(a) * 38], 7)
      }
      b.loft(flame, [
        [9, 16, 15],
        [29, 13, 15, 0, 10],
        [56, 10, 12, 0, -5],
        [73, 12, 14],
        [76, 10, 13],
      ])
      b.oval(red, 1, 75, 5, 17, 13, 19)
      b.oval(flame, 1, 72, 21, 15, 8, 14)
      for (let i = -3; i <= 3; i++)
        b.leaf(i % 2 ? flame : yellow, [i * 4, 79, 0], [i * 7 - 8, 104 - 4 * Math.abs(i), -12], 6)
      for (const s of sides) {
        b.oval(yellow, s * 10, 79, 19, 5)
        b.oval(ink, s * 10, 79, 23, 2, 4, 2)
        b.leaf(red, [1, 69, 31], [s * 6, 63, 45], 2)
      }
      break
    case 'mapinguari':
      b.oval(sienna, 0, 47, 0, 34, 43, 27, 10)
      for (const s of sides) {
        b.oval(walnut, s * 17, 11, 5, 14, 11, 18)
        b.bar(walnut, 15, [s * 21, 65, 0], [s * 43, 32, 10], 12)
        for (let i = 0; i < 3; i++) b.bar(cream, 3, [s * (37 + 6 * i), 34, 16], [s * (34 + 6 * i), 17, 23], 0)
      }
      for (let i = -4; i <= 4; i++) b.leaf(i % 2 ? wood : walnut, [i * 6, 74, 13], [i * 10, 45, 18], 9)
      b.oval(walnut, 0, 79, 10, 26, 21, 22)
      b.disk(cream, 0, 80, 31, 13, 6)
      b.disk(gold, 0, 80, 35, 9, 4)
      b.disk(ink, 0, 80, 38, 5, 3)
      b.disk(red, 0, 39, 25, 19, 7)
      b.disk(black, 0, 39, 29, 16, 4)
      for (const s of sides) for (const x of [-9, 0, 9]) b.bar(cream, 4, [x, 39 + s * 13, 32], [x, 39 + s * 5, 33], 0)
      break
    case 'boto':
      b.oval(mint, 0, 6, 0, 24, 6, 27)
      b.loft(
        pink,
        [
          [4, 4, 4, -6],
          [23, 9, 10, -24],
          [43, 16, 19, -19],
          [62, 18, 21, 0],
          [72, 10, 14, 8],
        ],
        12,
      )
      b.oval(pink, 0, 63, 15, 17, 15, 19, 10)
      b.bar(pink, 9, [0, 61, 25], [0, 70, 50], 3)
      b.bar(cream, 6, [0, 56, 26], [0, 63, 48], 2)
      for (const s of sides) {
        b.leaf(pink, [s * 9, 55, 0], [s * 44, 39, 1], 8)
        b.oval(ink, s * 12, 68, 26, 2.6)
        b.leaf(mint, [0, 4, -2], [s * 35, 24, -11], 5)
      }
      b.cyl(23, 23, 3, 12, cream, { y: 73, z: 10 })
      b.cyl(12, 15, 11, 12, cream, { y: 76, z: 10 })
      b.cyl(15, 15, 4, 12, ink, { y: 77, z: 10 })
      break
    case 'cuca':
      person(b, ['witch', 'staff', olive, purple, gold, 'long robe', purple, undefined, yellow])
      b.oval(olive, 0, 71, 22, 11, 6, 16)
      b.block(ink, 0, 70, 29, 19, 2, 13)
      for (const s of sides) {
        b.oval(green, s * 5, 76, 33, 3.2)
        b.bar(bone, 1.5, [s * 8, 72, 33], [s * 8, 67, 33], 0)
      }
      b.oval(purple, -30, 101, 16, 6, 10, 6, 6)
      break
    case 'caipora':
      b.oval(walnut, 0, 35, 0, 21, 21, 43, 10)
      b.oval(sienna, 0, 39, 34, 19, 17, 23)
      b.oval(pink, 0, 34, 54, 9, 6, 6)
      for (const s of sides) {
        for (const t of sides) b.bar(sienna, 6, [s * 12, 32, t * 22], [s * 16, 0, t * 28], 4)
        b.oval(ink, s * 12, 44, 47, 2)
        b.oval(ink, s * 4, 35, 59, 1.6)
        b.leaf(bone, [s * 11, 29, 47], [s * 15, 41, 53], 3)
        b.leaf(walnut, [s * 10, 47, 36], [s * 20, 66, 34], 6)
      }
      b.at(0, 27, -5, 0, 0.8, () => person(b, ['hood', 'bow', skin, green, olive, 'braid cape quiver', green], true))
      break
    default:
      throw new Error('Encantado desconhecido ' + id)
  }
}
