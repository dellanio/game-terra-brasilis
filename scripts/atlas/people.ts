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
  mint,
  navy,
  oak,
  olive,
  red,
  sand,
  sienna,
  sides,
  silver,
  walnut,
  wood,
  yellow,
} from './carving'
import type { Point } from './carving'
import { head } from './dress'

const native = '#b76435',
  brown = '#ad6741',
  dark = '#693622',
  light = '#df9968',
  gray = '#aaa095'
type Uniform = [
  hat: string,
  tool: string,
  skin: string,
  cloth: string,
  trim: string,
  marks: string,
  trousers?: string,
  horse?: string,
  hair?: string,
]
export const people: Record<string, Uniform> = {
  guerreiro_borduna: ['fan', 'club', native, mint, red, 'paint bare', ink],
  arqueiro: ['plumes', 'bow', native, mint, red, 'paint bare quiver', red],
  batedor: ['bare', 'spear', native, navy, gold, 'bare pack roll', navy],
  colono: ['straw', 'hoe', light, bone, red, 'beard cart', walnut],
  trabalhador: ['straw', 'pick', brown, bone, navy, 'basket', wood],
  lanceiro: ['morion', 'spear', light, iron, navy, 'shield beard', red],
  besteiro: ['morion', 'crossbow', light, navy, gold, 'quiver beard', red],
  batedor_montado: ['cowboy', 'spear', brown, leather, navy, 'beard', cream, leather],
  terco_ordenancas: ['morion', 'pike', light, gunmetal, red, 'shield pikes beard', navy],
  arcabuzeiro: ['tricorn', 'musket', light, navy, red, 'moustache coat'],
  dragao: ['tricorn', 'saber', light, navy, red, 'beard', cream, leather],
  fuzileiro: ['shako', 'bayonet', brown, green, yellow, 'pack officer moustache', bone],
  cacador: ['tricorn', 'musket', light, green, navy, 'beard coat pack roll', walnut],
  lanceiro_cavalo: ['shako', 'pike', light, navy, red, 'officer moustache', cream, bone],
  engenheiro: ['pith', 'survey', light, cream, navy, 'beard book', wood],
  voluntario_patria: ['kepi', 'bayonet', dark, navy, yellow, 'pack', bone],
  atirador: ['felt', 'rifle', brown, sand, red, 'belt moustache', wood],
  cavalaria_ligeira: ['kepi', 'saber', brown, blue, sand, 'belt', walnut, sienna],
  infantaria_selva: ['beret', 'rifle', brown, olive, green, 'pack camo', olive],
  morteiro: ['helmet', 'shell', brown, olive, navy, 'pack', olive],
  terco_henriques: ['morion', 'saber', dark, bone, gold, 'shield beard', navy],
  vaqueiro_jenipapo: ['cowboy', 'blade', brown, leather, red, 'coat moustache', wood],
  dragoes_minas: ['shako', 'saber', light, red, bone, 'officer cape', cream, oak],
  cavaleiro_guaicuru: ['fan', 'pike', native, mint, blue, 'bare paint', mint, 'pinto'],
  lanceiro_negro: ['wrap', 'pike', dark, green, red, 'cape', bone, black],
  seringueiro_armado: ['straw', 'musket', brown, cream, green, 'cup roll', walnut],
  guarnicao_macapa: ['morion', 'spear', light, blue, navy, 'board beard', cream, undefined, gray],
  cabano: ['straw', 'blade', native, red, cream, 'board', bone],
  guarda_territorial: ['pith', 'bayonet', brown, cream, green, 'belt', sand],
  vaqueiro_lavrado: ['straw', 'pike', brown, cream, blue, 'roll', leather, oak],
  guerreiro_palmares: ['wrap', 'spear', dark, red, blue, 'bare shield', bone],
  batalhao_periquitos: ['shako', 'bayonet', dark, '#3f9c48', red, 'officer', bone],
  balaio: ['straw', 'axe', brown, cream, red, 'beard basket', red],
  terco_insurreicao: ['black', 'musket', light, red, red, 'beard', ink],
  arqueiro_potiguar: ['fan', 'bow', native, red, mint, 'paint bare quiver', navy],
  guerreiro_serigy: ['fan', 'club', native, green, bone, 'paint bare board', yellow],
  candango: ['hard', 'spade', brown, yellow, blue, 'roll', navy],
  tropeiro_goiano: ['felt', 'blade', brown, sand, green, 'cape beard basket', wood, wood],
  comissao_rondon: ['pith', 'survey', brown, cream, blue, 'pack', olive],
  miliciano_capixaba: ['tricorn', 'musket', light, '#599ae3', '#f69496', 'belt', bone],
  fuzileiro_naval: ['sailor', 'bayonet', dark, bone, blue, '', navy],
  moncao_sp: ['felt', 'oar', brown, wood, red, 'pack beard', walnut],
  tropeiro_pr: ['cowboy', 'spear', light, green, bone, 'cape', cream, walnut],

  placido_castro: ['felt', 'saber', light, cream, green, 'officer moustache cape', olive, bone],
  cabralzinho: ['kepi', 'saber', brown, navy, gold, 'officer moustache', cream, gray],
  ajuricaba: ['fan', 'spear', native, blue, red, 'paint bare cape', navy, bone],
  eduardo_angelim: ['bare', 'blade', brown, bone, red, 'cape', wood, leather],
  aluizio_ferreira: ['peaked', 'map', brown, olive, gold, 'officer', olive],
  lobo_dalmada: ['tricorn', 'saber', light, blue, gold, 'officer coat', bone, undefined, gray],
  teotonio_segurado: ['bare', 'map', light, navy, bone, 'robe book', ink],
  zumbi_palmares: ['wrap', 'spear', dark, navy, red, 'shield cape bare', cream, black],
  maria_quiteria: ['shako', 'saber', brown, navy, green, 'braid officer skirt', bone, bone],
  dragao_do_mar: ['straw', 'oar', dark, bone, '#d96c26', 'beard', cream, undefined, gray],
  negro_cosme: ['wrap', 'saber', dark, green, red, 'map beard', ink, wood],
  andre_vidal: ['morion', 'saber', light, gunmetal, red, 'moustache officer cape', navy, bone],
  frei_caneca: ['bare', 'book', brown, walnut, bone, 'robe', walnut, undefined, sienna],
  mandu_ladino: ['fan', 'club', native, green, yellow, 'paint bare cape', green, oak],
  felipe_camarao: ['morion', 'bow', native, gunmetal, red, 'officer quiver', red, bone],
  serigy: ['fan', 'pike', native, green, bone, 'bare paint cape', green, bone],
  juscelino_kubitschek: ['bare', 'map', light, navy, green, 'suit', navy, undefined, walnut],
  pedro_ludovico: ['linen', 'bag', light, cream, red, 'suit', cream],
  marechal_rondon: ['felt', 'survey', brown, sand, green, 'moustache pack', olive],
  antonio_joao: ['kepi', 'pike', light, blue, gold, 'moustache', navy, leather],
  maria_ortiz: ['bare', 'jar', brown, bone, '#b12849', 'braid skirt', red, bone],
  tiradentes: ['bare', 'chain', light, blue, red, 'beard long', cream, wood, walnut],
  arariboia: ['fan', 'bow', native, blue, yellow, 'paint bare quiver', red, 'pinto'],
  jose_bonifacio: ['bare', 'map', light, green, red, 'officer coat', bone, undefined, gray],
  barao_serro_azul: ['tall', 'cane', light, green, ink, 'suit moustache coat', ink],
  bento_goncalves: ['black', 'saber', brown, green, red, 'beard cape', cream, black],
  anita_garibaldi: ['bare', 'saber', light, red, green, 'braid skirt', ink, oak, walnut],
}

