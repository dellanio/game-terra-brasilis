import * as THREE from 'three'
import type { HexTile } from '../core/types'

export type VegetationQuality = 'baixa' | 'media' | 'alta'

export type VegetationSpecies = 'palm' | 'bigTree' | 'bush' | 'denseForest' | 'araucaria' | 'cactus'

export interface VegetationPlacement {
  species: VegetationSpecies
  x: number
  y: number
  z: number
  scale: number
  rotY: number
  tiltX: number
  tiltZ: number
  foliageColor: string
  trunkColor?: string
  /** Hexágono dono da planta e o centro dele (preenchidos pelo MapMesh; usados para abrir clareira) */
  tileKey?: string
  cx?: number
  cz?: number
}

/** Uma planta instanciada: mesmo índice em todas as malhas da espécie (tronco e copa). */
export interface VegetationInstanceRef {
  readonly meshes: THREE.InstancedMesh[]
  readonly index: number
  readonly placement: VegetationPlacement
}

/** Clareira para unidade ou ator no hexágono: plantas a ~0,55 da escala, na borda e fora do arco da frente. */
const CLEARING_SCALE = 0.55
const CLEARING_EDGE_RADIUS = 0.72
/** Meio-arco (rad) em torno de +Z (lado da câmera padrão) que fica sem planta na clareira */
const CLEARING_FRONT_HALF_ARC = 1.05
/** Escala das plantas do hexágono que fica entre a câmera e um ocupante (não saem do lugar) */
const FRONT_NEIGHBOR_SCALE = 0.75

const clearingDummy = new THREE.Object3D()

/**
 * Regrava a matriz de uma planta com fator de clareira `f` (0 = lugar e escala originais, 1 = encolhida e
 * afastada do centro) e fator de vizinho da frente `front` (1 = só encolhida a 0,75, para não tapar a base de quem
 * está no hexágono de trás). Quem chama marca `instanceMatrix.needsUpdate` nas malhas tocadas.
 */
export function writeVegetationInstance(ref: VegetationInstanceRef, f: number, front = 0): void {
  const p = ref.placement
  let px = p.x
  let pz = p.z
  let scale = p.scale
  if (f > 0 && p.cx !== undefined && p.cz !== undefined) {
    const dx = p.x - p.cx
    const dz = p.z - p.cz
    const dist = Math.hypot(dx, dz)
    // Ângulo medido a partir de +Z (frente): dentro do arco frontal, a planta escorrega para o lado mais próximo
    let rel = (dist > 0.02 ? Math.atan2(dz, dx) : p.rotY) - Math.PI / 2
    while (rel > Math.PI) rel -= Math.PI * 2
    while (rel < -Math.PI) rel += Math.PI * 2
    if (Math.abs(rel) < CLEARING_FRONT_HALF_ARC) {
      const side = rel >= 0 ? CLEARING_FRONT_HALF_ARC : -CLEARING_FRONT_HALF_ARC
      rel += (side - rel) * f
    }
    const ang = rel + Math.PI / 2
    const rad = dist + (Math.max(dist, CLEARING_EDGE_RADIUS) - dist) * f
    px = p.cx + Math.cos(ang) * rad
    pz = p.cz + Math.sin(ang) * rad
    scale = p.scale * (1 + (CLEARING_SCALE - 1) * f)
  }
  if (front > 0) scale *= 1 + (FRONT_NEIGHBOR_SCALE - 1) * front * (1 - f)
  clearingDummy.position.set(px, p.y, pz)
  clearingDummy.rotation.set(p.tiltX, p.rotY, p.tiltZ)
  clearingDummy.scale.set(scale, scale, scale)
  clearingDummy.updateMatrix()
  for (const mesh of ref.meshes) mesh.setMatrixAt(ref.index, clearingDummy.matrix)
}

interface ColoredPart {
  geo: THREE.BufferGeometry
  matrix: THREE.Matrix4
  tint: THREE.Color
}

/**
 * Une múltiplas geometrias não-indexadas preservando position, normal e color (com tint + gradiente).
 */
