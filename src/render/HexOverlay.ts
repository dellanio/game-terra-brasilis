import * as THREE from 'three'
import { axialToWorld, hexNeighbors } from '../core/hex'

/**
 * Geometria fundida para sobreposições do mapa (fronteira, alcance, alvos, lentes): tudo vira UMA malha
 * com cor e alfa por vértice, em vez de uma malha e um material por hexágono.
 *
 * As faixas de contorno acompanham só as arestas pedidas. Em cada ponta a faixa é cortada na bissetriz do
 * canto: encurta `o·tan30°` quando a aresta vizinha do mesmo hexágono também é contorno (canto convexo) e
 * alonga o mesmo tanto quando não é (canto reentrante, onde o contorno continua no hexágono ao lado), de
 * modo que os trechos se encontram sem fresta nem sobreposição.
 */

const TAN30 = Math.tan(Math.PI / 6)

export interface HexEdgeFrame {
  /** Vetor unitário do centro para o vizinho i (ordem de `hexNeighbors`) */
  readonly dx: number
  readonly dz: number
  /** Índices das arestas adjacentes nas pontas +t e -t (t = perpendicular a d) */
  readonly next: number
  readonly prev: number
}

export interface HexFrame {
  readonly edges: readonly HexEdgeFrame[]
  readonly apothem: number
  readonly halfSide: number
}

export function createHexFrame(radius: number): HexFrame {
  const origin = { q: 0, r: 0 }
  const dirs = hexNeighbors(origin).map(nb => {
    const w = axialToWorld(nb, radius)
    const len = Math.hypot(w.x, w.z)
    return { dx: w.x / len, dz: w.z / len, len }
  })
  const edges: HexEdgeFrame[] = dirs.map((d, i) => {
    const tx = -d.dz
    const tz = d.dx
    let next = i
    let prev = i
    dirs.forEach((o, j) => {
      if (j === i) return
      const along = o.dx * d.dx + o.dz * d.dz
      const side = o.dx * tx + o.dz * tz
      if (along > 0.25 && side > 0.25) next = j
      if (along > 0.25 && side < -0.25) prev = j
    })
    return { dx: d.dx, dz: d.dz, next, prev }
  })
  return { edges, apothem: (dirs[0]?.len ?? radius * Math.sqrt(3)) / 2, halfSide: radius / 2 }
}

export class OverlayBuilder {
  private positions: number[] = []
  private colors: number[] = []

  constructor(private frame: HexFrame) {}

  get isEmpty(): boolean {
    return this.positions.length === 0
  }

  private pushVertex(x: number, y: number, z: number, c: THREE.Color, a: number): void {
    this.positions.push(x, y, z)
    this.colors.push(c.r, c.g, c.b, a)
  }

  /** Preenchimento do hexágono inteiro (6 triângulos), encolhido por `inset` (0 = até a aresta). */
  addHexFill(cx: number, y: number, cz: number, color: THREE.Color, alpha: number, inset = 0.012): void {
    const { edges, apothem, halfSide } = this.frame
    const a = apothem - inset
    const h = halfSide * (a / apothem)
    for (const e of edges) {
      const tx = -e.dz
      const tz = e.dx
      const mx = cx + e.dx * a
      const mz = cz + e.dz * a
      this.pushVertex(cx, y, cz, color, alpha)
      this.pushVertex(mx - tx * h, y, mz - tz * h, color, alpha)
      this.pushVertex(mx + tx * h, y, mz + tz * h, color, alpha)
    }
  }

  /**
   * Faixa ao longo da aresta `edgeIndex`, do recuo `o0` ao recuo `o1` (medidos da aresta para dentro).
   * `isEdgeActive(j)` diz se a aresta j do MESMO hexágono também é desenhada (define o corte das pontas).
   */
  addEdgeStrip(
    cx: number,
    y: number,
    cz: number,
    edgeIndex: number,
    o0: number,
    o1: number,
    isEdgeActive: (j: number) => boolean,
    color: THREE.Color,
    alpha: number,
    alphaInner = alpha,
  ): void {
    const { edges, apothem, halfSide } = this.frame
    const e = edges[edgeIndex]!
    const tx = -e.dz
    const tz = e.dx
    const signNext = isEdgeActive(e.next) ? -1 : 1
    const signPrev = isEdgeActive(e.prev) ? -1 : 1
    const point = (o: number, sideSign: number, cornerSign: number): [number, number] => {
      const s = sideSign * (halfSide + cornerSign * o * TAN30)
      return [cx + e.dx * (apothem - o) + tx * s, cz + e.dz * (apothem - o) + tz * s]
    }
    const [ax, az] = point(o0, -1, signPrev)
    const [bx, bz] = point(o0, 1, signNext)
    const [dx, dz] = point(o1, -1, signPrev)
    const [ex, ez] = point(o1, 1, signNext)
    this.pushVertex(ax, y, az, color, alpha)
    this.pushVertex(bx, y, bz, color, alpha)
    this.pushVertex(ex, y, ez, color, alphaInner)
    this.pushVertex(ax, y, az, color, alpha)
    this.pushVertex(ex, y, ez, color, alphaInner)
    this.pushVertex(dx, y, dz, color, alphaInner)
  }

  /** Contorno completo do hexágono (as 6 arestas). */
  addHexOutline(cx: number, y: number, cz: number, o0: number, o1: number, color: THREE.Color, alpha: number): void {
    for (let i = 0; i < 6; i += 1) this.addEdgeStrip(cx, y, cz, i, o0, o1, () => true, color, alpha)
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 4))
    geo.computeBoundingSphere()
    return geo
  }
}

const ACES_INPUT_INV = new THREE.Matrix3()
  .set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777)
  .invert()
const ACES_OUTPUT_INV = new THREE.Matrix3()
  .set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602)
  .invert()

function inverseAcesFit(y: number): number {
  const v = Math.min(0.98, Math.max(0, y))
  const a = 1 - 0.983729 * v
  const b = 0.0245786 - 0.432951 * v
  const c = -(0.000090537 + 0.238081 * v)
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a)
}

/**
 * Cor que APARECE na tela como `hex` depois do tone mapping ACES (exposição 1) da cena.
 *
 * A cena inteira passa pelo ACES (no OutputPass do pós-processamento ou no próprio material), e ele clareia
 * e dessatura cores de interface: ocre e ouro viram o mesmo creme. Marcas que precisam de cor exata usam
 * esta cor compensada num material com `toneMapped: true` (o resultado é igual com e sem pós-processamento).
 */
export function displayColor(hex: string): THREE.Color {
  const c = new THREE.Color(hex)
  const v = new THREE.Vector3(c.r, c.g, c.b).applyMatrix3(ACES_OUTPUT_INV)
  v.set(inverseAcesFit(v.x), inverseAcesFit(v.y), inverseAcesFit(v.z)).applyMatrix3(ACES_INPUT_INV).multiplyScalar(0.6)
  return new THREE.Color(Math.max(0, v.x), Math.max(0, v.y), Math.max(0, v.z))
}

/** Material único das sobreposições: cor e alfa por vértice, sem escrever profundidade nem tone mapping. */
export function createOverlayMaterial(opts: { opacity?: number; depthTest?: boolean; offset?: number } = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: opts.opacity ?? 1,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: opts.depthTest ?? true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: opts.offset ?? -2,
    polygonOffsetUnits: opts.offset ?? -2,
  })
}
