import * as THREE from 'three'
import { axialToWorld, coordKey, hexKey, hexNeighbors } from '../core/hex'
import type { AxialCoord, HexKey } from '../core/hex'
import type { DistrictType, GameData, GameState, HexTile, ImprovementType } from '../core/types'
import { SUN_DIR } from './lighting'
import { getPaintMaterial, ModelCache } from './kit/ModelBuilder'
import { buildDistrict, buildEraFor, buildImprovement } from './kit/TileModels'
import {
  BIOME_ORGANIC_COLORS,
  createBeveledHexTileGeometry,
  createTerrainTileMaterial,
} from './TileGeometry'
import {
  createMountainMaterial,
  getMountainGeometry,
  mountainKindOf,
  MOUNTAIN_HEIGHT,
  MOUNTAIN_VARIANTS,
  type MountainKind,
} from './MountainModels'
import { createResourceMarkers, GIFT_MARK, type ResourceMarkers, type ResourceSpot } from './ResourceMarkers'
import { buildRiverMesh } from './RiverModels'
import { createUnknownMap, UNKNOWN_MAP_Y } from './UnknownMap'
import {
  buildVegetationMeshes,
  collectTileVegetation,
  writeVegetationInstance,
  type VegetationInstanceRef,
  type VegetationPlacement,
} from './VegetationBuilder'
import { frameUniforms } from './pbr/environment'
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
  private landTileMesh: THREE.InstancedMesh | null = null
  private unseenTileMesh: THREE.InstancedMesh | null = null
  /** Folha de mapa antigo sobre tudo o que nunca foi visto */
  private unknownMap: THREE.Mesh | null = null
  private beveledHexGeo: THREE.BufferGeometry = createBeveledHexTileGeometry(HEX_RADIUS)
  private reliefMeshes: THREE.InstancedMesh[] = []
  private reliefMaterials: THREE.Material[] = []
  private raycastTargets: THREE.InstancedMesh[] = []
  private raycastKeysMap = new Map<THREE.Object3D, HexKey[]>()
  private quality: MapMeshQuality = 'alta'
  private reducedMotion = false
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
  private resourceMarkers: ResourceMarkers | null = null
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
  }
  private animTime = 0
  private colorblindMode: 'nenhum' | 'deuteranopia' | 'protanopia' | 'tritanopia' = 'nenhum'

  constructor() {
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
    const dummy = new THREE.Object3D()
    const landTileEntries: Array<{
      key: HexKey
      x: number
      y: number
      z: number
      scaleY: number
      col: THREE.Color
    }> = []
    const resourceSpots: ResourceSpot[] = []
    const unseenEntries: Array<{ key: HexKey; x: number; z: number }> = []
    const waterSeabedEntries: Array<{ key: HexKey; x: number; z: number; col: THREE.Color }> = []
    const mountainBuckets = new Map<
      string,
      Array<{ key: HexKey; x: number; y: number; z: number; rotY: number; scale: number; height: number; baseFactor: number; tint: THREE.Color }>
    >()

    const vegetationPlacements: VegetationPlacement[] = []


    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity

    const structureBuckets = new Map<string, { geometry: THREE.BufferGeometry; explored: boolean; spots: Array<[number, number, number]> }>()
    tiles.forEach(tile => {
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z

      const fog = viewer ? (viewer.fog[hexKey(tile.q, tile.r)] ?? 0) : 2
      const tileKey = hexKey(tile.q, tile.r)
      const h = fog === 0 ? UNKNOWN_MAP_Y : this.getTileHeight(tile)
      const coastDist = tile.biome === 'agua' ? (waterDistToLand.get(tileKey) ?? 3) : 0
      let treeBaseY = h

      if (fog === 0) {
        // Só para o cursor: o que se vê é a folha única de `UnknownMap`
        unseenEntries.push({ key: tileKey, x, z })
      } else if (tile.biome === 'agua') {
        // Água mantém leito marinho raso->fundo (picking + transparência rasa) sob o shader de oceano
        const waterCol = new THREE.Color()
        this.computeTileColor(tile, fog, data, waterCol, coastDist)
        waterSeabedEntries.push({ key: tileKey, x, z, col: waterCol })
      } else {
        // Fase 3: Tile terrestre chanfrado em InstancedMesh único com grama procedural + lateral de terra em camadas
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
      }

      if (fog === 0) return

      if ((tile.relief === 'serra' || tile.relief === 'colina') && !tile.cityId) {
        const mv = this.hashTile(tile.q, tile.r, 15)
        const kind = tile.relief === 'colina' ? 'colina' : mountainKindOf(tile.biome)
        // As árvores nascem no meio da encosta, não no pé
        if (kind === 'colina') treeBaseY = h + 0.07
        const tint = new THREE.Color()
        this.computeTileColor(tile, fog, data, tint, coastDist)
        const bKey = `${kind}|${Math.floor(mv * 97) % MOUNTAIN_VARIANTS}|${fog === 1 ? 1 : 0}`
        const mb = mountainBuckets.get(bKey) ?? []
        mb.push({
          key: tileKey,
          x,
          y: h - 0.015,
          z,
          rotY: (Math.floor(this.hashTile(tile.q, tile.r, 16) * 6) * Math.PI) / 3,
          scale: 0.92 + this.hashTile(tile.q, tile.r, 19) * 0.06,
          height: MOUNTAIN_HEIGHT[kind] * (0.84 + mv * 0.16),
          // Morro com construção vira terraço. Recurso à vista numa serra: ela nasce menor e recuada, o marcador fica na frente
          baseFactor: kind === 'colina' ? (tile.improvement || tile.district || tile.navigableRiver ? 1 : 0) : tile.resource ? 0.4 : 0,
          tint,
        })
        mountainBuckets.set(bKey, mb)
      }

      // Vegetação multi-espécie (palmeira, árvore grande, arbusto, mata densa + variantes regionais)
      const firstPlant = vegetationPlacements.length
      collectTileVegetation(tile, x, treeBaseY, z, fog, this.quality, vegetationPlacements)
      for (let vi = firstPlant; vi < vegetationPlacements.length; vi += 1) {
        const plant = vegetationPlacements[vi]!
        plant.tileKey = tileKey
        plant.cx = x
        plant.cz = z
      }

      if (tile.resource && fog > 0) {
        const onMountain = tile.relief === 'serra'
        resourceSpots.push({
          resource: tile.resource,
          category: data.resources[tile.resource]?.category,
          x: x + (onMountain ? 0.3 : 0.4),
          y: h + (onMountain ? 0.36 : 0.26),
          z: z + (onMountain ? 0.5 : -0.3),
          explored: fog === 1,
        })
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

    for (const gift of Object.values(state.mapGifts ?? {})) {
      const tile = state.tiles[hexKey(gift.coord.q, gift.coord.r)]
      const seen = viewer ? (viewer.fog[hexKey(gift.coord.q, gift.coord.r)] ?? 0) : 2
      if (!tile || seen === 0) continue
      const w = axialToWorld(gift.coord, HEX_RADIUS)
      resourceSpots.push({ resource: GIFT_MARK, category: GIFT_MARK, x: w.x - 0.34, y: this.getTileSurfaceY(tile) + 0.62, z: w.z, explored: seen === 1 })
    }
    this.resourceMarkers = createResourceMarkers(resourceSpots)
    if (this.resourceMarkers) {
      this.resourceMarkers.setFocus(this.lensMode === 'resources')
      this.resourceGroup.add(this.resourceMarkers.mesh)
    }

    const river = buildRiverMesh(
      { state, fogOf: k => (viewer ? (viewer.fog[k] ?? 0) : 2), heightOf: t => this.getTileHeight(t), explore: applyExploredTreatment },
      this.quality,
      this.waterUniforms.uTime,
    )
    if (river) this.riverGroup.add(river)

    this.rebuildBorders(state, viewer, data)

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

    // 1a. Hexágonos nunca vistos: alvo invisível para o cursor (o raycaster ignora `visible`)
    if (unseenEntries.length > 0) {
      this.unseenTileMesh = new THREE.InstancedMesh(this.beveledHexGeo, new THREE.MeshBasicMaterial(), unseenEntries.length)
      this.unseenTileMesh.visible = false
      this.unseenTileMesh.userData.isHexGrid = true
      const fKeys: HexKey[] = []
      unseenEntries.forEach((e, idx) => {
        dummy.position.set(e.x, UNKNOWN_MAP_Y, e.z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(1, 0.55, 1)
        dummy.updateMatrix()
        this.unseenTileMesh!.setMatrixAt(idx, dummy.matrix)
        fKeys.push(e.key)
      })
      this.unseenTileMesh.instanceMatrix.needsUpdate = true
      this.group.add(this.unseenTileMesh)
      this.raycastTargets.push(this.unseenTileMesh)
      this.raycastKeysMap.set(this.unseenTileMesh, fKeys)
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

    // 1c. Colinas e serras (geometria própria: não esperam os GLBs)
    for (const [bKey, entries] of mountainBuckets.entries()) {
      const [kind, variant, explored] = bKey.split('|') as [MountainKind, string, string]
      const mat = kind === 'colina' ? createTerrainTileMaterial(this.quality) : createMountainMaterial(kind, this.quality, explored === '1')
      this.reliefMaterials.push(mat)
      const inst = new THREE.InstancedMesh(getMountainGeometry(kind, Number(variant), this.quality), mat, entries.length)
      inst.castShadow = this.quality !== 'baixa'
      inst.receiveShadow = this.quality !== 'baixa'
      inst.raycast = () => {}
      entries.forEach((e, idx) => {
        const ref: ReliefInstanceRef = { mesh: inst, index: idx, kind: kind === 'colina' ? 'hill' : 'mountain', x: e.x, y: e.y, z: e.z, rotY: e.rotY, scaleXZ: e.scale, scaleY: e.height, baseFactor: e.baseFactor }
        this.reliefByTile.set(e.key, ref)
        writeReliefInstance(ref, this.vegetationClearings.get(e.key)?.cur ?? 0)
        inst.setColorAt(idx, e.tint)
      })
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
      this.group.add(inst)
      this.reliefMeshes.push(inst)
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

    // 3. Folha de mapa antigo sobre o que nunca foi visto
    if (viewer) {
      this.unknownMap = createUnknownMap({ tiles, fog: viewer.fog, bounds: { minX, maxX, minZ, maxZ }, quality: this.quality })
      if (this.unknownMap) this.group.add(this.unknownMap)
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
    this.resourceMarkers?.setFocus(mode === 'resources')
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
        c2d.font = '800 54px "Alegreya Sans", "Segoe UI", sans-serif'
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
      // Hexágono de rio não sobe: o leito é uma malha só e ficaria coberto
      if (tile.biome !== 'agua' && !tile.navigableRiver) {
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
    disposeMesh(this.unknownMap)
    this.unknownMap = null
    if (this.landTileMesh) {
      this.group.remove(this.landTileMesh)
      // beveledHexGeo é reutilizada entre rebuilds; descartar só o material
      if (Array.isArray(this.landTileMesh.material)) this.landTileMesh.material.forEach(mat => mat.dispose())
      else this.landTileMesh.material.dispose()
      this.landTileMesh = null
    }
    if (this.unseenTileMesh) {
      this.group.remove(this.unseenTileMesh)
      if (Array.isArray(this.unseenTileMesh.material)) this.unseenTileMesh.material.forEach(mat => mat.dispose())
      else this.unseenTileMesh.material.dispose()
      this.unseenTileMesh = null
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
    disposeMesh(this.waterPlane)
    if (this.coastDistTex) {
      this.coastDistTex.dispose()
      this.coastDistTex = null
    }
    for (const inst of this.reliefMeshes) {
      this.group.remove(inst)
      // As geometrias ficam no cache de MountainModels
    }
    this.reliefMeshes = []
    for (const mat of this.reliefMaterials) {
      mat.dispose()
    }
    this.reliefMaterials = []
    this.raycastTargets = []
    this.raycastKeysMap.clear()
    this.setHoveredTile(null)
    this.lifted.clear()
    this.tileMesh = null
    this.waterPlane = null
    this.resourceMarkers = null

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