function mergeColoredParts(parts: ColoredPart[]): THREE.BufferGeometry {
  let totalVerts = 0
  const prepared: Array<{ pos: THREE.BufferAttribute; norm: THREE.BufferAttribute; col: THREE.BufferAttribute | null; tint: THREE.Color }> = []

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone()
    g.applyMatrix4(part.matrix)
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    const norm = g.getAttribute('normal') as THREE.BufferAttribute
    const col = (g.getAttribute('color') as THREE.BufferAttribute | undefined) ?? null
    totalVerts += pos.count
    prepared.push({ pos, norm, col, tint: part.tint })
  }

  const positions = new Float32Array(totalVerts * 3)
  const normals = new Float32Array(totalVerts * 3)
  const colors = new Float32Array(totalVerts * 3)

  let offset = 0
  for (const item of prepared) {
    const count = item.pos.count
    for (let i = 0; i < count; i += 1) {
      const i3 = (offset + i) * 3
      positions[i3] = item.pos.getX(i)
      positions[i3 + 1] = item.pos.getY(i)
      positions[i3 + 2] = item.pos.getZ(i)
      normals[i3] = item.norm.getX(i)
      normals[i3 + 1] = item.norm.getY(i)
      normals[i3 + 2] = item.norm.getZ(i)

      const cr = item.col ? item.col.getX(i) : 1
      const cg = item.col ? item.col.getY(i) : 1
      const cb = item.col ? item.col.getZ(i) : 1
      colors[i3] = cr * item.tint.r
      colors[i3 + 1] = cg * item.tint.g
      colors[i3 + 2] = cb * item.tint.b
    }
    offset += count
  }

  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  out.computeBoundingSphere()
  return out
}

/**
 * Aplica gradiente vertical suave (escurece base da copa para simular AO interna, ilumina topo sob o sol).
 */
function paintVerticalAO(geo: THREE.BufferGeometry, minMul = 0.56, maxMul = 1.12, warmTop = 0.08): void {
  geo.computeBoundingBox()
  const pos = geo.getAttribute('position')
  if (!pos || !geo.boundingBox) return
  const minY = geo.boundingBox.min.y
  const span = Math.max(1e-4, geo.boundingBox.max.y - minY)
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span))
    const v = minMul + (maxMul - minMul) * Math.pow(t, 0.85)
    colors[i * 3] = Math.min(1.2, v * (1 + warmTop * t))
    colors[i * 3 + 1] = Math.min(1.2, v * (1 + warmTop * 0.65 * t))
    colors[i * 3 + 2] = Math.min(1.2, v * (1 - warmTop * 0.45 * t))
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

/**
 * Cria um blob orgânico low-poly suavizado (esfera compacta com perturbação determinística).
 */
