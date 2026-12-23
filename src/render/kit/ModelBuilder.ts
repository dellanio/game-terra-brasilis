import * as THREE from 'three'
import { SURFACE } from '../pbr/surfaceDetail'

/**
 * Montador de peças da maquete: junta primitivas numa ÚNICA geometria com cor por vértice, para que cada
 * modelo custe uma chamada de desenho e zero bytes de download. O "pintado à mão" vem de três passes feitos
 * na própria cor: base mais escura que o topo, faces de cima mais claras e uma variação leve por peça.
 */

export interface PartOptions {
  readonly x?: number
  /** Altura da BASE da peça (não do centro) */
  readonly y?: number
  readonly z?: number
  readonly rx?: number
  readonly ry?: number
  readonly rz?: number
  /** Normais suaves (corpos arredondados); o padrão é facetado */
  readonly smooth?: boolean
  /** Contraste do degradê vertical (0 = chapado, 1 = padrão) */
  readonly shade?: number
}

const tmpColor = new THREE.Color()
const tmpV = new THREE.Vector3()
const tmpN = new THREE.Vector3()

export class ModelBuilder {
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private surfaces: number[] = []
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()]
  private pieces = 0

  get triangles(): number {
    return this.positions.length / 9
  }

  /** Tudo que `fn` desenhar sai deslocado, girado em Y e escalado. */
  at(x: number, y: number, z: number, rotY: number, scale: number, fn: () => void): this {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(scale, scale, scale),
    )
    this.stack.push(new THREE.Matrix4().multiplyMatrices(this.stack[this.stack.length - 1]!, m))
    fn()
    this.stack.pop()
    return this
  }

  box(w: number, h: number, d: number, color: string, o: PartOptions = {}): this {
    return this.add(new THREE.BoxGeometry(w, h, d), h / 2, color, o)
  }

  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string, o: PartOptions = {}): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides), h / 2, color, o)
  }

  cone(r: number, h: number, sides: number, color: string, o: PartOptions = {}): this {
    return this.add(new THREE.ConeGeometry(r, h, sides), h / 2, color, o)
  }

  /** Esfera (ou elipsoide via sx/sy/sz); `y` é a base dela */
  ball(r: number, color: string, o: PartOptions & { sx?: number; sy?: number; sz?: number; detail?: number } = {}): this {
    const n = o.detail ?? 7
    const g = new THREE.SphereGeometry(r, n + 1, Math.max(4, n - 1))
    g.scale(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1)
    return this.add(g, r * (o.sy ?? 1), color, { smooth: true, ...o })
  }

  /** Meia esfera com a boca para baixo (ou para cima com `up`) */
  dome(r: number, color: string, o: PartOptions & { sy?: number; up?: boolean; sides?: number } = {}): this {
    const g = new THREE.SphereGeometry(r, o.sides ?? 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)
    g.scale(1, o.sy ?? 1, 1)
    if (o.up) {
      g.rotateX(Math.PI)
      g.translate(0, r * (o.sy ?? 1), 0)
      // Tampa da cuia, senão o interior some (faces só de um lado)
      const lid = new THREE.CircleGeometry(r * 0.97, o.sides ?? 10)
      lid.rotateX(-Math.PI / 2)
      this.add(lid, r * (o.sy ?? 1) - 0.004, color, { ...o, shade: 0 })
    }
    return this.add(g, 0, color, { smooth: true, ...o })
  }

  /** Meio cilindro deitado ao longo de X (oca comprida, hangar, toldo) */
  barrel(length: number, r: number, color: string, o: PartOptions & { sy?: number; sides?: number } = {}): this {
    const sides = o.sides ?? 8
    const shape = new THREE.Shape()
    for (let i = 0; i <= sides; i += 1) {
      const a = (i / sides) * Math.PI
      const px = Math.cos(a) * r
      const py = Math.sin(a) * r * (o.sy ?? 1)
      if (i === 0) shape.moveTo(px, py)
      else shape.lineTo(px, py)
    }
    const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 })
    g.translate(0, 0, -length / 2)
    g.rotateY(Math.PI / 2)
    return this.add(g, 0, color, o)
  }

  /** Telhado de duas águas com a cumeeira ao longo de X; `y` é a linha do beiral */
  gable(length: number, depth: number, h: number, color: string, o: PartOptions = {}): this {
    return this.prism([[-depth / 2, 0], [depth / 2, 0], [0, h]], length, color, o)
  }

  /** Prisma com perfil no plano ZY extrudado ao longo de X (telhado, rampa, casco, barragem) */
  prism(profile: ReadonlyArray<readonly [number, number]>, length: number, color: string, o: PartOptions = {}): this {
    const shape = new THREE.Shape()
    profile.forEach(([z, y], i) => (i === 0 ? shape.moveTo(-z, y) : shape.lineTo(-z, y)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 })
    g.translate(0, 0, -length / 2)
    g.rotateY(Math.PI / 2)
    return this.add(g, 0, color, o)
  }

  /** Telhado de quatro águas, com cumeeira de comprimento `ridge` ao longo de X */
  hip(w: number, d: number, h: number, ridge: number, color: string, o: PartOptions = {}): this {
    const a = [-w / 2, 0, -d / 2]
    const b = [w / 2, 0, -d / 2]
    const c = [w / 2, 0, d / 2]
    const e = [-w / 2, 0, d / 2]
    const p = [-ridge / 2, h, 0]
    const q = [ridge / 2, h, 0]
    const tri = [e, c, q, e, q, p, b, a, p, b, p, q, c, b, q, a, e, p, a, b, c, a, c, e]
    return this.raw(tri, color, o)
  }

  /** Casco de barco: proa em +Z, costado inclinado; `y` é a quilha */
  hull(length: number, beam: number, h: number, color: string, o: PartOptions & { stern?: number; deck?: string } = {}): this {
    const L = length / 2
    const B = beam / 2
    const st = o.stern ?? 0.7
    const outline: Array<[number, number]> = [
      [-B * st, -L], [B * st, -L], [B, -L * 0.45], [B, L * 0.25], [B * 0.55, L * 0.72], [0, L], [-B * 0.55, L * 0.72], [-B, L * 0.25], [-B, -L * 0.45],
    ]
    const top = outline.map(([x, z]) => [x, h, z])
    const bot = outline.map(([x, z]) => [x * 0.62, 0, z * 0.86])
    const tris: number[][] = []
    const n = outline.length
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n
      tris.push(bot[i]!, top[j]!, bot[j]!, bot[i]!, top[i]!, top[j]!)
    }
    this.raw(tris, color, o)
    const deck: number[][] = []
    for (let i = 1; i < n - 1; i += 1) deck.push(top[0]!, top[i + 1]!, top[i]!)
    return this.raw(deck, o.deck ?? color, { ...o, shade: 0 })
  }

  /** Triângulos soltos (lista de vértices, 3 a 3, anti-horário visto de fora) */
  raw(vertices: ReadonlyArray<readonly number[]>, color: string, o: PartOptions = {}): this {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(), 3))
    g.computeVertexNormals()
    return this.add(g, 0, color, o)
  }

  /** Haste entre dois pontos (lança, mastro inclinado, cabo) */
  rod(from: readonly [number, number, number], to: readonly [number, number, number], r: number, color: string, sides = 5, rTop = r): this {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const len = a.distanceTo(b)
    const g = new THREE.CylinderGeometry(rTop, r, len, sides)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
    const mid = a.add(b).multiplyScalar(0.5)
    g.translate(mid.x, mid.y, mid.z)
    return this.add(g, 0, color, { shade: 0.3 })
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geo.computeBoundingBox()
    geo.setAttribute('surface', new THREE.Float32BufferAttribute(this.surfaces, 3))
    geo.computeBoundingSphere()
    return geo
  }

  private add(source: THREE.BufferGeometry, lift: number, color: string, o: PartOptions): this {
    let g = source.index ? source.toNonIndexed() : source
    if (!o.smooth) {
      g = g.clone()
      g.computeVertexNormals()
    }
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(o.x ?? 0, (o.y ?? 0) + lift, o.z ?? 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    )
    const m = new THREE.Matrix4().multiplyMatrices(this.stack[this.stack.length - 1]!, local)
    const nm = new THREE.Matrix3().getNormalMatrix(m)
    const pos = g.getAttribute('position')
    const nor = g.getAttribute('normal')
    g.computeBoundingBox()
    const minY = g.boundingBox!.min.y
    const span = Math.max(1e-4, g.boundingBox!.max.y - minY)
    this.pieces += 1
    const jitter = 1 + (((this.pieces * 0.618034) % 1) - 0.5) * 0.09
    const shade = o.shade ?? 1
    tmpColor.set(color)
    const { r, g: gr, b } = tmpColor
    const [layer, metalness, roughness] = surfaceForColor(color)
    for (let i = 0; i < pos.count; i += 1) {
      const t = (pos.getY(i) - minY) / span
      tmpV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m)
      tmpN.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(nm).normalize()
      this.positions.push(tmpV.x, tmpV.y, tmpV.z)
      this.surfaces.push(layer, metalness, roughness)
      this.normals.push(tmpN.x, tmpN.y, tmpN.z)
      const k = jitter * (1 + shade * ((t - 0.6) * 0.42 + Math.max(0, tmpN.y) * 0.1))
      this.colors.push(r * k, gr * k * (1 - shade * 0.02 * (1 - t)), b * k * (1 - shade * 0.07 * (1 - t)))
    }
    g.dispose()
    source.dispose()
    return this
  }
}