export function horse(b: Carving, color: string, cloth: string, mule = false) {
  const c = color === 'pinto' ? cream : color,
    mane = color === oak ? sand : color === bone ? gray : black
  b.loft(
    c,
    [
      [35, 10, 26],
      [42, 15, 36],
      [55, 17, 36],
      [65, 13, 30],
      [68, 6, 21],
    ],
    12,
  )
  b.bar(c, 15, [0, 51, 23], [0, 78, 35], 9, 9)
  b.bar(mane, 8, [0, 59, 17], [0, 82, 30], 5, 7)
  b.loft(
    c,
    [
      [61, 6, 7, 49],
      [65, 8, 9, 48],
      [73, 10, 13, 41],
      [82, 10, 12, 37],
      [86, 6, 8, 36],
    ],
    10,
  )
  b.oval(color === bone ? walnut : sienna, 0, 65, 53, 8, 6, 6)
  b.bar(mane, 6, [0, 57, -32], [0, 34, -44], 7)
  b.bar(mane, 7, [0, 34, -44], [0, 14, -48], 2)
  b.block(cloth, 0, 56, -4, 35, 19, 34)
  b.block(gold, 0, 47, -4, 36, 3, 34)
  b.oval(walnut, 0, 65, -3, 16, 6, 21, 5)
  for (const s of sides) {
    b.bar(c, 4, [s * 6, 82, 34], [s * 8, mule ? 105 : 95, 33], 0.7)
    b.oval(ink, s * 8.9, 77, 44, 2, 2.4, 2.2, 5)
    b.oval(bone, s * 9.6, 78, 45, 0.8, 0.9, 0.6, 5)
    b.oval(ink, s * 4, 66, 58, 1.6, 1, 1, 5)
    b.path(walnut, 1.5, [s * 10, 82, 35], [s * 9, 66, 49], [s * 7, 70, 55], [0, 70, 57])
    b.bar(sienna, 1.1, [s * 9, 67, 49], [s * 16, 72, 5])
    b.oval(gold, s * 10, 68, 49, 2.7, 2.7, 2, 5)
    if (color === 'pinto') for (const z of [-24, 23]) b.oval(wood, s * 13, 52, z, 4, 9, 8, 5)
    for (const t of sides) {
      const high = t === 1 && s === -1 && !mule
      const knee: Point = [s * 10, high ? 34 : 22, t * 24 + (high ? 18 : -3)]
      const ankle: Point = [s * 10, high ? 19 : 5, t * 27 + s * 6]
      b.bar(c, 8, [s * 9, 51, t * 22], knee, 4.3)
      b.bar(c, 4.3, knee, ankle, 3.3)
      b.cyl(4.4, 5.4, 6, 7, gunmetal, { x: ankle[0], y: ankle[1] - 5, z: ankle[2] })
    }
  }
  if (mule) {
    for (const s of sides) {
      b.block(sand, s * 19, 55, 0, 14, 22, 28)
      b.block(cream, s * 19, 63, 0, 16, 7, 30)
      b.block(walnut, s * 26, 58, 0, 2, 14, 4)
      b.block(gold, s * 27, 56, 0, 2, 4, 5)
    }
    b.block(oak, 0, 75, 0, 31, 15, 26)
    b.bar(red, 6, [-15, 71, -20], [15, 71, -20])
  }
}