function createOrganicLobe(radius: number, seed: number, squashY = 0.82, segments = 6): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, segments, Math.max(4, segments - 2))
  const pos = geo.getAttribute('position')
  for (let i = 0; i < pos.count; i += 1) {
    const vx = pos.getX(i)
    const vy = pos.getY(i)
    const vz = pos.getZ(i)
    const wave =
      Math.sin(vx * 7.1 + seed * 3.7) * 0.11 +
      Math.cos(vy * 6.3 - seed * 2.1) * 0.09 +
      Math.sin(vz * 8.4 + seed * 5.3) * 0.10
    const radial = 1.0 + wave
    pos.setXYZ(i, vx * radial, vy * squashY * (1.0 + wave * 0.6), vz * radial)
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Constrói geometrias reutilizáveis de vegetação (uma única vez por sessão):
 * 1. Palmeira (tronco curvo anelado + coroa de 7 frondes arqueadas)
 * 2. Árvore Grande (tronco com raízes/forquilha + copa em 8 clusters suavizados)
 * 3. Arbusto (5 tufos baixos orgânicos colados ao chão)
 * 4. Mata Densa (maciço multi-copa com 10 clusters em alturas variadas)
 * 5. Araucária (tronco esbelto + copa em prato de pinheiro-do-paraná)
 * 6. Cacto Mandacaru (colunar com 2 braços assimétricos para Caatinga)
 */
export interface VegetationGeometries {
  palmTrunk: THREE.BufferGeometry
  palmFronds: THREE.BufferGeometry
  bigTreeTrunk: THREE.BufferGeometry
  bigTreeCanopy: THREE.BufferGeometry
  bush: THREE.BufferGeometry
  denseForestTrunk: THREE.BufferGeometry
  denseForestCanopy: THREE.BufferGeometry
  araucariaTrunk: THREE.BufferGeometry
  araucariaCanopy: THREE.BufferGeometry
  cactus: THREE.BufferGeometry
}

let cachedGeometries: VegetationGeometries | null = null

export function getVegetationGeometries(): VegetationGeometries {
  if (cachedGeometries) return cachedGeometries

  // --- 1. PALMEIRA (tronco curvo com 6 anéis + 7 frondes arqueadas) ---
  const palmTrunkParts: ColoredPart[] = []
  const segCount = 6
  const segH = 0.145
  let prevX = 0
  let prevY = 0
  for (let s = 0; s < segCount; s += 1) {
    const t0 = s / segCount
    const t1 = (s + 1) / segCount
    const rBot = 0.056 * (1 - t0 * 0.56)
    const rTop = 0.056 * (1 - t1 * 0.56) * 1.08
    const seg = new THREE.CylinderGeometry(rTop, rBot, segH * 1.08, 6, 1)
    const cx = Math.pow(t1, 1.65) * 0.17
    const cy = (s + 0.5) * segH
    const bendAngle = -Math.atan2(cx - prevX, segH)
    prevX = cx
    prevY = (s + 1) * segH
    const m = new THREE.Matrix4()
      .makeTranslation((cx + prevX) * 0.5 * 0.85, cy, 0)
      .multiply(new THREE.Matrix4().makeRotationZ(bendAngle * 0.9))
    const shade = 0.80 + t1 * 0.28
    palmTrunkParts.push({ geo: seg, matrix: m, tint: new THREE.Color(shade, shade * 0.94, shade * 0.86) })
  }
  const palmTrunk = mergeColoredParts(palmTrunkParts)

  // Coroa da palmeira (7 frondes arqueadas + miolo/cocos na ponta do tronco)
  const frondParts: ColoredPart[] = []
  const crownOrigin = new THREE.Vector3(prevX * 0.85, prevY - 0.02, 0)
  const frondCount = 7
  for (let f = 0; f < frondCount; f += 1) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.18
    const droopTier = f % 2 === 0 ? 1.0 : 0.82
    const frondLen = (0.44 + (f % 3) * 0.045) * droopTier
    const frondW = 0.105

    // Fita arqueada em 4 segmentos com leve dobra em V (folíolos de palmeira)
    const verts: number[] = []
    const cols: number[] = []
    const steps = 4
    const pts: Array<{ r: number; y: number; w: number; vDrop: number }> = []
    for (let k = 0; k <= steps; k += 1) {
      const u = k / steps
      const r = u * frondLen
      const archY = Math.sin(u * Math.PI * 0.82) * 0.14 * droopTier - u * u * 0.18
      const w = frondW * Math.sin(Math.pow(u, 0.65) * Math.PI) * (k === steps ? 0.06 : 1.0)
      const vDrop = 0.024 * Math.sin(u * Math.PI)
      pts.push({ r, y: archY, w, vDrop })
    }

    const pushF = (
      ax: number, ay: number, az: number, ca: number,
      bx: number, by: number, bz: number, cb: number,
      cx: number, cy: number, cz: number, cc: number,
    ) => {
      verts.push(ax, ay, az, bx, by, bz, cx, cy, cz)
      cols.push(ca, ca * 1.04, ca * 0.88, cb, cb * 1.04, cb * 0.88, cc, cc * 1.04, cc * 0.88)
    }

    for (let k = 0; k < steps; k += 1) {
      const p0 = pts[k]!
      const p1 = pts[k + 1]!
      const c0 = 0.68 + (k / steps) * 0.42
      const c1 = 0.68 + ((k + 1) / steps) * 0.42
      // Metade esquerda (dobra V para baixo)
      pushF(p0.r, p0.y, 0, c0, p1.r, p1.y, 0, c1, p1.r, p1.y - p1.vDrop, p1.w, c1 * 0.92)
      pushF(p0.r, p0.y, 0, c0, p1.r, p1.y - p1.vDrop, p1.w, c1 * 0.92, p0.r, p0.y - p0.vDrop, p0.w, c0 * 0.92)
      // Metade direita
      pushF(p0.r, p0.y, 0, c0, p1.r, p1.y - p1.vDrop, -p1.w, c1 * 0.92, p1.r, p1.y, 0, c1)
      pushF(p0.r, p0.y, 0, c0, p0.r, p0.y - p0.vDrop, -p0.w, c0 * 0.92, p1.r, p1.y - p1.vDrop, -p1.w, c1 * 0.92)
    }

    const frondGeo = new THREE.BufferGeometry()
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
    frondGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    frondGeo.computeVertexNormals()

    const fm = new THREE.Matrix4()
      .makeTranslation(crownOrigin.x, crownOrigin.y, crownOrigin.z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw))
      .multiply(new THREE.Matrix4().makeRotationZ(f % 2 === 0 ? 0.12 : -0.10))
    const toneShift = 0.90 + ((f * 37) % 10) * 0.02
    frondParts.push({ geo: frondGeo, matrix: fm, tint: new THREE.Color(toneShift, toneShift * 1.03, toneShift * 0.90) })
  }
  // Pequeno miolo foliar central no topo das frondes
  const crownHub = createOrganicLobe(0.085, 1.3, 0.72, 5)
  frondParts.push({
    geo: crownHub,
    matrix: new THREE.Matrix4().makeTranslation(crownOrigin.x, crownOrigin.y + 0.02, crownOrigin.z),
    tint: new THREE.Color(0.74, 0.82, 0.64),
  })
  const palmFronds = mergeColoredParts(frondParts)

  // --- 2. ÁRVORE GRANDE (tronco com raízes + 3 galhos + copa em 8 clusters suavizados) ---
  const bigTrunkParts: ColoredPart[] = []
  const mainStem = new THREE.CylinderGeometry(0.052, 0.105, 0.44, 6)
  bigTrunkParts.push({
    geo: mainStem,
    matrix: new THREE.Matrix4().makeTranslation(0, 0.22, 0),
    tint: new THREE.Color(0.95, 0.92, 0.88),
  })
  // 3 raízes/galhos formando silhueta forte
  for (let b = 0; b < 3; b += 1) {
    const a = (b / 3) * Math.PI * 2 + 0.4
    const branch = new THREE.CylinderGeometry(0.025, 0.048, 0.24, 5)
    const bm = new THREE.Matrix4()
      .makeTranslation(Math.cos(a) * 0.07, 0.42, Math.sin(a) * 0.07)
      .multiply(new THREE.Matrix4().makeRotationY(-a))
      .multiply(new THREE.Matrix4().makeRotationZ(-0.55))
    bigTrunkParts.push({ geo: branch, matrix: bm, tint: new THREE.Color(0.88, 0.84, 0.78) })
  }
  const bigTreeTrunk = mergeColoredParts(bigTrunkParts)

  const bigCanopySpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
    // [x, y, z, radius, squashY, shade]
    [0.0, 0.66, 0.0, 0.28, 0.74, 1.06],
    [0.19, 0.56, 0.09, 0.22, 0.76, 0.94],
    [-0.18, 0.57, 0.11, 0.23, 0.74, 0.92],
    [0.03, 0.55, -0.20, 0.23, 0.76, 0.90],
    [-0.08, 0.73, -0.06, 0.20, 0.76, 1.10],
    [0.11, 0.74, 0.04, 0.18, 0.76, 1.14],
  ]
  const bigCanopyParts: ColoredPart[] = bigCanopySpecs.map(([lx, ly, lz, r, sy, shade], idx) => {
    const lobe = createOrganicLobe(r, idx * 2.1 + 0.7, sy, 6)
    return {
      geo: lobe,
      matrix: new THREE.Matrix4().makeTranslation(lx, ly, lz),
      tint: new THREE.Color(shade, shade * 1.02, shade * 0.92),
    }
  })
  const bigTreeCanopy = mergeColoredParts(bigCanopyParts)
  paintVerticalAO(bigTreeCanopy, 0.46, 1.14, 0.10)

  // --- 3. ARBUSTO (4 tufos baixos orgânicos) ---
  const bushSpecs: ReadonlyArray<[number, number, number, number, number]> = [
    [0.0, 0.11, 0.0, 0.155, 1.05],
    [0.11, 0.08, 0.06, 0.12, 0.94],
    [-0.10, 0.085, 0.05, 0.115, 0.92],
    [0.01, 0.085, -0.10, 0.12, 0.90],
  ]
  const bushParts: ColoredPart[] = bushSpecs.map(([lx, ly, lz, r, shade], idx) => {
    const lobe = createOrganicLobe(r, idx * 3.3 + 5.1, 0.74, 5)
    return {
      geo: lobe,
      matrix: new THREE.Matrix4().makeTranslation(lx, ly, lz),
      tint: new THREE.Color(shade, shade * 1.02, shade * 0.92),
    }
  })
  const bush = mergeColoredParts(bushParts)
  paintVerticalAO(bush, 0.46, 1.10, 0.09)

  // --- 4. MATA DENSA (troncos agrupados + maciço de 7 clusters em alturas variadas) ---
  const denseTrunkParts: ColoredPart[] = [
    {
      geo: new THREE.CylinderGeometry(0.042, 0.075, 0.34, 5),
      matrix: new THREE.Matrix4().makeTranslation(-0.10, 0.17, 0.04),
      tint: new THREE.Color(0.90, 0.86, 0.80),
    },
    {
      geo: new THREE.CylinderGeometry(0.036, 0.066, 0.28, 5),
      matrix: new THREE.Matrix4().makeTranslation(0.14, 0.14, -0.07),
      tint: new THREE.Color(0.84, 0.80, 0.74),
    },
    {
      geo: new THREE.CylinderGeometry(0.032, 0.058, 0.24, 5),
      matrix: new THREE.Matrix4().makeTranslation(0.02, 0.12, 0.16),
      tint: new THREE.Color(0.86, 0.82, 0.76),
    },
  ]
  const denseForestTrunk = mergeColoredParts(denseTrunkParts)

  const denseSpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
    [-0.12, 0.44, 0.04, 0.26, 0.76, 1.02],
    [0.16, 0.37, -0.08, 0.24, 0.74, 0.95],
    [0.03, 0.32, 0.18, 0.22, 0.74, 0.90],
    [-0.21, 0.25, -0.11, 0.20, 0.72, 0.84],
    [0.23, 0.24, 0.11, 0.19, 0.72, 0.86],
    [-0.03, 0.56, -0.02, 0.22, 0.76, 1.14],
    [0.04, 0.23, -0.22, 0.18, 0.70, 0.82],
  ]
  const denseParts: ColoredPart[] = denseSpecs.map(([lx, ly, lz, r, sy, shade], idx) => {
    const lobe = createOrganicLobe(r, idx * 1.9 + 9.4, sy, 6)
    return {
      geo: lobe,
      matrix: new THREE.Matrix4().makeTranslation(lx, ly, lz),
      tint: new THREE.Color(shade, shade * 1.03, shade * 0.91),
    }
  })
  const denseForestCanopy = mergeColoredParts(denseParts)
  paintVerticalAO(denseForestCanopy, 0.42, 1.14, 0.10)

  // --- 5. ARAUCÁRIA (tronco alto + copa em prato característico do Sul) ---
  const araucariaTrunk = mergeColoredParts([
    {
      geo: new THREE.CylinderGeometry(0.032, 0.068, 0.58, 6),
      matrix: new THREE.Matrix4().makeTranslation(0, 0.29, 0),
      tint: new THREE.Color(0.92, 0.88, 0.84),
    },
  ])
  const araucariaCanopyParts: ColoredPart[] = [
    { geo: createOrganicLobe(0.30, 1.1, 0.28, 6), matrix: new THREE.Matrix4().makeTranslation(0, 0.58, 0), tint: new THREE.Color(1, 1, 1) },
    { geo: createOrganicLobe(0.22, 2.7, 0.30, 5), matrix: new THREE.Matrix4().makeTranslation(0.14, 0.54, 0.07), tint: new THREE.Color(0.92, 0.96, 0.88) },
    { geo: createOrganicLobe(0.22, 4.1, 0.30, 5), matrix: new THREE.Matrix4().makeTranslation(-0.13, 0.55, -0.06), tint: new THREE.Color(0.95, 0.98, 0.90) },
    { geo: createOrganicLobe(0.16, 5.9, 0.32, 5), matrix: new THREE.Matrix4().makeTranslation(0, 0.65, 0), tint: new THREE.Color(1.08, 1.10, 0.98) },
  ]
  const araucariaCanopy = mergeColoredParts(araucariaCanopyParts)
  paintVerticalAO(araucariaCanopy, 0.62, 1.10, 0.06)

  // --- 6. CACTO MANDACARU (Caatinga) ---
  const cactusParts: ColoredPart[] = [
    {
      geo: new THREE.CylinderGeometry(0.052, 0.062, 0.44, 7),
      matrix: new THREE.Matrix4().makeTranslation(0, 0.22, 0),
      tint: new THREE.Color(1, 1, 1),
    },
    {
      geo: new THREE.CylinderGeometry(0.036, 0.042, 0.20, 6),
      matrix: new THREE.Matrix4().makeTranslation(0.095, 0.27, 0).multiply(new THREE.Matrix4().makeRotationZ(-0.32)),
      tint: new THREE.Color(0.95, 1.0, 0.94),
    },
    {
      geo: new THREE.CylinderGeometry(0.034, 0.040, 0.17, 6),
      matrix: new THREE.Matrix4().makeTranslation(-0.088, 0.21, 0.03).multiply(new THREE.Matrix4().makeRotationZ(0.36)),
      tint: new THREE.Color(0.92, 0.98, 0.92),
    },
  ]
  const cactus = mergeColoredParts(cactusParts)
  paintVerticalAO(cactus, 0.68, 1.08, 0.05)

  cachedGeometries = {
    palmTrunk,
    palmFronds,
    bigTreeTrunk,
    bigTreeCanopy,
    bush,
    denseForestTrunk,
    denseForestCanopy,
    araucariaTrunk,
    araucariaCanopy,
    cactus,
  }
  return cachedGeometries
}