type SurfaceSpec = readonly [layer: number, metalness: number, roughness: number]

/** Do que cada cor da paleta é feita. Cor fora da paleta é farda, pano ou pele. */
const SURFACE_BY_PAINT: Readonly<Record<keyof typeof PAL, SurfaceSpec>> = {
  wood: [SURFACE.wood, 0, 0.78],
  woodDark: [SURFACE.wood, 0, 0.82],
  woodLight: [SURFACE.wood, 0, 0.72],
  thatch: [SURFACE.grass, 0, 0.95],
  thatchDark: [SURFACE.grass, 0, 0.95],
  clay: [SURFACE.plaster, 0, 0.88],
  adobe: [SURFACE.plaster, 0, 0.92],
  lime: [SURFACE.plaster, 0, 0.84],
  tile: [SURFACE.plaster, 0, 0.7],
  tileDark: [SURFACE.plaster, 0, 0.72],
  stone: [SURFACE.rock, 0, 0.86],
  stoneDark: [SURFACE.rock, 0, 0.88],
  iron: [SURFACE.metal, 0.85, 0.42],
  ironDark: [SURFACE.metal, 0.8, 0.48],
  gold: [SURFACE.metal, 0.9, 0.32],
  concrete: [SURFACE.plaster, 0, 0.8],
  glass: [SURFACE.smooth, 0.1, 0.12],
  glassDark: [SURFACE.smooth, 0.1, 0.12],
  leaf: [SURFACE.foliage, 0, 0.8],
  leafDark: [SURFACE.foliage, 0, 0.82],
  earth: [SURFACE.rock, 0, 0.96],
  water: [SURFACE.smooth, 0, 0.1],
  brick: [SURFACE.plaster, 0, 0.86],
  window: [SURFACE.smooth, 0, 0.18],
}
const CLOTH: SurfaceSpec = [SURFACE.cloth, 0, 0.84]
let surfaceByHex: Map<string, SurfaceSpec> | null = null

