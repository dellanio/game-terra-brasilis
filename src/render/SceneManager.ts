import * as THREE from 'three'
import { axialToWorld, coordKey } from '../core/hex'
import type { AxialCoord } from '../core/hex'
import type { GameData, GameState, UnitDef } from '../core/types'
import { CloudSystem } from './CloudSystem'
import { EntityRenderer } from './EntityRenderer'
import { resolveCombatStyle, resolveFall } from './combatStyle'
import type { UnitAnimation } from './EntityRenderer'
import { HEX_RADIUS, MapMesh } from './MapMesh'
import type { HighlightSet, LensMode, LensYieldEntry } from './MapMesh'
import { VfxSystem } from './VfxSystem'
import { SUN_COLOR, SUN_DIR, SUN_OFFSET } from './lighting'
import { GltfLibrary } from './assets/GltfLibrary'
import { PostProcessingPipeline } from './PostProcessingPipeline'
import type { PostEffectsStatus } from './PostProcessingPipeline'
import { HAZE_COLOR, installAtmosphere } from './pbr/atmosphere'
import { frameUniforms, loadEnvironment, SKY_RADIANCE_GLSL } from './pbr/environment'
import { installSurfaceDetail } from './pbr/surfaceDetail'

// Antes de qualquer material compilar: os dois trocam trechos do shader padrão do three
installAtmosphere()
installSurfaceDetail()

export { SUN_DIR, SUN_OFFSET } from './lighting'

export type { LensMode, LensYieldEntry } from './MapMesh'
export type { UnitAnimation } from './EntityRenderer'

export type GraphicsQuality = 'baixa' | 'media' | 'alta'

export interface FocusOptions {
  /** Distância da câmera ao fim do foco (6 = perto, 38 = longe); omitido mantém o zoom atual */
  readonly zoom?: number
  /** Duração do easing cúbico em ms (padrão 450) */
  readonly durationMs?: number
  /** Pula a transição */
  readonly instant?: boolean
}

/** Descrição de um golpe para `SceneManager.playCombat` (um evento COMBAT_RESOLVED). */
export interface CombatPlayback {
  readonly attackerId?: string | null
  readonly defenderId?: string | null
  /** Hexágono de quem ataca (unidade ou cidade que bombardeia) */
  readonly from?: AxialCoord | null
  /** Hexágono do alvo (unidade ou cidade) */
  readonly to: AxialCoord
  /** Ataque à distância: o atacante dispara um projétil em vez de dar a estocada */
  readonly ranged?: boolean
  readonly projectile?: 'arrow' | 'cannon' | 'magic'
  readonly damageToDefender?: number
  /** Dano do contra-ataque sofrido pelo atacante */
  readonly damageToAttacker?: number
  readonly defenderDies?: boolean
  readonly attackerDies?: boolean
}

export interface CombatOptions {
  /** A cidade alvo já está com a aparência antiga presa (fila de golpes da IA) */
  readonly cityHeld?: boolean
  /** Combate do próprio jogador: a câmera se inclina de leve para a cena e volta sozinha */
  readonly frame?: boolean
  /** Instantes do golpe em que há algo para ouvir */
  readonly onCue?: (cue: CombatCue) => void
}

/** Saída do tiro, golpe no alvo e corpo caindo */
export type CombatCue = 'shot' | 'hit' | 'death'

/** Quanto a câmera cede ao combate do jogador: fração do caminho, teto em hexágonos e aproximação */
const NUDGE_FRACTION = 0.35
const NUDGE_MAX = 1.3
const NUDGE_ZOOM = 0.07
const NUDGE_S = 1.25

const FOCUS_DEFAULT_MS = 450
const ZOOM_MIN = 6
const ZOOM_MAX = 38
/** Amortecimento exponencial da inércia do zoom (1/s) */
const ZOOM_DAMPING = 9
/** O mesmo para o arrasto (1/s) */
const PAN_DAMPING = 6.5

function prefersReducedMotion(): boolean {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function easeInOutCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t))
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
}

export interface CameraViewBounds {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

export interface SceneCallbacks {
  onHexClick: (coord: AxialCoord, pointerType?: string) => void
  onHexRightClick?: (coord: AxialCoord) => void
  onHexHover?: (coord: AxialCoord | null, pointer?: { x: number; y: number }) => void
  onCameraRegionChange?: (normY: number) => void
  onCameraBoundsChange?: (bounds: CameraViewBounds) => void
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const SKY_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uSunDir;
  ${SKY_RADIANCE_GLSL}
  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, -0.2, 1.0);
    // O mesmo céu HDR que ilumina a cena, com a bruma fechando o horizonte
    vec3 col = tbSky(normalize(vec3(dir.x, max(dir.y, 0.01), dir.z)), 0.0);
    col = mix(vec3(0.62, 0.70, 0.72), col, smoothstep(-0.02, 0.22, h));