function tileHash(q: number, r: number, salt: number): number {
  const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453123
  return n - Math.floor(n)
}

function jitterColorHex(baseHex: string, seedA: number, seedB: number, fogExplored: boolean): string {
  const c = new THREE.Color(baseHex)
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  hsl.h = (hsl.h + (seedA - 0.5) * 0.045 + 1) % 1
  hsl.s = Math.max(0.18, Math.min(0.72, hsl.s + (seedB - 0.5) * 0.12))
  hsl.l = Math.max(0.16, Math.min(0.62, hsl.l + (seedA - 0.5) * 0.08))
  c.setHSL(hsl.h, hsl.s, hsl.l)
  if (fogExplored) {
    // Já visto, fora da visão: dessaturar 60% e escurecer 25% (mesmo tratamento do terreno)
    c.getHSL(hsl)
    c.setHSL(hsl.h, hsl.s * 0.4, hsl.l * 0.75)
  }
  return `#${c.getHexString()}`
}

/**
 * Gera a distribuição orgânica de vegetação para um tile visível/explorado:
 * mistura palmeiras, árvores grandes, arbustos e maciços de mata densa com
 * variação natural de escala, rotação, inclinação e cor por bioma.
 */
export function collectTileVegetation(
  tile: HexTile,
  x: number,
  surfaceY: number,
  z: number,
  fog: number,
  quality: VegetationQuality,
  out: VegetationPlacement[],
): void {
  if (fog <= 0 || tile.biome === 'agua' || tile.cityId || tile.relief === 'serra') return
  if (tile.district && tile.district !== 'centro') return

  const explored = fog === 1
  const h0 = tileHash(tile.q, tile.r, 21)
  const h1 = tileHash(tile.q, tile.r, 22)
  const h2 = tileHash(tile.q, tile.r, 23)
  const h3 = tileHash(tile.q, tile.r, 24)
  const denseMult = quality === 'baixa' ? 0.65 : 1.0

  // Se o tile tem melhoria ou recurso, afasta a vegetação para a borda externa para não cobrir o marcador
  const hasFeature = Boolean(tile.improvement || tile.resource || tile.navigableRiver)

  if (tile.nativeForest && !tile.deforested) {
    const isAm = tile.biome === 'amazonia'
    const isMa = tile.biome === 'mata_atlantica'
    const isPan = tile.biome === 'pantanal'

    // 1) Maciço principal de mata densa (1 a 2 grupos)
    const denseCount = quality === 'baixa' ? 1 : isAm ? 2 : h0 > 0.45 ? 2 : 1
    for (let i = 0; i < denseCount; i += 1) {
      const sA = tileHash(tile.q, tile.r, 30 + i * 3)
      const sB = tileHash(tile.q, tile.r, 31 + i * 3)
      const ang = (i / denseCount) * Math.PI * 2 + h0 * 5.2 + sA * 0.9
      const rad = hasFeature ? 0.46 + sB * 0.14 : 0.14 + sB * 0.28
      const baseHex = isAm ? '#264b1e' : isMa ? '#325622' : isPan ? '#3c5e27' : '#425e25'
      out.push({
        species: 'denseForest',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.015,
        z: z + Math.sin(ang) * rad,
        scale: (isAm ? 0.96 : 0.86) + sA * 0.28,
        rotY: sB * Math.PI * 2,
        tiltX: (sA - 0.5) * 0.08,
        tiltZ: (sB - 0.5) * 0.08,
        foliageColor: jitterColorHex(baseHex, sA, sB, explored),
      })
    }

    // 2) Palmeira tropical se destacando acima do dossel (como na referência!)
    const palmCount = quality === 'baixa' ? (h1 > 0.45 ? 1 : 0) : isAm || isMa || isPan ? (h1 > 0.22 ? 2 : 1) : 1
    for (let p = 0; p < palmCount; p += 1) {
      const sA = tileHash(tile.q, tile.r, 42 + p * 4)
      const sB = tileHash(tile.q, tile.r, 43 + p * 4)
      const ang = h1 * 6.28 + p * 2.4 + sA * 0.8
      const rad = 0.26 + sB * 0.34
      out.push({
        species: 'palm',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.01,
        z: z + Math.sin(ang) * rad,
        scale: 0.78 + sA * 0.38,
        rotY: sB * Math.PI * 2,
        tiltX: (sA - 0.5) * 0.12,
        tiltZ: (sB - 0.5) * 0.12,
        foliageColor: jitterColorHex('#476b25', sA, sB, explored),
      })
    }

    // 3) Árvore grande de copa aberta complementando a silhueta
    if (h2 > 0.28 && quality !== 'baixa') {
      const ang = h2 * 6.28 + 1.5
      const rad = 0.24 + h3 * 0.30
      const bigBase = isAm ? '#335d24' : isPan && h3 > 0.72 ? '#ae5b74' : '#3f6729'
      out.push({
        species: 'bigTree',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.01,
        z: z + Math.sin(ang) * rad,
        scale: 0.76 + h3 * 0.34,
        rotY: h2 * Math.PI * 2,
        tiltX: (h2 - 0.5) * 0.08,
        tiltZ: (h3 - 0.5) * 0.08,
        foliageColor: jitterColorHex(bigBase, h2, h3, explored),
      })
    }

    // 4) Arbustos nas bordas da mata (2 a 3 em qualidade alta/média)
    const bushCount = Math.round((2 + (h3 > 0.5 ? 1 : 0)) * denseMult)
    for (let b = 0; b < bushCount; b += 1) {
      const sA = tileHash(tile.q, tile.r, 60 + b * 3)
      const sB = tileHash(tile.q, tile.r, 61 + b * 3)
      const ang = (b / Math.max(1, bushCount)) * Math.PI * 2 + h3 * 4.7
      const rad = 0.36 + sA * 0.30
      out.push({
        species: 'bush',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.015,
        z: z + Math.sin(ang) * rad,
        scale: 0.70 + sB * 0.50,
        rotY: sA * Math.PI * 2,
        tiltX: 0,
        tiltZ: 0,
        foliageColor: jitterColorHex('#4b6c29', sA, sB, explored),
      })
    }
    return
  }

  // --- Tiles sem floresta nativa: vegetação esparsa por bioma (sem obstruir o centro do tile!) ---
  if (tile.biome === 'amazonia' || tile.biome === 'mata_atlantica') {
    if (h0 > 0.45 && !hasFeature) {
      // Pequeno tufo lateral de palmeira ou arbusto na margem do hexágono
      const ang = h1 * Math.PI * 2
      const rad = 0.44 + h2 * 0.18
      out.push({
        species: h0 > 0.70 ? 'palm' : 'bush',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.01,
        z: z + Math.sin(ang) * rad,
        scale: h0 > 0.70 ? 0.68 + h2 * 0.24 : 0.66 + h2 * 0.32,
        rotY: h3 * Math.PI * 2,
        tiltX: (h1 - 0.5) * 0.08,
        tiltZ: (h2 - 0.5) * 0.08,
        foliageColor: jitterColorHex('#557731', h1, h2, explored),
      })
    }
    if (quality === 'alta' && h3 > 0.55) {
      const ang = h3 * Math.PI * 2 + 2.1
      out.push({
        species: 'bush',
        x: x + Math.cos(ang) * (0.48 + h0 * 0.14),
        y: surfaceY - 0.015,
        z: z + Math.sin(ang) * (0.48 + h0 * 0.14),
        scale: 0.55 + h1 * 0.34,
        rotY: h2 * Math.PI * 2,
        tiltX: 0,
        tiltZ: 0,
        foliageColor: jitterColorHex('#607e36', h2, h3, explored),
      })
    }
  } else if (tile.biome === 'pantanal') {
    if (h0 > 0.36 && !hasFeature) {
      const ang = h1 * Math.PI * 2
      const rad = 0.40 + h2 * 0.20
      const isPinkIpe = h0 > 0.78
      const isPalm = h0 > 0.52 && !isPinkIpe
      out.push({
        species: isPalm ? 'palm' : isPinkIpe ? 'bigTree' : 'bush',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.01,
        z: z + Math.sin(ang) * rad,
        scale: isPalm ? 0.74 + h2 * 0.26 : isPinkIpe ? 0.68 + h2 * 0.22 : 0.72 + h2 * 0.30,
        rotY: h3 * Math.PI * 2,
        tiltX: (h1 - 0.5) * 0.09,
        tiltZ: (h2 - 0.5) * 0.09,
        foliageColor: jitterColorHex(isPinkIpe ? '#b8627d' : '#4f7634', h1, h2, explored),
      })
    }
    if (quality !== 'baixa' && h2 > 0.48) {
      const ang = h2 * Math.PI * 2 + 1.9
      out.push({
        species: 'bush',
        x: x + Math.cos(ang) * (0.46 + h1 * 0.16),
        y: surfaceY - 0.015,
        z: z + Math.sin(ang) * (0.46 + h1 * 0.16),
        scale: 0.58 + h3 * 0.36,
        rotY: h0 * Math.PI * 2,
        tiltX: 0,
        tiltZ: 0,
        foliageColor: jitterColorHex('#5d7d38', h0, h3, explored),
      })
    }
  } else if (tile.biome === 'cerrado') {
    if (h0 > 0.32 && !hasFeature) {
      const isIpe = h0 > 0.70
      const ang = h1 * Math.PI * 2
      const rad = 0.36 + h2 * 0.22
      out.push({
        species: h0 > 0.48 ? 'bigTree' : 'bush',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.01,
        z: z + Math.sin(ang) * rad,
        scale: 0.64 + h2 * 0.28,
        rotY: h3 * Math.PI * 2,
        tiltX: (h1 - 0.5) * 0.10,
        tiltZ: (h2 - 0.5) * 0.10,
        foliageColor: jitterColorHex(isIpe ? '#c9982c' : '#6c7c32', h1, h2, explored),
      })
    }
  } else if (tile.biome === 'caatinga') {
    if (h0 > 0.34 && !hasFeature) {
      const ang = h1 * Math.PI * 2
      const rad = 0.34 + h2 * 0.24
      out.push({
        species: h0 > 0.48 ? 'cactus' : 'bush',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.01,
        z: z + Math.sin(ang) * rad,
        scale: 0.74 + h2 * 0.34,
        rotY: h3 * Math.PI * 2,
        tiltX: (h1 - 0.5) * 0.06,
        tiltZ: (h2 - 0.5) * 0.06,
        foliageColor: jitterColorHex(tile.seasonalState === 'chuva' ? '#588236' : '#6b7e48', h1, h2, explored),
      })
    }
  } else if (tile.biome === 'pampa') {
    if (h0 > 0.52 && !hasFeature) {
      const ang = h1 * Math.PI * 2
      const rad = 0.38 + h2 * 0.22
      out.push({
        species: 'araucaria',
        x: x + Math.cos(ang) * rad,
        y: surfaceY - 0.01,
        z: z + Math.sin(ang) * rad,
        scale: 0.78 + h2 * 0.30,
        rotY: h3 * Math.PI * 2,
        tiltX: (h1 - 0.5) * 0.05,
        tiltZ: (h2 - 0.5) * 0.05,
        foliageColor: jitterColorHex('#375d2b', h1, h2, explored),
      })
    }
  }
}

