import * as THREE from 'three'
import { axialToWorld, coordKey, hexKey, hexNeighbors } from '../core/hex'
import type { AxialCoord, HexKey } from '../core/hex'
import type { DistrictType, GameData, GameState, HexTile, ImprovementType } from '../core/types'
import { SUN_DIR } from './lighting'
import { getPaintMaterial, ModelCache } from './kit/ModelBuilder'
import { buildDistrict, buildEraFor, buildImprovement } from './kit/TileModels'
import { GltfLibrary, KAYKIT_HEX_SCALE } from './assets/GltfLibrary'
import type { GltfPreloadSpec } from './assets/GltfLibrary'
import {
  BIOME_ORGANIC_COLORS,
  createBeveledHexTileGeometry,
  createMapPaperTileMaterial,
  createMountainRockMaterial,
  createTerrainTileMaterial,
} from './TileGeometry'
import {
  buildVegetationMeshes,
  collectTileVegetation,
  writeVegetationInstance,
  type VegetationInstanceRef,
  type VegetationPlacement,
} from './VegetationBuilder'
import { frameUniforms } from './pbr/environment'
import { detailAmount } from './pbr/surfaceDetail'
import { markAsOverlay } from './PostProcessingPipeline'
import { createHexFrame, createOverlayMaterial, displayColor, OverlayBuilder } from './HexOverlay'
import {
  buildCoastDistanceTexture,
  WATER_FRAGMENT_SHADER,
  WATER_VERTEX_SHADER,
} from './WaterShader'

export const HEX_RADIUS = 1.0
export const TILE_HEIGHT_BASE = 0.40

export type MapMeshQuality = 'baixa' | 'media' | 'alta'

const SHALLOW_WATER_COLOR = new THREE.Color('#46b8c4')
const DEEP_WATER_COLOR = new THREE.Color('#135869')
/** Névoa "já visto": escurecer 25% (multiplicador para malhas texturizadas, que não passam pelo HSL) */
const EXPLORED_ATLAS_TINT = new THREE.Color().setHSL(0, 0, 0.75)
/** Névoa "nunca visto": papel de mapa antigo escuro */
const UNSEEN_PAPER_A = new THREE.Color('#7d6b4e')
const UNSEEN_PAPER_B = new THREE.Color('#6f5e44')
/** Nível da lâmina d'água: sobreposições em hexágonos de água ficam acima dela */
const WATER_SURFACE_Y = 0.165

const REACH_COLOR = displayColor('#e9b949')
// Sem compensar o ACES: compensado passaria de 1 e o bloom lavaria a cor dos discos vizinhos
const REACH_RIM_COLOR = new THREE.Color('#fff3c4')
/** Sombra fina fora do contorno creme: separa a linha do capim seco e da areia */
const REACH_SHADE_COLOR = displayColor('#3a2412')
const ATTACK_COLOR = displayColor('#c93b2b')
const SELECT_COLOR = displayColor('#f4a261')
/** Voltas por segundo do aro de seleção */
const SELECT_SPIN = 0.09
/** Quanto o hexágono sob o cursor sobe (em raios) e a rapidez da subida */
const HOVER_LIFT = 0.045
const HOVER_RATE = 14
// Cores compensadas para o tone mapping: na tela saem exatamente estes valores (ver `displayColor`)
const PIP_BACKING = displayColor('#140C07')
const YIELD_COLORS = {
  food: displayColor('#5BC486'),
  production: displayColor('#C98A4B'),
  gold: displayColor('#ECC468'),
  science: displayColor('#5BA4DA'),
} as const
/** Pips da lente de rendimentos: pequeno vale 1, grande vale 5 */
const PIP_RADIUS_SMALL = 0.092
const PIP_RADIUS_BIG = 0.147
const PIP_OUTLINE = 0.03
const PIP_GAP = 0.05
const PIP_ROW_GAP = 0.27
/**
 * Véu do alcance de movimento: quem marca a região é o contorno do perímetro. A mistura acontece em luz linear
 * ANTES do tone mapping, onde o terreno vale pouco: 5% de verde-água aqui equivale na tela a um véu de ~16%
 * (com 16% de alfa o terreno ficava leitoso).
 */
const REACH_FILL_ALPHA = 0.13
const HEX_FRAME = createHexFrame(1.0)

/** Altura máxima do topo de uma serra acima do chão do hexágono (a capital com castelo tem 1,5 R) */
const MOUNTAIN_MAX_HEIGHT = 1.0
/** Morro com ocupante: quanto sobra da altura (vira um calombo sob o disco) */
const HILL_OCCUPIED_HEIGHT = 0.12
/** Serra com ocupante ou recurso: escala e recuo para o fundo do hexágono */
const MOUNTAIN_OCCUPIED_SCALE = 0.42
const MOUNTAIN_OCCUPIED_PUSH = 0.5

interface ReliefInstanceRef {
  readonly mesh: THREE.InstancedMesh
  readonly index: number
  readonly kind: 'hill' | 'mountain'
  readonly x: number
  readonly y: number
  readonly z: number
  readonly rotY: number
  readonly scaleXZ: number
  readonly scaleY: number
  /** Fator mínimo fixo (hexágono com recurso à vista: o relevo já nasce recuado) */
  readonly baseFactor: number
}

const reliefDummy = new THREE.Object3D()

/** Regrava a matriz do morro/serra com fator de ocupação `f` (0 = inteiro, 1 = abaixado ou recuado). */
function writeReliefInstance(ref: ReliefInstanceRef, factor: number): void {
  const f = Math.max(ref.baseFactor, factor)
  if (ref.kind === 'hill') {
    reliefDummy.position.set(ref.x, ref.y, ref.z)
    reliefDummy.scale.set(ref.scaleXZ, ref.scaleY * (1 + (HILL_OCCUPIED_HEIGHT - 1) * f), ref.scaleXZ)
  } else {
    const k = 1 + (MOUNTAIN_OCCUPIED_SCALE - 1) * f
    reliefDummy.position.set(ref.x, ref.y, ref.z - MOUNTAIN_OCCUPIED_PUSH * f)
    reliefDummy.scale.set(ref.scaleXZ * k, ref.scaleY * k, ref.scaleXZ * k)
  }
  reliefDummy.rotation.set(0, ref.rotY, 0)
  reliefDummy.updateMatrix()
  ref.mesh.setMatrixAt(ref.index, reliefDummy.matrix)
  ref.mesh.instanceMatrix.needsUpdate = true
}

export type LensMode = 'none' | 'yields' | 'resources' | 'political'

export interface LensYieldEntry {
  readonly q: number
  readonly r: number
  readonly food: number
  readonly production: number
  readonly gold: number
  readonly science: number
}

