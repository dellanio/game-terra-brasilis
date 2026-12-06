import * as THREE from 'three'
import { axialToWorld, coordKey, hexKey, hexNeighbors } from '../core/hex'
import type { AxialCoord, HexKey } from '../core/hex'
import type { GameData, GameState, HexTile } from '../core/types'
import { SUN_DIR } from './lighting'
import { GltfLibrary, KAYKIT_HEX_SCALE } from './assets/GltfLibrary'
import type { GltfPreloadSpec } from './assets/GltfLibrary'
import {
  BIOME_ORGANIC_COLORS,
  createBeveledHexTileGeometry,
  createMountainRockMaterial,
  createTerrainTileMaterial,
} from './TileGeometry'

export const HEX_RADIUS = 1.0
export const TILE_HEIGHT_BASE = 0.40

export type MapMeshQuality = 'baixa' | 'media' | 'alta'

const SHALLOW_WATER_COLOR = new THREE.Color('#46b8c4')
const DEEP_WATER_COLOR = new THREE.Color('#135869')
const EXPLORED_FOG_TINT = new THREE.Color('#6b5340')
const EXPLORED_ATLAS_TINT = new THREE.Color('#b5a694')

const PACK_A_BASE = './assets/packs/kaykit-medieval-hexagon'
const LAND_ATLAS_BIOMES = ['amazonia', 'mata_atlantica', 'cerrado', 'caatinga', 'pantanal', 'pampa'] as const
type AtlasBiomeId = (typeof LAND_ATLAS_BIOMES)[number] | 'pergaminho'

