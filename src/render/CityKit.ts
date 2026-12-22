import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import {
  CITY_MAIN_HEIGHT_CAPITAL,
  CITY_MAIN_HEIGHT_TOWN,
  CITY_MAIN_Z,
  CITY_WALLED_FORT_LEVEL,
  CITY_WALLED_SHRINK,
} from './unitPresentation'

/**
 * Cidades montadas com edifícios do KayKit Medieval Hexagon Pack (CC0).
 *
 * Só o conjunto azul é distribuído. No atlas `hexagons_medieval.png` a cor de time é um deslocamento
 * de U (+0,125 vermelho, +0,25 amarelo, +0,375 verde); o conversor marca os vértices de time gravando
 * `u' = (u + 1) / 2` (os demais `u' = u / 2`), e aqui o U é reconstruído com o deslocamento do conjunto
 * escolhido. Cada cidade vira UMA malha fundida, e cidades com a mesma assinatura dividem a geometria.
 */

const PACK_BASE = './assets/packs/kaykit-medieval-hexagon'

export type CityTeamColor = 'blue' | 'red' | 'yellow' | 'green'

const TEAM_U_SHIFT: Readonly<Record<CityTeamColor, number>> = { blue: 0, red: 0.125, yellow: 0.25, green: 0.375 }

/** Cores de referência amostradas do atlas (linha principal dos telhados de cada conjunto). */
const TEAM_REFERENCE: Readonly<Record<CityTeamColor, string>> = {
  blue: '#236dae',
  red: '#c9212a',
  yellow: '#f8a14a',
  green: '#007b52',
}

const PART_IDS = [
  'building_castle',
  'building_home_A',
  'building_home_B',
  'building_market',
  'building_tavern',
  'building_church',
  'building_tower_A',
  'building_well',
  'building_tower_base',
  'wall_straight',
  'fence_wood_straight',
  'fence_stone_straight',
] as const
type PartId = (typeof PART_IDS)[number]

interface RawPart {
  readonly position: Float32Array
  readonly normal: Float32Array
  /** u codificado (0..2: >= 1 marca vértice de cor de time) e v */
  readonly uv: Float32Array
  readonly index: Uint32Array
}

interface Placement {
  readonly id: PartId
  readonly x: number
  readonly z: number
  readonly rotY: number
  readonly sx: number
  readonly sy: number
  readonly sz: number
}

export interface CityMeshOptions {
  readonly population: number
  readonly isCapital: boolean
  readonly fortLevel: number
  readonly primaryColor: string
  /** true quando o hexágono está apenas "já visto" (névoa 1) */
  readonly explored: boolean
}

/** Escolhe o conjunto KayKit mais próximo da cor primária do estado (matiz primeiro; cinzas caem por luminosidade). */
export function pickTeamColor(primaryHex: string): CityTeamColor {
  const target = new THREE.Color(primaryHex)
  const tHsl = { h: 0, s: 0, l: 0 }
  target.getHSL(tHsl)
  const ref = new THREE.Color()
  const rHsl = { h: 0, s: 0, l: 0 }
  let best: CityTeamColor = 'blue'
  let bestScore = Infinity
  for (const team of Object.keys(TEAM_REFERENCE) as CityTeamColor[]) {
    ref.set(TEAM_REFERENCE[team])
    ref.getHSL(rHsl)
    let score: number
    if (tHsl.s < 0.16) {
      // Cor quase neutra: sem matiz confiável, usa distância RGB
      score = Math.hypot(target.r - ref.r, target.g - ref.g, target.b - ref.b)
    } else {
      let dh = Math.abs(tHsl.h - rHsl.h)
      if (dh > 0.5) dh = 1 - dh
      score = dh * 2 + Math.abs(tHsl.l - rHsl.l) * 0.15
    }
    if (score < bestScore) {
      bestScore = score
      best = team
    }
  }
  return best
}

/** Faixa de população -> nível do casario (1 a 3 casas; 4 = mercado e taverna; 5 = igreja e torre). */
function layoutLevel(population: number): number {
  if (population >= 7) return 5
  if (population >= 4) return 4
  return Math.max(1, Math.min(3, Math.floor(population)))
}

function uniform(id: PartId, x: number, z: number, rotY: number, s: number): Placement {
  return { id, x, z, rotY, sx: s, sy: s, sz: s }
}