/**
 * Constrói os InstancedMeshes agrupados por espécie (pouquíssimas draw calls,
 * copas suavizadas sem flatShading, sombras ligadas em média/alta).
 */
export function buildVegetationMeshes(
  placements: VegetationPlacement[],
  quality: VegetationQuality,
): { meshes: THREE.InstancedMesh[]; materials: THREE.Material[]; instances: VegetationInstanceRef[] } {
  const meshes: THREE.InstancedMesh[] = []
  const materials: THREE.Material[] = []
  const instances: VegetationInstanceRef[] = []
  if (placements.length === 0) return { meshes, materials, instances }

  const geos = getVegetationGeometries()
  const castShadow = quality !== 'baixa'
  const receiveShadow = quality !== 'baixa'

  const bySpecies: Record<VegetationSpecies, VegetationPlacement[]> = {
    palm: [],
    bigTree: [],
    bush: [],
    denseForest: [],
    araucaria: [],
    cactus: [],
  }
  for (const p of placements) {
    bySpecies[p.species].push(p)
  }

  const trunkMat = new THREE.MeshStandardMaterial({
    color: '#7a593b',
    roughness: 0.94,
    metalness: 0.02,
    vertexColors: true,
  })
  const foliageMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.84,
    metalness: 0.02,
    vertexColors: true,
    side: THREE.FrontSide,
  })
  const frondMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.78,
    metalness: 0.02,
    vertexColors: true,
    side: THREE.DoubleSide,
  })
  trunkMat.userData.surface = 'wood'
  foliageMat.userData.surface = 'foliage'
  frondMat.userData.surface = 'foliage'
  materials.push(trunkMat, foliageMat, frondMat)

  const dummy = new THREE.Object3D()
  const col = new THREE.Color()

  const addInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: VegetationPlacement[],
    useFoliageColor: boolean,
    shadowCast = castShadow,
  ): THREE.InstancedMesh | null => {
    if (items.length === 0) return null
    const inst = new THREE.InstancedMesh(geo, mat, items.length)
    inst.castShadow = shadowCast
    inst.receiveShadow = receiveShadow
    inst.raycast = () => {}
    items.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ)
      dummy.scale.set(p.scale, p.scale, p.scale)
      dummy.updateMatrix()
      inst.setMatrixAt(idx, dummy.matrix)
      if (useFoliageColor) {
        col.set(p.foliageColor)
        inst.setColorAt(idx, col)
      } else if (p.trunkColor) {
        col.set(p.trunkColor)
        inst.setColorAt(idx, col)
      } else {
        col.set('#ffffff')
        inst.setColorAt(idx, col)
      }
    })
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    meshes.push(inst)
    return inst
  }

  /** Registra cada planta da espécie com as malhas (tronco, copa) que a desenham. */
  const track = (items: VegetationPlacement[], ...built: Array<THREE.InstancedMesh | null>) => {
    const parts = built.filter((m): m is THREE.InstancedMesh => m !== null)
    if (parts.length === 0) return
    items.forEach((placement, index) => instances.push({ meshes: parts, index, placement }))
  }

  // 1. Palmeiras (tronco curvo + frondes dupla-face)
  track(
    bySpecies.palm,
    addInstanced(geos.palmTrunk, trunkMat, bySpecies.palm, false),
    addInstanced(geos.palmFronds, frondMat, bySpecies.palm, true),
  )

  // 2. Árvores grandes (tronco com raízes + copa em clusters suavizados)
  track(
    bySpecies.bigTree,
    addInstanced(geos.bigTreeTrunk, trunkMat, bySpecies.bigTree, false),
    addInstanced(geos.bigTreeCanopy, foliageMat, bySpecies.bigTree, true),
  )

  // 3. Arbustos
  track(bySpecies.bush, addInstanced(geos.bush, foliageMat, bySpecies.bush, true))

  // 4. Mata densa
  track(
    bySpecies.denseForest,
    addInstanced(geos.denseForestTrunk, trunkMat, bySpecies.denseForest, false),
    addInstanced(geos.denseForestCanopy, foliageMat, bySpecies.denseForest, true),
  )

  // 5. Araucárias
  track(
    bySpecies.araucaria,
    addInstanced(geos.araucariaTrunk, trunkMat, bySpecies.araucaria, false),
    addInstanced(geos.araucariaCanopy, foliageMat, bySpecies.araucaria, true),
  )

  // 6. Cactos
  track(bySpecies.cactus, addInstanced(geos.cactus, foliageMat, bySpecies.cactus, true))

  return { meshes, materials, instances }
}