const PHASE1_MODEL_SPECS: readonly GltfPreloadSpec[] = [
  { id: 'hex_grass', url: `${PACK_A_BASE}/glb/hex_grass.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'top', centerXZ: true },
  { id: 'hill_single_A', url: `${PACK_A_BASE}/glb/hill_single_A.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'hill_single_B', url: `${PACK_A_BASE}/glb/hill_single_B.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'hill_single_C', url: `${PACK_A_BASE}/glb/hill_single_C.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'hills_A', url: `${PACK_A_BASE}/glb/hills_A.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'hills_B', url: `${PACK_A_BASE}/glb/hills_B.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'hills_C', url: `${PACK_A_BASE}/glb/hills_C.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'mountain_A', url: `${PACK_A_BASE}/glb/mountain_A.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'mountain_B', url: `${PACK_A_BASE}/glb/mountain_B.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'mountain_C', url: `${PACK_A_BASE}/glb/mountain_C.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'mountain_A_grass', url: `${PACK_A_BASE}/glb/mountain_A_grass.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'mountain_B_grass', url: `${PACK_A_BASE}/glb/mountain_B_grass.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'mountain_C_grass', url: `${PACK_A_BASE}/glb/mountain_C_grass.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'rock_single_A', url: `${PACK_A_BASE}/glb/rock_single_A.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'rock_single_B', url: `${PACK_A_BASE}/glb/rock_single_B.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
  { id: 'rock_single_C', url: `${PACK_A_BASE}/glb/rock_single_C.glb`, scale: KAYKIT_HEX_SCALE, pivotY: 'bottom', centerXZ: true },
]

const PHASE1_ATLAS_SPECS: ReadonlyArray<{ readonly id: AtlasBiomeId; readonly url: string }> = [
  { id: 'amazonia', url: `${PACK_A_BASE}/atlases/atlas_amazonia.png` },
  { id: 'mata_atlantica', url: `${PACK_A_BASE}/atlases/atlas_mata_atlantica.png` },
  { id: 'cerrado', url: `${PACK_A_BASE}/atlases/atlas_cerrado.png` },
  { id: 'caatinga', url: `${PACK_A_BASE}/atlases/atlas_caatinga.png` },
  { id: 'pantanal', url: `${PACK_A_BASE}/atlases/atlas_pantanal.png` },
  { id: 'pampa', url: `${PACK_A_BASE}/atlases/atlas_pampa.png` },
  { id: 'pergaminho', url: `${PACK_A_BASE}/atlases/atlas_pergaminho.png` },
]

function resolveAtlasBiomeId(biome: string): AtlasBiomeId {
  if ((LAND_ATLAS_BIOMES as readonly string[]).includes(biome)) {
    return biome as AtlasBiomeId
  }
  return 'mata_atlantica'
}

function applyVerticalGradientColors(geo: THREE.BufferGeometry, bottomFactor = 0.78, topFactor = 1.0): void {
  geo.computeBoundingBox()
  const pos = geo.getAttribute('position')
  if (!pos || !geo.boundingBox) return
  const minY = geo.boundingBox.min.y
  const span = Math.max(1e-4, geo.boundingBox.max.y - minY)
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span))
    const v = bottomFactor + (topFactor - bottomFactor) * t
    colors[i * 3] = v
    colors[i * 3 + 1] = v
    colors[i * 3 + 2] = v
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vWaveH;
  uniform float uTime;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.68 + uTime * 1.35) * 0.026;
    float w2 = cos(wp.z * 0.62 - uTime * 1.05 + wp.x * 0.24) * 0.022;
    float w3 = sin((wp.x - wp.z) * 1.25 + uTime * 1.9) * 0.01;
    vWaveH = w1 + w2 + w3;
    wp.y += vWaveH;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const WATER_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vWaveH;
  uniform float uTime;
  uniform vec3 uSunDir;
  void main() {
    // Procedural surface normal from dual wave octaves
    float dx = cos(vWorldPos.x * 0.68 + uTime * 1.35) * 0.14 + cos((vWorldPos.x - vWorldPos.z) * 1.25 + uTime * 1.9) * 0.09;
    float dz = -sin(vWorldPos.z * 0.62 - uTime * 1.05 + vWorldPos.x * 0.24) * 0.14 - cos((vWorldPos.x - vWorldPos.z) * 1.25 + uTime * 1.9) * 0.09;
    vec3 N = normalize(vec3(-dx, 1.0, -dz));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    float northFactor = clamp((-vWorldPos.z + 18.0) / 36.0, 0.0, 1.0);
    float waveBand = sin(vWorldPos.x * 0.55 + vWorldPos.z * 0.35 + uTime * 0.9) * 0.5 + 0.5;
    float ripple = cos(vWorldPos.z * 1.4 - vWorldPos.x * 0.9 + uTime * 1.6) * 0.5 + 0.5;

    // Cores em espaço linear para NeutralToneMapping + colorspace_fragment
    vec3 deepAtlantic = vec3(0.012, 0.088, 0.145);
    vec3 tropicalTurq = vec3(0.032, 0.275, 0.345);
    vec3 amazonTea = vec3(0.035, 0.115, 0.118);
    vec3 skyReflect = vec3(0.46, 0.62, 0.68);

    vec3 col = mix(deepAtlantic, tropicalTurq, 0.35 + 0.32 * waveBand);
    col = mix(col, amazonTea, northFactor * 0.2);

    // Fresnel sky reflection
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col = mix(col, skyReflect, fresnel * 0.38);

    // Crisp sun specular sparkle + gentle foam crests
    float spec = pow(max(dot(N, H), 0.0), 64.0) * 0.68;
    float glint = smoothstep(0.88, 0.99, waveBand * ripple) * 0.14;
    float foam = smoothstep(0.036, 0.056, vWaveH) * 0.20;

    col += vec3(1.0, 0.88, 0.64) * (spec + glint) + vec3(0.84, 0.78, 0.64) * foam;
    gl_FragColor = vec4(col, 0.78);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export interface HighlightSet {
  selected?: AxialCoord | null
  reachable: Set<HexKey>
  attackable: Set<HexKey>
}

export class MapMesh {
  readonly group = new THREE.Group()
  private tileKeys: HexKey[] = []
  private tileMesh: THREE.InstancedMesh | null = null
  private tileSkirtMesh: THREE.InstancedMesh | null = null
  private landTileMesh: THREE.InstancedMesh | null = null
  private beveledHexGeo: THREE.BufferGeometry = createBeveledHexTileGeometry(HEX_RADIUS)
  private gltfLibrary: GltfLibrary
  private gltfInstancedMeshes: THREE.InstancedMesh[] = []
  private gltfOwnedMaterials: THREE.Material[] = []
  private raycastTargets: THREE.InstancedMesh[] = []
  private raycastKeysMap = new Map<THREE.Object3D, HexKey[]>()
  private quality: MapMeshQuality = 'alta'
  private reducedMotion = false
  private phase1PreloadStarted = false
  private phase1Ready = false
  private treeCanopyMesh: THREE.InstancedMesh | null = null
  private treeUpperCanopyMesh: THREE.InstancedMesh | null = null
  private treeTrunkMesh: THREE.InstancedMesh | null = null
  private hillConeMesh: THREE.InstancedMesh | null = null
  private waterFoamMesh: THREE.InstancedMesh | null = null
  private parchmentOutlineMesh: THREE.InstancedMesh | null = null
  private borderGroup = new THREE.Group()
  private riverGroup = new THREE.Group()
  private resourceGroup = new THREE.Group()
  private highlightGroup = new THREE.Group()
  private hoverPathGroup = new THREE.Group()
  private animatedResources: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }> = []
  private waterPlane: THREE.Mesh | null = null
  private waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
  }
  private animTime = 0
  private colorblindMode: 'nenhum' | 'deuteranopia' | 'protanopia' | 'tritanopia' = 'nenhum'

  constructor(gltfLibrary?: GltfLibrary) {
    this.gltfLibrary = gltfLibrary ?? new GltfLibrary()
    try {
      this.reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      this.reducedMotion = false
    }
    this.group.add(
      this.riverGroup,
      this.borderGroup,
      this.resourceGroup,
      this.highlightGroup,
      this.hoverPathGroup,
    )
  }

  setQuality(quality: MapMeshQuality): void {
    this.quality = quality
  }

  isPhase1Ready(): boolean {
    return this.phase1Ready
  }

  preloadPhase1Assets(onReady?: () => void): void {
    if (this.phase1PreloadStarted) {
      if (this.phase1Ready && onReady) onReady()
      return
    }
    this.phase1PreloadStarted = true
    void this.gltfLibrary.preload(PHASE1_MODEL_SPECS, PHASE1_ATLAS_SPECS).then(() => {
      const ok = Boolean(
        this.gltfLibrary.getTemplate('hex_grass') &&
          this.gltfLibrary.getAtlasTexture('amazonia') &&
          this.gltfLibrary.getAtlasTexture('pergaminho'),
      )
      if (ok) {
        this.phase1Ready = true
        onReady?.()
      }
    })
  }

  setColorblindMode(mode: 'nenhum' | 'deuteranopia' | 'protanopia' | 'tritanopia'): void {
    this.colorblindMode = mode
  }

  private hashTile(q: number, r: number, salt = 0): number {
    const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453123
    return n - Math.floor(n)
  }

  getTileHeight(tile: HexTile): number {
    if (tile.biome === 'agua') return 0.08
    if (tile.relief === 'serra') return TILE_HEIGHT_BASE + 0.14
    if (tile.relief === 'colina') return TILE_HEIGHT_BASE + 0.20
    const jitter = (this.hashTile(tile.q, tile.r, 1) * 2 - 1) * 0.022
    return TILE_HEIGHT_BASE + (tile.seasonalState === 'alagado' ? -0.09 : 0) + jitter
  }

  getTileSurfaceY(tile: HexTile): number {
    return this.getTileHeight(tile)
  }

  rebuild(state: GameState, viewerPlayerId: string, data: GameData): void {
    this.clearMeshes()
    const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
    const tiles = Object.values(state.tiles)
    this.tileKeys = tiles.map(t => hexKey(t.q, t.r))

    // Distância BFS de cada hex de água até a terra mais próxima (0 = vizinho direto da costa, 3+ = mar profundo)
    const waterDistToLand = new Map<HexKey, number>()
    const bfsQueue: Array<{ tile: HexTile; dist: number }> = []
    for (const tile of tiles) {
      if (tile.biome !== 'agua') {
        for (const nb of hexNeighbors(tile)) {
          const nk = hexKey(nb.q, nb.r)
          const nt = state.tiles[nk]
          if (nt && nt.biome === 'agua' && !waterDistToLand.has(nk)) {
            waterDistToLand.set(nk, 0)
            bfsQueue.push({ tile: nt, dist: 0 })
          }
        }
      }
    }
    let head = 0
    while (head < bfsQueue.length) {
      const cur = bfsQueue[head++]!
      if (cur.dist >= 3) continue
      for (const nb of hexNeighbors(cur.tile)) {
        const nk = hexKey(nb.q, nb.r)
        const nt = state.tiles[nk]
        if (nt && nt.biome === 'agua' && !waterDistToLand.has(nk)) {
          const nd = cur.dist + 1
          waterDistToLand.set(nk, nd)
          bfsQueue.push({ tile: nt, dist: nd })
        }
      }
    }

    // 1. Hexágonos chanfrados (diorama tátil com borda superior levemente biselada + saia de rocha/solo)
    const hexGrassTpl = this.phase1Ready ? this.gltfLibrary.getTemplate('hex_grass') : null
    const useGltfTiles = Boolean(hexGrassTpl && this.gltfLibrary.getAtlasTexture('pergaminho'))
    const hasGltfMountains = Boolean(
      useGltfTiles && this.gltfLibrary.getTemplate('mountain_A_grass') && this.gltfLibrary.getTemplate('mountain_A'),
    )
    const hasGltfHills = Boolean(
      useGltfTiles && this.gltfLibrary.getTemplate('hill_single_A') && this.gltfLibrary.getTemplate('hills_A'),
    )

    if (!useGltfTiles) {
      const hexGeo = new THREE.CylinderGeometry(HEX_RADIUS * 0.945, HEX_RADIUS * 0.992, 1, 6)
      const hexMat = new THREE.MeshStandardMaterial({
        roughness: 0.78,
        metalness: 0.05,
        flatShading: true,
      })
      this.tileMesh = new THREE.InstancedMesh(hexGeo, hexMat, tiles.length)
      this.tileMesh.receiveShadow = true
      this.tileMesh.castShadow = true
      this.tileMesh.userData.isHexGrid = true
      this.raycastTargets.push(this.tileMesh)
      this.raycastKeysMap.set(this.tileMesh, this.tileKeys)

      const skirtGeo = new THREE.CylinderGeometry(HEX_RADIUS * 0.992, HEX_RADIUS * 0.995, 1, 6)
      const skirtMat = new THREE.MeshStandardMaterial({
        roughness: 0.94,
        metalness: 0.02,
        flatShading: true,
      })
      this.tileSkirtMesh = new THREE.InstancedMesh(skirtGeo, skirtMat, tiles.length)
      this.tileSkirtMesh.receiveShadow = true
      this.tileSkirtMesh.raycast = () => {}
    }

    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    const skirtCol = new THREE.Color()

    const biomeTileBuckets = new Map<
      AtlasBiomeId,
      Array<{ key: HexKey; x: number; y: number; z: number; scaleY: number; scaleXZ: number; tint: THREE.Color }>
    >()
    const landTileEntries: Array<{
      key: HexKey
      x: number
      y: number
      z: number
      scaleY: number
      col: THREE.Color
    }> = []
    const waterSeabedEntries: Array<{ key: HexKey; x: number; z: number; col: THREE.Color }> = []
    const gltfHillBuckets = new Map<
      string,
      Array<{ x: number; y: number; z: number; rotY: number; scaleXZ: number; scaleY: number; tint: THREE.Color }>
    >()
    const gltfMountainBuckets = new Map<
      string,
      Array<{ x: number; y: number; z: number; rotY: number; scale: number; tint: THREE.Color }>
    >()
    const parchmentRockBuckets = new Map<
      string,
      Array<{ x: number; y: number; z: number; rotY: number; scale: number }>
    >()

    const treePositions: Array<{
      x: number
      y: number
      z: number
      scale: number
      color: string
      upperColor: string
      style: 'forest' | 'cactus' | 'araucaria' | 'savanna'
    }> = []
    const mountainPositions: Array<{ x: number; y: number; z: number; scale: number; hScale: number; color: string }> = []
    const foamPositions: Array<{ x: number; z: number }> = []
    const parchmentPositions: Array<{ x: number; y: number; z: number }> = []

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity

    tiles.forEach((tile, index) => {
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z

      const fog = viewer ? (viewer.fog[hexKey(tile.q, tile.r)] ?? 0) : 2
      const tileKey = hexKey(tile.q, tile.r)
      const h = fog === 0 ? 0.22 : this.getTileHeight(tile)
      const coastDist = tile.biome === 'agua' ? (waterDistToLand.get(tileKey) ?? 3) : 0
      let treeBaseY = h

      if (!useGltfTiles) {
        // Fallback procedural enquanto os GLBs carregam
        const topThick = Math.min(0.14, h * 0.6)
        dummy.position.set(x, h - topThick / 2, z)
        const topScaleXZ = fog === 0 ? 1.052 : tile.biome === 'agua' ? 1.055 : 1
        dummy.scale.set(topScaleXZ, topThick, topScaleXZ)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        this.tileMesh!.setMatrixAt(index, dummy.matrix)

        this.computeTileColor(tile, fog, data, col, coastDist)
        this.tileMesh!.setColorAt(index, col)

        const skirtH = Math.max(0.06, h - topThick * 0.85)
        dummy.position.set(x, skirtH / 2, z)
        dummy.scale.set(1, skirtH, 1)
        dummy.updateMatrix()
        this.tileSkirtMesh!.setMatrixAt(index, dummy.matrix)

        if (fog === 0) {
          skirtCol.set('#d2bc95')
          parchmentPositions.push({ x, y: h, z })
        } else if (tile.relief === 'serra') {
          skirtCol.set('#635445')
        } else if (tile.relief === 'colina') {
          skirtCol.set('#73593e')
        } else if (tile.biome === 'agua') {
          skirtCol.set('#135869')
          if (coastDist === 0) foamPositions.push({ x, z })
        } else {
          skirtCol.copy(col).multiplyScalar(0.68)
        }
        if (fog === 1) skirtCol.lerp(EXPLORED_FOG_TINT, 0.35)
        this.tileSkirtMesh!.setColorAt(index, skirtCol)
      } else if (fog === 0) {
        // Tile não explorado em modo pergaminho (KayKit hex_grass + atlas_pergaminho)
        const bucket = biomeTileBuckets.get('pergaminho') ?? []
        const microL = 0.985 + (this.hashTile(tile.q, tile.r, 5) - 0.5) * 0.03
        bucket.push({
          key: tileKey,
          x,
          y: h,
          z,
          scaleY: 0.58,
          scaleXZ: 1.004,
          tint: new THREE.Color(microL, microL, microL),
        })
        biomeTileBuckets.set('pergaminho', bucket)
        parchmentPositions.push({ x, y: h, z })

        // Bordas com rock_single_* recolorido de pergaminho nos tiles de fronteira (alta/media)
        if (this.quality !== 'baixa') {
          const isFrontier = hexNeighbors(tile).some(nb => {
            const nk = hexKey(nb.q, nb.r)
            return Boolean(state.tiles[nk]) && (viewer ? (viewer.fog[nk] ?? 0) : 2) > 0
          })
          const rockHash = this.hashTile(tile.q, tile.r, 17)
          if (isFrontier && rockHash > 0.35) {
            const rockVariants =
              this.quality === 'alta'
                ? ['rock_single_A', 'rock_single_B', 'rock_single_C']
                : ['rock_single_A', 'rock_single_B']
            const rk = rockVariants[Math.floor(rockHash * 97) % rockVariants.length]!
            const ang = rockHash * Math.PI * 2
            const rad = 0.42 + this.hashTile(tile.q, tile.r, 19) * 0.24
            const rb = parchmentRockBuckets.get(rk) ?? []
            rb.push({
              x: x + Math.cos(ang) * rad,
              y: h - 0.005,
              z: z + Math.sin(ang) * rad,
              rotY: ang,
              scale: 1.15 + this.hashTile(tile.q, tile.r, 23) * 0.55,
            })
            parchmentRockBuckets.set(rk, rb)
          }
        }
      } else if (tile.biome === 'agua') {
        // Água mantém fundo raso->fundo + shader animado + anéis de espuma costeira
        const waterCol = new THREE.Color()
        this.computeTileColor(tile, fog, data, waterCol, coastDist)
        waterSeabedEntries.push({ key: tileKey, x, z, col: waterCol })
        if (coastDist === 0) foamPositions.push({ x, z })
      } else {
        // Fase 3: Tile terrestre chanfrado em InstancedMesh único com grama procedural + lateral de terra em camadas
        const atlasId = resolveAtlasBiomeId(tile.biome)
        const landCol = new THREE.Color()
        this.computeTileColor(tile, fog, data, landCol, coastDist)
        const tileTopY =
          tile.relief === 'serra'
            ? TILE_HEIGHT_BASE + 0.14
            : tile.relief === 'colina'
              ? TILE_HEIGHT_BASE + 0.20
              : h
        const depthBelow = 0.42
        const scaleY = Math.max(0.55, tileTopY + depthBelow)
        landTileEntries.push({
          key: tileKey,
          x,
          y: tileTopY,
          z,
          scaleY,
          col: landCol,
        })
        treeBaseY = tileTopY

        if (tile.relief === 'colina' && hasGltfHills && !tile.cityId) {
          // Colina suave integrada ao topo chanfrado (sem cubos pesados que escondem a grama)
          treeBaseY = tileTopY + 0.05
          const hv = this.hashTile(tile.q, tile.r, 11)
          const hillPool = this.quality === 'baixa' ? ['hill_single_A'] : ['hill_single_A', 'hill_single_B', 'hill_single_C']
          const modelId = hillPool[Math.floor(hv * 100) % hillPool.length]!
          const bKey = `${atlasId}|${modelId}`
          const hb = gltfHillBuckets.get(bKey) ?? []
          const rotStep = (Math.floor(this.hashTile(tile.q, tile.r, 13) * 6) * Math.PI) / 3
          hb.push({
            x,
            y: tileTopY - 0.02,
            z,
            rotY: rotStep,
            scaleXZ: 0.92,
            scaleY: 0.34,
            tint: landCol.clone(),
          })
          gltfHillBuckets.set(bKey, hb)
        }

        if (tile.relief === 'serra' && hasGltfMountains) {
          const mv = this.hashTile(tile.q, tile.r, 15)
          const mountainPool =
            this.quality === 'baixa'
              ? ['mountain_A']
              : this.quality === 'media'
                ? ['mountain_A', 'mountain_B']
                : ['mountain_A', 'mountain_B', 'mountain_C']
          const modelId = mountainPool[Math.floor(mv * 100) % mountainPool.length]!
          const bKey = `${atlasId}|${modelId}`
          const mb = gltfMountainBuckets.get(bKey) ?? []
          const rotStep = (Math.floor(this.hashTile(tile.q, tile.r, 16) * 6) * Math.PI) / 3
          const mtnTint = new THREE.Color('#ffffff').multiplyScalar(0.92 + (mv - 0.5) * 0.16)
          if (fog === 1) mtnTint.multiply(EXPLORED_ATLAS_TINT)
          mb.push({
            x,
            y: tileTopY - 0.015,
            z,
            rotY: rotStep,
            scale: 0.84 + (mv - 0.5) * 0.14,
            tint: mtnTint,
          })
          gltfMountainBuckets.set(bKey, mb)
        }
      }

      if (fog === 0) return

      // Vegetação low-poly estilizada por bioma brasileiro
      if (tile.biome !== 'agua' && !tile.cityId && !(tile.relief === 'serra' && hasGltfMountains)) {
        const hash = Math.abs(Math.sin(tile.q * 12.9898 + tile.r * 78.233) * 43758.5453) % 1
        if (tile.nativeForest && !tile.deforested) {
          const count = tile.biome === 'amazonia' ? 3 : 2
          for (let i = 0; i < count; i += 1) {
            const ang = (i / count) * Math.PI * 2 + hash * 4.2
            const rad = 0.24 + ((hash * (i + 2.3)) % 0.34)
            const isAm = tile.biome === 'amazonia'
            treePositions.push({
              x: x + Math.cos(ang) * rad,
              y: treeBaseY,
              z: z + Math.sin(ang) * rad,
              scale: isAm ? 0.35 : 0.29,
              color: isAm ? '#16522a' : '#216e40',
              upperColor: isAm ? '#2a8543' : '#3a9b56',
              style: 'forest',
            })
          }
        } else if (tile.biome === 'cerrado' && hash > 0.32) {
          const isIpe = hash > 0.68
          treePositions.push({
            x: x + (hash - 0.5) * 0.42,
            y: treeBaseY,
            z: z + ((hash * 3) % 0.42) - 0.21,
            scale: 0.23,
            color: isIpe ? '#d9a416' : '#6c7a2e',
            upperColor: isIpe ? '#ffe047' : '#8da33c',
            style: 'savanna',
          })
        } else if (tile.biome === 'caatinga' && hash > 0.34) {
          treePositions.push({
            x: x + (hash - 0.5) * 0.42,
            y: h,
            z: z + ((hash * 5) % 0.42) - 0.21,
            scale: 0.22,
            color: tile.seasonalState === 'chuva' ? '#4d9435' : '#6f874d',
            upperColor: tile.seasonalState === 'chuva' ? '#6eb84f' : '#8aa663',
            style: 'cactus',
          })
        } else if (tile.biome === 'pampa' && hash > 0.56) {
          // Araucárias icônicas do Sul
          treePositions.push({
            x: x + (hash - 0.5) * 0.44,
            y: h,
            z: z + ((hash * 7) % 0.44) - 0.22,
            scale: 0.24,
            color: '#2c5e2c',
            upperColor: '#43853a',
            style: 'araucaria',
          })
        } else if (tile.biome === 'pantanal' && hash > 0.42) {
          const isPinkIpe = hash > 0.7
          treePositions.push({
            x: x + (hash - 0.5) * 0.4,
            y: h,
            z: z + ((hash * 3) % 0.4) - 0.2,
            scale: 0.24,
            color: isPinkIpe ? '#c95788' : '#357d4a',
            upperColor: isPinkIpe ? '#f595bd' : '#53a867',
            style: 'forest',
          })
        }
      }

      // Serras com múltiplos picos rochosos em destaque de diorama
      if (tile.relief === 'serra' && !hasGltfMountains) {
        const mh = Math.abs(Math.sin(tile.q * 31.7 + tile.r * 17.3) * 43758.5) % 1
        const baseColor = tile.biome === 'caatinga' ? '#8e6d4f' : '#7a6a58'
        const lightColor = tile.biome === 'caatinga' ? '#ad8a67' : '#a08c74'
        mountainPositions.push({ x, y: h, z, scale: 0.54, hScale: 1.05 + mh * 0.2, color: baseColor })
        mountainPositions.push({
          x: x + Math.cos(mh * 6.28) * 0.28,
          y: h - 0.04,
          z: z + Math.sin(mh * 6.28) * 0.28,
          scale: 0.34,
          hScale: 0.68,
          color: lightColor,
        })
        mountainPositions.push({
          x: x - Math.cos(mh * 6.28 + 0.9) * 0.26,
          y: h - 0.06,
          z: z - Math.sin(mh * 6.28 + 0.9) * 0.26,
          scale: 0.29,
          hScale: 0.55,
          color: baseColor,
        })
      }

      // Rio navegável (faixa brilhante com borda clara)
      if (tile.navigableRiver && fog > 0) {
        const riverMat = new THREE.MeshStandardMaterial({
          color: tile.riverBasin === 'negro' ? '#1e3442' : tile.riverBasin === 'solimoes' ? '#9e7a48' : '#2699b5',
          emissive: tile.riverBasin === 'negro' ? '#07141c' : '#0a3340',
          emissiveIntensity: 0.25,
          roughness: 0.18,
          metalness: 0.22,
        })
        const riverRibbon = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.045, 6), riverMat)
        riverRibbon.position.set(x, h + 0.022, z)
        riverRibbon.raycast = () => {}
        this.riverGroup.add(riverRibbon)
      }

      // Indicador brilhante flutuante de recurso
      if (tile.resource && fog > 0) {
        const res = data.resources[tile.resource]
        const rColor = res?.category === 'luxo' ? '#ffd147' : res?.category === 'estrategico' ? '#f06449' : '#7ae56e'
        const marker = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.145, 0),
          new THREE.MeshStandardMaterial({
            color: rColor,
            emissive: rColor,
            emissiveIntensity: 0.22,
            roughness: 0.25,
            metalness: 0.25,
            flatShading: true,
          }),
        )
        const baseY = h + 0.22
        marker.position.set(x + 0.36, baseY, z - 0.28)
        marker.castShadow = true
        marker.raycast = () => {}
        this.resourceGroup.add(marker)
        this.animatedResources.push({ mesh: marker, baseY, phase: tile.q * 0.9 + tile.r * 1.3 })
      }

      // Melhorias de terreno construídas por Trabalhador
      if (tile.improvement && fog > 0) {
        const impColorMap: Record<string, string> = {
          roca: '#8ab846',
          fazenda: '#d4b44a',
          curral: '#9e6b3b',
          engenho: '#d97b29',
          mina: '#6b6f78',
          garimpo: '#f2c12e',
          seringal: '#397349',
          serraria: '#7d4d25',
          salina: '#e6ecee',
          poco_petroleo: '#2a2a30',
          forte_isolado: '#7c786e',
        }
        const impColor = impColorMap[tile.improvement] ?? '#a67c52'
        if (tile.improvement === 'forte_isolado') {
          const fortTower = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.29, 0.36, 6),
            new THREE.MeshStandardMaterial({ color: '#8a857b', roughness: 0.82, flatShading: true }),
          )
          fortTower.position.set(x, h + 0.18, z)
          fortTower.castShadow = true
          fortTower.raycast = () => {}
          this.resourceGroup.add(fortTower)
        } else {
          const impMesh = new THREE.Mesh(
            tile.improvement === 'mina' || tile.improvement === 'garimpo'
              ? new THREE.ConeGeometry(0.19, 0.24, 5)
              : new THREE.BoxGeometry(0.28, 0.13, 0.22),
            new THREE.MeshStandardMaterial({ color: impColor, roughness: 0.76, flatShading: true }),
          )
          impMesh.position.set(x - 0.3, h + 0.085, z + 0.26)
          impMesh.castShadow = true
          impMesh.raycast = () => {}
          this.resourceGroup.add(impMesh)
        }
      }

      // Distritos especializados visíveis no mapa 3D
      if (tile.district && tile.district !== 'centro' && fog > 0) {
        const distColors: Record<string, string> = {
          engenho: '#d98a2b',
          porto: '#2f7ca8',
          quartel: '#9e342c',
          oficina: '#6c7078',
          liceu: '#3a66b8',
        }
        const dCol = distColors[tile.district] ?? '#c29952'
        const distBase = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.24, 0.36),
          new THREE.MeshStandardMaterial({ color: '#e8dbc2', roughness: 0.82, flatShading: true }),
        )
        distBase.position.set(x, h + 0.12, z)
        distBase.castShadow = true
        distBase.raycast = () => {}
        const distRoof = new THREE.Mesh(
          new THREE.ConeGeometry(0.32, 0.22, 4),
          new THREE.MeshStandardMaterial({ color: dCol, roughness: 0.68, flatShading: true }),
        )
        distRoof.position.set(x, h + 0.35, z)
        distRoof.rotation.y = Math.PI / 4
        distRoof.castShadow = true
        distRoof.raycast = () => {}
        this.resourceGroup.add(distBase, distRoof)
      }

      // Estrada / Ferrovia
      if (tile.road > 0 && fog > 0) {
        const roadColor = tile.road === 3 ? '#3b3b42' : tile.road === 2 ? '#c9b793' : '#b09160'
        const roadDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.2, 0.03, 8),
          new THREE.MeshStandardMaterial({ color: roadColor, roughness: 0.88 }),
        )
        roadDisc.position.set(x, h + 0.02, z)
        roadDisc.raycast = () => {}
        this.riverGroup.add(roadDisc)
      }

      // Fronteira colorida luminosa na cor da tribo dona do hexágono
      if (tile.ownerId && fog > 0) {
        const owner = state.players.find(p => p.id === tile.ownerId)
        const tribe = owner ? data.tribes[owner.tribeId] : undefined
        if (tribe) {
          const ringGeo = new THREE.RingGeometry(HEX_RADIUS * 0.83, HEX_RADIUS * 0.955, 6)
          const ringMat = new THREE.MeshBasicMaterial({
            color: tribe.primaryColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: fog === 2 ? 0.78 : 0.36,
            toneMapped: false,
          })
          const ring = new THREE.Mesh(ringGeo, ringMat)
          ring.rotation.x = -Math.PI / 2
          ring.rotation.z = Math.PI / 6
          ring.position.set(x, h + 0.026, z)
          ring.raycast = () => {}
          this.borderGroup.add(ring)
        }
      }
    })

    if (!useGltfTiles && this.tileMesh && this.tileSkirtMesh) {
      this.tileMesh.instanceMatrix.needsUpdate = true
      if (this.tileMesh.instanceColor) this.tileMesh.instanceColor.needsUpdate = true
      this.tileSkirtMesh.instanceMatrix.needsUpdate = true
      if (this.tileSkirtMesh.instanceColor) this.tileSkirtMesh.instanceColor.needsUpdate = true
      this.group.add(this.tileMesh, this.tileSkirtMesh)
    } else if (useGltfTiles && hexGrassTpl) {
      // 1a-terreno. InstancedMesh único de tiles terrestres chanfrados com grama procedural + estratos de terra
      if (landTileEntries.length > 0) {
        const terrainMat = createTerrainTileMaterial(this.quality)
        this.landTileMesh = new THREE.InstancedMesh(this.beveledHexGeo, terrainMat, landTileEntries.length)
        this.landTileMesh.receiveShadow = this.quality !== 'baixa'
        this.landTileMesh.castShadow = this.quality !== 'baixa'
        this.landTileMesh.userData.isHexGrid = true
        const lKeys: HexKey[] = []
        landTileEntries.forEach((e, idx) => {
          dummy.position.set(e.x, e.y, e.z)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(1, e.scaleY, 1)
          dummy.updateMatrix()
          this.landTileMesh!.setMatrixAt(idx, dummy.matrix)
          this.landTileMesh!.setColorAt(idx, e.col)
          lKeys.push(e.key)
        })
        this.landTileMesh.instanceMatrix.needsUpdate = true
        if (this.landTileMesh.instanceColor) this.landTileMesh.instanceColor.needsUpdate = true
        this.group.add(this.landTileMesh)
        this.raycastTargets.push(this.landTileMesh)
        this.raycastKeysMap.set(this.landTileMesh, lKeys)
      }

      // 1a-pergaminho. InstancedMesh de hex_grass para tiles ainda em pergaminho (fog=0)
      const biomeMaterials = new Map<AtlasBiomeId, THREE.Material>()
      const getBiomeMaterial = (atlasId: AtlasBiomeId): THREE.Material => {
        const existing = biomeMaterials.get(atlasId)
        if (existing) return existing
        const atlasTex = this.gltfLibrary.getAtlasTexture(atlasId) ?? this.gltfLibrary.getAtlasTexture('mata_atlantica')
        const mat =
          this.quality === 'baixa'
            ? new THREE.MeshLambertMaterial({ map: atlasTex, flatShading: true })
            : new THREE.MeshStandardMaterial({ map: atlasTex, roughness: 0.78, metalness: 0.0, flatShading: true })
        biomeMaterials.set(atlasId, mat)
        this.gltfOwnedMaterials.push(mat)
        return mat
      }

      for (const [atlasId, entries] of biomeTileBuckets.entries()) {
        if (entries.length === 0) continue
        const mat = getBiomeMaterial(atlasId)
        const inst = new THREE.InstancedMesh(hexGrassTpl.geometry, mat, entries.length)
        inst.receiveShadow = this.quality !== 'baixa'
        inst.castShadow = this.quality !== 'baixa' && atlasId !== 'pergaminho'
        inst.userData.isHexGrid = true
        const keys: HexKey[] = []
        entries.forEach((e, idx) => {
          dummy.position.set(e.x, e.y, e.z)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(e.scaleXZ, e.scaleY, e.scaleXZ)
          dummy.updateMatrix()
          inst.setMatrixAt(idx, dummy.matrix)
          inst.setColorAt(idx, e.tint)
          keys.push(e.key)
        })
        inst.instanceMatrix.needsUpdate = true
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true
        this.group.add(inst)
        this.gltfInstancedMeshes.push(inst)
        this.raycastTargets.push(inst)
        this.raycastKeysMap.set(inst, keys)
      }

      // 1b. Fundo marinho raso->fundo para tiles de água (picking + cor de profundidade sob o shader)
      if (waterSeabedEntries.length > 0) {
        const waterHexGeo = new THREE.CylinderGeometry(HEX_RADIUS * 0.945, HEX_RADIUS * 0.992, 0.1, 6)
        const waterHexMat =
          this.quality === 'baixa'
            ? new THREE.MeshLambertMaterial({ flatShading: true })
            : new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.04, flatShading: true })
        this.tileMesh = new THREE.InstancedMesh(waterHexGeo, waterHexMat, waterSeabedEntries.length)
        this.tileMesh.receiveShadow = this.quality !== 'baixa'
        this.tileMesh.userData.isHexGrid = true
        const wKeys: HexKey[] = []
        waterSeabedEntries.forEach((we, idx) => {
          dummy.position.set(we.x, 0.05, we.z)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(1.055, 1, 1.055)
          dummy.updateMatrix()
          this.tileMesh!.setMatrixAt(idx, dummy.matrix)
          this.tileMesh!.setColorAt(idx, we.col)
          wKeys.push(we.key)
        })
        this.tileMesh.instanceMatrix.needsUpdate = true
        if (this.tileMesh.instanceColor) this.tileMesh.instanceColor.needsUpdate = true
        this.group.add(this.tileMesh)
        this.raycastTargets.push(this.tileMesh)
        this.raycastKeysMap.set(this.tileMesh, wKeys)
      }

      // 1c. Colinas suaves instanciadas (usando material de grama orgânica coerente com os tiles)
      let hillMat: THREE.MeshStandardMaterial | null = null
      for (const [bKey, entries] of gltfHillBuckets.entries()) {
        if (entries.length === 0) continue
        const [, modelId] = bKey.split('|') as [AtlasBiomeId, string]
        const tpl = this.gltfLibrary.getTemplate(modelId)
        if (!tpl) continue
        if (!hillMat) {
          hillMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.90, metalness: 0.02, flatShading: true })
          this.gltfOwnedMaterials.push(hillMat)
        }
        const inst = new THREE.InstancedMesh(tpl.geometry, hillMat, entries.length)
        inst.castShadow = this.quality !== 'baixa'
        inst.receiveShadow = this.quality !== 'baixa'
        inst.raycast = () => {}
        entries.forEach((e, idx) => {
          dummy.position.set(e.x, e.y, e.z)
          dummy.rotation.set(0, e.rotY, 0)
          dummy.scale.set(e.scaleXZ, e.scaleY, e.scaleXZ)
          dummy.updateMatrix()
          inst.setMatrixAt(idx, dummy.matrix)
          inst.setColorAt(idx, e.tint)
        })
        inst.instanceMatrix.needsUpdate = true
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true
        this.group.add(inst)
        this.gltfInstancedMeshes.push(inst)
      }

      // 1d. Serras KayKit instanciadas com material rochoso-terroso quente em estratos
      let mountainRockMat: THREE.MeshStandardMaterial | null = null
      for (const [bKey, entries] of gltfMountainBuckets.entries()) {
        if (entries.length === 0) continue
        const [, modelId] = bKey.split('|') as [AtlasBiomeId, string]
        const tpl = this.gltfLibrary.getTemplate(modelId)
        if (!tpl) continue
        if (!mountainRockMat) {
          mountainRockMat = createMountainRockMaterial(this.quality)
          this.gltfOwnedMaterials.push(mountainRockMat)
        }
        const inst = new THREE.InstancedMesh(tpl.geometry, mountainRockMat, entries.length)
        inst.castShadow = this.quality !== 'baixa'
        inst.receiveShadow = this.quality !== 'baixa'
        inst.raycast = () => {}
        entries.forEach((e, idx) => {
          dummy.position.set(e.x, e.y, e.z)
          dummy.rotation.set(0, e.rotY, 0)
          dummy.scale.set(e.scale, e.scale, e.scale)
          dummy.updateMatrix()
          inst.setMatrixAt(idx, dummy.matrix)
          inst.setColorAt(idx, e.tint)
        })
        inst.instanceMatrix.needsUpdate = true
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true
        this.group.add(inst)
        this.gltfInstancedMeshes.push(inst)
      }

      // 1e. Pedras de borda em tom de pergaminho na fronteira do inexplorado (alta/media)
      for (const [modelId, entries] of parchmentRockBuckets.entries()) {
        if (entries.length === 0) continue
        const tpl = this.gltfLibrary.getTemplate(modelId)
        if (!tpl) continue
        const inst = new THREE.InstancedMesh(tpl.geometry, getBiomeMaterial('pergaminho'), entries.length)
        inst.castShadow = false
        inst.receiveShadow = this.quality !== 'baixa'
        inst.raycast = () => {}
        entries.forEach((e, idx) => {
          dummy.position.set(e.x, e.y, e.z)
          dummy.rotation.set(0, e.rotY, 0)
          dummy.scale.set(e.scale, e.scale, e.scale)
          dummy.updateMatrix()
          inst.setMatrixAt(idx, dummy.matrix)
        })
        inst.instanceMatrix.needsUpdate = true
        this.group.add(inst)
        this.gltfInstancedMeshes.push(inst)
      }
    }

    // 2. Vegetação instanciada em duas camadas (tronco + copa base + copa superior ensolarada)
    if (treePositions.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.045, 0.072, 0.28, 5)
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4728', roughness: 0.94, flatShading: true })
      const canopyGeo = new THREE.DodecahedronGeometry(0.28, 0)
      applyVerticalGradientColors(canopyGeo, 0.78, 1.0)
      const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true, vertexColors: true })
      const upperGeo = new THREE.IcosahedronGeometry(0.22, 0)
      applyVerticalGradientColors(upperGeo, 0.78, 1.0)
      const upperMat = new THREE.MeshStandardMaterial({ roughness: 0.74, flatShading: true, vertexColors: true })

      this.treeTrunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length)
      this.treeCanopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length)
      this.treeUpperCanopyMesh = new THREE.InstancedMesh(upperGeo, upperMat, treePositions.length)
      this.treeCanopyMesh.castShadow = this.quality !== 'baixa'
      this.treeCanopyMesh.receiveShadow = this.quality !== 'baixa'
      this.treeUpperCanopyMesh.castShadow = this.quality !== 'baixa'
      this.treeTrunkMesh.raycast = () => {}
      this.treeCanopyMesh.raycast = () => {}
      this.treeUpperCanopyMesh.raycast = () => {}

      treePositions.forEach((tp, idx) => {
        const s = tp.scale / 0.28
        const rot = idx * 0.73

        // Trunk
        dummy.position.set(tp.x, tp.y + (tp.style === 'araucaria' ? 0.19 : 0.12) * s, tp.z)
        dummy.scale.set(
          tp.style === 'cactus' ? s * 0.8 : s,
          tp.style === 'araucaria' ? s * 1.45 : tp.style === 'cactus' ? s * 1.55 : s,
          tp.style === 'cactus' ? s * 0.8 : s,
        )
        dummy.rotation.set(0, rot, 0)
        dummy.updateMatrix()
        this.treeTrunkMesh!.setMatrixAt(idx, dummy.matrix)

        // Lower canopy / cactus body
        if (tp.style === 'cactus') {
          dummy.position.set(tp.x, tp.y + 0.24 * s, tp.z)
          dummy.scale.set(s * 0.42, s * 1.35, s * 0.42)
        } else if (tp.style === 'araucaria') {
          dummy.position.set(tp.x, tp.y + 0.42 * s, tp.z)
          dummy.scale.set(s * 1.35, s * 0.36, s * 1.35)
        } else {
          dummy.position.set(tp.x, tp.y + 0.32 * s, tp.z)
          dummy.scale.set(s * 1.05, s * 0.86, s * 1.05)
        }
        dummy.updateMatrix()
        this.treeCanopyMesh!.setMatrixAt(idx, dummy.matrix)
        col.set(tp.color)
        this.treeCanopyMesh!.setColorAt(idx, col)

        // Upper sunlit crown / cactus side arm
        if (tp.style === 'cactus') {
          dummy.position.set(tp.x + Math.cos(rot) * 0.11 * s, tp.y + 0.3 * s, tp.z + Math.sin(rot) * 0.11 * s)
          dummy.scale.set(s * 0.32, s * 0.62, s * 0.32)
        } else if (tp.style === 'araucaria') {
          dummy.position.set(tp.x, tp.y + 0.5 * s, tp.z)
          dummy.scale.set(s * 0.9, s * 0.25, s * 0.9)
        } else {
          dummy.position.set(
            tp.x + Math.cos(rot) * 0.06 * s,
            tp.y + 0.48 * s,
            tp.z + Math.sin(rot) * 0.06 * s,
          )
          dummy.scale.set(s * 0.88, s * 0.76, s * 0.88)
        }
        dummy.updateMatrix()
        this.treeUpperCanopyMesh!.setMatrixAt(idx, dummy.matrix)
        col.set(tp.upperColor)
        this.treeUpperCanopyMesh!.setColorAt(idx, col)
      })
      this.treeTrunkMesh.instanceMatrix.needsUpdate = true
      this.treeCanopyMesh.instanceMatrix.needsUpdate = true
      this.treeUpperCanopyMesh.instanceMatrix.needsUpdate = true
      if (this.treeCanopyMesh.instanceColor) this.treeCanopyMesh.instanceColor.needsUpdate = true
      if (this.treeUpperCanopyMesh.instanceColor) this.treeUpperCanopyMesh.instanceColor.needsUpdate = true
      this.group.add(this.treeTrunkMesh, this.treeCanopyMesh, this.treeUpperCanopyMesh)
    }

    // 3. Picos de serra instanciados (múltiplos picos com sombras reais)
    if (mountainPositions.length > 0) {
      const peakGeo = new THREE.ConeGeometry(0.55, 0.74, 6)
      applyVerticalGradientColors(peakGeo, 0.78, 1.0)
      const peakMat = new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0.05, flatShading: true, vertexColors: true })
      this.hillConeMesh = new THREE.InstancedMesh(peakGeo, peakMat, mountainPositions.length)
      this.hillConeMesh.castShadow = true
      this.hillConeMesh.receiveShadow = true
      this.hillConeMesh.raycast = () => {}
      mountainPositions.forEach((mp, idx) => {
        const s = mp.scale / 0.55
        dummy.position.set(mp.x, mp.y + 0.32 * mp.hScale, mp.z)
        dummy.scale.set(s, mp.hScale, s)
        dummy.rotation.set(0, idx * 0.65, 0)
        dummy.updateMatrix()
        this.hillConeMesh!.setMatrixAt(idx, dummy.matrix)
        col.set(mp.color)
        this.hillConeMesh!.setColorAt(idx, col)
      })
      this.hillConeMesh.instanceMatrix.needsUpdate = true
      if (this.hillConeMesh.instanceColor) this.hillConeMesh.instanceColor.needsUpdate = true
      this.group.add(this.hillConeMesh)
    }

    // 4. Plano de oceano tropical com shader especular e ondas animadas
    const wSpan = Math.max(28, maxX - minX + 24)
    const zSpan = Math.max(28, maxZ - minZ + 24)
    const waterGeo = new THREE.PlaneGeometry(wSpan, zSpan, 48, 48)
    const waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
    })
    this.waterPlane = new THREE.Mesh(waterGeo, waterMat)
    this.waterPlane.rotation.x = -Math.PI / 2
    this.waterPlane.position.set((minX + maxX) / 2, 0.13, (minZ + maxZ) / 2)
    this.waterPlane.raycast = () => {}
    this.group.add(this.waterPlane)

    // 5. Espuma costeira instanciada nos hexágonos de água vizinhos de terra
    if (foamPositions.length > 0) {
      const foamGeo = new THREE.RingGeometry(HEX_RADIUS * 0.80, HEX_RADIUS * 0.94, 6)
      foamGeo.rotateZ(Math.PI / 6)
      foamGeo.rotateX(-Math.PI / 2)
      const foamMat = new THREE.MeshBasicMaterial({
        color: '#f4e9d2',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      })
      this.waterFoamMesh = new THREE.InstancedMesh(foamGeo, foamMat, foamPositions.length)
      this.waterFoamMesh.raycast = () => {}
      foamPositions.forEach((fp, idx) => {
        dummy.position.set(fp.x, 0.162, fp.z)
        dummy.scale.set(1, 1, 1)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        this.waterFoamMesh!.setMatrixAt(idx, dummy.matrix)
      })
      this.waterFoamMesh.instanceMatrix.needsUpdate = true
      this.group.add(this.waterFoamMesh)
    }

    // 6. Contorno dourado cartográfico nos hexágonos não explorados (modo pergaminho)
    if (parchmentPositions.length > 0) {
      const outGeo = new THREE.RingGeometry(HEX_RADIUS * 0.94, HEX_RADIUS * 0.985, 6)
      outGeo.rotateZ(Math.PI / 6)
      outGeo.rotateX(-Math.PI / 2)
      const outMat = new THREE.MeshBasicMaterial({
        color: '#c99532',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
      this.parchmentOutlineMesh = new THREE.InstancedMesh(outGeo, outMat, parchmentPositions.length)
      this.parchmentOutlineMesh.raycast = () => {}
      parchmentPositions.forEach((pp, idx) => {
        dummy.position.set(pp.x, pp.y + 0.014, pp.z)
        dummy.scale.set(1, 1, 1)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        this.parchmentOutlineMesh!.setMatrixAt(idx, dummy.matrix)
      })
      this.parchmentOutlineMesh.instanceMatrix.needsUpdate = true
      this.group.add(this.parchmentOutlineMesh)
    }
  }

  updateHighlights(state: GameState, highlights: HighlightSet): void {
    while (this.highlightGroup.children.length > 0) {
      const child = this.highlightGroup.children[0]!
      this.highlightGroup.remove(child)
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose()
        ;(child.material as THREE.Material).dispose()
      }
    }

    const addHexRing = (coord: AxialCoord, color: string, opacity: number, inner = 0.68, outer = 0.94, pulse = false) => {
      const tile = state.tiles[coordKey(coord)]
      if (!tile) return
      const { x, z } = axialToWorld(coord, HEX_RADIUS)
      const h = this.getTileSurfaceY(tile)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(HEX_RADIUS * inner, HEX_RADIUS * outer, 6),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false, toneMapped: false }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.rotation.z = Math.PI / 6
      ring.position.set(x, h + 0.052, z)
      ring.userData.pulse = pulse
      ring.userData.baseOpacity = opacity
      ring.raycast = () => {}
      this.highlightGroup.add(ring)
    }

    if (highlights.selected) {
      addHexRing(highlights.selected, '#ffe97d', 0.96, 0.72, 0.98, true)
    }
    for (const k of highlights.reachable) {
      const tile = state.tiles[k]
      if (tile) addHexRing(tile, '#42e0c8', 0.76, 0.58, 0.82, false)
    }
    for (const k of highlights.attackable) {
      const tile = state.tiles[k]
      if (tile) addHexRing(tile, '#ff4d5a', 0.92, 0.62, 0.93, true)
    }
  }

  /** Desenha arco 3D pontilhado e mira animada ao passar o mouse em hex alcançável/atacável */
  updateHoverPreview(
    state: GameState | null,
    origin: AxialCoord | null,
    target: AxialCoord | null,
    mode: 'move' | 'attack' | null,
  ): void {
    while (this.hoverPathGroup.children.length > 0) {
      const c = this.hoverPathGroup.children[0]!
      this.hoverPathGroup.remove(c)
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose()
        ;(c.material as THREE.Material).dispose()
      }
    }
    if (!state || !origin || !target || !mode) return
    const fromTile = state.tiles[coordKey(origin)]
    const toTile = state.tiles[coordKey(target)]
    if (!fromTile || !toTile) return

    const a = axialToWorld(origin, HEX_RADIUS)
    const b = axialToWorld(target, HEX_RADIUS)
    const fromVec = new THREE.Vector3(a.x, this.getTileSurfaceY(fromTile) + 0.22, a.z)
    const toVec = new THREE.Vector3(b.x, this.getTileSurfaceY(toTile) + 0.22, b.z)

    const color = mode === 'attack' ? '#ff4d5a' : '#4df5d0'
    const dist = fromVec.distanceTo(toVec)
    const dots = Math.max(4, Math.min(12, Math.round(dist * 3.5)))

    for (let i = 1; i < dots; i += 1) {
      const t = i / dots
      const pos = new THREE.Vector3().lerpVectors(fromVec, toVec, t)
      pos.y += Math.sin(t * Math.PI) * Math.min(1.1, Math.max(0.32, dist * 0.24))
      const dot = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.075, 0),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, toneMapped: false }),
      )
      dot.position.copy(pos)
      dot.raycast = () => {}
      this.hoverPathGroup.add(dot)
    }

    // Target reticle ring + floating chevron cone
    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(HEX_RADIUS * 0.42, HEX_RADIUS * 0.62, 18),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false }),
    )
    reticle.rotation.x = -Math.PI / 2
    reticle.position.set(b.x, this.getTileSurfaceY(toTile) + 0.08, b.z)
    reticle.userData.pulse = true
    reticle.raycast = () => {}
    this.hoverPathGroup.add(reticle)

    const pointer = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.34, 4),
      new THREE.MeshBasicMaterial({ color, toneMapped: false }),
    )
    pointer.rotation.x = Math.PI
    pointer.position.set(b.x, this.getTileSurfaceY(toTile) + 0.82, b.z)
    pointer.userData.hoverChevron = true
    pointer.userData.baseY = this.getTileSurfaceY(toTile) + 0.82
    pointer.raycast = () => {}
    this.hoverPathGroup.add(pointer)
  }

  getCoordFromInstanceId(instanceId: number): AxialCoord | null {
    const key = this.tileKeys[instanceId]
    if (!key) return null
    const [q, r] = key.split(',').map(Number)
    return { q: q!, r: r! }
  }

  getRaycastTarget(): THREE.InstancedMesh | null {
    return this.tileMesh
  }

  getRaycastTargets(): THREE.Object3D[] {
    return this.raycastTargets
  }

  getCoordFromRaycastHit(hit: THREE.Intersection): AxialCoord | null {
    if (hit.instanceId === undefined) return null
    const keys = this.raycastKeysMap.get(hit.object)
    const key = keys?.[hit.instanceId]
    if (!key) return null
    const [q, r] = key.split(',').map(Number)
    return { q: q!, r: r! }
  }

  updateAnimation(dt: number): void {
    if (!this.reducedMotion) {
      this.waterUniforms.uTime.value += dt
    }
    this.animTime += dt

    // Subtle floating spin on resource crystals
    for (const item of this.animatedResources) {
      item.mesh.rotation.y += dt * 1.15
      item.mesh.position.y = item.baseY + Math.sin(this.animTime * 2.2 + item.phase) * 0.045
    }

    // Pulse selected/attackable rings
    for (const child of this.highlightGroup.children) {
      if (child instanceof THREE.Mesh && child.userData.pulse) {
        const s = 1 + Math.sin(this.animTime * 4.5) * 0.035
        child.scale.set(s, s, 1)
      }
    }

    // Bounce hover target chevron
    for (const child of this.hoverPathGroup.children) {
      if (child instanceof THREE.Mesh && child.userData.hoverChevron) {
        child.position.y = (child.userData.baseY as number) + Math.sin(this.animTime * 5.2) * 0.1
        child.rotation.y += dt * 2.4
      }
    }
  }

  private computeTileColor(
    tile: HexTile,
    fog: number,
    data: GameData,
    target: THREE.Color,
    coastDist = 0,
  ): void {
    if (fog === 0) {
      // Cartografia em pergaminho para hexágonos ainda não explorados
      target.set('#e6d4b1')
      return
    }

    const hsl = { h: 0, s: 0, l: 0 }
    if (tile.biome === 'agua') {
      const depthT = Math.max(0, Math.min(3, coastDist)) / 3
      target.copy(SHALLOW_WATER_COLOR).lerp(DEEP_WATER_COLOR, depthT)
    } else {
      const biome = data.biomes[tile.biome]
      const organic = BIOME_ORGANIC_COLORS[tile.biome]
      let hexCol = organic?.base ?? biome?.palette.primary ?? '#7ea04d'
      if (tile.seasonalState === 'chuva' && (organic?.seasonalAlt ?? biome?.palette.seasonalAlt)) {
        hexCol = organic?.seasonalAlt ?? biome!.palette.seasonalAlt!
      } else if (tile.seasonalState === 'alagado' && (organic?.seasonalAlt ?? biome?.palette.seasonalAlt)) {
        hexCol = organic?.seasonalAlt ?? biome!.palette.seasonalAlt!
      } else if (tile.seasonalState === 'geada') {
        hexCol = '#c8dde4'
      } else if (tile.deforested) {
        hexCol = '#9b844e'
      }

      target.set(hexCol)

      // Variação orgânica procedural por hexágono: matiz ±0.018, saturação ±0.045, luminosidade ±0.055
      const hJitter = (this.hashTile(tile.q, tile.r, 2) * 2 - 1) * 0.018
      const lJitter = (this.hashTile(tile.q, tile.r, 3) * 2 - 1) * 0.055
      const sJitter = (this.hashTile(tile.q, tile.r, 7) * 2 - 1) * 0.045
      target.getHSL(hsl)
      hsl.h = (hsl.h + hJitter + 1) % 1
      hsl.s = Math.max(0.08, Math.min(0.72, hsl.s + sJitter))
      hsl.l = Math.max(0.08, Math.min(0.92, hsl.l + lJitter))
      target.setHSL(hsl.h, hsl.s, hsl.l)

      if (tile.relief === 'colina') target.multiplyScalar(0.96)
      if (tile.relief === 'serra') target.multiplyScalar(0.90)
    }

    if (fog === 1) {
      // Névoa quente de território já explorado (sépia em vez de cinza frio)
      target.lerp(EXPLORED_FOG_TINT, 0.35)
    }
    if (this.colorblindMode !== 'nenhum') {
      target.getHSL(hsl)
      if (this.colorblindMode === 'deuteranopia') hsl.h = (hsl.h + 0.08) % 1
      if (this.colorblindMode === 'protanopia') hsl.s = Math.min(1, hsl.s * 1.15)
      if (this.colorblindMode === 'tritanopia') hsl.h = (hsl.h + 0.14) % 1
      target.setHSL(hsl.h, hsl.s, hsl.l)
    }
  }

  private clearMeshes(): void {
    const disposeMesh = (m: THREE.Mesh | THREE.InstancedMesh | null) => {
      if (!m) return
      this.group.remove(m)
      m.geometry.dispose()
      if (Array.isArray(m.material)) m.material.forEach(mat => mat.dispose())
      else m.material.dispose()
    }
    disposeMesh(this.tileMesh)
    disposeMesh(this.tileSkirtMesh)
    if (this.landTileMesh) {
      this.group.remove(this.landTileMesh)
      // beveledHexGeo é reutilizada entre rebuilds; descartar só o material
      if (Array.isArray(this.landTileMesh.material)) this.landTileMesh.material.forEach(mat => mat.dispose())
      else this.landTileMesh.material.dispose()
      this.landTileMesh = null
    }
    disposeMesh(this.treeCanopyMesh)
    disposeMesh(this.treeUpperCanopyMesh)
    disposeMesh(this.treeTrunkMesh)
    disposeMesh(this.hillConeMesh)
    disposeMesh(this.waterPlane)
    disposeMesh(this.waterFoamMesh)
    disposeMesh(this.parchmentOutlineMesh)
    for (const inst of this.gltfInstancedMeshes) {
      this.group.remove(inst)
      // Geometrias e texturas pertencem ao cache de GltfLibrary e não são descartadas aqui
    }
    this.gltfInstancedMeshes = []
    for (const mat of this.gltfOwnedMaterials) {
      mat.dispose()
    }
    this.gltfOwnedMaterials = []
    this.raycastTargets = []
    this.raycastKeysMap.clear()
    this.tileMesh = null
    this.tileSkirtMesh = null
    this.treeCanopyMesh = null
    this.treeUpperCanopyMesh = null
    this.treeTrunkMesh = null
    this.hillConeMesh = null
    this.waterPlane = null
    this.waterFoamMesh = null
    this.parchmentOutlineMesh = null
    this.animatedResources = []

    for (const grp of [this.borderGroup, this.riverGroup, this.resourceGroup, this.highlightGroup, this.hoverPathGroup]) {
      while (grp.children.length > 0) {
        const c = grp.children[0]!
        grp.remove(c)
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose()
          ;(c.material as THREE.Material).dispose()
        }
      }
    }
  }
}