/** Alturas dos edifícios principais no pack (unidades do arquivo), para acertar a escala pela altura alvo. */
const CASTLE_RAW_HEIGHT = 3.98
const HOME_B_RAW_HEIGHT = 1.28
/** Apótema da muralha (forte 3+) e da cerca (forte 1–2); o hexágono tem apótema 0,866 */
const WALL_APOTHEM = 0.8
const FENCE_APOTHEM = 0.84
/** Trecho das duas arestas da frente, a partir do vértice +Z, que fica aberto para a guarnição */
const FRONT_OPENING = 0.46

/**
 * Casario no espaço da cidade (hexágono de raio 1, vértices em ±Z, frente = +Z). O edifício principal fica
 * no centro e é o ponto mais alto; os demais rodeiam, deixando livre a praça da frente (vértice +Z), onde a
 * guarnição se posta. Sem muralha o casario usa até ~0,82 do apótema; murado, encolhe para dentro dela.
 */
function buildLayout(level: number, isCapital: boolean, fortLevel: number): Placement[] {
  const out: Placement[] = []
  const fort = Math.max(0, Math.min(4, Math.floor(fortLevel)))
  const k = fort >= CITY_WALLED_FORT_LEVEL ? CITY_WALLED_SHRINK : 1
  const place = (id: PartId, x: number, z: number, rotY: number, s: number): void => {
    out.push(uniform(id, x * k, z * k, rotY, s * k))
  }

  // Peça central: castelo na capital, casa grande nas demais
  if (isCapital) place('building_castle', 0, CITY_MAIN_Z, 0, CITY_MAIN_HEIGHT_CAPITAL / CASTLE_RAW_HEIGHT)
  else place('building_home_B', 0, CITY_MAIN_Z, 0, CITY_MAIN_HEIGHT_TOWN / HOME_B_RAW_HEIGHT)

  // 1 a 3 casas e o poço
  place('building_well', -0.74, 0.17, 0.3, 0.28)
  if (level >= 2) place('building_home_A', -0.55, 0.45, 0.5, 0.42)
  if (level >= 3) place('building_home_A', 0.57, 0.42, -0.6, 0.4)
  // 4 a 6: mercado e taverna
  if (level >= 4) {
    place('building_market', -0.6, -0.1, Math.PI / 2 + 0.12, 0.24)
    place('building_tavern', 0.62, -0.08, -Math.PI / 2 - 0.1, 0.3)
  }
  // 7+: igreja e torre
  if (level >= 5) {
    place('building_church', -0.54, -0.44, 0.35, 0.36)
    place('building_tower_A', 0.52, -0.46, -0.3, 0.32)
  }

  // Muralha conforme o nível do forte: 1 paliçada, 2 muro de pedra, 3 muralha, 4 muralha alta com torres.
  // As duas arestas da frente param antes do vértice +Z: é o portão onde a guarnição monta guarda.
  if (fort > 0) {
    const walled = fort >= CITY_WALLED_FORT_LEVEL
    const apothem = walled ? WALL_APOTHEM : FENCE_APOTHEM
    const side = apothem * 1.1547
    for (let e = 0; e < 6; e += 1) {
      const phi = (e * Math.PI) / 3
      // Direção ao longo da aresta; o vértice +Z fica em +t na aresta 1 e em -t na aresta 2
      const tx = -Math.sin(phi)
      const tz = Math.cos(phi)
      const open = e === 1 || e === 2 ? FRONT_OPENING : 0
      const shift = e === 1 ? -open / 2 : e === 2 ? open / 2 : 0
      const lengthK = (side - open) / side
      const cx = Math.cos(phi) * apothem + tx * shift
      const cz = Math.sin(phi) * apothem + tz * shift
      if (!walled) {
        // Cercas do pack ficam sobre a aresta x = -1 de um hexágono de apótema 1, ao longo de z
        const id: PartId = fort === 1 ? 'fence_wood_straight' : 'fence_stone_straight'
        out.push({
          id,
          x: cx - Math.cos(phi) * apothem,
          z: cz - Math.sin(phi) * apothem,
          rotY: Math.PI - phi,
          sx: apothem,
          sy: fort === 1 ? 0.62 : 1.4,
          sz: apothem * lengthK,
        })
      } else {
        out.push({
          id: 'wall_straight',
          x: cx,
          z: cz,
          rotY: Math.PI / 2 - phi,
          sx: (side - open) / 2,
          sy: fort === 4 ? 0.38 : 0.3,
          sz: 0.16,
        })
      }
    }
    if (fort === 4) {
      // Torres nos vértices do fundo e nos dois que ladeiam a abertura da frente
      for (let t = 0; t < 3; t += 1) {
        const ang = Math.PI / 6 + (t * 2 * Math.PI) / 3
        const rad = 0.86
        out.push(uniform('building_tower_base', Math.cos(ang) * rad, Math.sin(ang) * rad, -ang, 0.3))
      }
    }
  }
  return out
}

