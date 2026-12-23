import {
  Carving,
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
  olive,
  red,
  sand,
  sides,
  silver,
  walnut,
  wood,
  yellow,
} from './carving'
import { canoe, sailboat, warship } from './fleet'
import { horse, people, person, soldier } from './people'

function wheel(b: Carving, x: number, z: number, r: number, c: string = wood) {
  const s = Math.sign(x)
  b.bar(c, r, [x - 2, r, z], [x + 2, r, z], r, 12)
  b.bar(ink, r * 0.77, [x + s * 2, r, z], [x + s * 2.4, r, z], r * 0.77, 10)
  for (let j = 0; j < 8; j++)
    b.bar(
      c,
      1.3,
      [x + s * 2.6, r, z],
      [x + s * 2.6, r + r * 0.82 * Math.sin(j * 0.7854), z + r * 0.82 * Math.cos(j * 0.7854)],
      1.8,
      4,
    )
  b.bar(gold, r * 0.23, [x, r, z], [x + s * 5, r, z])
}

function cart(b: Carving) {
  for (const s of sides) {
    wheel(b, s * 18, 0, 14)
    b.bar(walnut, 2, [s * 11, 13, -24], [s * 12, 38, 58])
    b.oval(sand, s * 7, 34, 11, 9, 11, 10)
  }
  b.block(wood, 0, 20, 0, 32, 14, 45)
  for (const y of [15, 24]) b.block(walnut, 0, y, 0, 33, 2, 46)
  b.block(oak, 0, 35, -9, 25, 18, 19)
  b.block(navy, 0, 36, -9, 5, 19, 20)
  for (let j = 0; j < 4; j++) b.leaf(green, [0, 39, 8], [j * 7 - 11, 53 - Math.abs(j - 1) * 3, 4 + j * 4], 4)
}

function cannon(b: Carving, id: string) {
  const bronze = id === 'bombarda',
    armored = id === 'artilharia_unit'
  const c = bronze ? gold : armored ? olive : gunmetal,
    r = bronze ? 13 : 7
  for (const s of sides) {
    wheel(b, 25 * s, 0, 21, armored ? iron : walnut)
    b.bar(bronze ? leather : wood, 6, [s * 13, 26, 16], [s * 8, 6, -50], 5, 5)
  }
  b.bar(walnut, 4, [-25, 21, 0], [25, 21, 0])
  b.bar(c, r * 1.25, [0, 27, -22], [0, 39, 48], r, 12)
  b.oval(c, 0, 27, -22, r * 1.24)
  for (const j of [-16, -3, 38, 49])
    b.bar(
      armored ? iron : gold,
      r * (j < 0 ? 1.34 : 1.14),
      [0, 31 + j * 0.17, j - 3],
      [0, 31 + j * 0.17, j + 1],
      r * (j < 0 ? 1.34 : 1.14),
      12,
    )
  b.disk(ink, 0, 39.5, 50.5, r * 0.7, 2)
  if (armored)
    b.prism(
      [
        [-4, 0],
        [6, 0],
        [1, 39],
        [-7, 34],
      ],
      51,
      olive,
      { y: 16, z: 13 },
    )
  if (id === 'canhao_campanha') {
    b.block(oak, 28, 9, -34, 17, 18, 19)
    b.block(walnut, 28, 10, -34, 18, 4, 20)
    for (let i = 0; i < 3; i++) b.oval(gunmetal, 22 + i * 6, 3, -20, 3)
  }
}