export function surfaceForColor(color: string): SurfaceSpec {
  surfaceByHex ??= new Map(Object.entries(PAL).map(([name, hex]) => [hex, SURFACE_BY_PAINT[name as keyof typeof PAL]]))
  return surfaceByHex.get(color) ?? CLOTH
}

let paintMaterial: THREE.MeshStandardMaterial | null = null
let paintExplored: THREE.MeshStandardMaterial | null = null
let paintScorched: THREE.MeshStandardMaterial | null = null

function createPaint(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(params)
  // Cada vértice diz de que a peça é feita (ver `surfaceForColor`)
  m.defines = { ...m.defines, TB_SURFACE_ATTRIBUTE: '' }
  return m
}

/** Material único de todas as peças montadas (nunca descartar: é compartilhado). */
export function getPaintMaterial(look: 'normal' | 'explored' | 'scorched' = 'normal'): THREE.MeshStandardMaterial {
  if (look === 'explored') {
    paintExplored ??= createPaint({ vertexColors: true, color: '#8d8a84', roughness: 0.92, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
    return paintExplored
  }
  if (look === 'scorched') {
    paintScorched ??= createPaint({ vertexColors: true, color: '#94806f', roughness: 0.95, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
    return paintScorched
  }
  paintMaterial ??= createPaint({ vertexColors: true, roughness: 0.8, metalness: 0.02, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
  return paintMaterial
}

/** Memória de geometrias por chave: mesma construção, mesma geometria na GPU. */
export class ModelCache {
  private map = new Map<string, THREE.BufferGeometry>()

  get(key: string, make: (b: ModelBuilder) => void): THREE.BufferGeometry {
    let g = this.map.get(key)
    if (!g) {
      const b = new ModelBuilder()
      make(b)
      g = b.build()
      this.map.set(key, g)
    }
    return g
  }

  dispose(): void {
    for (const g of this.map.values()) g.dispose()
    this.map.clear()
  }
}

/** Paleta da maquete (madeira de lei, barro, cal, ouro velho), igual em todas as peças. */
export const PAL = {
  wood: '#8a5a30',
  woodDark: '#5c3a1e',
  woodLight: '#b98549',
  thatch: '#d9ae5c',
  thatchDark: '#b48440',
  clay: '#c98a5a',
  adobe: '#d8ab78',
  lime: '#f6ead0',
  tile: '#c9562f',
  tileDark: '#a4421f',
  stone: '#a89d8c',
  stoneDark: '#7d7365',
  iron: '#596068',
  ironDark: '#34393f',
  gold: '#e8b53a',
  concrete: '#d6d2c6',
  glass: '#5f9fb8',
  glassDark: '#33596e',
  leaf: '#5f9a3a',
  leafDark: '#3d7330',
  earth: '#a9794a',
  water: '#49a9c4',
  brick: '#b5583a',
  window: '#3a2a20',
} as const