export class CityKit {
  private loader: GLTFLoader
  private parts = new Map<PartId, RawPart>()
  private atlas: THREE.Texture | null = null
  private ready = false
  private loading: Promise<boolean> | null = null
  private geometryCache = new Map<string, THREE.BufferGeometry>()
  private material: THREE.MeshStandardMaterial | null = null
  private exploredMaterial: THREE.MeshStandardMaterial | null = null

  constructor() {
    this.loader = new GLTFLoader()
    this.loader.setMeshoptDecoder(MeshoptDecoder)
  }

  isReady(): boolean {
    return this.ready
  }

  /** Carrega atlas e peças em segundo plano; devolve false (sem lançar) se algo faltar. */
  preload(): Promise<boolean> {
    if (this.loading) return this.loading
    const atlasPromise = new Promise<THREE.Texture | null>(resolve => {
      new THREE.TextureLoader().load(
        `${PACK_BASE}/atlases/hexagons_medieval.png`,
        tex => {
          tex.colorSpace = THREE.SRGBColorSpace
          tex.flipY = false
          // Atlas de células de cor chapada: sem mipmaps para não misturar células vizinhas
          tex.generateMipmaps = false
          tex.minFilter = THREE.LinearFilter
          tex.magFilter = THREE.LinearFilter
          tex.needsUpdate = true
          resolve(tex)
        },
        undefined,
        () => resolve(null),
      )
    })
    const partPromises = PART_IDS.map(id => this.loadPart(id))
    this.loading = Promise.all([atlasPromise, ...partPromises])
      .then(([atlas, ...parts]) => {
        if (!atlas || parts.some(p => !p)) return false
        this.atlas = atlas
        PART_IDS.forEach((id, i) => this.parts.set(id, parts[i]!))
        this.ready = true
        return true
      })
      .catch(() => false)
    return this.loading
  }

  /** Malha fundida da cidade (uma chamada de desenho) ou null enquanto o kit não chegou. */
  createCityMesh(opts: CityMeshOptions): THREE.Mesh | null {
    if (!this.ready || !this.atlas) return null
    const level = layoutLevel(opts.population)
    const fort = Math.max(0, Math.min(4, Math.floor(opts.fortLevel)))
    const team = pickTeamColor(opts.primaryColor)
    const key = `${level}|${opts.isCapital ? 1 : 0}|${fort}|${team}`
    let geo = this.geometryCache.get(key)
    if (!geo) {
      geo = this.buildGeometry(buildLayout(level, opts.isCapital, fort), TEAM_U_SHIFT[team])
      this.geometryCache.set(key, geo)
    }
    const mesh = new THREE.Mesh(geo, opts.explored ? this.getExploredMaterial() : this.getMaterial())
    mesh.userData.sharedGeometry = true
    return mesh
  }

  dispose(): void {
    for (const g of this.geometryCache.values()) g.dispose()
    this.geometryCache.clear()
    this.material?.dispose()
    this.exploredMaterial?.dispose()
    this.atlas?.dispose()
    this.parts.clear()
    this.ready = false
  }

  private getMaterial(): THREE.MeshStandardMaterial {
    if (!this.material) {
      this.material = new THREE.MeshStandardMaterial({ map: this.atlas, roughness: 0.78, metalness: 0.02 })
    }
    return this.material
  }

  private getExploredMaterial(): THREE.MeshStandardMaterial {
    if (!this.exploredMaterial) {
      // "Já visto": mesma leitura dessaturada e escurecida do terreno fora da visão
      this.exploredMaterial = new THREE.MeshStandardMaterial({
        map: this.atlas,
        color: '#8d8a84',
        roughness: 0.9,
        metalness: 0,
      })
    }
    return this.exploredMaterial
  }