function equipment(b: Carving, tool: string, trim: string, c: Point, d: Point) {
  const [x, y, z] = c
  if (tool === 'bow' || tool === 'crossbow') {
    const cross = tool === 'crossbow'
    const [a, h, l] = d
    const limb = (i: number): Point => (cross ? [a + i * 24, h, l - 9 * i * i] : [a, h + 33 * i, l - 13 * i * i])
    for (const s of sides) {
      b.path(oak, 1.8, limb(0), limb(0.5 * s), limb(0.83 * s), limb(s))
      b.bar(bone, 0.4, limb(s), c)
    }
    b.bar(cross ? walnut : wood, cross ? 3.2 : 0.76, c, [a + 5, h, l + 17])
    b.bar(iron, 3, [a + 5, h, l + 17], [a + 7, h, l + 24], 0.1, 4)
  } else if (['rifle', 'musket', 'bayonet'].includes(tool)) {
    const up = tool === 'bayonet',
      p: Point = up ? [-23, 29, 11] : [-17, 60, 3],
      q: Point = up ? [35, 83, 28] : [24, 59, 75]
    b.bar(walnut, 4.6, p, d, 2.6)
    b.bar(gunmetal, 2, [x, y + 2, z], q, 1.6)
    b.bar(gold, 2.8, [x, y + 2, z], [x + 2, y + (up ? 4 : 2), z + (up ? 1 : 4)])
    if (up) b.bar(silver, 2, q, [47, 94, 31], 0, 4)
    if (tool === 'rifle') b.block(ink, 2, 55, 31, 5, 12, 6, 0, -0.2)
  } else if (tool === 'club') {
    b.bar(walnut, 2.7, [x + 3, y - 12, z], [x - 7, y + 21, z])
    b.bar(wood, 5, [x - 6, y + 17, z], [x - 13, y + 40, z], 8, 7)
    for (let i = 0; i < 3; i++) b.block(sand, x - 9 - i * 1.6, y + 23 + 6 * i, z + 6, 11, 2, 2, 0.27)
  } else if (['spear', 'pike', 'cane', 'staff'].includes(tool)) {
    const h = tool === 'pike' ? 127 : tool === 'cane' ? 56 : 97
    b.bar(walnut, 1.6, [x + 4, 2, z], [x - 4, h, z])
    if (tool !== 'cane') {
      b.bar(silver, 4.2, [x - 4, h - 1, z], [x - 5, h + 12, z], 0.1, 5)
      b.leaf(trim, [x - 4, h - 3, z], [x - 18, h - 17, z - 7], 4)
    }
    b.oval(gold, x - 4, h - 3, z, 2.5, 3, 2.5, 5)
  } else if (tool === 'blade' || tool === 'saber') {
    b.bar(gold, 2, [x - 9, y + 5, z], [x + 8, y + 5, z + 6])
    b.bar(walnut, 2.3, [x, y - 7, z], [x, y + 6, z + 3])
    b.leaf(silver, [x, y + 4, z + 2], [x - 15, y + (tool === 'blade' ? 33 : 49), z + 18], 4.6)
  } else if (['pick', 'spade', 'axe', 'oar', 'hoe'].includes(tool)) {
    const high = tool === 'pick' || tool === 'axe'
    b.bar(wood, 2.2, [x - 6, 14, z], [x + 4, 83, z - 3])
    if (high) b.bar(iron, 3, [x + 4, 81, z - 7], [x - 15, 78, z - 4], tool === 'pick' ? 0.2 : 8, 5)
    if (tool === 'pick') b.bar(iron, 3, [x + 4, 81, z - 7], [x + 15, 76, z - 20], 0.2, 5)
    if (!high)
      b.bar(
        tool === 'oar' ? oak : iron,
        tool === 'hoe' ? 7 : 4,
        [x - 7, 2, z + 1],
        [x - 5, tool === 'oar' ? 33 : 19, z],
        6,
        5,
      )
  } else if (tool === 'survey') {
    for (let i = 0; i < 3; i++) b.bar(oak, 1.8, [x, 53, z], [x + 17 * Math.sin(2.094 * i), 0, z + 17 * Math.cos(2.094 * i)])
    b.cyl(7, 7, 4, 9, gold, { x, y: 51, z })
    b.bar(walnut, 3, [x, 54, z], [x, 64, z])
    b.bar(gold, 4, [x - 9, 64, z - 9], [x + 10, 64, z + 10], 5)
    b.disk(blue, x + 10, 64, z + 11, 3.6, 3)
  } else if (tool === 'map') b.bar(bone, 4, [x - 7, y - 8, z], [x + 8, y + 11, z])
  else if (tool === 'bag') {
    b.block(walnut, x, y - 14, z, 13, 19, 22)
    b.block(gold, x - 7, y - 12, z, 1, 4, 5)
  } else if (tool === 'chain') {
    for (let i = 0; i < 5; i++) b.oval(iron, x - 1, y - 4 * i, z + 2, 2.6, 3, 2, 5)
  } else if (tool === 'jar') {
    b.oval(leather, x, y - 4, z, 10, 12, 10)
    b.cyl(7, 4, 8, 10, oak, { x, y: y + 4, z })
  } else if (tool === 'shell') b.bar(olive, 4, [x, y - 8, z], [x + 2, y + 10, z], 2)
}