    // Soft warm tropical sun disk + aureole
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 12.0) * 0.26;
    float sunCore = smoothstep(0.992, 0.999, sunDot) * 0.85;
    col += vec3(1.0, 0.86, 0.58) * (halo + sunCore);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly gltfLibrary = new GltfLibrary()
  readonly mapMesh = new MapMesh(this.gltfLibrary)
  readonly entityRenderer = new EntityRenderer()
  readonly cloudSystem = new CloudSystem()
  readonly vfxSystem = new VfxSystem()

  private target = new THREE.Vector3(10, 0, 10)
  private desiredTarget = new THREE.Vector3(10, 0, 10)
  private eyeTmp = new THREE.Vector3()
  private focusTween: {
    from: THREE.Vector3
    to: THREE.Vector3
    fromDist: number
    toDist: number
    t: number
    dur: number
    resolve: () => void
  } | null = null
  private zoomVelocity = 0
  private panVelocity = new THREE.Vector3()
  private panTmp = new THREE.Vector3()
  private panStamp = 0
  private timers: Array<{ t: number; fn: () => void }> = []
  private distance = 13
  private yaw = 0
  private pitch = 0.88 // ~50° top-down maquete
  private isDragging = false
  private isRotating = false
  private activeButton = -1
  private dragMoved = false
  private downPointer = { x: 0, y: 0 }
  private lastPointer = { x: 0, y: 0 }
  private pinchDist = 0
  private raycaster = new THREE.Raycaster()
  private pointerNdc = new THREE.Vector2()
  private callbacks: SceneCallbacks
  private rafId = 0
  private lastTime = 0
  private elapsed = 0
  private fpsSamples: number[] = []
  private currentFps = 60
  private mapBounds = { minX: -10, maxX: 40, minZ: -10, maxZ: 40 }
  private quality: GraphicsQuality = 'alta'
  private currentPixelRatio = 1
  private lowFpsDuration = 0
  private qualityWarmupSec = 1.5
  private lastShadowD = 0
  private shadowCenterTmp = new THREE.Vector3()
  private lastEmittedBounds: CameraViewBounds | null = null
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private rayTmp = new THREE.Vector3()
  private sunLight: THREE.DirectionalLight
  private fillLight: THREE.DirectionalLight
  private rimLight: THREE.DirectionalLight
  private postPipeline: PostProcessingPipeline
  private hemiLight!: THREE.HemisphereLight
  private cancelEnvironment: () => void = () => {}
  private envRenderTarget: THREE.WebGLRenderTarget | null = null
  private skyDome: THREE.Mesh
  private activeKeys = new Set<string>()
  private animationSpeed = 1
  private shakeIntensity = 0
  private lastSyncArgs: { state: GameState; viewerPlayerId: string; data: GameData; highlights: HighlightSet } | null = null
  private frameListeners = new Set<() => void>()
  private projectTmp = new THREE.Vector3()

  constructor(private canvas: HTMLCanvasElement, callbacks: SceneCallbacks) {
    this.callbacks = callbacks
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, 2)
    this.renderer.setPixelRatio(this.currentPixelRatio)
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0

    // Atmosfera quente de distância: centro da maquete nítido, horizonte distante envolvido em bruma dourada suave
    this.scene.background = new THREE.Color(HAZE_COLOR)
    this.scene.fog = new THREE.Fog(HAZE_COLOR, 15, 62)

    // Ambiente procedural de reserva até o HDRI chegar
    this.envRenderTarget = this.createTropicalEnvironment()
    this.scene.environment = this.envRenderTarget.texture
    this.scene.environmentIntensity = 0.24
    this.cancelEnvironment = loadEnvironment(this.renderer, env => {
      this.envRenderTarget?.dispose()
      this.envRenderTarget = env
      this.scene.environment = env.texture
      this.scene.environmentIntensity = 0.74
      // O céu do HDRI já traz o azul de cima e o verde rebatido de baixo
      this.hemiLight.intensity = 0.12
      this.fillLight.intensity = 0.08
    })

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 260)

    // Sky Dome procedural com gradiente atmosférico e brilho solar
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(160, 24, 16),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        uniforms: { uSunDir: { value: SUN_DIR.clone() }, uEnvMap: frameUniforms.uEnvMap, uEnvReady: frameUniforms.uEnvReady },
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    this.skyDome.raycast = () => {}
    // Depois de tudo que é opaco: o céu só colore o que o tabuleiro não cobriu
    this.skyDome.renderOrder = 5
    this.scene.add(this.skyDome)

    // Iluminação realista-estilizada: céu azul-claro / chão verde-terra + sol baixo quente (~29°)
    this.hemiLight = new THREE.HemisphereLight('#9ecdf4', '#3f4f2c', 0.62)
    this.scene.add(this.hemiLight)

    this.sunLight = new THREE.DirectionalLight(SUN_COLOR, 3.65)
    this.sunLight.position.copy(SUN_OFFSET)
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(2048, 2048)
    this.sunLight.shadow.camera.near = 2
    this.sunLight.shadow.camera.far = 96
    this.sunLight.shadow.bias = -0.00035
    this.sunLight.shadow.normalBias = 0.022
    this.sunLight.shadow.radius = 2.6
    this.updateShadowFrustum(true)
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    this.fillLight = new THREE.DirectionalLight('#7eb8eb', 0.22)
    this.fillLight.position.set(-SUN_OFFSET.x * 0.85, 16, -SUN_OFFSET.z * 0.85)
    this.scene.add(this.fillLight)

    this.rimLight = new THREE.DirectionalLight('#ffd79a', 0.18)
    this.rimLight.position.set(SUN_OFFSET.z * 0.8, 12, -SUN_OFFSET.x * 0.8)
    this.scene.add(this.rimLight)

    this.scene.add(
      this.mapMesh.group,
      this.entityRenderer.group,
      this.cloudSystem.group,
      this.vfxSystem.group,
    )

    this.postPipeline = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.camera,
      [this.entityRenderer.group],
    )
    this.postPipeline.setSize(window.innerWidth, window.innerHeight, this.currentPixelRatio)
    this.postPipeline.setMotionBlur(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    // Um quadro são vários desenhos: as estatísticas somam todos
    this.renderer.info.autoReset = false

    this.bindEvents()
    this.updateCameraTransform()

    // Pré-carregar tiles e relevo GLB (Fase 1) em segundo plano sem bloquear o menu
    this.mapMesh.preloadPhase1Assets(() => {
      if (this.lastSyncArgs) {
        const { state, viewerPlayerId, data, highlights } = this.lastSyncArgs
        this.mapMesh.rebuild(state, viewerPlayerId, data)
        this.mapMesh.updateHighlights(state, highlights)
      }
    })

    // Momentos da cidade (conquista, mudança de era, obra pronta) e fumaça das cidades feridas
    this.entityRenderer.onStepLanded = (id, pos) => this.landUnit(id, pos)
    this.entityRenderer.cities.onMoment(e => {
      this.vfxSystem.spawnCityMoment(e)
      if (e.kind === 'captured') this.triggerScreenShake(0.2)
    })
    this.entityRenderer.cities.onSmoke((pos, heavy) => this.vfxSystem.spawnSmokePuff(pos, heavy))
  }

  setCallbacks(callbacks: Partial<SceneCallbacks>): void {
    this.callbacks = { ...this.callbacks, ...callbacks }
  }

  setQuality(quality: GraphicsQuality): void {
    const changed = this.quality !== quality
    this.quality = quality
    this.lowFpsDuration = 0
    this.qualityWarmupSec = 1.5
    this.fpsSamples = []
    this.mapMesh.setQuality(quality)
    this.entityRenderer.setNearDetail(quality !== 'baixa')
    this.cloudSystem.setQuality(quality)
    this.vfxSystem.setQuality(quality)
    this.postPipeline.setQuality(quality)
    if (quality === 'baixa') {
      this.currentPixelRatio = 1
      this.renderer.setPixelRatio(1)
      this.renderer.shadowMap.enabled = false
    } else if (quality === 'media') {
      this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
      this.renderer.setPixelRatio(this.currentPixelRatio)
      this.renderer.shadowMap.enabled = true
      if (this.sunLight.shadow.mapSize.width !== 1024) {
        this.sunLight.shadow.mapSize.set(1024, 1024)
        this.sunLight.shadow.map?.dispose()
        this.sunLight.shadow.map = null
      }
    } else {
      this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, 2)
      this.renderer.setPixelRatio(this.currentPixelRatio)
      this.renderer.shadowMap.enabled = true
      if (this.sunLight.shadow.mapSize.width !== 2048) {
        this.sunLight.shadow.mapSize.set(2048, 2048)
        this.sunLight.shadow.map?.dispose()
        this.sunLight.shadow.map = null
      }
    }
    this.postPipeline.setSize(window.innerWidth, window.innerHeight, this.currentPixelRatio)
    if (changed && this.lastSyncArgs) {
      const { state, viewerPlayerId, data, highlights } = this.lastSyncArgs
      this.mapMesh.rebuild(state, viewerPlayerId, data)
      this.mapMesh.updateHighlights(state, highlights)
      this.vfxSystem.syncAmbient(state, viewerPlayerId, data, this.mapMesh)
    }
  }

  getQuality(): GraphicsQuality {
    return this.quality
  }

  getPixelRatio(): number {
    return this.currentPixelRatio
  }

  getRenderInfo(): {
    drawCalls: number
    triangles: number
    geometries: number
    textures: number
    postEffects: PostEffectsStatus
  } {
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      postEffects: this.postPipeline.getStatus(),
    }
  }

  getCameraViewBounds(): CameraViewBounds {
    this.camera.updateMatrixWorld()
    const corners: ReadonlyArray<readonly [number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    let hits = 0
    for (const [nx, ny] of corners) {
      this.pointerNdc.set(nx, ny)
      this.raycaster.setFromCamera(this.pointerNdc, this.camera)
      const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.rayTmp)
      if (hit) {
        hits += 1
        if (hit.x < minX) minX = hit.x
        if (hit.x > maxX) maxX = hit.x
        if (hit.z < minZ) minZ = hit.z
        if (hit.z > maxZ) maxZ = hit.z
      }
    }
    if (hits < 4 || !Number.isFinite(minX)) {
      const halfH = Math.max(3, this.distance * 0.45)
      const halfW = halfH * Math.max(0.8, this.camera.aspect)
      return {
        minX: this.target.x - halfW,
        maxX: this.target.x + halfW,
        minZ: this.target.z - halfH,
        maxZ: this.target.z + halfH,
      }
    }
    return { minX, maxX, minZ, maxZ }
  }

  setFov(fov: number): void {
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  setAnimationSpeed(mult: number): void {
    this.animationSpeed = Math.max(0, Math.min(2, mult))
    // 0 = sem animação: golpes, mortes e caminhadas aplicam o estado final direto
    this.entityRenderer.setInstant(this.animationSpeed === 0)
    if (this.animationSpeed === 0) this.flushTimers()
  }

  getFps(): number {
    return Math.round(this.currentFps)
  }

  triggerScreenShake(intensity = 0.24): void {
    this.shakeIntensity = Math.min(0.45, Math.max(this.shakeIntensity, intensity))
  }

  getCoordWorldPos(state: GameState, coord: AxialCoord): THREE.Vector3 {
    const { x, z } = axialToWorld(coord, HEX_RADIUS)
    const tile = state.tiles[`${coord.q},${coord.r}`]
    const y = tile ? this.mapMesh.getTileSurfaceY(tile) : 0.24
    return new THREE.Vector3(x, y, z)
  }

  /** Posição na tela (px do canvas) de um ponto do mundo. */
  projectWorldToScreen(pos: THREE.Vector3): { x: number; y: number } {
    const p = this.projectTmp.copy(pos).project(this.camera)
    return {
      x: (p.x * 0.5 + 0.5) * (this.canvas.clientWidth || window.innerWidth),
      y: (-p.y * 0.5 + 0.5) * (this.canvas.clientHeight || window.innerHeight),
    }
  }

  projectCoordToScreen(
    state: GameState,
    coord: AxialCoord,
    yOffset = 1.08,
    zOffset = 0,
  ): { x: number; y: number; visible: boolean } {
    const { x, z } = axialToWorld(coord, HEX_RADIUS)
    const tile = state.tiles[`${coord.q},${coord.r}`]
    const baseY = tile ? this.mapMesh.getTileSurfaceY(tile) : 0.24
    this.projectTmp.set(x, baseY + yOffset, z + zOffset)
    this.projectTmp.project(this.camera)
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    const sx = (this.projectTmp.x * 0.5 + 0.5) * w
    const sy = (-this.projectTmp.y * 0.5 + 0.5) * h
    const visible =
      this.projectTmp.z >= -1 &&
      this.projectTmp.z <= 1 &&
      sx >= -140 &&
      sx <= w + 140 &&
      sy >= -80 &&
      sy <= h + 80
    return { x: sx, y: sy, visible }
  }

  subscribeFrame(listener: () => void): () => void {
    this.frameListeners.add(listener)
    return () => {
      this.frameListeners.delete(listener)
    }
  }

  syncState(state: GameState, viewerPlayerId: string, data: GameData, highlights: HighlightSet): void {
    this.lastSyncArgs = { state, viewerPlayerId, data, highlights }
    this.qualityWarmupSec = Math.max(this.qualityWarmupSec, 2.2)
    this.lowFpsDuration = 0
    this.fpsSamples = []
    this.postPipeline.resetWarmup(2.2)
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const tile of Object.values(state.tiles)) {
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    this.mapBounds = { minX, maxX, minZ, maxZ }
    this.updateShadowFrustum(true)

    this.mapMesh.rebuild(state, viewerPlayerId, data)
    this.mapMesh.updateHighlights(state, highlights)
    this.entityRenderer.sync(state, viewerPlayerId, data, this.mapMesh)
    this.cloudSystem.sync(state, viewerPlayerId)
    this.vfxSystem.syncAmbient(state, viewerPlayerId, data, this.mapMesh)
  }

  updateHighlightsOnly(state: GameState, highlights: HighlightSet): void {
    this.mapMesh.updateHighlights(state, highlights)
  }

  updateHoverPreview(
    state: GameState | null,
    origin: AxialCoord | null,
    target: AxialCoord | null,
    mode: 'move' | 'attack' | null,
  ): void {
    this.mapMesh.updateHoverPreview(state, origin, target, mode)
  }

  /**
   * Leva a câmera até o hexágono com easing cúbico (450 ms por padrão) e, se `opts.zoom` vier, ajusta a
   * distância junto. A Promise resolve ao terminar (ou assim que o jogador assumir a câmera).
   * `true` no lugar das opções mantém a chamada antiga de foco instantâneo.
   */
  focusOnCoord(coord: AxialCoord, opts: boolean | FocusOptions = {}): Promise<void> {
    const o: FocusOptions = typeof opts === 'boolean' ? { instant: opts } : opts
    const { x, z } = axialToWorld(coord, HEX_RADIUS)
    this.cancelFocusTween()
    this.desiredTarget.set(x, 0, z)
    const toDist = o.zoom !== undefined ? Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, o.zoom)) : this.distance
    const durMs = o.durationMs ?? FOCUS_DEFAULT_MS
    if (o.instant || durMs <= 0 || this.animationSpeed === 0) {
      this.target.copy(this.desiredTarget)
      this.distance = toDist
      this.zoomVelocity = 0
      this.clampTarget()
      this.updateCameraTransform()
      return Promise.resolve()
    }
    if (o.zoom !== undefined) this.zoomVelocity = 0
    return new Promise<void>(resolve => {
      this.focusTween = {
        from: this.target.clone(),
        to: this.desiredTarget.clone(),
        fromDist: this.distance,
        toDist,
        t: 0,
        dur: durMs / 1000,
        resolve,
      }
    })
  }

  private cancelFocusTween(): void {
    const tw = this.focusTween
    if (!tw) return
    this.focusTween = null
    tw.resolve()
  }

  /** Ativa uma lente de mapa. Em 'yields' passe a lista de rendimentos por hexágono. */
  setLens(mode: LensMode, data?: readonly LensYieldEntry[]): void {
    this.mapMesh.setLens(mode, data)
  }

  /** Pontos ao longo da rota (origem incluída); `turns` vira um selo no destino. `null` limpa. */
  setPathPreview(path: readonly AxialCoord[] | null, turns?: number): void {
    this.mapMesh.setPathPreview(this.lastSyncArgs?.state ?? null, path, turns)
  }

  /**
   * Informa o caminho hexágono a hexágono (origem incluída) de uma unidade que vai se mover no próximo
   * `syncState`. Resolve quando a caminhada termina.
   */
  moveUnitAlongPath(unitId: string, path: readonly AxialCoord[]): Promise<void> {
    return this.entityRenderer.moveUnitAlongPath(unitId, path)
  }

  /** Toca uma animação isolada numa unidade ('attack' | 'shoot' | 'hit' | 'die') e resolve ao terminar. */
  playEntityAnimation(unitId: string, anim: UnitAnimation, opts: { toward?: AxialCoord | null } = {}): Promise<void> {
    const state = this.lastSyncArgs?.state
    const toward = opts.toward && state ? this.getCoordWorldPos(state, opts.toward) : null
    return this.entityRenderer.playUnitAnimation(unitId, anim, { toward })
  }

  private combatSequenceToken = 0

  /** Interrompe a fila de `playCombatSequence`: os golpes restantes tocam juntos, sem foco de câmera. */
  cancelCombatSequence(): void {
    this.combatSequenceToken++
  }

  /**
   * Toca vários golpes em ordem (turno da IA), focando a câmera em cada um e voltando ao ponto de partida
   * no fim. Quem morre fica em cena até a vez do seu golpe. Uma nova ordem do jogador
   * (`cancelCombatSequence`) faz o resto tocar de uma vez.
   */
  async playCombatSequence(
    list: readonly CombatPlayback[],
    opts: { focus?: boolean; stepMs?: number; onCue?: CombatOptions['onCue'] } = {},
  ): Promise<void> {
    if (list.length === 0) return
    const stepMs = opts.stepMs ?? 700
    const token = ++this.combatSequenceToken
    const er = this.entityRenderer
    list.forEach((p, i) => {
      const hold = ((i + 1) * (stepMs + 500)) / 1000 + 1
      if (p.defenderDies && p.defenderId) er.holdUnitDying(p.defenderId, hold)
      if (p.attackerDies && p.attackerId) er.holdUnitDying(p.attackerId, hold)
    })
    if (er.isInstant()) {
      // Tudo no mesmo instante: só o primeiro golpe soa
      list.forEach((p, i) => void this.playCombat(p, i === 0 ? { onCue: opts.onCue } : {}))
      return
    }
    // Cidades da fila ficam com a cara de antes até a vez do seu golpe
    const held = list.map(p => er.cities.hasCityAt(p.to))
    list.forEach((p, i) => held[i] && er.cities.hold(p.to))
    const home = this.target.clone()
    const wait = (ms: number): Promise<void> => new Promise(resolve => window.setTimeout(resolve, ms))
    for (let i = 0; i < list.length; i++) {
      const p = list[i]!
      if (token !== this.combatSequenceToken) {
        list.slice(i).forEach((rest, k) => void this.playCombat(rest, { cityHeld: held[i + k] }))
        return
      }
      if (opts.focus !== false) await this.focusOnCoord(p.to, { durationMs: 320 })
      await Promise.race([this.playCombat(p, { cityHeld: held[i], onCue: opts.onCue }), wait(stepMs + 500)])
      await wait(120)
    }
    if (opts.focus !== false && token === this.combatSequenceToken) {
      this.cancelFocusTween()
      this.desiredTarget.copy(home)
      await new Promise<void>(resolve => {
        this.focusTween = { from: this.target.clone(), to: home, fromDist: this.distance, toDist: this.distance, t: 0, dur: 0.4, resolve }
      })
    }
  }

  /**
   * Reproduz um golpe completo: antecipação, estocada (ou projétil), hitstop, recuo com flash no defensor,
   * número de dano dos dois lados e morte antes de a entidade sair de cena. Chame ANTES do `syncState`
   * com o estado novo; a Promise resolve quando tudo terminou (na hora, se a velocidade de animação é 0
   * ou se nada do golpe está visível).
   */
  playCombat(p: CombatPlayback, opts: CombatOptions = {}): Promise<void> {
    const ctx = this.lastSyncArgs
    if (!ctx) return Promise.resolve()
    const er = this.entityRenderer
    const vfx = this.vfxSystem
    const viewer = ctx.state.players.find(pl => pl.id === ctx.viewerPlayerId)
    const seen = (c?: AxialCoord | null): boolean => Boolean(c) && (!viewer || (viewer.fog[coordKey(c!)] ?? 0) >= 2)
    const atkId = p.attackerId && er.hasUnitVisual(p.attackerId) ? p.attackerId : null
    const defId = p.defenderId && er.hasUnitVisual(p.defenderId) ? p.defenderId : null
    // Golpe em cidade: a bandeira e o fogo só mudam no quadro do impacto
    const cityHit = !defId && er.cities.hasCityAt(p.to)
    if (!seen(p.to) && !seen(p.from) && !atkId && !defId) {
      if (opts.cityHeld) er.cities.release(p.to)
      return Promise.resolve()
    }
    if (cityHit && !opts.cityHeld) er.cities.hold(p.to)

    const toPos = (defId ? er.getUnitWorldPosition(defId) : null) ?? this.getCoordWorldPos(ctx.state, p.to)
    const fromPos =
      (atkId ? er.getUnitWorldPosition(atkId) : null) ?? (p.from ? this.getCoordWorldPos(ctx.state, p.from) : null)
    const dmgDef = Math.max(0, Math.round(p.damageToDefender ?? 0))
    const dmgAtk = Math.max(0, Math.round(p.damageToAttacker ?? 0))
    const instant = er.isInstant()

    // Quem morre fica em cena até tombar; sem isso o sync seguinte removeria a entidade na hora
    if (p.defenderDies && defId) er.markUnitDying(defId)
    if (p.attackerDies && atkId) er.markUnitDying(atkId)

    // Arma, gesto e queda vêm da ficha de cada unidade no estado ANTIGO (o morto já saiu do novo)
    const atkUnit = p.attackerId ? ctx.state.units[p.attackerId] : undefined
    const defUnit = p.defenderId ? ctx.state.units[p.defenderId] : undefined
    const defOf = (u: typeof atkUnit): UnitDef | null => (u && !u.isHero ? (ctx.data.units[u.defId] ?? null) : null)
    const fromCity = !atkUnit && p.from ? Object.values(ctx.state.cities).find(c => coordKey(c.coord) === coordKey(p.from!)) : undefined
    const style = resolveCombatStyle(defOf(atkUnit), {
      ranged: Boolean(p.ranged),
      hero: atkUnit?.isHero,
      cityEra: fromCity ? (ctx.state.players.find(pl => pl.id === fromCity.ownerId)?.era ?? 1) : undefined,
      projectile: p.projectile,
    })
    const dir = fromPos ? toPos.clone().sub(fromPos).setY(0).normalize() : null
    if (opts.frame && !instant && fromPos) this.nudgeCamera(fromPos, toPos)

    const die = (id: string, unit: typeof atkUnit, winner: string | null, winnerUnit: typeof atkUnit): Promise<void> =>
      er.playUnitAnimation(id, 'die', {
        fall: resolveFall(defOf(unit), unit?.isHero),
        onStart: () => {
          opts.onCue?.('death')
          if (instant) return
          vfx.combat.fall(resolveFall(defOf(unit), unit?.isHero), er.getUnitWorldPosition(id) ?? toPos)
          if (!winner) return
          // O vencedor comemora depois do tombo; não entra na Promise para não atrasar a fila
          this.after(0.16, () => {
            const at = er.getUnitWorldPosition(winner)
            if (!at) return
            const owner = ctx.state.players.find(pl => pl.id === winnerUnit?.ownerId)
            vfx.combat.victory(at, (owner && ctx.data.tribes[owner.tribeId]?.primaryColor) || '#f0c14b')
            void er.playUnitAnimation(winner, 'cheer')
          })
        },
      })

    let resolveHit: () => void = () => {}
    const hitDone = new Promise<void>(resolve => {
      resolveHit = resolve
    })
    let hitFired = false
    const onHit = (): void => {
      if (hitFired) return
      hitFired = true
      opts.onCue?.('hit')
      if (!instant) {
        if (style.shot === null && fromPos) vfx.combat.muzzle(style.muzzle, fromPos, toPos)
        vfx.combat.impact(style.impact, toPos, dir, Boolean(p.defenderDies))
        this.triggerScreenShake((p.defenderDies ? 0.2 : 0.11) * style.weight)
      }
      if (cityHit) er.cities.hit(p.to)
      if (cityHit || opts.cityHeld) er.cities.release(p.to)
      if (dmgDef > 0) vfx.spawnDamageNumber(toPos, dmgDef, 'defender')
      const chain: Promise<void>[] = []
      if (defId) {
        let d = er.playUnitAnimation(defId, 'hit', { toward: fromPos })
        if (p.defenderDies) d = d.then(() => die(defId, defUnit, p.attackerDies ? null : atkId, atkUnit))
        chain.push(d)
      }
      if (atkId && (dmgAtk > 0 || p.attackerDies)) {
        // Contra-ataque: entra na fila do atacante e toca quando a estocada dele termina
        let a = er.playUnitAnimation(atkId, 'hit', {
          toward: toPos,
          onStart: () => {
            if (dmgAtk > 0) vfx.spawnDamageNumber(er.getUnitWorldPosition(atkId) ?? fromPos ?? toPos, dmgAtk, 'attacker')
          },
        })
        if (p.attackerDies) a = a.then(() => die(atkId, atkUnit, p.defenderDies ? null : defId, defUnit))
        chain.push(a)
      } else if (dmgAtk > 0 && fromPos) {
        vfx.spawnDamageNumber(fromPos, dmgAtk, 'attacker')
      }
      void Promise.all(chain).then(() => resolveHit())
    }
    const fire = (): void => {
      if (style.shot) opts.onCue?.('shot')
      if (instant || !fromPos || !style.shot) {
        onHit()
        return
      }
      vfx.combat.muzzle(style.muzzle, fromPos, toPos)
      vfx.combat.shoot(style.shot, fromPos, toPos, onHit)
    }

    const attackDone = atkId
      ? er.playUnitAnimation(atkId, 'attack', { gesture: style.gesture, toward: toPos, onImpact: fire })
      : Promise.resolve().then(fire)
    // Rede de segurança: nunca deixa a UI esperando um impacto que não veio
    this.after(4, onHit)
    return Promise.all([attackDone, hitDone]).then(() => undefined)
  }

  private hoverTile(coord: AxialCoord | null): void {
    const tiles = this.lastSyncArgs?.state.tiles
    this.mapMesh.setHoveredTile((coord && tiles?.[coordKey(coord)]) || null)
  }

  /** O passo pousou: poeira em terra, respingo na água. */
  private landUnit(id: string, pos: THREE.Vector3): void {
    if (this.animationSpeed === 0) return
    const ctx = this.lastSyncArgs
    const unit = ctx?.state.units[id]
    this.vfxSystem.spawnLandingDust(pos, Boolean(unit && ctx?.data.units[unit.defId]?.naval))
  }

  private nudge: { x: number; z: number; t: number } | null = null

  /** Enquadra de leve o combate do jogador: um desvio que vai e volta, sem mexer no alvo real da câmera. */
  private nudgeCamera(a: THREE.Vector3, b: THREE.Vector3): void {
    if (prefersReducedMotion()) return
    const x = ((a.x + b.x) / 2 - this.target.x) * NUDGE_FRACTION
    const z = ((a.z + b.z) / 2 - this.target.z) * NUDGE_FRACTION
    const k = Math.min(1, NUDGE_MAX / Math.max(1e-4, Math.hypot(x, z)))
    this.nudge = { x: x * k, z: z * k, t: 0 }
  }

  /** Força atual do enquadramento (0 a 1): sobe rápido, segura e volta. */
  private nudgeAmount(): number {
    if (!this.nudge) return 0
    const t = this.nudge.t
    return t < 0.25 ? easeInOutCubic(t / 0.25) : t < 0.6 ? 1 : easeInOutCubic(1 - (t - 0.6) / 0.4)
  }

  /** Qualquer gesto do jogador na câmera tem prioridade: o enquadramento só termina de voltar. */
  private releaseNudge(): void {
    if (!this.nudge) return
    const k = this.nudgeAmount()
    if (this.nudge.t < 0.6) {
      this.nudge.x *= k
      this.nudge.z *= k
      this.nudge.t = 0.6
    }
  }

  /** Agenda `fn` para daqui a `seconds` no relógio de animação (respeita a velocidade; 0 roda na hora). */
  private after(seconds: number, fn: () => void): void {
    if (this.animationSpeed === 0) {
      fn()
      return
    }
    this.timers.push({ t: seconds, fn })
  }

  private flushTimers(): void {
    const pending = this.timers
    this.timers = []
    for (const tm of pending) tm.fn()
  }

  start(): void {
    this.lastTime = performance.now()
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop)
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000))
      this.lastTime = now
      this.elapsed += dt

      this.fpsSamples.push(1 / dt)
      if (this.fpsSamples.length > 30) this.fpsSamples.shift()
      this.currentFps = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length

      // Resolução dinâmica: se FPS médio < 40 por 2s, reduz pixelRatio em 0.25 até 1.0 e depois cai para 'baixa'
      if (this.qualityWarmupSec > 0) {
        this.qualityWarmupSec = Math.max(0, this.qualityWarmupSec - dt)
      } else if (this.fpsSamples.length >= 20) {
        this.postPipeline.stepAdaptivePerformance(this.currentFps, dt)
        if (this.currentFps < 38 && this.currentPixelRatio > 1.001) {
          this.lowFpsDuration += dt
          if (this.lowFpsDuration >= 2.0) {
            this.lowFpsDuration = 0
            this.fpsSamples = []
            this.currentPixelRatio = Math.max(1.0, Math.round((this.currentPixelRatio - 0.25) * 100) / 100)
            this.renderer.setPixelRatio(this.currentPixelRatio)
            this.postPipeline.setSize(window.innerWidth, window.innerHeight, this.currentPixelRatio)
            this.qualityWarmupSec = 1.2
          }
        } else if (this.currentFps >= 42) {
          this.lowFpsDuration = Math.max(0, this.lowFpsDuration - dt * 0.5)
        }
      }

      this.handleKeyboardPan(dt)

      // Zoom com inércia: a roda dá um impulso que decai exponencialmente
      let cameraDirty = false
      if (Math.abs(this.zoomVelocity) > 0.02) {
        const next = this.distance + this.zoomVelocity * dt
        this.distance = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next))
        if (this.distance !== next) this.zoomVelocity = 0
        else this.zoomVelocity *= Math.exp(-ZOOM_DAMPING * dt)
        cameraDirty = true
      } else {
        this.zoomVelocity = 0
      }

      // Arrasto com inércia: solta e desliza até parar; foco ou teclado interrompem
      if (!this.isDragging && this.panVelocity.lengthSq() > 0) {
        if (this.focusTween || this.panVelocity.length() < 0.08) this.panVelocity.set(0, 0, 0)
        else {
          this.target.addScaledVector(this.panVelocity, dt)
          this.panVelocity.multiplyScalar(Math.exp(-PAN_DAMPING * dt))
          this.clampTarget()
          cameraDirty = true
        }
      }

      const tw = this.focusTween
      if (tw) {
        // Foco com easing cúbico (entra e sai suave) em tempo real
        tw.t = Math.min(1, tw.t + dt / tw.dur)
        const e = easeInOutCubic(tw.t)
        this.target.lerpVectors(tw.from, tw.to, e)
        if (tw.toDist !== tw.fromDist) this.distance = tw.fromDist + (tw.toDist - tw.fromDist) * e
        this.clampTarget()
        cameraDirty = true
        if (tw.t >= 1) this.cancelFocusTween()
      }
      if (this.nudge) {
        this.nudge.t += (dt * Math.max(0.5, this.animationSpeed || 1)) / NUDGE_S
        if (this.nudge.t >= 1) this.nudge = null
        cameraDirty = true
      }
      if (this.shakeIntensity > 0.002) {
        this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4)
        cameraDirty = true
      }
      if (cameraDirty) this.updateCameraTransform()

      const animDt = dt * (this.animationSpeed > 0 ? this.animationSpeed : 0.25)
      if (this.timers.length > 0) {
        const due: Array<() => void> = []
        this.timers = this.timers.filter(tm => {
          tm.t -= animDt
          if (tm.t > 0) return true
          due.push(tm.fn)
          return false
        })
        for (const fn of due) fn()
      }
      this.mapMesh.updateAnimation(animDt)
      this.cloudSystem.update(animDt)
      this.vfxSystem.update(animDt)
      this.entityRenderer.update(animDt, this.elapsed * (this.animationSpeed || 0), this.camera)
      this.renderer.info.reset()
      this.postPipeline.holdMotionBlur(this.shakeIntensity > 0.002)
      this.postPipeline.render(dt)
      for (const listener of this.frameListeners) {
        listener()
      }
    }
    this.rafId = requestAnimationFrame(loop)
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId)
    this.cancelFocusTween()
    this.flushTimers()
    this.cancelEnvironment()
    this.postPipeline.dispose()
    this.cloudSystem.dispose()
    this.vfxSystem.dispose()
    this.gltfLibrary.dispose()
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose()
      this.envRenderTarget = null
    }
    this.renderer.dispose()
  }

  private createTropicalEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    pmrem.compileEquirectangularShader()
    const envScene = new THREE.Scene()
    envScene.background = new THREE.Color('#d8e6ee')

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#b4dcf7', side: THREE.BackSide }),
    )
    const groundBounce = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ color: '#586942', side: THREE.DoubleSide }),
    )
    groundBounce.rotation.x = -Math.PI / 2
    groundBounce.position.y = -4

    const sunCard = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ color: '#ffd9a0', side: THREE.DoubleSide }),
    )
    sunCard.position.set(-12, 8.5, 8)
    sunCard.lookAt(0, 0, 0)

    const skyFillCard = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 12),
      new THREE.MeshBasicMaterial({ color: '#9cd0f5', side: THREE.DoubleSide }),
    )
    skyFillCard.position.set(12, 8, -8)
    skyFillCard.lookAt(0, 0, 0)

    envScene.add(skyDome, groundBounce, sunCard, skyFillCard)
    const rt = pmrem.fromScene(envScene, 0.04)
    skyDome.geometry.dispose()
    ;(skyDome.material as THREE.Material).dispose()
    groundBounce.geometry.dispose()
    ;(groundBounce.material as THREE.Material).dispose()
    sunCard.geometry.dispose()
    ;(sunCard.material as THREE.Material).dispose()
    skyFillCard.geometry.dispose()
    ;(skyFillCard.material as THREE.Material).dispose()
    pmrem.dispose()
    return rt
  }

  private handleKeyboardPan(dt: number): void {
    const speed = this.distance * 0.85 * dt
    let moved = false
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))

    if (this.activeKeys.has('KeyW') || this.activeKeys.has('ArrowUp')) {
      this.target.addScaledVector(forward, speed)
      moved = true
    }
    if (this.activeKeys.has('KeyS') || this.activeKeys.has('ArrowDown')) {
      this.target.addScaledVector(forward, -speed)
      moved = true
    }
    if (this.activeKeys.has('KeyD') || this.activeKeys.has('ArrowRight')) {
      this.target.addScaledVector(right, speed)
      moved = true
    }
    if (this.activeKeys.has('KeyA') || this.activeKeys.has('ArrowLeft')) {
      this.target.addScaledVector(right, -speed)
      moved = true
    }
    if (this.activeKeys.has('KeyQ')) {
      this.yaw = Math.max(-0.9, Math.min(0.9, this.yaw - 1.15 * dt))
      moved = true
    }
    if (this.activeKeys.has('KeyE')) {
      this.yaw = Math.max(-0.9, Math.min(0.9, this.yaw + 1.15 * dt))
      moved = true
    }
    if (this.activeKeys.has('Equal') || this.activeKeys.has('NumpadAdd')) {
      this.distance = Math.max(6, this.distance - 16 * dt)
      moved = true
    }
    if (this.activeKeys.has('Minus') || this.activeKeys.has('NumpadSubtract')) {
      this.distance = Math.min(38, this.distance + 16 * dt)
      moved = true
    }
    if (moved) {
      this.cancelFocusTween()
      this.releaseNudge()
      this.clampTarget()
      this.updateCameraTransform()
    }
  }

  private clampTarget(): void {
    this.target.x = Math.max(this.mapBounds.minX - 2, Math.min(this.mapBounds.maxX + 2, this.target.x))
    this.target.z = Math.max(this.mapBounds.minZ - 2, Math.min(this.mapBounds.maxZ + 2, this.target.z))
    if (this.callbacks.onCameraRegionChange) {
      const span = Math.max(1, this.mapBounds.maxZ - this.mapBounds.minZ)
      const normY = (this.target.z - this.mapBounds.minZ) / span
      this.callbacks.onCameraRegionChange(Math.max(0, Math.min(1, normY)))
    }
  }

  private updateCameraTransform(): void {
    const lean = this.nudgeAmount()
    const dist = this.distance * (1 - NUDGE_ZOOM * lean)
    const eye = this.eyeTmp.copy(this.target)
    if (this.nudge) {
      eye.x += this.nudge.x * lean
      eye.z += this.nudge.z * lean
    }
    const horiz = Math.cos(this.pitch) * dist
    const vert = Math.sin(this.pitch) * dist
    const sx = this.shakeIntensity > 0.002 ? (Math.random() - 0.5) * this.shakeIntensity : 0
    const sz = this.shakeIntensity > 0.002 ? (Math.random() - 0.5) * this.shakeIntensity : 0

    this.camera.position.set(eye.x + Math.sin(this.yaw) * horiz + sx, eye.y + vert, eye.z + Math.cos(this.yaw) * horiz + sz)
    this.camera.lookAt(eye)
    this.skyDome.position.copy(this.camera.position)
    // A bruma começa atrás do que o jogador está olhando: afastar o zoom não lava o tabuleiro
    const fog = this.scene.fog as THREE.Fog
    fog.near = dist * 1.15 + 5
    fog.far = fog.near + 42 + dist * 1.8
    this.fillLight.position.set(
      this.target.x - SUN_OFFSET.x * 0.85,
      16,
      this.target.z - SUN_OFFSET.z * 0.85,
    )
    this.rimLight.position.set(
      this.target.x + SUN_OFFSET.z * 0.8,
      12,
      this.target.z - SUN_OFFSET.x * 0.8,
    )
    this.updateShadowFrustum(false)
    this.emitCameraBoundsIfChanged()
  }

  private updateShadowFrustum(force: boolean): void {
    // Ajusta frustum da sombra apenas ao trecho visível do mapa (+ pequena margem para sombras longas)
    const view = this.getCameraViewBounds()
    const pad = 3.2
    const visMinX = Math.max(this.mapBounds.minX - 2, view.minX - pad)
    const visMaxX = Math.min(this.mapBounds.maxX + 2, view.maxX + pad)
    const visMinZ = Math.max(this.mapBounds.minZ - 2, view.minZ - pad)
    const visMaxZ = Math.min(this.mapBounds.maxZ + 2, view.maxZ + pad)

    const validX = visMaxX > visMinX
    const validZ = visMaxZ > visMinZ
    const cx = validX ? (visMinX + visMaxX) * 0.5 : this.target.x
    const cz = validZ ? (visMinZ + visMaxZ) * 0.5 : this.target.z
    const halfSpanX = validX ? (visMaxX - visMinX) * 0.5 : this.distance * 0.65
    const halfSpanZ = validZ ? (visMaxZ - visMinZ) * 0.5 : this.distance * 0.65
    const d = Math.max(9.5, Math.min(24, Math.max(halfSpanX, halfSpanZ) * 1.05))

    // Passo de um texel do mapa: arrastar a câmera não faz a borda das sombras ferver
    const texel = (2 * this.lastShadowD) / this.sunLight.shadow.mapSize.width || 0.01
    this.shadowCenterTmp.set(Math.round(cx / texel) * texel, 0, Math.round(cz / texel) * texel)
    this.sunLight.target.position.copy(this.shadowCenterTmp)
    this.sunLight.target.updateMatrixWorld()
    this.sunLight.position.copy(this.shadowCenterTmp).add(SUN_OFFSET)

    if (!force && Math.abs(d - this.lastShadowD) <= 0.6) return
    this.lastShadowD = d
    this.sunLight.shadow.camera.left = -d
    this.sunLight.shadow.camera.right = d
    this.sunLight.shadow.camera.top = d
    this.sunLight.shadow.camera.bottom = -d
    this.sunLight.shadow.camera.updateProjectionMatrix()
  }

  private emitCameraBoundsIfChanged(): void {
    if (!this.callbacks.onCameraBoundsChange) return
    const next = this.getCameraViewBounds()
    const prev = this.lastEmittedBounds
    if (
      prev &&
      Math.abs(next.minX - prev.minX) < 0.15 &&
      Math.abs(next.maxX - prev.maxX) < 0.15 &&
      Math.abs(next.minZ - prev.minZ) < 0.15 &&
      Math.abs(next.maxZ - prev.maxZ) < 0.15
    ) {
      return
    }
    this.lastEmittedBounds = next
    this.callbacks.onCameraBoundsChange(next)
  }

  private pickHexAt(clientX: number, clientY: number): AxialCoord | null {
    const rect = this.canvas.getBoundingClientRect()
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointerNdc, this.camera)
    const entityHit = this.entityRenderer.pickEntityCoord(this.raycaster)
    if (entityHit) return entityHit
    const targets = this.mapMesh.getRaycastTargets()
    if (targets.length === 0) return null
    const hits = this.raycaster.intersectObjects(targets, false)
    if (hits.length === 0) return null
    return this.mapMesh.getCoordFromRaycastHit(hits[0]!)
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(window.innerWidth, window.innerHeight)
      this.postPipeline.setSize(window.innerWidth, window.innerHeight, this.currentPixelRatio)
      this.emitCameraBoundsIfChanged()
    })

    window.addEventListener('keydown', e => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      this.activeKeys.add(e.code)
    })
    window.addEventListener('keyup', e => {
      this.activeKeys.delete(e.code)
    })

    // Sempre bloquear menu de contexto no canvas para que o botão direito controle as unidades com precisão
    this.canvas.addEventListener('contextmenu', e => e.preventDefault())

    this.canvas.addEventListener('pointerdown', e => {
      this.activeButton = e.button
      this.dragMoved = false
      this.panVelocity.set(0, 0, 0)
      this.panStamp = performance.now()
      this.downPointer = { x: e.clientX, y: e.clientY }
      this.lastPointer = { x: e.clientX, y: e.clientY }
      if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
        this.isRotating = true
      } else if (e.button === 0) {
        this.isDragging = true
      }
    })

    window.addEventListener('pointermove', e => {
      const dx = e.clientX - this.lastPointer.x
      const dy = e.clientY - this.lastPointer.y
      if (this.isDragging || this.isRotating) {
        const totalDist = Math.hypot(e.clientX - this.downPointer.x, e.clientY - this.downPointer.y)
        if (totalDist > 6) this.dragMoved = true
      }

      // Só gira a câmera se realmente arrastou > 6px (clique direito curto move unidade sem tremer a câmera!)
      if (this.isRotating && this.dragMoved) {
        this.cancelFocusTween()
        this.releaseNudge()
        this.yaw = Math.max(-0.9, Math.min(0.9, this.yaw - dx * 0.005))
        this.pitch = Math.max(0.52, Math.min(1.22, this.pitch + dy * 0.004))
        this.updateCameraTransform()
      } else if (this.isDragging && this.dragMoved) {
        this.cancelFocusTween()
        this.releaseNudge()
        const panScale = this.distance * 0.0018
        const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
        const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
        this.target.addScaledVector(right, -dx * panScale)
        this.target.addScaledVector(forward, dy * panScale)
        // Velocidade do arrasto, para a câmera deslizar ao soltar
        const now = performance.now()
        const dtMove = Math.max(8, now - this.panStamp) / 1000
        this.panStamp = now
        const pull = this.panTmp.copy(right).multiplyScalar(-dx * panScale).addScaledVector(forward, dy * panScale).divideScalar(dtMove)
        this.panVelocity.lerp(pull.clampLength(0, this.distance * 1.6), 0.45)
        this.clampTarget()
        this.updateCameraTransform()
      } else if (!this.isDragging && !this.isRotating && this.callbacks.onHexHover) {
        if (e.target === this.canvas) {
          const hovered = this.pickHexAt(e.clientX, e.clientY)
          this.hoverTile(hovered)
          this.callbacks.onHexHover(hovered, { x: e.clientX, y: e.clientY })
        } else if (!(e.target instanceof Element && e.target.closest('.city-world-plate[data-city-owner="other"]'))) {
          this.hoverTile(null)
          this.callbacks.onHexHover(null)
        }
      }
      this.lastPointer = { x: e.clientX, y: e.clientY }
    })

    this.canvas.addEventListener('pointerleave', () => {
      this.hoverTile(null)
      if (this.callbacks.onHexHover) this.callbacks.onHexHover(null)
    })

    window.addEventListener('pointerup', e => {
      if (!this.dragMoved && this.activeButton >= 0) {
        const picked = this.pickHexAt(e.clientX, e.clientY)
        if (picked) {
          if (e.button === 2 && this.callbacks.onHexRightClick) {
            this.callbacks.onHexRightClick(picked)
          } else if (e.button === 0) {
            this.callbacks.onHexClick(picked, e.pointerType)
          }
        }
      }
      // Parou antes de soltar, ou pediu menos movimento: a câmera fica onde está
      if (!this.isDragging || !this.dragMoved || performance.now() - this.panStamp > 70 || prefersReducedMotion()) {
        this.panVelocity.set(0, 0, 0)
      }
      this.isDragging = false
      this.isRotating = false
      this.activeButton = -1
    })

    this.canvas.addEventListener('wheel', e => {
      e.preventDefault()
      // Impulso na velocidade do zoom; o deslocamento total continua sendo deltaY * 0.014
      this.releaseNudge()
      if (this.focusTween && this.focusTween.toDist !== this.focusTween.fromDist) this.cancelFocusTween()
      const impulse = e.deltaY * 0.014 * ZOOM_DAMPING
      this.zoomVelocity = Math.max(-70, Math.min(70, this.zoomVelocity + impulse))
    }, { passive: false })

    // Pinch zoom em telas sensíveis ao toque
    this.canvas.addEventListener('touchstart', e => {
      if (e.touches.length === 2) {
        const a = e.touches[0]!
        const b = e.touches[1]!
        this.pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      }
    }, { passive: true })

    this.canvas.addEventListener('touchmove', e => {
      if (e.touches.length === 2) {
        const a = e.touches[0]!
        const b = e.touches[1]!
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        if (this.pinchDist > 0) {
          this.distance = Math.max(6, Math.min(38, this.distance - (d - this.pinchDist) * 0.05))
          this.updateCameraTransform()
        }
        this.pinchDist = d
      }
    }, { passive: true })
  }
}