  private loadPart(id: PartId): Promise<RawPart | null> {
    return new Promise(resolve => {
      this.loader.load(
        `${PACK_BASE}/glb/${id}.glb`,
        gltf => {
          try {
            gltf.scene.updateMatrixWorld(true)
            const positions: number[] = []
            const normals: number[] = []
            const uvs: number[] = []
            const indices: number[] = []
            const v = new THREE.Vector3()
            const nMat = new THREE.Matrix3()
            gltf.scene.traverse(obj => {
              if (!(obj instanceof THREE.Mesh)) return
              const g = obj.geometry as THREE.BufferGeometry
              const pos = g.getAttribute('position')
              const nor = g.getAttribute('normal')
              const uv = g.getAttribute('uv')
              if (!pos || !nor || !uv) return
              const base = positions.length / 3
              nMat.getNormalMatrix(obj.matrixWorld)
              for (let i = 0; i < pos.count; i += 1) {
                // getX já devolve o valor desnormalizado dos atributos quantizados
                v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(obj.matrixWorld)
                positions.push(v.x, v.y, v.z)
                v.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(nMat).normalize()
                normals.push(v.x, v.y, v.z)
                uvs.push(uv.getX(i) * 2, uv.getY(i))
              }
              const idx = g.getIndex()
              if (idx) {
                for (let i = 0; i < idx.count; i += 1) indices.push(base + idx.getX(i))
              } else {
                for (let i = 0; i < pos.count; i += 1) indices.push(base + i)
              }
              g.dispose()
            })
            if (positions.length === 0) {
              resolve(null)
              return
            }
            resolve({
              position: new Float32Array(positions),
              normal: new Float32Array(normals),
              uv: new Float32Array(uvs),
              index: new Uint32Array(indices),
            })
          } catch {
            resolve(null)
          }
        },
        undefined,
        () => resolve(null),
      )
    })
  }

  private buildGeometry(layout: readonly Placement[], uShift: number): THREE.BufferGeometry {
    let vertCount = 0
    let idxCount = 0
    for (const pl of layout) {
      const part = this.parts.get(pl.id)
      if (!part) continue
      vertCount += part.position.length / 3
      idxCount += part.index.length
    }
    const position = new Float32Array(vertCount * 3)
    const normal = new Float32Array(vertCount * 3)
    const uv = new Float32Array(vertCount * 2)
    const index = vertCount > 65535 ? new Uint32Array(idxCount) : new Uint16Array(idxCount)
    let vo = 0
    let io = 0
    for (const pl of layout) {
      const part = this.parts.get(pl.id)
      if (!part) continue
      const n = part.position.length / 3
      const cos = Math.cos(pl.rotY)
      const sin = Math.sin(pl.rotY)
      for (let i = 0; i < n; i += 1) {
        const px = part.position[i * 3]! * pl.sx
        const py = part.position[i * 3 + 1]! * pl.sy
        const pz = part.position[i * 3 + 2]! * pl.sz
        position[(vo + i) * 3] = px * cos + pz * sin + pl.x
        position[(vo + i) * 3 + 1] = py
        position[(vo + i) * 3 + 2] = -px * sin + pz * cos + pl.z
        // Normal com escala inversa (escalas não uniformes nas muralhas)
        const nx = part.normal[i * 3]! / pl.sx
        const ny = part.normal[i * 3 + 1]! / pl.sy
        const nz = part.normal[i * 3 + 2]! / pl.sz
        const rx = nx * cos + nz * sin
        const rz = -nx * sin + nz * cos
        const len = Math.hypot(rx, ny, rz) || 1
        normal[(vo + i) * 3] = rx / len
        normal[(vo + i) * 3 + 1] = ny / len
        normal[(vo + i) * 3 + 2] = rz / len
        const u2 = part.uv[i * 2]!
        uv[(vo + i) * 2] = u2 >= 1 ? u2 - 1 + uShift : u2
        uv[(vo + i) * 2 + 1] = part.uv[i * 2 + 1]!
      }
      for (let i = 0; i < part.index.length; i += 1) index[io + i] = part.index[i]! + vo
      vo += n
      io += part.index.length
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setIndex(new THREE.BufferAttribute(index, 1))
    geo.computeBoundingSphere()
    geo.computeBoundingBox()
    return geo
  }
}