function tracked(b: Carving, heavy: boolean) {
  for (const s of sides) {
    b.prism(
      [
        [-45, 0],
        [41, 0],
        [53, 15],
        [47, 21],
        [-50, 21],
        [-55, 14],
      ],
      14,
      ink,
      { x: s * 27 },
    )
    for (let i = -2; i <= 2; i++) {
      b.bar(olive, 9, [s * 32, 11, i * 18], [s * 35, 11, i * 18], 9, 10)
      b.bar(iron, 5, [s * 35, 11, i * 18], [s * 36, 11, i * 18], 5, 8)
    }
    for (let i = -5; i <= 5; i++) b.block(gunmetal, s * 27, 20, i * 9, 15, 4, 5)
    b.block(olive, s * 26, 24, 0, 19, 4, 101)
    b.disk(cream, s * 26, 25, 51, 3, 2)
  }
  b.prism(
    [
      [-52, 0],
      [52, 0],
      [38, 20],
      [-46, 20],
    ],
    50,
    olive,
    { y: 15 },
  )
  if (heavy) {
    b.prism(
      [
        [-39, 0],
        [15, 0],
        [7, 29],
        [-38, 29],
      ],
      47,
      olive,
      { y: 34 },
    )
    b.bar(olive, 6, [0, 50, 1], [0, 89, 80], 4, 10)
    b.bar(gunmetal, 6, [0, 85, 72], [0, 90, 82])
    b.block(yellow, 0, 34, 0, 52, 4, 82)
  } else {
    b.loft(
      olive,
      [
        [33, 24, 26],
        [43, 22, 24],
        [54, 17, 20],
      ],
      10,
    )
    b.bar(olive, 5, [0, 43, 10], [0, 49, 75], 3.4, 10)
    b.bar(gunmetal, 4, [0, 48, 65], [0, 49, 76])
    for (const s of sides) b.block(navy, s * 14, 36, -36, 11, 2, 22)
  }
  b.cyl(10, 11, 4, 9, gunmetal, { y: heavy ? 63 : 54, z: -10 })
  b.bar(gunmetal, 0.7, [12, 47, -13], [12, 80, -15])
  for (const s of sides) b.block(gold, s * 25, 26, 0, 3, 6, 14, 0, 0.66)
}

function steam(b: Carving) {
  for (const s of sides) {
    for (const z of [-58, -32, 2, 25, 47]) wheel(b, s * 14, z, 10, z < 0 ? iron : red)
    b.bar(silver, 1.6, [s * 18, 10, 0], [s * 18, 10, 47])
  }
  b.block(wood, 0, 14, 0, 26, 7, 133)
  b.block(navy, 0, 33, 0, 31, 36, 22)
  b.block(cream, 0, 40, 0, 32, 14, 13)
  b.block(ink, 0, 52, 0, 36, 4, 28)
  b.disk(gunmetal, 0, 28, 36, 13, 48, 12)
  b.disk(gold, 0, 28, 60, 9, 3)
  b.disk(ink, 0, 28, 62, 7, 2)
  b.cyl(8, 4, 19, 9, ink, { y: 39, z: 48 })
  b.cyl(8.4, 8.4, 3, 9, gold, { y: 56, z: 48 })
  b.dome(7, gold, { y: 39, z: 24 })
  b.prism(
    [
      [0, 0],
      [13, 0],
      [1, 12],
    ],
    31,
    red,
    { y: 6, z: 60 },
  )
  b.block(wood, 0, 23, -43, 28, 16, 50)
  b.block(blue, 0, 28, -43, 29, 4, 51)
  for (let i = 0; i < 3; i++) b.oval(i === 0 ? oak : sand, 0, 32, -58 + 15 * i, 13, 10 + i * 2, 10)
}

function pennant(b: Carving, y: number, z: number) {
  b.bar(walnut, 1.2, [0, 18, z], [0, y, z])
  b.raw(
    [
      [0, y, z],
      [0, y - 16, z],
      [6, y - 9, z - 24],
    ],
    green,
  )
  b.leaf(gold, [0, y - 3, z], [0, y - 13, z], 5)
}

