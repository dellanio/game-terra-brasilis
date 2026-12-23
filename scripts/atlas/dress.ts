import { Carving, bone, cream, gold, gunmetal, ink, red, sand, sides, silver, walnut, yellow } from './carving'

export interface Dress {
  hat: string
  cloth: string
  trim: string
  skin: string
  hair: string
  marks: string
}
export function head(b: Carving, { hat, cloth, trim, skin, hair, marks }: Dress) {
  const marked = marks.includes('paint')
  const female = marks.includes('braid')
  const beard = marks.includes('beard')
  // Mandíbula, maçãs do rosto, testa e cabelo em perfis separados.
  b.loft(
    skin,
    [
      [65, 7, 8, 3],
      [69, 12, 12, 2],
      [76, 14, 14, 1],
      [84, 13, 13],
      [89, 8, 9],
    ],
    12,
  )
  b.loft(
    hair,
    [
      [80, 14.7, 14.5],
      [86, 14.4, 14],
      [91, 8, 8, -1],
      [92, 3, 4, -2],
    ],
    12,
  )
  b.oval(hair, 0, 75, -6, 14, 13, 10, 7)
  if (female || marked || marks.includes('long')) {
    b.loft(
      hair,
      [
        [54, 16, 7, -10],
        [62, 18, 9, -9],
        [76, 14, 10, -5],
      ],
      9,
    )
  }
  for (const s of sides) {
    b.oval(skin, s * 13, 74, 0, 2.4, 4, 3, 6)
    b.block(hair, s * 12, 78, 6, 3.6, female ? 15 : 9, 5, -s * 0.18)
    if (marked || female) b.disk(gold, s * 13.4, 71, 3, 2.4, 1.7, 8)
    if (marked) {
      b.block(red, s * 8, 73, 12, 9, 2.7, 1.1, s * 0.15, 0, s * 0.63)
      b.block(cream, s * 9, 70.5, 11, 6, 1, 1, s * 0.15, 0, s * 0.66)
    }
    // Olhos ligeiramente embutidos e sobrancelhas inclinadas.
    b.block(bone, s * 5.6, 76.3, 14, 5.8, 2.6, 1, 0, 0, s * 0.36)
    b.oval(ink, s * 5.2, 76.4, 14.8, 1.6, 1.95, 1, 5)
    b.block(hair, s * 5.8, 79, 14.1, 8, 2.2, 1.6, s * 0.19, 0, s * 0.36)
    if (marks.includes('moustache') || beard) b.block(hair, s * 3.6, 70.6, 14, 8, 2.6, 2.8, -s * 0.3, 0, s * 0.26)
  }
  b.loft(
    skin,
    [
      [72, 2.4, 2.4, 15],
      [74, 2.5, 3, 15],
      [78, 1.1, 1, 14],
    ],
    5,
  )
  b.block('#733728', 0, 69.6, 13.9, 6, 1, 1)
  if (beard)
    b.loft(
      hair,
      [
        [61, 5, 4, 8],
        [65, 10, 9, 6],
        [69, 13, 13, 2.5],
        [73, 13, 9, 1],
      ],
      10,
    )
  if (hat === 'fan' || hat === 'band' || hat === 'plumes') {
    b.cyl(15, 15.3, 4, 12, cloth, { y: 81 })
    b.zig(yellow, 0, 81, 15.1, 15, 3, 4)
    if (hat === 'fan')
      for (let i = -7; i <= 7; i++) {
        const a = i * 0.21,
          s = Math.sin(a),
          c = Math.cos(a)
        const r = (i % 2 === 0 ? 35 : 32) + c * 3
        b.leaf(i > 4 ? cloth : trim, [s * 10, 81 + c * 4, -7], [s * r, 81 + c * r, -10], 4.6)
        b.leaf(i > 4 ? bone : yellow, [s * 10, 81 + c * 4, -3], [s * 25, 81 + c * 26, -4], 3.1)
      }
    if (hat === 'plumes') for (const i of [0, 1]) b.leaf(trim, [-11, 82, -2], [-21 + i * 10, 105 + i * 5, -5], 4.8)
  } else if (hat === 'wrap') {
    b.loft(
      trim,
      [
        [80, 15, 15],
        [85, 16, 16],
        [91, 12, 12],
        [93, 6, 6],
      ],
      12,
    )
    b.leaf(trim, [-12, 83, -4], [-28, 77, -14], 4)
    b.leaf(trim, [-12, 83, -4], [-23, 70, -8], 3)
  } else if (hat === 'morion') {
    b.dome(15, silver, { y: 82, sides: 10 })
    b.prism(
      [
        [-23, 7],
        [-16, -1],
        [15, -1],
        [23, 7],
        [13, 3],
        [-13, 3],
      ],
      33,
      gunmetal,
      { y: 82 },
    )
    b.prism(
      [
        [-17, 2],
        [-9, 13],
        [3, 20],
        [14, 10],
        [17, 2],
        [0, 8],
      ],
      3.2,
      silver,
      { y: 82 },
    )
    b.bar(gold, 1.1, [-16, 83, 16], [16, 83, 16])
  } else if (hat === 'tricorn') {
    b.loft(ink, [
      [82, 17, 18],
      [88, 15, 15],
      [94, 9, 9],
    ])
    const corners: [number, number][] = [
      [-23, -9],
      [23, -9],
      [0, 22],
    ]
    for (let i = 0; i < 3; i++) {
      const [x, z] = corners[i],
        [u, v] = corners[(i + 1) % 3]
      b.raw(
        [
          [x, 92, z],
          [x, 82, z],
          [u, 92, v],
          [u, 92, v],
          [x, 82, z],
          [u, 82, v],
          [x, 82, z],
          [0, 82, 0],
          [u, 82, v],
        ],
        ink,
      )
      b.bar(gold, 1.1, [x, 92, z], [u, 92, v])
    }
    b.disk(trim, 0, 88, 22, 3, 2)
  } else if (hat === 'shako' || hat === 'kepi' || hat === 'peaked' || hat === 'sailor' || hat === 'tall') {
    const h = hat === 'shako' || hat === 'tall' ? 19 : 9
    const c = hat === 'shako' || hat === 'tall' ? ink : hat === 'sailor' ? bone : cloth
    b.cyl(16, 15, h, 12, c, { y: 82 })
    b.cyl(16.3, 16.2, 2, 12, hat === 'sailor' ? cloth : trim, { y: 81 + h })
    if (hat !== 'sailor') b.oval(ink, 0, 82, 11, 14, 1.5, 11, 9)
    if (hat === 'tall') b.cyl(19, 19, 2, 12, ink, { y: 82 })
    b.disk(gold, 0, 82 + h / 2, 15.8, h > 10 ? 3.6 : 2, 1, 8)
    if (hat === 'shako') b.leaf(trim, [0, 99, 13], [2, 116, 9], 4.7)
  } else if (['pith', 'hard', 'helmet', 'beret'].includes(hat)) {
    const c = hat === 'helmet' || hat === 'beret' ? cloth : bone
    if (hat === 'beret') b.oval(c, 2, 86, 0, 19, 7, 16, 10)
    else {
      const w = hat === 'pith' ? 20 : 17
      b.cyl(w - 1, w, 2, 12, c, { y: 81 })
      b.dome(16, c, { y: 82, sy: 0.83 })
      if (hat === 'hard') b.block(bone, 0, 92, 0, 4, 7, 19)
    }
    b.cyl(16.5, 16.5, 3, 12, trim, { y: 83 })
    b.disk(gold, 0, 85, 16.3, 2, 1)
  } else if (hat === 'hood' || hat === 'fire' || hat === 'witch' || hat === 'saci') {
    if (hat === 'fire' || hat === 'hood')
      for (let i = -3; i <= 3; i++) b.leaf(i % 2 ? trim : cloth, [i * 4, 80, 3], [i * 7 - 3, 111 - Math.abs(i) * 6, -4], 6)
    else {
      if (hat === 'witch') b.cyl(26, 26, 2, 12, cloth, { y: 82 })
      b.loft(cloth, [
        [81, 16, 16],
        [90, 15, 15],
        [104, 8, 8, -3, -5],
        [109, 5, 5, -4, -10],
        [110, 1, 1, -5, -19],
      ])
      b.bar(cloth, 5, [-11, 105, -5], [-22, 96, -6], 1)
      b.cyl(16, 16, 4, 12, trim, { y: 83 })
    }
  } else if (hat === 'bare') {
    for (const i of [-1, 0, 1]) b.oval(hair, i * 7, 86, 6, 8, 6, 10, 7)
  } else {
    const c =
      hat === 'straw' ? sand : hat === 'cowboy' ? walnut : hat === 'black' ? ink : hat === 'linen' ? cream : '#693924'
    b.loft(
      c,
      [
        [81, 22, 23],
        [83, 25, 25],
        [84, 15, 15],
        [92, 13, 13],
        [94, 11, 11],
      ],
      12,
    )
    b.cyl(15.1, 15.8, 3.3, 12, trim, { y: 84 })
    if (hat === 'cowboy') {
      b.prism(
        [
          [-23, 1],
          [-19, 11],
          [-10, 3],
          [10, 3],
          [19, 11],
          [23, 1],
        ],
        34,
        c,
        { y: 82 },
      )
      b.disk(gold, 0, 88, 20, 2.6, 1)
    }
  }
}