export function person(b: Carving, uniform: Uniform, seated = false, torso = false) {
  const [hat, tool, skin, cloth, trim, marks, pants = cream, , hair = black] = uniform
  const has = (k: string) => marks.includes(k)
  const bare = has('bare'),
    coat = bare ? skin : cloth
  const shooting = ['rifle', 'musket', 'bow', 'crossbow'].includes(tool)
  if (!torso)
    for (const s of sides) {
      const knee: Point = [s * (seated ? 21 : 11), seated ? 23 : 21, seated ? 10 : s * 7]
      const foot: Point = [s * (seated ? 22 : 14), seated ? 7 : 5, seated ? 4 : s * 9]
      b.bar(pants, 9, [s * 7, 38, 0], knee, 7, 8)
      b.bar(bare ? skin : sienna, 6.3, knee, foot, 4.8, 8)
      b.oval(bare ? skin : black, foot[0], foot[1], foot[2] + 2, 6.4, 5, 9.6)
      b.bar(bare ? gold : leather, 6.8, knee, [knee[0], knee[1] - 3, knee[2]])
    }
  if (has('robe') || has('skirt'))
    b.loft(has('robe') ? cloth : trim, [
      [seated ? 20 : 5, 22, 16],
      [33, 16, 12],
      [41, 12, 11],
    ])
  if (has('cape') || has('coat')) {
    const c = has('cape') ? trim : cloth
    for (const s of sides)
      b.raw(
        [
          [0, 62, -9],
          [s * 21, 57, -6],
          [s * 26, 21, -23],
          [0, 62, -9],
          [s * 26, 21, -23],
          [0, 16, -30],
        ],
        c,
      )
    b.bar(gold, 0.95, [-26, 21, -23], [0, 16, -30])
    b.bar(gold, 0.95, [26, 21, -23], [0, 16, -30])
  }
  b.loft(coat, [
    [32, 16, 11],
    [41, 13, 10],
    [55, 18, 12],
    [60, 17, 10],
    [64, 8, 7],
  ])
  b.cyl(8, 9, 9, 8, skin, { y: 60 })
  b.cyl(15, 16, 5, 10, bare ? trim : walnut, { y: 37 })
  b.block(gold, 0, 39.5, 15, 6, 4, 2)
  if (bare) {
    b.block(pants, 0, 30, 12, 13, 15, 2)
    b.zig(gold, 0, 24, 13.3, 13, 6, 3)
    for (let i = -3; i <= 3; i++)
      b.bar(
        bone,
        1.7,
        [i * 3.6, 58 + Math.abs(i), 11 - Math.abs(i)],
        [i * 3.6, 52 + Math.abs(i) * 2, 12 - Math.abs(i)],
        0.2,
        5,
      )
  } else {
    b.cyl(9, 10, 4, 10, trim, { y: 60 })
    b.block(has('suit') ? trim : has('belt') ? walnut : bone, 0, 51, 11.5, 5, 31, 2, -0.86)
    if (has('officer')) b.block(bone, 0, 51, 11.9, 4, 30, 1.8, 0.86)
    for (let i = 0; i < 3; i++) b.disk(gold, 0, 45 + i * 5, 12, 1, 2, 5)
    if (has('camo')) for (let i = 0; i < 4; i++) b.block(gunmetal, i % 2 ? 9 : -8, 43 + i * 5, 9, 7, 4, 2, 0.4)
  }
  if (has('suit') || has('robe')) {
    b.raw(
      [
        [-8, 62, 10],
        [0, 47, 13],
        [8, 62, 10],
      ],
      bone,
    )
    b.block(trim, 0, 56, 13, 3, 12, 2)
  }
  if (has('pack') || has('basket')) {
    b.loft(
      has('basket') ? sand : wood,
      [
        [32, 11, 8, -14],
        [38, 14, 10, -15],
        [58, 15, 10, -15],
        [61, 12, 9, -14],
      ],
      8,
    )
    for (const y of [40, 54]) b.block(walnut, 0, y, -24, 25, 2, 2)
  }
  if (has('roll')) b.bar(sand, 6, [-17, 58, -17], [17, 58, -17], 6, 9)
  if (has('cup')) b.cyl(6, 4, 9, 8, silver, { x: 16, y: 30 })
  if (has('quiver')) {
    b.bar(leather, 6, [4, 37, -13], [18, 70, -12])
    for (let i = 0; i < 3; i++) b.bar(gold, 1.3, [16 + i * 3, 68, -12], [20 + i * 3, 80 + i, -12])
  }
  if (has('pikes'))
    for (const x of [18, 28]) {
      b.bar(walnut, 1.55, [x, 0, -14], [x, 113, -14])
      b.bar(silver, 3, [x, 113, -14], [x, 122, -14], 0, 4)
    }
  const c: Point = shooting ? [-9, 59, 16] : tool === 'bayonet' ? [-10, 43, 15] : [-26, tool === 'club' ? 54 : 45, 16]
  const d: Point = shooting ? [10, 59, tool === 'bow' ? 46 : 41] : tool === 'bayonet' ? [16, 64, 23] : [22, 41, 17]
  for (const s of sides) {
    const hand = s < 0 ? c : d
    const elbow: Point = [s * 24, shooting ? 53 : 44, shooting ? 9 : 3]
    b.bar(coat, 7.5, [s * 14, 56, 0], elbow, 6.2, 7)
    b.bar(bare ? skin : cloth, 6.2, elbow, hand, 4.6, 7)
    b.bar(bare ? gold : trim, 5.4, hand, [
      hand[0] * 0.73 + elbow[0] * 0.27,
      hand[1] * 0.73 + elbow[1] * 0.27,
      hand[2] * 0.73 + elbow[2] * 0.27,
    ])
    b.oval(skin, ...hand, 5.3, 5.8, 5.4, 5)
    if (has('officer')) b.oval(gold, s * 16, 60, 1, 7, 3, 7)
  }
  equipment(b, tool, trim, c, d)
  if (has('shield') || has('board')) {
    const round = has('shield')
    if (round) {
      b.disk(gold, 23, 44, 23, 19, 5, 14)
      b.disk(cloth === red ? red : navy, 23, 44, 26, 17, 3, 14)
      for (const s of sides) {
        b.leaf(cream, [23, 44, 28], [23 + s * 14, 44, 28], 3)
        b.leaf(cream, [23, 44, 28], [23, 44 + s * 14, 28], 3)
      }
    } else {
      for (const i of [-1, 0, 1]) b.block(i ? wood : oak, 23 + i * 9, 42, 24, 8.8, 38, 5)
      for (const y of [30, 54]) b.block(gunmetal, 23, y, 27, 28, 3, 2)
    }
    b.disk(gold, 23, 44, 29, 4, 3)
  }
  if (has('map')) b.bar(bone, 3, [13, 35, 19], [27, 53, 21])
  if (tool === 'book' || has('book')) b.block(green, 16, 48, 20, 16, 20, 6, -0.3)
  head(b, { hat, cloth, trim, skin, hair, marks })
}

export function soldier(b: Carving, u: Uniform) {
  if (u[7]) {
    horse(b, u[7], u[3])
    b.at(0, 37, -6, 0, 0.84, () => person(b, u, true))
  } else person(b, u)
}