export function carveUnit(b: Carving, id: string) {
  if (people[id]) {
    soldier(b, people[id])
    if (id === 'colono') b.at(32, 0, -41, -0.2, 1, () => cart(b))
    if (id === 'morteiro') {
      b.cyl(14, 14, 4, 9, gunmetal, { x: 35, z: 16 })
      b.bar(olive, 6, [35, 1, 16], [35, 65, 43], 5.5, 10)
      b.bar(ink, 4, [35, 65, 43], [35, 66, 43.5])
      for (const s of sides) b.bar(gunmetal, 1.8, [35, 42, 33], [35 + s * 15, 0, 51])
      b.block(olive, 42, 8, -7, 21, 16, 18)
    }
    return
  }
  switch (id) {
    case 'tropa_mulas':
      horse(b, wood, navy, true)
      break
    case 'bombarda':
    case 'canhao_campanha':
    case 'artilharia_unit':
      cannon(b, id)
      break
    case 'canoa':
    case 'canoa_manao':
    case 'canoeiro_araguaia':
      canoe(b, id)
      break
    case 'nau':
    case 'galeao':
    case 'fragata':
    case 'caravela':
    case 'lanchao_juliano':
      sailboat(b, id)
      break
    case 'porta_avioes':
    case 'corveta':
    case 'destroier':
    case 'couracado':
    case 'submarino':
      warship(b, id)
      break
    case 'blindado':
    case 'artilharia_pesada':
      tracked(b, id === 'artilharia_pesada')
      break
    case 'trem_suprimentos':
      steam(b)
      break
    case 'ariete':
      for (const s of sides)
        for (const t of sides) {
          wheel(b, s * 25, t * 30, 13)
          b.bar(wood, 3, [s * 20, 15, t * 30], [s * 20, 54, t * 30])
          b.path(gunmetal, 1, [s * 18, 53, t * 23], [0, 21, t * 23])
        }
      b.block(walnut, 0, 17, 0, 43, 6, 89)
      b.bar(wood, 10, [0, 31, -53], [0, 31, 47], 10, 10)
      b.bar(iron, 11, [0, 31, 47], [0, 31, 73], 0, 8)
      for (const z of [-40, 40]) b.disk(gold, 0, 31, z, 11, 5)
      for (let i = 0; i < 9; i++)
        b.prism(
          [
            [-27, 0],
            [0, 18],
            [27, 0],
            [27, 5],
            [0, 23],
            [-27, 5],
          ],
          11,
          i % 2 ? navy : red,
          { y: 52, z: (i - 4) * 11, ry: Math.PI / 2 },
        )
      break
    case 'barcaca':
      b.hull(125, 51, 18, wood, { deck: oak })
      b.hull(128, 53, 4, green, { y: 14, deck: oak })
      for (const s of sides) {
        b.path(gold, 1.1, [s * 19, 18, -60], [s * 27, 18, -26], [s * 27, 18, 15], [0, 18, 63])
        for (const z of [-25, -14, -3, 8, 19]) b.bar(walnut, 1, [s * 22, 5, z], [s * 27, 18, z])
      }
      for (const x of [-9, 11]) b.block(walnut, x, 31, -11, 4, 28, 3)
      b.block(cream, 0, 31, -30, 37, 28, 37)
      b.gable(45, 45, 13, navy, { y: 45, z: -30 })
      for (const s of sides) b.block(blue, s * 19, 35, -30, 2, 12, 17)
      for (let i = 0; i < 4; i++) b.block([red, gold, olive, wood][i], i % 2 ? 10 : -10, 29, i < 2 ? 3 : 25, 19, 20, 19)
      for (const z of [3, 25])
        for (const x of [-10, 10]) {
          b.block(walnut, x, 39.5, z, 3, 2, 20)
          b.block(walnut, x, 39.5, z, 20, 2, 3)
          b.block(walnut, x, 29, z + 10, 3, 20, 1)
        }
      pennant(b, 86, -32)
      break
    case 'canhoneira_fluvial':
      b.hull(125, 43, 17, gunmetal, { deck: oak })
      b.block(bone, 0, 28, -10, 39, 24, 60)
      b.block(navy, 0, 40, -10, 45, 4, 66)
      b.cyl(6, 5, 33, 10, ink, { y: 42, z: -17 })
      b.cyl(6, 6, 4, 10, gold, { y: 69, z: -17 })
      for (const s of sides) wheel(b, s * 24, -15, 19, red)
      b.cyl(9, 13, 10, 9, iron, { y: 17, z: 34 })
      b.bar(gunmetal, 3, [0, 23, 35], [0, 27, 65])
      break
    case 'jangadeiro':
      for (let i = -3; i <= 3; i++) b.bar(oak, 4, [i * 8, 4, -59], [i * 8, 4, 60], 4, 8)
      for (const z of [-35, 32]) b.block(walnut, 0, 9, z, 55, 4, 5)
      b.bar(wood, 2, [0, 7, 4], [0, 112, 4])
      b.raw(
        [
          [0, 108, 4],
          [0, 29, 4],
          [12, 46, -17],
          [0, 29, 4],
          [4, 29, -53],
          [12, 46, -17],
          [4, 29, -53],
          [0, 108, 4],
          [12, 46, -17],
        ],
        bone,
      )
      b.bar(walnut, 1.2, [0, 29, 4], [4, 29, -53])
      b.at(0, 8, 25, 0, 0.49, () => person(b, ['straw', 'oar', '#9d5631', cream, green, '', blue]))
      break
    default:
      throw new Error('Sem escultura para ' + id)
  }
}