/** Dessatura 60% e escurece 25% (tratamento do terreno já visto, fora da visão atual). */
function applyExploredTreatment(c: THREE.Color): void {
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  c.setHSL(hsl.h, hsl.s * 0.4, hsl.l * 0.75)
}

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

export interface HighlightSet {
  selected?: AxialCoord | null
  reachable: Set<HexKey>
  attackable: Set<HexKey>
}

/** Instância do chão que sobe com o cursor, e a altura de onde saiu */
interface LiftedPart {
  readonly mesh: THREE.InstancedMesh
  readonly index: number
  readonly baseY: number
}

export class MapMesh {
  readonly group = new THREE.Group()
  private tileKeys: HexKey[] = []
  private tileMesh: THREE.InstancedMesh | null = null
  private tileSkirtMesh: THREE.InstancedMesh | null = null
  private landTileMesh: THREE.InstancedMesh | null = null
  private fogStoneTileMesh: THREE.InstancedMesh | null = null
  private rimStoneDecoMesh: THREE.InstancedMesh | null = null
  private fogUnderlayMesh: THREE.InstancedMesh | null = null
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
  private vegetationMeshes: THREE.InstancedMesh[] = []
  private vegetationMaterials: THREE.Material[] = []
  /** Plantas de cada hexágono (para abrir clareira sem refazer a vegetação) */
  private vegetationByTile = new Map<HexKey, VegetationInstanceRef[]>()
  private frontKeysTmp = new Set<HexKey>()
  /** Morro ou serra instanciado de cada hexágono (abaixa ou recua enquanto houver ocupante) */
  private reliefByTile = new Map<HexKey, ReliefInstanceRef>()
  /**
   * Clareiras em vigor: fator atual e alvo do hexágono ocupado (`cur`/`target`, 1 = aberta) e do hexágono que
   * fica entre a câmera e um ocupante (`front`/`frontTarget`). Sobrevive ao `rebuild`.
   */
  private vegetationClearings = new Map<HexKey, { cur: number; target: number; front: number; frontTarget: number }>()
  private hillConeMesh: THREE.InstancedMesh | null = null
  private coastDistTex: THREE.DataTexture | null = null
  private borderGroup = new THREE.Group()
  private riverGroup = new THREE.Group()
  private resourceGroup = new THREE.Group()
  private highlightGroup = new THREE.Group()
  private selectionRing: THREE.Mesh | null = null
  private hoverKey: HexKey | null = null
  private hoverOutline: THREE.Mesh | null = null
  private lifted = new Map<HexKey, { parts: LiftedPart[]; k: number }>()
  /** Distritos e melhorias (geometria da memória compartilhada: só as instâncias são descartadas) */
  private structureGroup = new THREE.Group()
  private structureCache = new ModelCache()
  private hoverPathGroup = new THREE.Group()
  private lensGroup = new THREE.Group()
  private pathPreviewGroup = new THREE.Group()
  private attackPulseMaterial: THREE.MeshBasicMaterial | null = null
  private lensMode: LensMode = 'none'
  private lensYields: readonly LensYieldEntry[] = []
  private ctx: { state: GameState; viewerPlayerId: string; data: GameData } | null = null
  private pipGeo: THREE.BufferGeometry | null = null
  private animatedResources: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }> = []
  private waterPlane: THREE.Mesh | null = null
  private waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    uCoastMap: { value: null as THREE.DataTexture | null },
    uWaterBounds: { value: new THREE.Vector4(-20, -20, 1 / 40, 1 / 40) },
    uHexRadius: { value: HEX_RADIUS },
    // Preenchidos pelo three a partir da névoa da cena
    fogColor: { value: new THREE.Color() },
    fogNear: { value: 1 },
    fogFar: { value: 1000 },
    ...frameUniforms,
    tbDetailAmount: detailAmount,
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
      this.structureGroup,
      this.highlightGroup,
      this.hoverPathGroup,
      this.lensGroup,
      this.pathPreviewGroup,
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

  /** Onde a base de uma unidade se apoia: no chão ou, em hexágono de água, boiando na linha d'água. */
  getActorSurfaceY(tile: HexTile): number {
    return Math.max(this.getTileSurfaceY(tile), WATER_SURFACE_Y - 0.015)
  }

  /** Altura em que uma sobreposição plana deve ficar sobre o hexágono (acima da água nos hexágonos de mar). */
  private overlayY(tile: HexTile, lift: number): number {
    return Math.max(this.getTileSurfaceY(tile), WATER_SURFACE_Y) + lift
  }

  rebuild(state: GameState, viewerPlayerId: string, data: GameData): void {
    this.clearMeshes()
    this.ctx = { state, viewerPlayerId, data }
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
    const fogStoneEntries: Array<{
      key: HexKey
      x: number
      y: number
      z: number
      scaleY: number
      col: THREE.Color
    }> = []
    const rimDecoStones: Array<{
      x: number
      y: number
      z: number
      scaleXZ: number
      scaleY: number
      col: THREE.Color
    }> = []
    const rimVisited = new Set<string>()
    const waterSeabedEntries: Array<{ key: HexKey; x: number; z: number; col: THREE.Color }> = []
    const gltfHillBuckets = new Map<
      string,
      Array<{ key: HexKey; x: number; y: number; z: number; rotY: number; scaleXZ: number; scaleY: number; tint: THREE.Color }>
    >()
    const gltfMountainBuckets = new Map<
      string,
      Array<{ key: HexKey; x: number; y: number; z: number; rotY: number; scale: number; maxHeight: number; baseFactor: number; tint: THREE.Color }>
    >()
    const parchmentRockBuckets = new Map<
      string,
      Array<{ x: number; y: number; z: number; rotY: number; scale: number }>
    >()

    const vegetationPlacements: VegetationPlacement[] = []
    const mountainPositions: Array<{ x: number; y: number; z: number; scale: number; hScale: number; color: string }> = []

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity

    const structureBuckets = new Map<string, { geometry: THREE.BufferGeometry; explored: boolean; spots: Array<[number, number, number]> }>()
    tiles.forEach((tile, index) => {
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z

      const fog = viewer ? (viewer.fog[hexKey(tile.q, tile.r)] ?? 0) : 2
      const tileKey = hexKey(tile.q, tile.r)
      const h = fog === 0 ? 0.2 : this.getTileHeight(tile)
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
          skirtCol.copy(UNSEEN_PAPER_B).multiplyScalar(0.7)
        } else if (tile.relief === 'serra') {
          skirtCol.set('#635445')
        } else if (tile.relief === 'colina') {
          skirtCol.set('#73593e')
        } else if (tile.biome === 'agua') {
          skirtCol.set('#135869')
        } else {
          skirtCol.copy(col).multiplyScalar(0.68)
        }
        if (fog === 1) applyExploredTreatment(skirtCol)
        this.tileSkirtMesh!.setColorAt(index, skirtCol)
      } else if (fog === 0) {
        // Fase 6: Tile de pedra clara chanfrada com variação de altura nas margens (substitui hexágonos lisos)
        const neighbors = hexNeighbors(tile)
        const isMapEdge = neighbors.some(nb => !state.tiles[hexKey(nb.q, nb.r)])
        const isNearWater = neighbors.some(nb => {
          const nt = state.tiles[hexKey(nb.q, nb.r)]
          return nt && nt.biome === 'agua' && (viewer ? (viewer.fog[hexKey(nb.q, nb.r)] ?? 0) : 2) > 0
        })
        const isFrontier = neighbors.some(nb => {
          const nk = hexKey(nb.q, nb.r)
          return Boolean(state.tiles[nk]) && (viewer ? (viewer.fog[nk] ?? 0) : 2) > 0
        })

        const hSeed = this.hashTile(tile.q, tile.r, 5)
        const hSeed2 = this.hashTile(tile.q, tile.r, 17)
        // Papel de mapa antigo: folha plana e escura; só a margem externa sobe um pouco, como borda enrolada
        void isNearWater
        void isFrontier
        const stoneTopY = isMapEdge ? 0.235 + hSeed * 0.05 : 0.2 + hSeed * 0.012

        const stoneCol = UNSEEN_PAPER_A.clone().lerp(UNSEEN_PAPER_B, hSeed2)
        if (isMapEdge) stoneCol.multiplyScalar(0.92)

        fogStoneEntries.push({
          key: tileKey,
          x,
          y: stoneTopY,
          z,
          scaleY: Math.max(0.55, stoneTopY + 0.44),
          col: stoneCol,
        })

        // Blocos de pedra clara extras na moldura externa do mapa (fora da grade lógica -> moldura rochosa na água)
        if (isMapEdge && this.quality !== 'baixa') {
          for (const nb of neighbors) {
            const nk = hexKey(nb.q, nb.r)
            if (state.tiles[nk] || rimVisited.has(nk)) continue
            rimVisited.add(nk)
            const rHash = this.hashTile(nb.q, nb.r, 29)
            // Cria agrupamentos orgânicos de rochedos claros na margem (56% dos slots externos)
            if (rHash > 0.44) {
              const pos = axialToWorld(nb, HEX_RADIUS)
              const rimY = 0.2 + this.hashTile(nb.q, nb.r, 31) * 0.1
              const rimCol = UNSEEN_PAPER_B.clone().multiplyScalar(0.8 + rHash * 0.12)
              rimDecoStones.push({
                x: pos.x,
                y: rimY,
                z: pos.z,
                scaleXZ: 0.94 + (rHash - 0.44) * 0.16,
                scaleY: Math.max(0.55, rimY + 0.45),
                col: rimCol,
              })
            }
          }
        }
      } else if (tile.biome === 'agua') {
        // Água mantém leito marinho raso->fundo (picking + transparência rasa) sob o shader de oceano
        const waterCol = new THREE.Color()
        this.computeTileColor(tile, fog, data, waterCol, coastDist)
        waterSeabedEntries.push({ key: tileKey, x, z, col: waterCol })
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
            key: tileKey,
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

        if (tile.relief === 'serra' && hasGltfMountains && !tile.cityId) {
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
            key: tileKey,
            x,
            y: tileTopY - 0.015,
            z,
            rotY: rotStep,
            scale: 0.84 + (mv - 0.5) * 0.14,
            // Serra é o relevo mais alto, mas fica abaixo do castelo da capital (hierarquia: cidade > relevo)
            maxHeight: MOUNTAIN_MAX_HEIGHT - 0.16 + mv * 0.16,
            // Recurso à vista numa serra: ela nasce menor e recuada, o marcador fica na frente
            baseFactor: tile.resource && fog > 0 ? 0.4 : 0,
            tint: mtnTint,
          })
          gltfMountainBuckets.set(bKey, mb)
        }
      }

      if (fog === 0) return

      // Vegetação multi-espécie (palmeira, árvore grande, arbusto, mata densa + variantes regionais)
      const firstPlant = vegetationPlacements.length
      collectTileVegetation(tile, x, treeBaseY, z, fog, this.quality, vegetationPlacements)
      for (let vi = firstPlant; vi < vegetationPlacements.length; vi += 1) {
        const plant = vegetationPlacements[vi]!
        plant.tileKey = tileKey
        plant.cx = x
        plant.cz = z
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
        const onMountain = tile.relief === 'serra'
        const baseY = h + (onMountain ? 0.36 : 0.22)
        marker.position.set(x + (onMountain ? 0.3 : 0.36), baseY, z + (onMountain ? 0.5 : -0.28))
        marker.castShadow = true
        marker.raycast = () => {}
        this.resourceGroup.add(marker)
        this.animatedResources.push({ mesh: marker, baseY, phase: tile.q * 0.9 + tile.r * 1.3 })
      }

      // Melhorias e distritos: maquetes próprias, instanciadas no fim do laço
      const structure = tile.district && tile.district !== 'centro' ? tile.district : tile.improvement
      if (structure && fog > 0) {
        const isDistrict = Boolean(tile.district && tile.district !== 'centro')
        const owner = state.players.find(p => p.id === tile.ownerId)
        const tribe = owner ? data.tribes[owner.tribeId] : undefined
        const era = buildEraFor(owner?.era ?? 1)
        const primary = tribe?.primaryColor ?? '#b59a6a'
        const secondary = tribe?.secondaryColor ?? '#e3b341'
        const key = isDistrict ? `d|${structure}|${era}|${primary}|${secondary}` : `m|${structure}|${era}`
        const bucketKey = `${key}|${fog === 1 ? 'explored' : 'normal'}`
        let bucket = structureBuckets.get(bucketKey)
        if (!bucket) {
          bucket = {
            geometry: this.structureCache.get(key, b =>
              isDistrict
                ? buildDistrict(b, structure as DistrictType, era, primary, secondary)
                : buildImprovement(b, structure as ImprovementType, era),
            ),
            explored: fog === 1,
            spots: [],
          }
          structureBuckets.set(bucketKey, bucket)
        }
        bucket.spots.push([x, Math.max(h, WATER_SURFACE_Y) + 0.004, z])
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

    })

    for (const bucket of structureBuckets.values()) {
      const inst = new THREE.InstancedMesh(bucket.geometry, getPaintMaterial(bucket.explored ? 'explored' : 'normal'), bucket.spots.length)
      const m = new THREE.Matrix4()
      bucket.spots.forEach(([sx, sy, sz], i) => inst.setMatrixAt(i, m.makeTranslation(sx, sy, sz)))
      inst.instanceMatrix.needsUpdate = true
      inst.castShadow = this.quality !== 'baixa'
      inst.receiveShadow = this.quality !== 'baixa'
      inst.raycast = () => {}
      this.structureGroup.add(inst)
    }

    this.rebuildBorders(state, viewer, data)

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

      // 1a-pedra-clara. Tiles de pedra calcária clara chanfrados para fim do mapa / áreas inexploradas
      if (fogStoneEntries.length > 0) {
        const limestoneMat = createMapPaperTileMaterial(this.quality)
        this.fogStoneTileMesh = new THREE.InstancedMesh(this.beveledHexGeo, limestoneMat, fogStoneEntries.length)
        this.fogStoneTileMesh.receiveShadow = this.quality !== 'baixa'
        this.fogStoneTileMesh.castShadow = this.quality !== 'baixa'
        this.fogStoneTileMesh.userData.isHexGrid = true
        const fKeys: HexKey[] = []
        fogStoneEntries.forEach((e, idx) => {
          dummy.position.set(e.x, e.y, e.z)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(1.0, e.scaleY, 1.0)
          dummy.updateMatrix()
          this.fogStoneTileMesh!.setMatrixAt(idx, dummy.matrix)
          this.fogStoneTileMesh!.setColorAt(idx, e.col)
          fKeys.push(e.key)
        })
        this.fogStoneTileMesh.instanceMatrix.needsUpdate = true
        if (this.fogStoneTileMesh.instanceColor) this.fogStoneTileMesh.instanceColor.needsUpdate = true
        this.group.add(this.fogStoneTileMesh)
        this.raycastTargets.push(this.fogStoneTileMesh)
        this.raycastKeysMap.set(this.fogStoneTileMesh, fKeys)

        // Forro escuro sob a folha: fecha as frestas entre hexágonos (por onde vazava a espuma clara do mar)
        // e faz as juntas lerem como linhas de grade discretas
        const underGeo = new THREE.CircleGeometry(HEX_RADIUS * 1.03, 6)
        underGeo.rotateX(-Math.PI / 2)
        underGeo.rotateY(Math.PI / 6)
        const underMat = new THREE.MeshBasicMaterial({ color: '#4f4230' })
        this.fogUnderlayMesh = new THREE.InstancedMesh(underGeo, underMat, fogStoneEntries.length)
        this.fogUnderlayMesh.raycast = () => {}
        fogStoneEntries.forEach((e, idx) => {
          dummy.position.set(e.x, 0.178, e.z)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          this.fogUnderlayMesh!.setMatrixAt(idx, dummy.matrix)
        })
        this.fogUnderlayMesh.instanceMatrix.needsUpdate = true
        this.group.add(this.fogUnderlayMesh)

        if (rimDecoStones.length > 0) {
          this.rimStoneDecoMesh = new THREE.InstancedMesh(this.beveledHexGeo, limestoneMat, rimDecoStones.length)
          this.rimStoneDecoMesh.receiveShadow = this.quality !== 'baixa'
          this.rimStoneDecoMesh.castShadow = this.quality !== 'baixa'
          this.rimStoneDecoMesh.raycast = () => {}
          rimDecoStones.forEach((e, idx) => {
            dummy.position.set(e.x, e.y, e.z)
            dummy.rotation.set(0, 0, 0)
            dummy.scale.set(e.scaleXZ, e.scaleY, e.scaleXZ)
            dummy.updateMatrix()
            this.rimStoneDecoMesh!.setMatrixAt(idx, dummy.matrix)
            this.rimStoneDecoMesh!.setColorAt(idx, e.col)
          })
          this.rimStoneDecoMesh.instanceMatrix.needsUpdate = true
          if (this.rimStoneDecoMesh.instanceColor) this.rimStoneDecoMesh.instanceColor.needsUpdate = true
          this.group.add(this.rimStoneDecoMesh)
        }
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
          const ref: ReliefInstanceRef = { mesh: inst, index: idx, kind: 'hill', x: e.x, y: e.y, z: e.z, rotY: e.rotY, scaleXZ: e.scaleXZ, scaleY: e.scaleY, baseFactor: 0 }
          this.reliefByTile.set(e.key, ref)
          writeReliefInstance(ref, this.vegetationClearings.get(e.key)?.cur ?? 0)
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
        if (!tpl.geometry.boundingBox) tpl.geometry.computeBoundingBox()
        const rawHeight = Math.max(0.01, tpl.geometry.boundingBox?.max.y ?? 1)
        entries.forEach((e, idx) => {
          // Só a altura é limitada: a base continua enchendo o hexágono
          const scaleY = Math.min(e.scale, e.maxHeight / rawHeight)
          const ref: ReliefInstanceRef = { mesh: inst, index: idx, kind: 'mountain', x: e.x, y: e.y, z: e.z, rotY: e.rotY, scaleXZ: e.scale, scaleY, baseFactor: e.baseFactor }
          this.reliefByTile.set(e.key, ref)
          writeReliefInstance(ref, this.vegetationClearings.get(e.key)?.cur ?? 0)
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

    // 2. Vegetação instanciada (4 espécies: palmeiras, árvores grandes, arbustos e mata densa)
    if (vegetationPlacements.length > 0) {
      const built = buildVegetationMeshes(vegetationPlacements, this.quality)
      this.vegetationMeshes = built.meshes
      this.vegetationMaterials = built.materials
      for (const m of built.meshes) {
        this.group.add(m)
      }
      for (const ref of built.instances) {
        const key = ref.placement.tileKey
        if (!key) continue
        const list = this.vegetationByTile.get(key)
        if (list) list.push(ref)
        else this.vegetationByTile.set(key, [ref])
      }
      // A vegetação acabou de ser refeita inteira: as clareiras já abertas voltam no mesmo quadro
      for (const [key, clearing] of this.vegetationClearings) {
        if (clearing.cur > 0 || clearing.front > 0) this.writeTileVegetation(key, clearing.cur, clearing.front)
      }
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

    // 4. Plano de oceano tropical com distance-field à costa (gradiente raso->fundo, espuma costeira e brilho solar)
    const coastField = buildCoastDistanceTexture(
      tiles,
      viewer?.fog,
      HEX_RADIUS,
      minX,
      maxX,
      minZ,
      maxZ,
      this.quality === 'baixa' ? 96 : 160,
      rimDecoStones,
    )
    this.coastDistTex = coastField.texture
    this.waterUniforms.uCoastMap.value = coastField.texture
    this.waterUniforms.uWaterBounds.value.copy(coastField.bounds)
    this.waterUniforms.uHexRadius.value = HEX_RADIUS

    const wSpan = Math.max(36, maxX - minX + 36)
    const zSpan = Math.max(36, maxZ - minZ + 36)
    const waterSegs = this.quality === 'baixa' ? 32 : 64
    const waterGeo = new THREE.PlaneGeometry(wSpan, zSpan, waterSegs, waterSegs)
    const waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      uniforms: this.waterUniforms,
      fog: true,
      transparent: true,
      depthWrite: false,
    })
    this.waterPlane = new THREE.Mesh(waterGeo, waterMat)
    this.waterPlane.rotation.x = -Math.PI / 2
    this.waterPlane.position.set((minX + maxX) / 2, 0.165, (minZ + maxZ) / 2)
    this.waterPlane.raycast = () => {}
    this.group.add(this.waterPlane)

    this.rebuildLens()
  }

  /**
   * Fronteira como contorno do território: só nas arestas cujo vizinho tem outro dono (ou nenhum), com
   * 0,07 R na cor do estado e uma faixa interna a 22%. Uma única malha para todos os jogadores.
   */
  private rebuildBorders(
    state: GameState,
    viewer: GameState['players'][number] | undefined,
    data: GameData,
  ): void {
    const builder = new OverlayBuilder(HEX_FRAME)
    const colorByOwner = new Map<string, THREE.Color | null>()
    const ownerColor = (ownerId: string): THREE.Color | null => {
      const cached = colorByOwner.get(ownerId)
      if (cached !== undefined) return cached
      const owner = state.players.find(p => p.id === ownerId)
      const tribe = owner ? data.tribes[owner.tribeId] : undefined
      const c = tribe ? new THREE.Color(tribe.primaryColor) : null
      colorByOwner.set(ownerId, c)
      return c
    }
    for (const tile of Object.values(state.tiles)) {
      if (!tile.ownerId) continue
      const fog = viewer ? (viewer.fog[hexKey(tile.q, tile.r)] ?? 0) : 2
      if (fog === 0) continue
      const color = ownerColor(tile.ownerId)
      if (!color) continue
      const neighbors = hexNeighbors(tile)
      const isBorder = neighbors.map(nb => state.tiles[hexKey(nb.q, nb.r)]?.ownerId !== tile.ownerId)
      if (!isBorder.some(Boolean)) continue
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      const y = this.overlayY(tile, 0.028)
      const dim = fog === 2 ? 1 : 0.5
      const active = (j: number): boolean => isBorder[j] === true
      for (let i = 0; i < 6; i += 1) {
        if (!isBorder[i]) continue
        builder.addEdgeStrip(x, y, z, i, 0.01, 0.08, active, color, 0.95 * dim)
        builder.addEdgeStrip(x, y, z, i, 0.08, 0.3, active, color, 0.22 * dim)
      }
    }
    if (builder.isEmpty) return
    const mesh = new THREE.Mesh(builder.build(), createOverlayMaterial({ offset: -1 }))
    mesh.raycast = () => {}
    mesh.renderOrder = 2
    this.borderGroup.add(mesh)
  }

  /** Ativa uma lente de mapa; em 'yields' recebe os rendimentos por hexágono. */
  /**
   * Hexágonos onde há unidade ou ator em cena: a vegetação deles encolhe e vai para a borda (e volta quando
   * o hexágono esvazia). Só as instâncias desses hexágonos são regravadas, com transição curta.
   */
  setVegetationClearings(keys: ReadonlySet<HexKey>): void {
    // Os 2 vizinhos do lado da câmera padrão (+Z): as copas deles tapariam a base do ocupante
    const frontKeys = this.frontKeysTmp
    frontKeys.clear()
    for (const key of keys) {
      const sep = key.indexOf(',')
      const q = Number(key.slice(0, sep))
      const r = Number(key.slice(sep + 1))
      const a = hexKey(q, r + 1)
      const b = hexKey(q - 1, r + 1)
      if (!keys.has(a)) frontKeys.add(a)
      if (!keys.has(b)) frontKeys.add(b)
    }
    const track = (key: HexKey): { cur: number; target: number; front: number; frontTarget: number } | null => {
      let clearing = this.vegetationClearings.get(key)
      if (!clearing && (this.vegetationByTile.has(key) || this.reliefByTile.has(key))) {
        clearing = { cur: 0, target: 0, front: 0, frontTarget: 0 }
        this.vegetationClearings.set(key, clearing)
      }
      return clearing ?? null
    }
    for (const key of keys) {
      const clearing = track(key)
      if (clearing) clearing.target = 1
    }
    for (const key of frontKeys) {
      if (!this.vegetationByTile.has(key)) continue
      const clearing = track(key)
      if (clearing) clearing.frontTarget = 1
    }
    for (const [key, clearing] of this.vegetationClearings) {
      if (!keys.has(key)) clearing.target = 0
      if (!frontKeys.has(key)) clearing.frontTarget = 0
    }
  }

  private writeTileVegetation(key: HexKey, factor: number, front: number): void {
    // Suaviza a entrada e a saída da clareira
    const eased = factor * factor * (3 - 2 * factor)
    const easedFront = front * front * (3 - 2 * front)
    const refs = this.vegetationByTile.get(key)
    if (refs) {
      for (const ref of refs) {
        writeVegetationInstance(ref, eased, easedFront)
        for (const mesh of ref.meshes) mesh.instanceMatrix.needsUpdate = true
      }
    }
    const relief = this.reliefByTile.get(key)
    if (relief) writeReliefInstance(relief, eased)
  }

  private stepVegetationClearings(dt: number): void {
    if (this.vegetationClearings.size === 0) return
    const step = this.reducedMotion ? 1 : dt / 0.24
    const approach = (cur: number, target: number): number =>
      cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step)
    for (const [key, clearing] of this.vegetationClearings) {
      if (clearing.cur === clearing.target && clearing.front === clearing.frontTarget) {
        if (clearing.target === 0 && clearing.frontTarget === 0) this.vegetationClearings.delete(key)
        continue
      }
      clearing.cur = approach(clearing.cur, clearing.target)
      clearing.front = approach(clearing.front, clearing.frontTarget)
      this.writeTileVegetation(key, clearing.cur, clearing.front)
    }
  }

  setLens(mode: LensMode, data?: readonly LensYieldEntry[]): void {
    this.lensMode = mode
    if (data) this.lensYields = data
    else if (mode !== 'yields') this.lensYields = []
    this.rebuildLens()
  }

  private clearGroup(grp: THREE.Group): void {
    while (grp.children.length > 0) {
      const c = grp.children[0]!
      grp.remove(c)
      if (c instanceof THREE.Mesh) {
        if (c.geometry !== this.pipGeo) c.geometry.dispose()
        ;(c.material as THREE.Material).dispose()
      } else if (c instanceof THREE.Sprite) {
        c.material.map?.dispose()
        c.material.dispose()
      }
    }
  }

  private getPipGeometry(): THREE.BufferGeometry {
    if (!this.pipGeo) {
      this.pipGeo = new THREE.CircleGeometry(1, 14)
      this.pipGeo.rotateX(-Math.PI / 2)
    }
    return this.pipGeo
  }

  /** Discos planos instanciados (pips de rendimento e pontos de rota): 1 chamada de desenho para todos. */
  private buildDiscInstances(
    discs: ReadonlyArray<{ x: number; y: number; z: number; radius: number; color: THREE.Color }>,
    renderOrder: number,
  ): THREE.InstancedMesh {
    // Sem neblina (ela puxava tudo para o creme) e com tone mapping no material: as cores já vêm compensadas
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: true, fog: false })
    const inst = new THREE.InstancedMesh(this.getPipGeometry(), mat, discs.length)
    const dummy = new THREE.Object3D()
    discs.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z)
      dummy.scale.set(d.radius, 1, d.radius)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
      inst.setColorAt(i, d.color)
    })
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    inst.renderOrder = renderOrder
    inst.frustumCulled = false
    inst.raycast = () => {}
    return inst
  }

  private rebuildLens(): void {
    this.clearGroup(this.lensGroup)
    const ctx = this.ctx
    if (!ctx || this.lensMode === 'none') return
    const { state, data } = ctx
    const viewer = state.players.find(p => p.id === ctx.viewerPlayerId) ?? state.players[0]
    const fogOf = (k: HexKey): number => (viewer ? (viewer.fog[k] ?? 0) : 2)

    if (this.lensMode === 'yields') {
      const discs: Array<{ x: number; y: number; z: number; radius: number; color: THREE.Color }> = []
      const pips: Array<{ x: number; y: number; z: number; radius: number; color: THREE.Color }> = []
      for (const entry of this.lensYields) {
        const k = hexKey(entry.q, entry.r)
        const tile = state.tiles[k]
        if (!tile || fogOf(k) === 0) continue
        const { x, z } = axialToWorld(entry, HEX_RADIUS)
        const y = this.overlayY(tile, 0.1)
        const rows = (
          [
            ['food', entry.food],
            ['production', entry.production],
            ['gold', entry.gold],
            ['science', entry.science],
          ] as const
        ).filter(([, v]) => v > 0)
        const rowGap = PIP_ROW_GAP
        rows.forEach(([kind, raw], rowIdx) => {
          // Pip grande vale 5; no máximo 5 marcas por linha
          const value = Math.max(0, Math.round(raw))
          const big = Math.min(5, Math.floor(value / 5))
          const small = Math.min(5 - big, value % 5)
          const marks: number[] = [...Array<number>(big).fill(PIP_RADIUS_BIG), ...Array<number>(small).fill(PIP_RADIUS_SMALL)]
          if (marks.length === 0) return
          const gap = PIP_GAP
          const width = marks.reduce((acc, r) => acc + r * 2, 0) + gap * (marks.length - 1)
          let cursor = -width / 2
          const rz = z + (rowIdx - (rows.length - 1) / 2) * rowGap
          for (const r of marks) {
            const px = x + cursor + r
            discs.push({ x: px, y, z: rz, radius: r + PIP_OUTLINE, color: PIP_BACKING })
            pips.push({ x: px, y: y + 0.004, z: rz, radius: r, color: YIELD_COLORS[kind] })
            cursor += r * 2 + gap
          }
        })
      }
      // Fundo escuro primeiro, cor por cima (mesma malha: a ordem das instâncias é a ordem de desenho)
      const all = [...discs, ...pips]
      if (all.length > 0) this.lensGroup.add(this.buildDiscInstances(all, 8))
      return
    }

    const builder = new OverlayBuilder(HEX_FRAME)
    if (this.lensMode === 'political') {
      const colorByOwner = new Map<string, THREE.Color>()
      for (const tile of Object.values(state.tiles)) {
        if (!tile.ownerId) continue
        if (fogOf(hexKey(tile.q, tile.r)) === 0) continue
        let color = colorByOwner.get(tile.ownerId)
        if (!color) {
          const owner = state.players.find(p => p.id === tile.ownerId)
          const tribe = owner ? data.tribes[owner.tribeId] : undefined
          if (!tribe) continue
          color = new THREE.Color(tribe.primaryColor)
          colorByOwner.set(tile.ownerId, color)
        }
        const { x, z } = axialToWorld(tile, HEX_RADIUS)
        builder.addHexFill(x, this.overlayY(tile, 0.04), z, color, 0.45, 0)
      }
    } else {
      const catColors = {
        luxo: new THREE.Color('#ffd147'),
        estrategico: new THREE.Color('#f06449'),
        outro: new THREE.Color('#7ae56e'),
      }
      for (const tile of Object.values(state.tiles)) {
        if (!tile.resource) continue
        if (fogOf(hexKey(tile.q, tile.r)) === 0) continue
        const cat = data.resources[tile.resource]?.category
        const color = cat === 'luxo' ? catColors.luxo : cat === 'estrategico' ? catColors.estrategico : catColors.outro
        const { x, z } = axialToWorld(tile, HEX_RADIUS)
        const y = this.overlayY(tile, 0.04)
        builder.addHexFill(x, y, z, color, 0.3, 0.03)
        builder.addHexOutline(x, y + 0.002, z, 0.03, 0.09, color, 0.95)
      }
    }
    if (builder.isEmpty) return
    const mesh = new THREE.Mesh(builder.build(), createOverlayMaterial({ offset: -3 }))
    mesh.raycast = () => {}
    mesh.renderOrder = 4
    this.lensGroup.add(mesh)
  }

  /**
   * Prévia de rota: um ponto em cada hexágono do caminho e um menor entre eles, com marca maior no destino.
   * `turns`, se informado, aparece num selo sobre o destino.
   */
  setPathPreview(state: GameState | null, path: readonly AxialCoord[] | null, turns?: number): void {
    this.clearGroup(this.pathPreviewGroup)
    const st = state ?? this.ctx?.state ?? null
    if (!st || !path || path.length < 2) return
    const pts: THREE.Vector3[] = []
    for (const c of path) {
      const tile = st.tiles[coordKey(c)]
      if (!tile) continue
      const { x, z } = axialToWorld(c, HEX_RADIUS)
      pts.push(new THREE.Vector3(x, this.overlayY(tile, 0.12), z))
    }
    if (pts.length < 2) return
    const dotColor = new THREE.Color('#fff1c9')
    const backs: Array<{ x: number; y: number; z: number; radius: number; color: THREE.Color }> = []
    const dots: Array<{ x: number; y: number; z: number; radius: number; color: THREE.Color }> = []
    const push = (p: THREE.Vector3, radius: number): void => {
      backs.push({ x: p.x, y: p.y, z: p.z, radius: radius + 0.028, color: PIP_BACKING })
      dots.push({ x: p.x, y: p.y + 0.004, z: p.z, radius, color: dotColor })
    }
    const mid = new THREE.Vector3()
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1]!
      const cur = pts[i]!
      push(mid.clone().lerpVectors(prev, cur, 1 / 3), 0.045)
      push(mid.clone().lerpVectors(prev, cur, 2 / 3), 0.045)
      push(cur, i === pts.length - 1 ? 0.17 : 0.085)
    }
    this.pathPreviewGroup.add(this.buildDiscInstances([...backs, ...dots], 9))

    if (turns !== undefined && Number.isFinite(turns)) {
      const canvas = document.createElement('canvas')
      canvas.width = 96
      canvas.height = 96
      const c2d = canvas.getContext('2d')
      if (c2d) {
        c2d.beginPath()
        c2d.arc(48, 48, 40, 0, Math.PI * 2)
        c2d.fillStyle = '#2a1b10'
        c2d.fill()
        c2d.lineWidth = 6
        c2d.strokeStyle = '#F4E9D2'
        c2d.stroke()
        c2d.font = '800 50px "Trebuchet MS", "Segoe UI", sans-serif'
        c2d.textAlign = 'center'
        c2d.textBaseline = 'middle'
        c2d.fillStyle = '#fff1c9'
        c2d.fillText(String(Math.max(1, Math.round(turns))), 48, 51)
        const tex = new THREE.CanvasTexture(canvas)
        tex.colorSpace = THREE.SRGBColorSpace
        const badge = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }),
        )
        const end = pts[pts.length - 1]!
        badge.position.set(end.x, end.y + 0.62, end.z)
        badge.scale.set(0.5, 0.5, 1)
        badge.renderOrder = 10
        markAsOverlay(badge)
        this.pathPreviewGroup.add(badge)
      }
    }
  }

  /**
   * Seleção, alcance e alvos em geometria fundida (3 malhas no total, em vez de um anel por hexágono):
   * alcance = véu ocre + contorno creme só no perímetro da região; alvo = contorno urucum pulsando a 1,2 Hz;
   * seleção = aro âmbar tracejado que gira.
   */
  updateHighlights(state: GameState, highlights: HighlightSet): void {
    this.clearGroup(this.highlightGroup)
    this.attackPulseMaterial = null
    this.selectionRing = null

    const region = new Set<HexKey>(highlights.reachable)
    const selectedKey = highlights.selected ? coordKey(highlights.selected) : null
    // A casa de origem faz parte da região: sem isso o perímetro faria um furo em volta da unidade
    if (selectedKey && region.size > 0) region.add(selectedKey)

    const base = new OverlayBuilder(HEX_FRAME)
    for (const k of region) {
      const tile = state.tiles[k]
      if (!tile) continue
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      const y = this.overlayY(tile, 0.05)
      if (k !== selectedKey) base.addHexFill(x, y, z, REACH_COLOR, REACH_FILL_ALPHA, 0)
      const neighbors = hexNeighbors(tile)
      const isRim = neighbors.map(nb => !region.has(hexKey(nb.q, nb.r)))
      const active = (j: number): boolean => isRim[j] === true
      for (let i = 0; i < 6; i += 1) {
        if (isRim[i]) {
          base.addEdgeStrip(x, y + 0.002, z, i, 0.02, 0.075, active, REACH_RIM_COLOR, 1)
          // Sombra dos dois lados da linha e brilho ocre para dentro
          base.addEdgeStrip(x, y + 0.001, z, i, -0.012, 0.02, active, REACH_SHADE_COLOR, 0.6)
          base.addEdgeStrip(x, y + 0.001, z, i, 0.075, 0.1, active, REACH_SHADE_COLOR, 0.4)
          base.addEdgeStrip(x, y + 0.001, z, i, 0.1, 0.3, active, REACH_COLOR, 0.32, 0)
        }
      }
    }
    if (highlights.selected && selectedKey) {
      const tile = state.tiles[selectedKey]
      if (tile) {
        const { x, z } = axialToWorld(tile, HEX_RADIUS)
        this.addSelectionRing(x, this.overlayY(tile, 0.06), z)
      }
    }
    if (!base.isEmpty) {
      const mat = createOverlayMaterial({ offset: -3 })
      mat.toneMapped = true
      const mesh = new THREE.Mesh(base.build(), mat)
      mesh.raycast = () => {}
      mesh.renderOrder = 3
      this.highlightGroup.add(mesh)
    }

    const attack = new OverlayBuilder(HEX_FRAME)
    for (const k of highlights.attackable) {
      const tile = state.tiles[k]
      if (!tile) continue
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      attack.addHexOutline(x, this.overlayY(tile, 0.058), z, 0.02, 0.11, ATTACK_COLOR, 1)
      attack.addHexFill(x, this.overlayY(tile, 0.057), z, ATTACK_COLOR, 0.22, 0.11)
    }
    if (!attack.isEmpty) {
      this.attackPulseMaterial = createOverlayMaterial({ offset: -4 })
      this.attackPulseMaterial.toneMapped = true
      const mesh = new THREE.Mesh(attack.build(), this.attackPulseMaterial)
      mesh.raycast = () => {}
      mesh.renderOrder = 4
      this.highlightGroup.add(mesh)
    }
  }

  /** Aro âmbar tracejado em volta da unidade escolhida; gira devagar em `updateAnimation`. */
  private addSelectionRing(x: number, y: number, z: number): void {
    const positions: number[] = []
    const colors: number[] = []
    const put = (a: number, r: number, h: number, c: THREE.Color, alpha: number): void => {
      positions.push(Math.cos(a) * r, h, Math.sin(a) * r)
      colors.push(c.r, c.g, c.b, alpha)
    }
    const arc = (a0: number, a1: number, r0: number, r1: number, h: number, c: THREE.Color, alpha: number): void => {
      const steps = 5
      for (let i = 0; i < steps; i += 1) {
        const p = a0 + ((a1 - a0) * i) / steps
        const q = a0 + ((a1 - a0) * (i + 1)) / steps
        for (const [a, r] of [[p, r0], [p, r1], [q, r1], [p, r0], [q, r1], [q, r0]] as const) put(a, r, h, c, alpha)
      }
    }
    const DASHES = 8
    const slot = (Math.PI * 2) / DASHES
    for (let d = 0; d < DASHES; d += 1) {
      arc(d * slot, d * slot + slot * 0.68, 0.7, 0.82, 0, REACH_SHADE_COLOR, 0.7)
      arc(d * slot + 0.025, d * slot + slot * 0.68 - 0.025, 0.72, 0.8, 0.004, SELECT_COLOR, 1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
    const mat = createOverlayMaterial({ offset: -5 })
    mat.toneMapped = true
    const ring = new THREE.Mesh(geo, mat)
    ring.position.set(x, y, z)
    ring.renderOrder = 5
    ring.raycast = () => {}
    this.highlightGroup.add(ring)
    this.selectionRing = ring
  }

  /** Hexágono sob o cursor: a peça sobe de leve e ganha um contorno creme. `null` devolve ao lugar. */
  setHoveredTile(tile: HexTile | null): void {
    const key = tile ? coordKey(tile) : null
    if (key === this.hoverKey) return
    this.hoverKey = key
    if (this.hoverOutline) {
      this.group.remove(this.hoverOutline)
      this.hoverOutline.geometry.dispose()
      ;(this.hoverOutline.material as THREE.Material).dispose()
      this.hoverOutline = null
    }
    if (!tile || !key) return
    if (!this.lifted.has(key)) {
      const parts: LiftedPart[] = []
      if (tile.biome !== 'agua') {
        for (const [obj, keys] of this.raycastKeysMap) {
          if (!(obj instanceof THREE.InstancedMesh)) continue
          keys.forEach((k, index) => {
            if (k === key) parts.push({ mesh: obj, index, baseY: obj.instanceMatrix.array[index * 16 + 13]! })
          })
        }
      }
      this.lifted.set(key, { parts, k: 0 })
    }
    const { x, z } = axialToWorld(tile, HEX_RADIUS)
    const b = new OverlayBuilder(HEX_FRAME)
    b.addHexOutline(0, 0, 0, 0.012, 0.045, REACH_RIM_COLOR, 0.8)
    b.addHexFill(0, -0.001, 0, REACH_RIM_COLOR, 0.045, 0.045)
    const mat = createOverlayMaterial({ offset: -4 })
    mat.toneMapped = true
    this.hoverOutline = new THREE.Mesh(b.build(), mat)
    this.hoverOutline.position.set(x, this.overlayY(tile, 0.064), z)
    this.hoverOutline.renderOrder = 4
    this.hoverOutline.raycast = () => {}
    this.group.add(this.hoverOutline)
  }

  private stepHoverLift(dt: number): void {
    for (const [key, item] of this.lifted) {
      const goal = key === this.hoverKey ? 1 : 0
      if (item.k === goal) {
        if (goal === 0) this.lifted.delete(key)
        continue
      }
      const next = item.k + (goal - item.k) * (this.reducedMotion ? 1 : Math.min(1, dt * HOVER_RATE))
      item.k = Math.abs(goal - next) < 0.01 ? goal : next
      for (const p of item.parts) {
        const attr = p.mesh.instanceMatrix
        attr.array[p.index * 16 + 13] = p.baseY + HOVER_LIFT * item.k
        attr.addUpdateRange(p.index * 16, 16)
        attr.needsUpdate = true
      }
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

    const color = mode === 'attack' ? '#e0492f' : '#ffe9a0'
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
    this.stepVegetationClearings(dt)
    this.stepHoverLift(dt)
    if (this.selectionRing && !this.reducedMotion) this.selectionRing.rotation.y = -this.animTime * Math.PI * 2 * SELECT_SPIN

    // Subtle floating spin on resource crystals
    for (const item of this.animatedResources) {
      item.mesh.rotation.y += dt * 1.15
      item.mesh.position.y = item.baseY + Math.sin(this.animTime * 2.2 + item.phase) * 0.045
    }

    // Alvos atacáveis pulsam a 1,2 Hz (opacidade entre 55% e 100%)
    if (this.attackPulseMaterial) {
      const pulse = this.reducedMotion ? 1 : 0.5 + 0.5 * Math.sin(this.animTime * Math.PI * 2 * 1.2)
      this.attackPulseMaterial.opacity = 0.55 + 0.45 * pulse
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
      // Papel de mapa antigo escuro para hexágonos ainda não explorados
      target.copy(UNSEEN_PAPER_A)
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
      // Já visto, fora da visão: dessaturar 60% e escurecer 25%
      applyExploredTreatment(target)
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
    disposeMesh(this.fogUnderlayMesh)
    this.fogUnderlayMesh = null
    if (this.landTileMesh) {
      this.group.remove(this.landTileMesh)
      // beveledHexGeo é reutilizada entre rebuilds; descartar só o material
      if (Array.isArray(this.landTileMesh.material)) this.landTileMesh.material.forEach(mat => mat.dispose())
      else this.landTileMesh.material.dispose()
      this.landTileMesh = null
    }
    if (this.rimStoneDecoMesh) {
      this.group.remove(this.rimStoneDecoMesh)
      // Compartilha beveledHexGeo e limestoneMat com fogStoneTileMesh
      this.rimStoneDecoMesh = null
    }
    if (this.fogStoneTileMesh) {
      this.group.remove(this.fogStoneTileMesh)
      if (Array.isArray(this.fogStoneTileMesh.material)) this.fogStoneTileMesh.material.forEach(mat => mat.dispose())
      else this.fogStoneTileMesh.material.dispose()
      this.fogStoneTileMesh = null
    }
    for (const vm of this.vegetationMeshes) {
      this.group.remove(vm)
      // Geometrias são reutilizadas no cache de VegetationBuilder
    }
    this.vegetationMeshes = []
    this.vegetationByTile.clear()
    this.reliefByTile.clear()
    for (const vmat of this.vegetationMaterials) {
      vmat.dispose()
    }
    this.vegetationMaterials = []
    disposeMesh(this.hillConeMesh)
    disposeMesh(this.waterPlane)
    if (this.coastDistTex) {
      this.coastDistTex.dispose()
      this.coastDistTex = null
    }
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
    this.setHoveredTile(null)
    this.lifted.clear()
    this.tileMesh = null
    this.tileSkirtMesh = null
    this.hillConeMesh = null
    this.waterPlane = null
    this.animatedResources = []

    for (const inst of [...this.structureGroup.children]) {
      this.structureGroup.remove(inst)
      ;(inst as THREE.InstancedMesh).dispose()
    }

    this.attackPulseMaterial = null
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
