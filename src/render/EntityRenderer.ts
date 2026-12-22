import * as THREE from 'three'
import { axialToWorld, coordKey, hexKey, hexNeighbors, worldToAxial } from '../core/hex'
import type { AxialCoord } from '../core/hex'
import type { CityState, GameData, GameState, MapGiftKind, UnitDef, UnitState } from '../core/types'
import { HEX_RADIUS, MapMesh } from './MapMesh'
import { CityKit } from './CityKit'
import { getUnitModelIdleYaw, resolveUnitModelId, UnitModelLibrary } from './UnitModels'
import type { UnitModelId, UnitModelTemplate } from './UnitModels'
import {
  CITY_MAIN_HEIGHT_CAPITAL,
  CITY_MAIN_HEIGHT_TOWN,
  CITY_MAIN_Z,
  CITY_PLAZA_HEIGHT,
  CITY_PLAZA_RADIUS,
  CITY_WALLED_FORT_LEVEL,
  CITY_WALLED_SHRINK,
  getCityPresentationTransform,
  getUnitHexOffset,
  getUnitHexScale,
  getUnitHpVisual,
  UNIT_BASE_DISC_RADIUS,
  UNIT_BASE_RIM_COLOR,
  UNIT_HP_COLORS,
  UNIT_MAX_FOOTPRINT_RADIUS,
  UNIT_MODEL_SCALE,
} from './unitPresentation'

export interface ManifestEntry {
  source: string
  scale?: number
  rotationY?: number
  animations?: Record<string, string>
}

export interface AssetManifest {
  version: number
  models: Record<string, ManifestEntry>
  audio: Record<string, { source: string; loop?: boolean; volume?: number }>
}

export type UnitAnimation = 'attack' | 'shoot' | 'hit' | 'die'

export interface UnitAnimationOptions {
  /** Ponto do mundo para onde a unidade se vira (alvo do golpe ou origem do dano) */
  readonly toward?: THREE.Vector3 | null
  /** Disparado no quadro de impacto do golpe (ou do disparo, em 'shoot') */
  readonly onImpact?: () => void
  /** Disparado quando a animação chega à frente da fila e começa a tocar */
  readonly onStart?: () => void
}

/** Tempos do golpe em segundos (velocidade 1): antecipação 120 ms, estocada, hitstop 60 ms, recuo/flash 120 ms, morte 500 ms. */
const ANTICIPATION_S = 0.12
const LUNGE_S = 0.08
const HITSTOP_S = 0.06
const RETURN_S = 0.18
const RECOIL_S = 0.12
const DEATH_S = 0.5
const ATTACK_TOTAL_S = ANTICIPATION_S + LUNGE_S + HITSTOP_S + RETURN_S
const HIT_TOTAL_S = HITSTOP_S + RECOIL_S
const SHOOT_TOTAL_S = 0.36
const FLASH_COLOR = new THREE.Color('#ff2a2a')
/** Pico do emissivo no golpe: acima disso o vermelho estoura para rosa-branco no tone mapping */
const FLASH_INTENSITY = 1.05
/** Altura do topo do disco de base, onde o modelo fica apoiado */
const MODEL_BASE_Y = 0.07
/** Folga entre o topo do modelo e a barra de vida */
const HP_BAR_GAP = 0.17
/** Segundos parada antes de a peça voltar à pose de descanso */
const REST_TURN_DELAY = 0.7

interface UnitAction {
  kind: UnitAnimation
  t: number
  duration: number
  dirX: number
  dirZ: number
  hasDir: boolean
  started: boolean
  impactFired: boolean
  toward: THREE.Vector3 | null
  onImpact?: () => void
  onStart?: () => void
  resolve: () => void
}

interface FlashMaterial {
  mat: THREE.MeshStandardMaterial
  emissive: THREE.Color
  intensity: number
}

/** Miniatura GLB montada numa unidade: malhas próprias, geometria e material do modelo compartilhados. */
interface GlbMount {
  meshes: THREE.Mesh[]
  shared: THREE.Material[]
  /** Cópia do material só desta unidade, criada no primeiro flash ou esmaecimento */
  own: Array<THREE.Material | null>
}

/** O que `createUnitEntity` monta; o resto de VisualEntity é estado de animação. */
interface UnitBuild {
  group: THREE.Group
  bodyGroup: THREE.Group
  modelGroup: THREE.Group
  statusRing: THREE.Mesh
  hpBarBg: THREE.Mesh
  hpBarFill: THREE.Mesh
  fortShield: THREE.Mesh
  contactShadow: THREE.Mesh
  flashMats: FlashMaterial[]
  fadeMats: Array<{ mat: THREE.Material; opacity: number; transparent: boolean }>
  /** Altura do topo do modelo acima da base da unidade */
  modelTop: number
  /** Modelo GLB desejado (null = só procedural); `glb` fica null enquanto o arquivo não chega */
  modelId: UnitModelId | null
  glb: GlbMount | null
  /** defId + dono: se mudar (evolução, captura), a miniatura é refeita */
  identity: string
}

interface VisualEntity extends UnitBuild {
  flashK: number
  fadeAlpha: number
  coord: AxialCoord
  baseY: number
  unitScale: number
  targetPos: THREE.Vector3
  targetYaw: number
  /** Giro de descanso (0 = de frente para a câmera padrão); a peça volta a ele depois de agir */
  restYaw: number
  /** Segundos parada desde a última ação ou caminhada */
  idleAge: number
  /** Pontos do caminho ainda por percorrer (o último é a posição final dentro do hexágono) */
  waypoints: THREE.Vector3[]
  segFrom: THREE.Vector3
  segT: number
  segDur: number
  walkResolvers: Array<() => void>
  actions: UnitAction[]
  pendingDeath: boolean
  pendingDeathAge: number
  lastHpRatio: number
  lastHpColor: string
  lastFortified: boolean
  lastReady: boolean
}

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t))
  return 1 - u * u * u
}

function easeInCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t))
  return u * u * u
}

/**
 * Renderiza unidades, heróis, cidades, distritos, povos livres e encantados
 * com geometria low-poly estilizada em escala de maquete, sombras reais,
 * rotação de marcha, barra de vida 3D e indicador visual de fortificação.
 */
export class EntityRenderer {
  readonly group = new THREE.Group()
  private manifest: AssetManifest | null = null
  private unitVisuals = new Map<string, VisualEntity>()
  private cityGroup = new THREE.Group()
  private unitGroup = new THREE.Group()
  private extrasGroup = new THREE.Group()
  private enchantedMeshes: Array<{ group: THREE.Group; baseY: number; phase: number }> = []
  private animatedFlags: Array<{ mesh: THREE.Object3D; baseRotY: number; phase: number }> = []
  private animatedBoats: Array<{ group: THREE.Group; baseY: number; phase: number }> = []
  private contactShadowTex: THREE.CanvasTexture | null = null
  private contactShadowGeo = new THREE.PlaneGeometry(1, 1)
  private giftMeshes: Array<{
    group: THREE.Group
    orb: THREE.Mesh
    halo: THREE.Mesh
    orbBaseY: number
    phase: number
  }> = []
  private staticPickTargets: Array<{ coord: AxialCoord; center: THREE.Vector3; radius: number }> = []
  private pickSphereTmp = new THREE.Sphere()
  private pickHitTmp = new THREE.Vector3()
  private instant = false
  private cityKit = new CityKit()
  private unitModels = new UnitModelLibrary()
  private mapMeshRef: MapMesh | null = null
  /** Hexágonos de atores fixos (povos livres, acampamentos, encantados) onde a mata abre espaço */
  private staticClearKeys = new Set<string>()
  /** Hexágonos de cidade à vista: entram nas clareiras para o vizinho da frente não tapar a base */
  private cityClearKeys = new Set<string>()
  private clearKeysTmp = new Set<string>()
  private clearingsDirty = false
  private pendingPaths = new Map<string, AxialCoord[]>()
  private pendingMoveResolvers = new Map<string, { resolve: () => void; age: number }>()

  constructor() {
    this.group.add(this.cityGroup, this.extrasGroup, this.unitGroup)
    this.unitModels.onModelReady = id => this.onUnitModelReady(id)
  }

  /** Carrega os edifícios KayKit das cidades em segundo plano; `onReady` só dispara se tudo chegou. */
  preloadCityKit(onReady?: () => void): void {
    void this.cityKit.preload().then(ok => {
      if (ok) onReady?.()
    })
  }

  /** `true` = velocidade de animação 0: todo movimento, golpe e morte aplicam o estado final direto. */
  setInstant(instant: boolean): void {
    this.instant = instant
    if (instant) this.flushAnimations()
  }

  isInstant(): boolean {
    return this.instant
  }

  hasUnitVisual(unitId: string): boolean {
    return this.unitVisuals.has(unitId)
  }

  setManifest(manifest: AssetManifest): void {
    this.manifest = manifest
  }

  getUnitWorldPosition(unitId: string): THREE.Vector3 | null {
    const v = this.unitVisuals.get(unitId)
    return v ? v.group.position.clone() : null
  }

  pickEntityCoord(raycaster: THREE.Raycaster): AxialCoord | null {
    let bestCoord: AxialCoord | null = null
    let bestDistSq = Infinity
    const origin = raycaster.ray.origin

    // Prioridade para unidades (corpo 3D erguido acima do hexágono)
    for (const v of this.unitVisuals.values()) {
      if (v.pendingDeath) continue
      const pickR = Math.max(0.5, Math.min(0.68, v.modelTop * 0.6))
      this.pickSphereTmp.center.set(v.group.position.x, v.group.position.y + (pickR - 0.06) * v.unitScale, v.group.position.z)
      this.pickSphereTmp.radius = pickR * v.unitScale
      if (raycaster.ray.intersectSphere(this.pickSphereTmp, this.pickHitTmp)) {
        const d2 = origin.distanceToSquared(this.pickHitTmp)
        if (d2 < bestDistSq) {
          bestDistSq = d2
          bestCoord = v.coord
        }
      }
    }

    for (const t of this.staticPickTargets) {
      this.pickSphereTmp.center.copy(t.center)
      this.pickSphereTmp.radius = t.radius
      if (raycaster.ray.intersectSphere(this.pickSphereTmp, this.pickHitTmp)) {
        const d2 = origin.distanceToSquared(this.pickHitTmp)
        if (d2 < bestDistSq) {
          bestDistSq = d2
          bestCoord = t.coord
        }
      }
    }

    return bestCoord
  }

  sync(state: GameState, viewerPlayerId: string, data: GameData, mapMesh: MapMesh): void {
    const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
    const fog = viewer?.fog ?? {}
    const visibleUnitsByCoord = new Map<string, UnitState[]>()
    for (const unit of Object.values(state.units)) {
      const k = coordKey(unit.coord)
      const vis = fog[k] ?? 0
      if (vis < 2 && unit.ownerId !== viewerPlayerId) continue
      const list = visibleUnitsByCoord.get(k)
      if (list) list.push(unit)
      else visibleUnitsByCoord.set(k, [unit])
    }
    for (const list of visibleUnitsByCoord.values()) {
      list.sort((a, b) => {
        if (a.isHero !== b.isHero) return a.isHero ? 1 : -1
        return a.id.localeCompare(b.id)
      })
    }
    const cityCoords = new Set<string>(Object.values(state.cities).map(c => coordKey(c.coord)))

    this.staticPickTargets = []
    this.mapMeshRef = mapMesh
    this.clearingsDirty = true
    this.syncCities(state, fog, data, mapMesh, visibleUnitsByCoord)
    this.syncUnits(state, viewerPlayerId, data, mapMesh, visibleUnitsByCoord, cityCoords)
    this.syncExtras(state, fog, data, mapMesh)
  }

  /**
   * Registra o caminho (hexágono a hexágono, origem incluída) que a unidade vai percorrer no próximo `sync`.
   * A Promise resolve quando a caminhada termina (ou na hora, se a unidade não está em cena ou a velocidade é 0).
   */
  moveUnitAlongPath(unitId: string, path: readonly AxialCoord[]): Promise<void> {
    const v = this.unitVisuals.get(unitId)
    if (!v || this.instant || path.length < 2) {
      if (path.length >= 2 && v) this.pendingPaths.set(unitId, path.map(c => ({ q: c.q, r: c.r })))
      return Promise.resolve()
    }
    this.pendingPaths.set(unitId, path.map(c => ({ q: c.q, r: c.r })))
    this.pendingMoveResolvers.get(unitId)?.resolve()
    return new Promise<void>(resolve => {
      this.pendingMoveResolvers.set(unitId, { resolve, age: 0 })
    })
  }

  /**
   * Enfileira uma animação na unidade e devolve uma Promise que resolve ao terminar.
   * 'die' remove a entidade da cena no fim (tomba, afunda e esmaece em 500 ms).
   */
  playUnitAnimation(unitId: string, anim: UnitAnimation, opts: UnitAnimationOptions = {}): Promise<void> {
    const v = this.unitVisuals.get(unitId)
    if (!v) {
      opts.onStart?.()
      opts.onImpact?.()
      return Promise.resolve()
    }
    if (anim === 'die') {
      v.pendingDeath = true
      v.pendingDeathAge = 0
    }
    if (this.instant) {
      opts.onStart?.()
      opts.onImpact?.()
      if (anim === 'die') this.removeUnitVisual(unitId)
      return Promise.resolve()
    }
    return new Promise<void>(resolve => {
      const duration =
        anim === 'attack' ? ATTACK_TOTAL_S : anim === 'shoot' ? SHOOT_TOTAL_S : anim === 'hit' ? HIT_TOTAL_S : DEATH_S
      v.actions.push({
        kind: anim,
        t: 0,
        duration,
        dirX: 0,
        dirZ: 1,
        hasDir: false,
        started: false,
        impactFired: false,
        toward: opts.toward ? opts.toward.clone() : null,
        onImpact: opts.onImpact,
        onStart: opts.onStart,
        resolve,
      })
    })
  }

  /** Marca a unidade como morta em combate: o `sync` seguinte não a remove antes da animação de morte. */
  markUnitDying(unitId: string): void {
    const v = this.unitVisuals.get(unitId)
    if (!v) return
    if (this.instant) {
      this.removeUnitVisual(unitId)
      return
    }
    v.pendingDeath = true
    v.pendingDeathAge = 0
  }

  /**
   * Segura em cena uma unidade que já saiu do estado mas cujo golpe fatal só será tocado daqui a
   * `seconds` (fila de combates do turno da IA). Sem isso o corpo tombaria sozinho após 1,2 s.
   */
  holdUnitDying(unitId: string, seconds: number): void {
    const v = this.unitVisuals.get(unitId)
    if (!v) return
    if (this.instant) {
      this.removeUnitVisual(unitId)
      return
    }
    v.pendingDeath = true
    v.pendingDeathAge = Math.min(v.pendingDeathAge, -Math.max(0, seconds))
  }

  /** Compatibilidade com chamadas antigas: dispara a animação sem esperar o fim. */
  triggerUnitAnim(unitId: string, anim: UnitAnimation, lookAtWorldPos?: THREE.Vector3): void {
    void this.playUnitAnimation(unitId, anim, { toward: lookAtWorldPos ?? null })
  }

  private removeUnitVisual(unitId: string): void {
    const v = this.unitVisuals.get(unitId)
    if (!v) return
    for (const a of v.actions) a.resolve()
    v.actions = []
    for (const r of v.walkResolvers) r()
    v.walkResolvers = []
    this.unitGroup.remove(v.group)
    this.disposeUnitVisual(v)
    this.unitVisuals.delete(unitId)
    this.pendingPaths.delete(unitId)
    const pm = this.pendingMoveResolvers.get(unitId)
    if (pm) {
      pm.resolve()
      this.pendingMoveResolvers.delete(unitId)
    }
  }

  private disposeUnitVisual(v: VisualEntity): void {
    v.group.traverse(obj => {
      // Geometria e material das miniaturas GLB são do modelo, não da unidade
      if (!(obj instanceof THREE.Mesh) || obj.userData.sharedAsset) return
      if (obj.geometry !== this.contactShadowGeo) obj.geometry.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) (m as THREE.Material).dispose()
    })
    if (v.glb) {
      for (const own of v.glb.own) own?.dispose()
      v.glb.own = v.glb.own.map(() => null)
    }
  }

  /**
   * Flash e esmaecimento nas miniaturas GLB: o material é do modelo (compartilhado), então a unidade que
   * apanha ou morre troca para uma cópia só dela e volta ao compartilhado quando o efeito acaba.
   */
  private applyGlbOverride(v: VisualEntity): void {
    const glb = v.glb
    if (!glb) return
    const neutral = v.flashK <= 0.001 && v.fadeAlpha >= 0.999
    for (let i = 0; i < glb.meshes.length; i += 1) {
      const mesh = glb.meshes[i]!
      const shared = glb.shared[i]!
      if (neutral) {
        if (mesh.material !== shared) mesh.material = shared
        continue
      }
      let own = glb.own[i] ?? null
      if (!own) {
        own = shared.clone()
        glb.own[i] = own
      }
      if (own instanceof THREE.MeshStandardMaterial && shared instanceof THREE.MeshStandardMaterial) {
        own.emissive.copy(shared.emissive).lerp(FLASH_COLOR, v.flashK)
        own.emissiveIntensity = shared.emissiveIntensity + (FLASH_INTENSITY - shared.emissiveIntensity) * v.flashK
      }
      const fading = v.fadeAlpha < 0.999
      if (own.transparent !== fading) {
        own.transparent = fading
        own.needsUpdate = true
      }
      own.opacity = shared.opacity * v.fadeAlpha
      if (mesh.material !== own) mesh.material = own
    }
  }

  /** Recolhe os materiais próprios da unidade (disco, estandarte, miniatura procedural) para flash e fade. */
  private collectUnitMaterials(bodyGroup: THREE.Group): Pick<UnitBuild, 'flashMats' | 'fadeMats'> {
    const flashMats: FlashMaterial[] = []
    const fadeMats: Array<{ mat: THREE.Material; opacity: number; transparent: boolean }> = []
    const seenMats = new Set<THREE.Material>()
    bodyGroup.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      obj.raycast = () => {}
      if (obj.userData.sharedAsset) return
      const mat = obj.material as THREE.Material
      if (seenMats.has(mat)) return
      seenMats.add(mat)
      fadeMats.push({ mat, opacity: mat.opacity, transparent: mat.transparent })
      if (mat instanceof THREE.MeshStandardMaterial) {
        flashMats.push({ mat, emissive: mat.emissive.clone(), intensity: mat.emissiveIntensity })
      }
    })
    return { flashMats, fadeMats }
  }

  /** Põe a miniatura GLB no grupo do modelo e devolve a montagem. */
  private mountGlbModel(modelGroup: THREE.Group, template: UnitModelTemplate): GlbMount {
    const meshes = this.unitModels.instantiate(template)
    modelGroup.scale.setScalar(1)
    modelGroup.rotation.set(0, 0, 0)
    modelGroup.position.y = MODEL_BASE_Y
    for (const m of meshes) modelGroup.add(m)
    return { meshes, shared: template.parts.map(p => p.material), own: template.parts.map(() => null) }
  }

  /** Barra de vida e escudo de fortificação acompanham a altura do modelo em cena. */
  private layoutUnitIndicators(v: Pick<UnitBuild, 'hpBarBg' | 'fortShield' | 'modelTop'>): void {
    v.hpBarBg.position.set(0, v.modelTop + HP_BAR_GAP, 0)
    v.fortShield.position.set(0.5, Math.max(0.34, v.modelTop * 0.8), 0)
  }

  /** Um GLB chegou: troca a reserva procedural das unidades que o esperavam. */
  private onUnitModelReady(id: UnitModelId): void {
    const template = this.unitModels.get(id)
    if (!template) return
    for (const v of this.unitVisuals.values()) {
      if (v.modelId !== id || v.glb) continue
      for (const child of [...v.modelGroup.children]) {
        v.modelGroup.remove(child)
        child.traverse(obj => {
          if (!(obj instanceof THREE.Mesh)) return
          obj.geometry.dispose()
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const m of mats) (m as THREE.Material).dispose()
        })
      }
      v.glb = this.mountGlbModel(v.modelGroup, template)
      v.modelTop = MODEL_BASE_Y + template.height
      const mats = this.collectUnitMaterials(v.bodyGroup)
      v.flashMats = mats.flashMats
      v.fadeMats = mats.fadeMats
      this.layoutUnitIndicators(v)
      // A pose de descanso (3/4 para navio, canhão, arqueiro e cavaleiro) só vale para a miniatura GLB
      const wasResting = v.targetYaw === v.restYaw
      v.restYaw = getUnitModelIdleYaw(id)
      if (wasResting) v.targetYaw = v.restYaw
      // Se a troca cai no meio de um golpe ou de uma morte, o efeito em curso continua
      this.setFlash(v, v.flashK)
      this.setFade(v, v.fadeAlpha)
    }
  }

  /** Hexágonos com ator em cena (unidade onde ela está agora, não onde a regra já a pôs): a mata abre espaço. */
  private refreshVegetationClearings(): void {
    const mapMesh = this.mapMeshRef
    if (!mapMesh) return
    const keys = this.clearKeysTmp
    keys.clear()
    for (const k of this.staticClearKeys) keys.add(k)
    for (const k of this.cityClearKeys) keys.add(k)
    for (const v of this.unitVisuals.values()) {
      keys.add(coordKey(v.coord))
      if (v.waypoints.length > 0) {
        const c = worldToAxial(v.group.position.x, v.group.position.z, HEX_RADIUS)
        keys.add(hexKey(c.q, c.r))
      }
    }
    mapMesh.setVegetationClearings(keys)
  }

  /** Aplica o estado final de tudo que está em andamento (velocidade 0). */
  private flushAnimations(): void {
    for (const [id, v] of [...this.unitVisuals.entries()]) {
      if (v.pendingDeath) {
        this.removeUnitVisual(id)
        continue
      }
      for (const a of v.actions) {
        if (!a.started) a.onStart?.()
        if (!a.impactFired) a.onImpact?.()
        a.resolve()
      }
      v.actions = []
      v.waypoints = []
      v.group.position.copy(v.targetPos)
      for (const r of v.walkResolvers) r()
      v.walkResolvers = []
      this.resetBodyPose(v)
    }
    for (const pm of this.pendingMoveResolvers.values()) pm.resolve()
    this.pendingMoveResolvers.clear()
  }

  private resetBodyPose(v: VisualEntity): void {
    v.bodyGroup.position.set(0, 0, 0)
    v.bodyGroup.rotation.x = 0
    v.bodyGroup.rotation.z = 0
    v.bodyGroup.scale.setScalar(1)
    this.setFlash(v, 0)
  }

  private setFlash(v: VisualEntity, k: number): void {
    for (const f of v.flashMats) {
      f.mat.emissive.copy(f.emissive).lerp(FLASH_COLOR, k)
      f.mat.emissiveIntensity = f.intensity + (FLASH_INTENSITY - f.intensity) * k
    }
    v.flashK = k
    this.applyGlbOverride(v)
  }

  private setFade(v: VisualEntity, alpha: number): void {
    for (const f of v.fadeMats) {
      const transparent = alpha >= 0.999 ? f.transparent : true
      if (f.mat.transparent !== transparent) {
        // O shader opaco força alfa 1: a troca precisa recompilar para o esmaecimento aparecer
        f.mat.transparent = transparent
        f.mat.needsUpdate = true
      }
      f.mat.opacity = alpha >= 0.999 ? f.opacity : f.opacity * alpha
    }
    v.fadeAlpha = alpha
    this.applyGlbOverride(v)
  }

  /** Avança a animação da frente da fila; devolve true enquanto houver ação tocando. */
  private stepAction(id: string, v: VisualEntity, step: number): boolean {
    const a = v.actions[0]
    if (!a) return false
    if (!a.started) {
      a.started = true
      if (a.toward) {
        const dx = a.toward.x - v.group.position.x
        const dz = a.toward.z - v.group.position.z
        const len = Math.hypot(dx, dz)
        if (len > 0.05) {
          a.dirX = dx / len
          a.dirZ = dz / len
          a.hasDir = true
          // Quem apanha encara o agressor; quem golpeia encara o alvo
          v.targetYaw = Math.atan2(dx, dz)
        }
      }
      if (!a.hasDir) {
        a.dirX = Math.sin(v.targetYaw)
        a.dirZ = Math.cos(v.targetYaw)
      }
      if (a.kind === 'die') {
        v.hpBarBg.visible = false
        v.statusRing.visible = false
        v.fortShield.visible = false
      }
      a.onStart?.()
    }
    a.t += step
    const t = a.t
    // Deslocamento em espaço do grupo (bodyGroup.position não gira com o corpo)
    let offset = 0
    if (a.kind === 'attack') {
      const lungeReach = 0.44
      if (t < ANTICIPATION_S) {
        const p = easeOutCubic(t / ANTICIPATION_S)
        offset = -0.12 * p
        v.bodyGroup.scale.set(1 + 0.05 * p, 1 - 0.07 * p, 1 + 0.05 * p)
      } else if (t < ANTICIPATION_S + LUNGE_S) {
        const p = easeInCubic((t - ANTICIPATION_S) / LUNGE_S)
        offset = -0.12 + (lungeReach + 0.12) * p
        v.bodyGroup.scale.set(1 - 0.04 * p, 1 + 0.06 * p, 1 - 0.04 * p)
      } else if (t < ANTICIPATION_S + LUNGE_S + HITSTOP_S) {
        offset = lungeReach
      } else {
        const p = easeOutCubic((t - ANTICIPATION_S - LUNGE_S - HITSTOP_S) / RETURN_S)
        offset = lungeReach * (1 - p)
        v.bodyGroup.scale.setScalar(1)
      }
      if (!a.impactFired && t >= ANTICIPATION_S + LUNGE_S) {
        a.impactFired = true
        a.onImpact?.()
      }
    } else if (a.kind === 'shoot') {
      if (t < ANTICIPATION_S) {
        offset = -0.09 * easeOutCubic(t / ANTICIPATION_S)
      } else if (t < 0.18) {
        offset = -0.09 + 0.2 * easeInCubic((t - ANTICIPATION_S) / 0.06)
      } else {
        offset = 0.11 * (1 - easeOutCubic((t - 0.18) / (SHOOT_TOTAL_S - 0.18)))
      }
      if (!a.impactFired && t >= 0.16) {
        a.impactFired = true
        a.onImpact?.()
      }
    } else if (a.kind === 'hit') {
      // Hitstop de 60 ms congelado e aceso; depois recuo de 120 ms com o vermelho esmaecendo
      if (t < HITSTOP_S) {
        this.setFlash(v, 1)
      } else {
        const p = Math.min(1, (t - HITSTOP_S) / RECOIL_S)
        offset = -0.17 * Math.sin(p * Math.PI)
        v.bodyGroup.rotation.x = -0.16 * Math.sin(p * Math.PI)
        this.setFlash(v, 1 - p)
      }
    } else {
      // Morte: tomba de lado, afunda e esmaece
      const p = Math.min(1, t / DEATH_S)
      v.bodyGroup.rotation.z = (Math.PI / 2) * easeInCubic(Math.min(1, p / 0.7))
      v.bodyGroup.position.y = -0.42 * p * p
      this.setFade(v, 1 - easeInCubic(Math.max(0, (p - 0.25) / 0.75)))
      this.setFlash(v, Math.max(0, 0.6 - p * 2))
      const shadowMat = v.contactShadow.material as THREE.MeshBasicMaterial
      shadowMat.opacity = 0.68 * (1 - p)
    }
    if (a.kind !== 'die') {
      v.bodyGroup.position.x = a.dirX * offset
      v.bodyGroup.position.z = a.dirZ * offset
    }

    if (a.t >= a.duration) {
      v.actions.shift()
      if (a.kind === 'die') {
        a.resolve()
        this.removeUnitVisual(id)
        return true
      }
      this.resetBodyPose(v)
      a.resolve()
    }
    return true
  }

  update(dt: number, elapsed: number, camera?: THREE.Camera): void {
    const step = dt
    for (const pm of this.pendingMoveResolvers.values()) pm.age += dt
    for (const [id, pm] of [...this.pendingMoveResolvers.entries()]) {
      // Rede de segurança: se o sync com a nova posição não vier, não deixa a Promise pendurada
      if (pm.age > 2.5) {
        pm.resolve()
        this.pendingMoveResolvers.delete(id)
        this.pendingPaths.delete(id)
      }
    }

    let anyWalking = false
    for (const [id, v] of [...this.unitVisuals.entries()]) {
      const acting = this.stepAction(id, v, step)
      if (!this.unitVisuals.has(id)) {
        this.clearingsDirty = true
        continue
      }
      if (v.waypoints.length > 0) anyWalking = true

      if (v.pendingDeath && v.actions.length === 0) {
        // Morte anunciada sem animação enfileirada (evento perdido): não deixa o corpo parado no mapa
        v.pendingDeathAge += dt
        if (v.pendingDeathAge > 1.2) {
          void this.playUnitAnimation(id, 'die')
        }
      }

      if (!acting && v.waypoints.length > 0) {
        // Caminhada hexágono a hexágono: um pulinho por trecho, virando para o trecho atual
        const wp = v.waypoints[0]!
        if (v.segT === 0) {
          const dx = wp.x - v.segFrom.x
          const dz = wp.z - v.segFrom.z
          if (Math.hypot(dx, dz) > 0.02) v.targetYaw = Math.atan2(dx, dz)
        }
        v.segT = Math.min(1, v.segT + step / v.segDur)
        const p = v.segT
        v.group.position.x = v.segFrom.x + (wp.x - v.segFrom.x) * p
        v.group.position.z = v.segFrom.z + (wp.z - v.segFrom.z) * p
        v.group.position.y = v.segFrom.y + (wp.y - v.segFrom.y) * p + Math.sin(p * Math.PI) * 0.13
        if (p >= 1) {
          v.segFrom.copy(wp)
          v.segT = 0
          v.waypoints.shift()
          if (v.waypoints.length === 0) {
            v.group.position.copy(v.targetPos)
            for (const r of v.walkResolvers) r()
            v.walkResolvers = []
          }
        }
      } else if (v.waypoints.length === 0) {
        // Parada: acomoda pequenos ajustes de posição dentro do hexágono
        const k = Math.min(1, step * 11)
        v.group.position.x = THREE.MathUtils.lerp(v.group.position.x, v.targetPos.x, k)
        v.group.position.z = THREE.MathUtils.lerp(v.group.position.z, v.targetPos.z, k)
        v.group.position.y = THREE.MathUtils.lerp(v.group.position.y, v.targetPos.y, k)
      }

      // Depois de andar ou lutar, a peça volta a mostrar a frente para a câmera padrão
      if (acting || v.waypoints.length > 0) {
        v.idleAge = 0
      } else if (v.targetYaw !== v.restYaw) {
        v.idleAge += dt
        if (v.idleAge > REST_TURN_DELAY || this.instant) v.targetYaw = v.restYaw
      }

      // Smoothly rotate body toward facing yaw
      let diff = v.targetYaw - v.bodyGroup.rotation.y
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      v.bodyGroup.rotation.y += diff * Math.min(1, step * (v.idleAge > REST_TURN_DELAY ? 6 : 14))

      // Billboard HP bar toward camera
      if (camera && v.hpBarBg.visible) {
        v.hpBarBg.quaternion.copy(camera.quaternion)
      }

      // Respiração sutil só do modelo (o disco de base fica plantado no hexágono)
      if (!acting && v.waypoints.length === 0) {
        v.modelGroup.position.y = MODEL_BASE_Y + (Math.sin(elapsed * 2.4 + v.targetPos.x) * 0.5 + 0.5) * 0.02
      }

      // Gently spin fort shield badge when fortified
      if (v.fortShield.visible) {
        v.fortShield.rotation.y += step * 1.4
      }
    }

    if (anyWalking || this.clearingsDirty) {
      this.clearingsDirty = anyWalking
      this.refreshVegetationClearings()
    }

    // Gentle hover & aura rotation for Enchanted creatures
    for (const enc of this.enchantedMeshes) {
      enc.group.position.y = enc.baseY + Math.sin(elapsed * 2.2 + enc.phase) * 0.06
      enc.group.rotation.y += step * 0.55
    }

    // Floating beacon & subtle golden halo pulse for exploration gifts
    for (const gift of this.giftMeshes) {
      gift.orb.position.y = gift.orbBaseY + Math.sin(elapsed * 2.8 + gift.phase) * 0.065
      gift.orb.rotation.y += step * 1.65
      const haloScale = 1 + Math.sin(elapsed * 3.1 + gift.phase) * 0.08
      gift.halo.scale.set(haloScale, haloScale, 1)
    }

    // Tremular suave nas bandeiras de cidades e acampamentos
    for (const fl of this.animatedFlags) {
      fl.mesh.rotation.y = fl.baseRotY + Math.sin(elapsed * 4.2 + fl.phase) * 0.18
    }

    // Balanço orgânico de barcos/canoas costeiros sobre as ondas
    for (const boat of this.animatedBoats) {
      boat.group.position.y = boat.baseY + Math.sin(elapsed * 1.85 + boat.phase) * 0.018
      boat.group.rotation.z = Math.sin(elapsed * 1.5 + boat.phase) * 0.055
      boat.group.rotation.x = Math.cos(elapsed * 1.2 + boat.phase * 1.3) * 0.035
    }
  }

  private getContactShadowTexture(): THREE.CanvasTexture {
    if (this.contactShadowTex) return this.contactShadowTex
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.48)
      grad.addColorStop(0, 'rgba(20, 12, 6, 0.58)')
      grad.addColorStop(0.55, 'rgba(22, 14, 7, 0.28)')
      grad.addColorStop(1, 'rgba(22, 14, 7, 0.0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, size, size)
    }
    this.contactShadowTex = new THREE.CanvasTexture(canvas)
    this.contactShadowTex.needsUpdate = true
    return this.contactShadowTex
  }

  private createContactShadow(diameter: number, opacity = 0.72, y = 0.014): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: this.getContactShadowTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    const m = new THREE.Mesh(this.contactShadowGeo, mat)
    m.rotation.x = -Math.PI / 2
    m.scale.set(diameter, diameter, 1)
    m.position.y = y
    m.raycast = () => {}
    m.userData.isContactShadow = true
    return m
  }

  private syncCities(
    state: GameState,
    fog: Record<string, number>,
    data: GameData,
    mapMesh: MapMesh,
    visibleUnitsByCoord: Map<string, UnitState[]>,
  ): void {
    while (this.cityGroup.children.length > 0) {
      const old = this.cityGroup.children[0]!
      this.cityGroup.remove(old)
      // Libera o que é próprio de cada cidade; a malha KayKit fundida e seus materiais são compartilhados
      old.traverse(obj => {
        if (!(obj instanceof THREE.Mesh) || obj.userData.sharedGeometry) return
        if (obj.geometry !== this.contactShadowGeo) obj.geometry.dispose()
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) (m as THREE.Material).dispose()
      })
    }
    this.animatedFlags = []
    this.cityClearKeys.clear()

    for (const city of Object.values(state.cities)) {
      const k = coordKey(city.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      this.cityClearKeys.add(k)
      const owner = state.players.find(p => p.id === city.ownerId)
      const tribe = owner ? data.tribes[owner.tribeId] : undefined
      const primary = tribe?.primaryColor ?? '#3b6ea5'
      const secondary = tribe?.secondaryColor ?? '#e3b341'
      const mesh =
        this.createKitCityMesh(city, primary, secondary, (fog[k] ?? 0) === 1) ??
        this.createCityMesh(city, primary, secondary)
      const { x, z } = axialToWorld(city.coord, HEX_RADIUS)
      const baseY = mapMesh.getTileSurfaceY(tile)
      const hasGarrison = (visibleUnitsByCoord.get(k)?.length ?? 0) > 0
      const cityTf = getCityPresentationTransform(hasGarrison)
      mesh.position.set(x + cityTf.offsetX, baseY, z + cityTf.offsetZ)
      mesh.scale.setScalar(cityTf.scale)
      this.staticPickTargets.push({
        coord: { q: city.coord.q, r: city.coord.r },
        center: new THREE.Vector3(x + cityTf.offsetX, baseY + 0.46 * cityTf.scale, z + cityTf.offsetZ),
        radius: 0.72 * cityTf.scale,
      })
      mesh.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          if (!obj.userData.isContactShadow) {
            obj.castShadow = true
            obj.receiveShadow = true
          }
          obj.raycast = () => {}
        }
      })
      this.cityGroup.add(mesh)
    }
  }

  private syncUnits(
    state: GameState,
    viewerPlayerId: string,
    data: GameData,
    mapMesh: MapMesh,
    visibleUnitsByCoord: Map<string, UnitState[]>,
    cityCoords: Set<string>,
  ): void {
    const seen = new Set<string>()
    for (const [k, unitsInHex] of visibleUnitsByCoord.entries()) {
      const tile = state.tiles[k]
      if (!tile) continue
      const hasCityOnTile = cityCoords.has(k)

      for (let indexInHex = 0; indexInHex < unitsInHex.length; indexInHex += 1) {
        const unit = unitsInHex[indexInHex]!
        seen.add(unit.id)

        const { x, z } = axialToWorld(unit.coord, HEX_RADIUS)
        const placement = getUnitHexOffset({
          hasCityOnTile,
          indexInHex,
          countInHex: unitsInHex.length,
        })
        const unitScale = getUnitHexScale({ hasCityOnTile, countInHex: unitsInHex.length })
        const baseY = mapMesh.getActorSurfaceY(tile) + placement.yLift
        const isReady = unit.ownerId === viewerPlayerId && unit.movement > 0 && !unit.fortified
        const owner = state.players.find(p => p.id === unit.ownerId)
        const tribe = owner ? data.tribes[owner.tribeId] : undefined
        const primary = tribe?.primaryColor ?? '#3366aa'
        const identity = `${unit.defId}|${unit.ownerId}|${primary}`
        let existing = this.unitVisuals.get(unit.id)
        if (existing && existing.identity !== identity && !existing.pendingDeath) {
          // Evoluiu, trocou de dono ou é outra partida com o mesmo id: a miniatura é refeita no mesmo lugar
          this.removeUnitVisual(unit.id)
          existing = undefined
        }

        if (existing) {
          const nextTarget = new THREE.Vector3(x + placement.offsetX, baseY, z + placement.offsetZ)
          const movedHex = existing.coord.q !== unit.coord.q || existing.coord.r !== unit.coord.r
          if (movedHex && !this.instant) {
            // Caminho fornecido pela UI (hexágono a hexágono); sem ele, vai direto ao destino
            const path = this.pendingPaths.get(unit.id)
            const waypoints: THREE.Vector3[] = []
            const last = path?.[path.length - 1]
            if (path && path.length >= 2 && last && last.q === unit.coord.q && last.r === unit.coord.r) {
              for (let i = 1; i < path.length - 1; i += 1) {
                const step = path[i]!
                const stepTile = state.tiles[coordKey(step)]
                const w = axialToWorld(step, HEX_RADIUS)
                waypoints.push(new THREE.Vector3(w.x, stepTile ? mapMesh.getActorSurfaceY(stepTile) : baseY, w.z))
              }
            }
            waypoints.push(nextTarget.clone())
            existing.waypoints = waypoints
            existing.segFrom.copy(existing.group.position)
            existing.segT = 0
            existing.segDur = Math.max(0.09, Math.min(0.2, 0.9 / waypoints.length))
            const pm = this.pendingMoveResolvers.get(unit.id)
            if (pm) {
              existing.walkResolvers.push(pm.resolve)
              this.pendingMoveResolvers.delete(unit.id)
            }
          } else if (movedHex || this.instant) {
            existing.waypoints = []
            existing.group.position.copy(nextTarget)
          } else if (existing.waypoints.length > 0) {
            // Mesmo hexágono, mas a vaga dentro dele mudou durante a caminhada
            existing.waypoints[existing.waypoints.length - 1]!.copy(nextTarget)
          }
          this.pendingPaths.delete(unit.id)
          existing.baseY = baseY
          existing.targetPos.copy(nextTarget)
          existing.coord = { q: unit.coord.q, r: unit.coord.r }
          if (existing.unitScale !== unitScale) {
            existing.unitScale = unitScale
            existing.group.scale.setScalar(unitScale)
          }
          // Reapareceu no estado: não está morrendo
          if (existing.pendingDeath && existing.actions.every(a => a.kind !== 'die')) existing.pendingDeath = false
          if (!existing.pendingDeath) this.applyUnitIndicators(existing, unit.hp, unit.maxHp, unit.fortified, isReady)
        } else {
          const built = this.createUnitEntity(unit, primary, tribe?.secondaryColor ?? '#f2c94c', data)
          built.group.position.set(x + placement.offsetX, baseY, z + placement.offsetZ)
          built.group.scale.setScalar(unitScale)
          // Pose de descanso do modelo (3/4 para navios, canhão, arqueiro e cavaleiro)
          const idleYaw = built.glb ? getUnitModelIdleYaw(built.modelId) : 0
          built.bodyGroup.rotation.y = idleYaw
          this.unitGroup.add(built.group)
          const ent: VisualEntity = {
            ...built,
            flashK: 0,
            fadeAlpha: 1,
            coord: { q: unit.coord.q, r: unit.coord.r },
            baseY,
            unitScale,
            targetPos: new THREE.Vector3(x + placement.offsetX, baseY, z + placement.offsetZ),
            targetYaw: idleYaw,
            restYaw: idleYaw,
            idleAge: 0,
            waypoints: [],
            segFrom: new THREE.Vector3(x + placement.offsetX, baseY, z + placement.offsetZ),
            segT: 0,
            segDur: 0.2,
            walkResolvers: [],
            actions: [],
            pendingDeath: false,
            pendingDeathAge: 0,
            lastHpRatio: -1,
            lastHpColor: '',
            lastFortified: false,
            lastReady: false,
          }
          this.applyUnitIndicators(ent, unit.hp, unit.maxHp, unit.fortified, isReady)
          this.unitVisuals.set(unit.id, ent)
        }
      }
    }

    for (const [id, vis] of [...this.unitVisuals.entries()]) {
      if (seen.has(id)) continue
      // Morta em combate: fica em cena até a animação de morte terminar (ela mesma remove a entidade)
      if (vis.pendingDeath && !this.instant) continue
      this.removeUnitVisual(id)
    }
  }

  private applyUnitIndicators(ent: VisualEntity, hp: number, maxHp: number, fortified: boolean, isReady: boolean): void {
    // Barra de vida 3D sempre visível com verde, amarelo e vermelho claros e nítidos
    const hpVisual = getUnitHpVisual(hp, maxHp)
    ent.hpBarBg.visible = true
    if (Math.abs(ent.lastHpRatio - hpVisual.ratio) > 0.004 || ent.lastHpColor !== hpVisual.color) {
      const clamped = Math.max(0.04, hpVisual.ratio)
      const fillWidth = 0.58
      ent.hpBarFill.scale.x = clamped
      ent.hpBarFill.position.x = -((1 - clamped) * fillWidth) / 2
      const fillMat = ent.hpBarFill.material as THREE.MeshBasicMaterial
      fillMat.color.set(hpVisual.color)
      ent.lastHpRatio = hpVisual.ratio
      ent.lastHpColor = hpVisual.color
    }

    // Fortified floating blue shield + status ring
    ent.fortShield.visible = fortified
    if (ent.lastFortified !== fortified || ent.lastReady !== isReady) {
      const ringMat = ent.statusRing.material as THREE.MeshBasicMaterial
      if (fortified) {
        ent.statusRing.visible = true
        ringMat.color.set('#5ec2ff')
        ringMat.opacity = 0.86
      } else if (isReady) {
        ent.statusRing.visible = true
        ringMat.color.set('#5ef2c8')
        ringMat.opacity = 0.72
      } else {
        ent.statusRing.visible = false
      }
      ent.lastFortified = fortified
      ent.lastReady = isReady
    }
  }

  private syncExtras(state: GameState, fog: Record<string, number>, _data: GameData, mapMesh: MapMesh): void {
    while (this.extrasGroup.children.length > 0) {
      this.extrasGroup.remove(this.extrasGroup.children[0]!)
    }
    this.enchantedMeshes = []
    this.giftMeshes = []
    this.animatedBoats = []
    this.staticClearKeys.clear()

    // Povos livres, Encantados e Acampamentos de Saqueadores
    for (const fp of Object.values(state.freePeoples)) {
      if (fp.defeated) continue
      const k = coordKey(fp.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      this.staticClearKeys.add(k)
      const { x, z } = axialToWorld(fp.coord, HEX_RADIUS)
      const hut = new THREE.Group()
      hut.add(this.createContactShadow(0.95, 0.68, 0.014))
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.43, 0.06, 7),
        new THREE.MeshStandardMaterial({ color: '#9c907e', roughness: 0.9, flatShading: true }),
      )
      plinth.position.y = 0.03
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.34, 0.22, 6),
        new THREE.MeshStandardMaterial({ color: '#b57b42', flatShading: true }),
      )
      base.position.y = 0.16
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.41, 0.29, 6),
        new THREE.MeshStandardMaterial({ color: fp.type === 'quilombo' ? '#9e2b25' : fp.type === 'missao' ? '#d9d3c7' : '#d6a44e', flatShading: true }),
      )
      roof.position.y = 0.39
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.09, 0.11),
        new THREE.MeshStandardMaterial({ color: '#7c512c', roughness: 0.88, flatShading: true }),
      )
      crate.position.set(0.34, 0.065, 0.18)
      crate.rotation.y = 0.4
      hut.add(plinth, base, roof, crate)
      if (fp.allyId) {
        const allyPlayer = state.players.find(p => p.id === fp.allyId)
        const allyTribe = allyPlayer ? _data.tribes[allyPlayer.tribeId] : undefined
        if (allyTribe) {
          const allyRing = new THREE.Mesh(
            new THREE.RingGeometry(0.42, 0.54, 8),
            new THREE.MeshBasicMaterial({ color: allyTribe.primaryColor, side: THREE.DoubleSide }),
          )
          allyRing.rotation.x = -Math.PI / 2
          allyRing.position.y = 0.03
          hut.add(allyRing)
        }
      }
      hut.position.set(x, mapMesh.getTileSurfaceY(tile), z)
      hut.traverse(o => {
        if (o instanceof THREE.Mesh) {
          if (!o.userData.isContactShadow) o.castShadow = true
          o.raycast = () => {}
        }
      })
      this.staticPickTargets.push({
        coord: { q: fp.coord.q, r: fp.coord.r },
        center: new THREE.Vector3(x, mapMesh.getTileSurfaceY(tile) + 0.3, z),
        radius: 0.44,
      })
      this.extrasGroup.add(hut)
    }

    for (const enc of Object.values(state.enchanted)) {
      if (!enc.active) continue
      const k = coordKey(enc.coord)
      if ((fog[k] ?? 0) < 2) continue
      const tile = state.tiles[k]
      if (!tile) continue
      this.staticClearKeys.add(k)
      const { x, z } = axialToWorld(enc.coord, HEX_RADIUS)
      const mesh = this.createEnchantedMesh(enc.defId, Boolean(enc.pactOwnerId))
      const baseY = mapMesh.getTileSurfaceY(tile)
      mesh.position.set(x, baseY, z)
      mesh.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true
          o.raycast = () => {}
        }
      })
      this.staticPickTargets.push({
        coord: { q: enc.coord.q, r: enc.coord.r },
        center: new THREE.Vector3(x, baseY + 0.42, z),
        radius: 0.48,
      })
      this.extrasGroup.add(mesh)
      this.enchantedMeshes.push({ group: mesh, baseY, phase: x * 0.7 + z * 0.5 })
    }

    // Acampamentos de saqueadores
    for (const rc of Object.values(state.raiderCamps)) {
      const k = coordKey(rc.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      this.staticClearKeys.add(k)
      const { x, z } = axialToWorld(rc.coord, HEX_RADIUS)
      const camp = new THREE.Group()
      camp.add(this.createContactShadow(0.95, 0.70, 0.014))
      const tent = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.36, 4),
        new THREE.MeshStandardMaterial({ color: '#7a1c1c', flatShading: true }),
      )
      tent.position.y = 0.18
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5),
        new THREE.MeshStandardMaterial({ color: '#2b241d' }),
      )
      pole.position.set(0.18, 0.27, 0)
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.12, 0.03),
        new THREE.MeshBasicMaterial({ color: '#1b1b1e' }),
      )
      flag.position.set(0.28, 0.48, 0)
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.07, 0.12, 7),
        new THREE.MeshStandardMaterial({ color: '#6b4222', roughness: 0.88, flatShading: true }),
      )
      barrel.position.set(-0.26, 0.06, 0.22)
      camp.add(tent, pole, flag, barrel)
      this.animatedFlags.push({ mesh: flag, baseRotY: 0, phase: x * 0.7 + z * 0.5 })
      camp.position.set(x, mapMesh.getTileSurfaceY(tile), z)
      camp.traverse(o => {
        if (o instanceof THREE.Mesh) {
          if (!o.userData.isContactShadow) o.castShadow = true
          o.raycast = () => {}
        }
      })
      this.staticPickTargets.push({
        coord: { q: rc.coord.q, r: rc.coord.r },
        center: new THREE.Vector3(x, mapMesh.getTileSurfaceY(tile) + 0.32, z),
        radius: 0.46,
      })
      this.extrasGroup.add(camp)
    }

    // Presentes de exploração (visíveis assim que o hexágono é explorado: fog >= 1)
    for (const gift of Object.values(state.mapGifts ?? {})) {
      const k = coordKey(gift.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      const { x, z } = axialToWorld(gift.coord, HEX_RADIUS)
      // O morro (ou a serra) do hexágono abaixa/recua para o presente, como faz para uma unidade
      this.staticClearKeys.add(k)
      const baseY = mapMesh.getTileSurfaceY(tile)
      const { group: giftGroup, orb, halo, orbBaseY } = this.createGiftMesh(gift.kind)
      giftGroup.position.set(x, baseY, z)
      giftGroup.scale.setScalar(1.16)
      giftGroup.traverse(o => {
        if (o instanceof THREE.Mesh) {
          if (o !== halo && o !== orb && !o.userData.isContactShadow) o.castShadow = true
          o.raycast = () => {}
        }
      })
      this.staticPickTargets.push({
        coord: { q: gift.coord.q, r: gift.coord.r },
        center: new THREE.Vector3(x, baseY + 0.38, z),
        radius: 0.5,
      })
      this.extrasGroup.add(giftGroup)
      this.giftMeshes.push({
        group: giftGroup,
        orb,
        halo,
        orbBaseY,
        phase: x * 0.65 + z * 0.45,
      })
    }

    // Props pequenos costeiros: barcos/canoas de pesca em águas costeiras exploradas perto de cidades/litoral
    const placedBoatHexes = new Set<string>()
    const occupiedWater = new Set<string>(Object.values(state.units).map(u => coordKey(u.coord)))
    for (const tile of Object.values(state.tiles)) {
      const k = hexKey(tile.q, tile.r)
      if (tile.biome !== 'agua' || (fog[k] ?? 0) === 0 || occupiedWater.has(k) || placedBoatHexes.has(k)) continue
      const neighbors = hexNeighbors(tile)
      let landDirX = 0
      let landDirZ = 0
      let nearCity = false
      let nearLand = false
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      for (const nb of neighbors) {
        const nk = hexKey(nb.q, nb.r)
        const nt = state.tiles[nk]
        if (nt && nt.biome !== 'agua' && (fog[nk] ?? 0) > 0) {
          nearLand = true
          if (nt.cityId) nearCity = true
          const np = axialToWorld(nb, HEX_RADIUS)
          landDirX += np.x - x
          landDirZ += np.z - z
        }
      }
      if (!nearLand) continue
      const hBoat = Math.abs(Math.sin(tile.q * 41.3 + tile.r * 97.1) * 43758.5453) % 1
      if (!nearCity && hBoat < 0.62) continue
      if (placedBoatHexes.size >= 8) break
      placedBoatHexes.add(k)

      const boat = this.createCoastalBoatProp(hBoat > 0.5 ? '#c49656' : '#d8cab0', '#6d4423')
      const len = Math.max(0.01, Math.hypot(landDirX, landDirZ))
      const nx = landDirX / len
      const nz = landDirZ / len
      // Encosta o barquinho próximo à margem de terra (dá vida à linha d'água e espuma costeira)
      const bx = x + nx * 0.34
      const bz = z + nz * 0.34
      const baseY = 0.175
      boat.position.set(bx, baseY, bz)
      boat.rotation.y = Math.atan2(nx, nz) + Math.PI * 0.42
      boat.traverse(o => {
        if (o instanceof THREE.Mesh) {
          if (!o.userData.isContactShadow) {
            o.castShadow = true
            o.receiveShadow = true
          }
          o.raycast = () => {}
        }
      })
      this.extrasGroup.add(boat)
      this.animatedBoats.push({ group: boat, baseY, phase: bx * 0.9 + bz * 0.7 })
    }
  }

  private createCoastalBoatProp(sailColor: string, woodColor: string): THREE.Group {
    const g = new THREE.Group()
    g.add(this.createContactShadow(0.54, 0.42, -0.005))
    const woodMat = new THREE.MeshStandardMaterial({ color: woodColor, roughness: 0.86, flatShading: true })
    const trimMat = new THREE.MeshStandardMaterial({ color: '#9c6c3b', roughness: 0.82, flatShading: true })
    const sailMat = new THREE.MeshStandardMaterial({ color: sailColor, roughness: 0.74, flatShading: true })

    // Casco estilizado com proa/popa afiladas
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.065, 0.36), woodMat)
    hull.position.y = 0.032
    const prow = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.13, 4), woodMat)
    prow.rotation.x = Math.PI / 2
    prow.rotation.y = Math.PI / 4
    prow.position.set(0, 0.035, 0.23)
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, 0.06), trimMat)
    bench.position.set(0, 0.068, 0)
    // Caixote de carga pequeno dentro do barco
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.08), trimMat)
    cargo.position.set(0, 0.09, -0.09)
    // Mastro e vela latina pequena
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.30, 5), woodMat)
    mast.position.set(0, 0.18, 0.04)
    const sail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 3), sailMat)
    sail.position.set(0, 0.22, 0.02)
    sail.scale.set(0.16, 1, 1.05)
    g.add(hull, prow, bench, cargo, mast, sail)
    return g
  }

  /**
   * Cidade com edifícios KayKit por faixa de população (1–3 casas e poço; 4–6 mercado e taverna; 7+ igreja e
   * torre), castelo na capital e muralha conforme o nível do forte. Devolve null enquanto os GLB não chegaram
   * (o chamador usa a cidade procedural como fallback).
   */
  private createKitCityMesh(city: CityState, primary: string, secondary: string, explored: boolean): THREE.Group | null {
    const kitMesh = this.cityKit.createCityMesh({
      population: city.population,
      isCapital: city.isCapital,
      fortLevel: city.fortificationLevel,
      primaryColor: primary,
      explored,
    })
    if (!kitMesh) return null
    const g = new THREE.Group()
    g.add(this.createContactShadow(2.0, 0.6, 0.01))

    // Praça de terra batida hexagonal alinhada ao hexágono (vértices em ±Z)
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(CITY_PLAZA_RADIUS, CITY_PLAZA_RADIUS + 0.04, CITY_PLAZA_HEIGHT, 6),
      new THREE.MeshStandardMaterial({ color: explored ? '#8a8172' : '#c9b48a', roughness: 0.95, flatShading: true }),
    )
    plaza.position.y = CITY_PLAZA_HEIGHT / 2
    kitMesh.position.y = CITY_PLAZA_HEIGHT - 0.005
    g.add(plaza, kitMesh)

    // Medidas do edifício principal (o casario encolhe dentro da muralha)
    const shrink = city.fortificationLevel >= CITY_WALLED_FORT_LEVEL ? CITY_WALLED_SHRINK : 1
    const mainHeight = (city.isCapital ? CITY_MAIN_HEIGHT_CAPITAL : CITY_MAIN_HEIGHT_TOWN) * shrink
    const mainHalfWidth = (city.isCapital ? 0.38 : 0.3) * shrink
    const mainFrontZ = (CITY_MAIN_Z + (city.isCapital ? 0.43 : 0.37)) * shrink

    const accentMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.56, flatShading: true })
    const bannerMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.62, flatShading: true })
    const woodMat = new THREE.MeshStandardMaterial({ color: '#5c3a1e', roughness: 0.88, flatShading: true })

    // Estandarte na cor exata do estado (o conjunto KayKit só tem 4 cores)
    // Mastro no canto da frente do edifício principal, um pouco mais baixo que ele
    const poleH = Math.max(0.7, mainHeight * (city.isCapital ? 0.72 : 1.08))
    const poleX = mainHalfWidth + 0.06
    const poleZ = mainFrontZ + 0.04
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, poleH, 6), woodMat)
    pole.position.set(poleX, 0.04 + poleH / 2, poleZ)
    const poleTip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), accentMat)
    poleTip.position.set(poleX, 0.04 + poleH + 0.015, poleZ)
    const flagPivot = new THREE.Group()
    flagPivot.position.set(poleX, 0.04 + poleH - 0.16, poleZ)
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.024), bannerMat)
    cloth.position.set(0.21, 0, 0)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.065, 0.03), accentMat)
    stripe.position.set(0.21, 0, 0)
    flagPivot.add(cloth, stripe)
    g.add(pole, poleTip, flagPivot)
    this.animatedFlags.push({ mesh: flagPivot, baseRotY: 0.15, phase: city.coord.q * 0.8 + city.coord.r * 1.1 })

    if (city.wonders.length > 0) {
      const spire = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.2, 0),
        new THREE.MeshStandardMaterial({ color: '#f2c12e', emissive: '#755306', metalness: 0.45, roughness: 0.25, flatShading: true }),
      )
      spire.position.set(-(mainHalfWidth + 0.14), Math.max(0.9, mainHeight * 0.74), mainFrontZ - 0.1)
      g.add(spire)
    }

    if (city.festivalTurnsRemaining > 0) {
      const festColors = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#457b9d', '#9b5de5']
      for (let i = 0; i < 6; i += 1) {
        const ang = (i / 6) * Math.PI * 2
        const lantern = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.08, 0),
          new THREE.MeshBasicMaterial({ color: festColors[i % festColors.length] }),
        )
        lantern.position.set(Math.cos(ang) * 0.8, 0.78 + (i % 2) * 0.08, Math.sin(ang) * 0.8)
        g.add(lantern)
      }
    }
    return g
  }

  private createCityMesh(city: CityState, primary: string, secondary: string): THREE.Group {
    const g = new THREE.Group()
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#9c9180', roughness: 0.90, flatShading: true })
    const darkStoneMat = new THREE.MeshStandardMaterial({ color: '#786e60', roughness: 0.92, flatShading: true })
    const wallMat = new THREE.MeshStandardMaterial({ color: '#efe2c8', roughness: 0.82, flatShading: true })
    const roofMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.66, flatShading: true })
    const accentMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.56, flatShading: true })
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4524', roughness: 0.88, flatShading: true })
    const windowMat = new THREE.MeshStandardMaterial({ color: '#2b2018', roughness: 0.55 })

    // Sombra de contato larga + pátio/base de pedra chanfrada (ancora visualmente a cidade no hex)
    g.add(this.createContactShadow(1.38, 0.66, 0.010))
    const stonePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.70, 0.06, 8), stoneMat)
    stonePlinth.position.y = 0.03
    const courtyardRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.62, 16),
      new THREE.MeshStandardMaterial({ color: '#d8cbb0', roughness: 0.92, side: THREE.DoubleSide }),
    )
    courtyardRing.rotation.x = -Math.PI / 2
    courtyardRing.position.y = 0.062
    g.add(stonePlinth, courtyardRing)

    // Casario / Maloca / Estância central com base de pedra, telhado com beiral, porta e janelas
    const baseY = 0.06
    const mainH = city.isCapital ? 0.52 : 0.39
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.09, 0.46), darkStoneMat)
    foundation.position.y = baseY + 0.045
    const mainHouse = new THREE.Mesh(new THREE.BoxGeometry(0.44, mainH, 0.40), wallMat)
    mainHouse.position.y = baseY + 0.08 + mainH / 2
    // Beiral sobressalente + telhado piramidal + cumeeira + chaminé
    const eaves = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.035, 0.48), woodMat)
    eaves.position.y = baseY + 0.08 + mainH
    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(0.41, 0.29, 4), roofMat)
    mainRoof.position.y = baseY + 0.09 + mainH + 0.14
    mainRoof.rotation.y = Math.PI / 4
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.08, 5), accentMat)
    finial.position.y = baseY + 0.09 + mainH + 0.30
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), darkStoneMat)
    chimney.position.set(-0.14, baseY + 0.08 + mainH + 0.11, -0.10)
    // Porta frontal e janelas
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.17, 0.03), woodMat)
    door.position.set(0, baseY + 0.165, 0.20)
    const winL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.08, 0.025), windowMat)
    winL.position.set(-0.13, baseY + 0.31, 0.20)
    const winR = winL.clone()
    winR.position.x = 0.13
    g.add(foundation, mainHouse, eaves, mainRoof, finial, chimney, door, winL, winR)

    // Casas satélite com telhado com beiral + base de pedra
    const extraCount = Math.min(4, Math.max(1, city.population))
    for (let i = 0; i < extraCount; i += 1) {
      const ang = (i / extraCount) * Math.PI * 2 + 0.4
      const bx = Math.cos(ang) * 0.43
      const bz = Math.sin(ang) * 0.43
      const h = 0.20 + (i % 2) * 0.07
      const subBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.24), darkStoneMat)
      subBase.position.set(bx, baseY + 0.02, bz)
      const house = new THREE.Mesh(new THREE.BoxGeometry(0.21, h, 0.21), wallMat)
      house.position.set(bx, baseY + 0.04 + h / 2, bz)
      const subEaves = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.024, 0.25), woodMat)
      subEaves.position.set(bx, baseY + 0.04 + h, bz)
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.15, 4), i % 2 === 0 ? accentMat : roofMat)
      roof.position.set(bx, baseY + 0.05 + h + 0.07, bz)
      roof.rotation.y = Math.PI / 4
      g.add(subBase, house, subEaves, roof)
    }

    // Pequenos props urbanos (caixas de mercadorias e barris ao lado da praça)
    const crateA = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.085, 0.10), woodMat)
    crateA.position.set(-0.34, baseY + 0.042, 0.28)
    crateA.rotation.y = 0.35
    const crateB = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.075), accentMat)
    crateB.position.set(-0.33, baseY + 0.115, 0.27)
    crateB.rotation.y = -0.25
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.095, 7), woodMat)
    barrel.position.set(-0.22, baseY + 0.048, 0.35)
    g.add(crateA, crateB, barrel)

    // Fortificação visível (Paliçada / Muralha / Forte / Fortaleza)
    if (city.fortificationLevel > 0) {
      const wallCol = city.fortificationLevel >= 3 ? '#8c8982' : '#855c34'
      const wallRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.78, 0.16 + city.fortificationLevel * 0.06, city.fortificationLevel === 4 ? 8 : 6, 1, true),
        new THREE.MeshStandardMaterial({ color: wallCol, side: THREE.DoubleSide, flatShading: true }),
      )
      wallRing.position.y = 0.1 + city.fortificationLevel * 0.03
      g.add(wallRing)
      if (city.fortificationLevel >= 3) {
        for (let b = 0; b < 4; b += 1) {
          const ang = (b / 4) * Math.PI * 2
          const bastion = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.28 + (city.fortificationLevel - 3) * 0.1, 0.18),
            new THREE.MeshStandardMaterial({ color: '#7a7770', flatShading: true }),
          )
          bastion.position.set(Math.cos(ang) * 0.72, 0.16, Math.sin(ang) * 0.72)
          g.add(bastion)
        }
      }
    }

    // Monumento dourado quando a cidade ergue uma Maravilha Nacional
    if (city.wonders.length > 0) {
      const spire = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshStandardMaterial({ color: '#f2c12e', emissive: '#755306', metalness: 0.45, roughness: 0.25, flatShading: true }),
      )
      spire.position.set(-0.34, 0.72, -0.3)
      g.add(spire)
    }

    // Mastro e bandeira animada em toda cidade (mais alto na capital)
    const poleH = city.isCapital ? 1.02 : 0.78
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, poleH, 6), woodMat)
    pole.position.set(0.30, baseY + poleH / 2, 0.28)
    const poleTip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), accentMat)
    poleTip.position.set(0.30, baseY + poleH + 0.015, 0.28)
    const flagPivot = new THREE.Group()
    flagPivot.position.set(0.30, baseY + poleH - 0.10, 0.28)
    const flagCloth = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.16, 0.022), city.isCapital ? accentMat : roofMat)
    flagCloth.position.set(0.145, 0, 0)
    const flagStripe = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.045, 0.026), city.isCapital ? roofMat : accentMat)
    flagStripe.position.set(0.145, 0, 0)
    flagPivot.add(flagCloth, flagStripe)
    g.add(pole, poleTip, flagPivot)
    this.animatedFlags.push({ mesh: flagPivot, baseRotY: 0.15, phase: city.coord.q * 0.8 + city.coord.r * 1.1 })

    // Festa Regional ativa: anel luminoso + bandeirinhas coloridas
    if (city.festivalTurnsRemaining > 0) {
      const festColors = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#457b9d', '#9b5de5']
      for (let i = 0; i < 6; i += 1) {
        const ang = (i / 6) * Math.PI * 2
        const lantern = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.09, 0),
          new THREE.MeshBasicMaterial({ color: festColors[i % festColors.length] }),
        )
        lantern.position.set(Math.cos(ang) * 0.62, 0.74 + (i % 2) * 0.08, Math.sin(ang) * 0.62)
        g.add(lantern)
      }
      const festHalo = new THREE.Mesh(
        new THREE.RingGeometry(0.76, 0.86, 12),
        new THREE.MeshBasicMaterial({ color: '#ffd166', side: THREE.DoubleSide }),
      )
      festHalo.rotation.x = -Math.PI / 2
      festHalo.position.y = 0.04
      g.add(festHalo)
    }

    return g
  }

  private createGiftMesh(kind: MapGiftKind): {
    group: THREE.Group
    orb: THREE.Mesh
    halo: THREE.Mesh
    orbBaseY: number
  } {
    const g = new THREE.Group()
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#f2c957',
      emissive: '#6e4d08',
      metalness: 0.45,
      roughness: 0.3,
      flatShading: true,
    })
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: '#d9483b',
      emissive: '#4d100a',
      roughness: 0.55,
      flatShading: true,
    })
    g.add(this.createContactShadow(0.76, 0.62, 0.012))

    // Anel luminoso no chão para leitura imediata em qualquer bioma
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.43, 16),
      new THREE.MeshBasicMaterial({
        color: '#ffd166',
        transparent: true,
        opacity: 0.84,
        side: THREE.DoubleSide,
      }),
    )
    halo.rotation.x = -Math.PI / 2
    halo.position.y = 0.035
    g.add(halo)

    if (kind === 'oferenda_mata') {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 0.08, 7),
        new THREE.MeshStandardMaterial({ color: '#6b7559', roughness: 0.85, flatShading: true }),
      )
      base.position.y = 0.04
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.14, 0.28, 8),
        new THREE.MeshStandardMaterial({ color: '#b85630', roughness: 0.7, flatShading: true }),
      )
      jar.position.y = 0.21
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.06, 8), goldMat)
      band.position.y = 0.22
      const leaf = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.12, 6),
        new THREE.MeshStandardMaterial({ color: '#39b372', emissive: '#114d2c', flatShading: true }),
      )
      leaf.position.y = 0.39
      g.add(base, jar, band, leaf)
    } else if (kind === 'marco_navegador') {
      const chest = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.22, 0.28),
        new THREE.MeshStandardMaterial({ color: '#2b4f73', roughness: 0.62, flatShading: true }),
      )
      chest.position.y = 0.13
      const trimA = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.06), goldMat)
      trimA.position.y = 0.14
      const trimB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.3), goldMat)
      trimB.position.y = 0.14
      const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), goldMat)
      globe.position.y = 0.34
      g.add(chest, trimA, trimB, globe)
    } else if (kind === 'fardo_tropeiro') {
      const leatherMat = new THREE.MeshStandardMaterial({ color: '#8f552d', roughness: 0.78, flatShading: true })
      const packL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.32), leatherMat)
      packL.position.set(-0.11, 0.13, 0)
      const packR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.32), leatherMat)
      packR.position.set(0.11, 0.13, 0)
      const strapX = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.07), ribbonMat)
      strapX.position.y = 0.135
      const strapZ = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.34), ribbonMat)
      strapZ.position.y = 0.135
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 8), goldMat)
      seal.position.y = 0.27
      g.add(packL, packR, strapX, strapZ, seal)
    } else {
      // bau_bandeirante (Baú de Expedição clássico com ferragens e laço dourado)
      const woodMat = new THREE.MeshStandardMaterial({ color: '#6b3e1f', roughness: 0.75, flatShading: true })
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.21, 0.3), woodMat)
      body.position.y = 0.12
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.09, 0.32), woodMat)
      lid.position.y = 0.265
      const bandX = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.065), goldMat)
      bandX.position.y = 0.165
      const bandZ = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.3, 0.33), goldMat)
      bandZ.position.y = 0.165
      const bow = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), ribbonMat)
      bow.position.y = 0.34
      g.add(body, lid, bandX, bandZ, bow)
    }

    // Estrela / gema dourada flutuante acima do presente (visível até sobre árvores)
    const orbBaseY = 0.84
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({
        color: '#fff1a6',
        emissive: '#c98a10',
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.35,
        flatShading: true,
      }),
    )
    orb.position.y = orbBaseY
    g.add(orb)

    return { group: g, orb, halo, orbBaseY }
  }

  private createEnchantedMesh(defId: string, allied: boolean): THREE.Group {
    const g = new THREE.Group()
    const haloColor = allied ? '#2ec4b6' : '#ffe066'
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.038, 6, 16),
      new THREE.MeshBasicMaterial({ color: haloColor }),
    )
    halo.rotation.x = Math.PI / 2
    halo.position.y = 0.08
    g.add(halo)

    switch (defId) {
      case 'curupira': {
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.16, 0.42, 6),
          new THREE.MeshStandardMaterial({ color: '#2d6a4f', flatShading: true }),
        )
        body.position.y = 0.26
        const flameHair = new THREE.Mesh(
          new THREE.ConeGeometry(0.18, 0.28, 5),
          new THREE.MeshStandardMaterial({ color: '#e63946', emissive: '#8f190a', flatShading: true }),
        )
        flameHair.position.y = 0.6
        g.add(body, flameHair)
        break
      }
      case 'saci': {
        const swirl = new THREE.Mesh(
          new THREE.ConeGeometry(0.22, 0.45, 7),
          new THREE.MeshStandardMaterial({ color: '#a68a64', transparent: true, opacity: 0.78, flatShading: true }),
        )
        swirl.rotation.x = Math.PI
        swirl.position.y = 0.24
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(0.14, 0.26, 6),
          new THREE.MeshStandardMaterial({ color: '#d62828', emissive: '#6e0c0c', flatShading: true }),
        )
        cap.position.y = 0.56
        g.add(swirl, cap)
        break
      }
      case 'iara': {
        const wave = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.26, 0.46, 7),
          new THREE.MeshStandardMaterial({ color: '#00a896', emissive: '#025c55', flatShading: true }),
        )
        wave.position.y = 0.26
        const crown = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.14, 0),
          new THREE.MeshStandardMaterial({ color: '#f4d35e', emissive: '#8a6c08', flatShading: true }),
        )
        crown.position.y = 0.58
        g.add(wave, crown)
        break
      }
      case 'boitata': {
        const coil1 = new THREE.Mesh(
          new THREE.TorusGeometry(0.22, 0.08, 6, 10),
          new THREE.MeshStandardMaterial({ color: '#f77f00', emissive: '#b53900', flatShading: true }),
        )
        coil1.rotation.x = Math.PI / 2
        coil1.position.y = 0.2
        const head = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.16, 0),
          new THREE.MeshStandardMaterial({ color: '#fcbf49', emissive: '#c45000', flatShading: true }),
        )
        head.position.set(0.16, 0.44, 0)
        g.add(coil1, head)
        break
      }
      case 'mapinguari': {
        const torso = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.32, 0),
          new THREE.MeshStandardMaterial({ color: '#4a2c2a', flatShading: true }),
        )
        torso.position.y = 0.42
        const eye = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 6, 6),
          new THREE.MeshBasicMaterial({ color: '#ff3b30' }),
        )
        eye.position.set(0, 0.52, 0.26)
        g.add(torso, eye)
        break
      }
      case 'boto': {
        const arc = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.11, 0.28, 4, 6),
          new THREE.MeshStandardMaterial({ color: '#ff8fab', emissive: '#872443', flatShading: true }),
        )
        arc.rotation.z = Math.PI / 3
        arc.position.y = 0.36
        g.add(arc)
        break
      }
      default: {
        const body = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.24, 0),
          new THREE.MeshStandardMaterial({ color: '#c9a227', emissive: '#755707', flatShading: true }),
        )
        body.position.y = 0.38
        g.add(body)
        break
      }
    }
    return g
  }

  private createUnitEntity(unit: UnitState, primary: string, secondary: string, data: GameData): UnitBuild {
    const g = new THREE.Group()
    const bodyGroup = new THREE.Group()
    const modelGroup = new THREE.Group()
    g.add(bodyGroup)

    const def = unit.isHero ? null : (data.units[unit.defId] ?? null)

    // Sombra de contato + disco de base de 0,58 R na cor do estado com aro claro (peça de maquete)
    const contactShadow = this.createContactShadow(UNIT_BASE_DISC_RADIUS * 2.5, 0.68, 0.012)
    g.add(contactShadow)
    const discRim = new THREE.Mesh(
      new THREE.CylinderGeometry(UNIT_BASE_DISC_RADIUS, UNIT_BASE_DISC_RADIUS + 0.012, 0.05, 28),
      new THREE.MeshStandardMaterial({ color: UNIT_BASE_RIM_COLOR, roughness: 0.7, metalness: 0.02 }),
    )
    discRim.position.y = 0.025
    const discTop = new THREE.Mesh(
      new THREE.CylinderGeometry(UNIT_BASE_DISC_RADIUS - 0.07, UNIT_BASE_DISC_RADIUS - 0.06, 0.03, 28),
      new THREE.MeshStandardMaterial({ color: primary, roughness: 0.6, metalness: 0.04 }),
    )
    discTop.position.y = 0.055
    bodyGroup.add(discRim, discTop, modelGroup)

    // Miniatura GLB se o arquivo já chegou; senão a procedural fica de reserva até `onUnitModelReady`
    const modelId = resolveUnitModelId(def)
    const template = modelId ? this.unitModels.request(modelId) : null
    let glb: GlbMount | null = null
    let modelTop: number
    if (template) {
      glb = this.mountGlbModel(modelGroup, template)
      modelTop = MODEL_BASE_Y + template.height
    } else {
      modelTop = this.buildProceduralUnitModel(modelGroup, unit, def, primary, secondary, data)
    }

    const { flashMats, fadeMats } = this.collectUnitMaterials(bodyGroup)

    // Status ring under unit (turquoise = ready to act, sky-blue = fortified)
    const statusRing = new THREE.Mesh(
      new THREE.RingGeometry(UNIT_BASE_DISC_RADIUS + 0.03, UNIT_BASE_DISC_RADIUS + 0.1, 32),
      new THREE.MeshBasicMaterial({ color: '#5ef2c8', side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false }),
    )
    statusRing.rotation.x = -Math.PI / 2
    statusRing.position.y = 0.022
    statusRing.raycast = () => {}
    g.add(statusRing)

    // Floating blue diamond badge when fortified (+20% defense & healing)
    const fortShield = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshStandardMaterial({ color: '#5ec2ff', emissive: '#1766a8', roughness: 0.25, metalness: 0.35, flatShading: true }),
    )
    fortShield.scale.setScalar(1.4)
    fortShield.visible = false
    fortShield.raycast = () => {}
    g.add(fortShield)

    // Barra de vida 3D flutuante (sempre visível, sem tone-mapping para cores vivas e nítidas)
    // Barra de vida 3D flutuante: todos os planos usam transparent: true + depthWrite: false
    // para que o Three.js respeite estritamente renderOrder (14 -> 15 -> 16 -> 17).
    const hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.64, 0.115),
      new THREE.MeshBasicMaterial({
        color: '#0e0804',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    hpBarBg.scale.setScalar(1.25)
    hpBarBg.renderOrder = 15
    hpBarBg.visible = true
    hpBarBg.raycast = () => {}

    const hpBarOutline = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.148),
      new THREE.MeshBasicMaterial({
        color: '#f4e9d2',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    hpBarOutline.position.set(0, 0, -0.002)
    hpBarOutline.renderOrder = 14
    hpBarOutline.raycast = () => {}
    hpBarBg.add(hpBarOutline)

    const hpBarTrack = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.072),
      new THREE.MeshBasicMaterial({
        color: '#251b14',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    hpBarTrack.position.set(0, 0, 0.002)
    hpBarTrack.renderOrder = 16
    hpBarTrack.raycast = () => {}
    hpBarBg.add(hpBarTrack)

    const hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.072),
      new THREE.MeshBasicMaterial({
        color: UNIT_HP_COLORS.high,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    hpBarFill.position.set(0, 0, 0.005)
    hpBarFill.renderOrder = 17
    hpBarFill.raycast = () => {}
    hpBarBg.add(hpBarFill)
    g.add(hpBarBg)

    const built: UnitBuild = {
      group: g,
      bodyGroup,
      modelGroup,
      statusRing,
      hpBarBg,
      hpBarFill,
      fortShield,
      contactShadow,
      flashMats,
      fadeMats,
      modelTop,
      modelId,
      glb,
      identity: `${unit.defId}|${unit.ownerId}|${primary}`,
    }
    this.layoutUnitIndicators(built)
    return built
  }

  /** Miniatura procedural por classe (reserva das GLB e visual dos heróis). Devolve a altura do topo do modelo. */
  private buildProceduralUnitModel(
    modelGroup: THREE.Group,
    unit: UnitState,
    def: UnitDef | null,
    primary: string,
    secondary: string,
    data: GameData,
  ): number {
    const assetId = unit.isHero ? `hero_${data.heroes[unit.heroId ?? '']?.heroClass ?? 'general'}` : (def?.assetId ?? 'unit_infantaria_1')
    const manifestEntry = this.manifest?.models[assetId]
    const scale = manifestEntry?.scale ?? 1

    const primaryMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.58, metalness: 0.08, flatShading: true })
    const secondaryMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.5, metalness: 0.14, flatShading: true })
    const skinMat = new THREE.MeshStandardMaterial({ color: '#c68c5e', roughness: 0.78, flatShading: true })
    const woodMat = new THREE.MeshStandardMaterial({ color: '#694324', roughness: 0.88, flatShading: true })
    const metalMat = new THREE.MeshStandardMaterial({ color: '#b4bcc4', roughness: 0.38, metalness: 0.58, flatShading: true })

    const cls = unit.isHero ? 'heroi' : (def?.unitClass ?? 'infantaria')

    if (cls === 'naval') {
      const steelMat = new THREE.MeshStandardMaterial({ color: '#607080', roughness: 0.42, metalness: 0.55, flatShading: true })
      const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#2b3642', roughness: 0.38, metalness: 0.6, flatShading: true })
      const deckMat = new THREE.MeshStandardMaterial({ color: '#8f6942', roughness: 0.8, flatShading: true })
      const crimsonMat = new THREE.MeshStandardMaterial({ color: '#8e2420', roughness: 0.6, flatShading: true })
      const role = def?.navalRole

      if (role === 'submarino') {
        // Submarino furtivo: casco cilíndrico escuro, torre de comando e periscópio
        const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.56, 4, 8), darkSteelMat)
        hull.rotation.x = Math.PI / 2
        hull.position.y = 0.14
        const tower = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.2, 0.22), darkSteelMat)
        tower.position.set(0, 0.27, 0.04)
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.16), primaryMat)
        stripe.position.set(0, 0.31, 0.04)
        const periscope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 6), secondaryMat)
        periscope.position.set(0, 0.43, 0.07)
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.08), steelMat)
        fin.position.set(0, 0.25, 0.06)
        modelGroup.add(hull, tower, stripe, periscope, fin)
      } else if (role === 'porta_avioes') {
        // Porta-Aviões: casco largo blindado, convés de voo com faixas, ilha lateral e caças
        const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.84), steelMat)
        lowerHull.position.y = 0.13
        const waterline = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.04, 0.82), crimsonMat)
        waterline.position.y = 0.08
        const flightDeck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.94), darkSteelMat)
        flightDeck.position.y = 0.22
        const runwayStripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.035, 0.01, 0.82),
          new THREE.MeshBasicMaterial({ color: '#f4e6b8' }),
        )
        runwayStripe.position.set(-0.04, 0.246, 0)
        const island = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.24), steelMat)
        island.position.set(0.16, 0.34, -0.06)
        const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.16, 5), secondaryMat)
        radar.position.set(0.16, 0.51, -0.06)
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.12), primaryMat)
        flag.position.set(0.16, 0.55, -0.11)
        modelGroup.add(lowerHull, waterline, flightDeck, runwayStripe, island, radar, flag)
        for (let p = 0; p < 3; p++) {
          const jet = new THREE.Group()
          const fuse = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.12, 4), secondaryMat)
          fuse.rotation.x = Math.PI / 2
          const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.035), primaryMat)
          jet.add(fuse, wing)
          jet.position.set(-0.08 + p * 0.03, 0.26, -0.24 + p * 0.24)
          modelGroup.add(jet)
        }
      } else if (def?.id === 'couracado' || def?.id === 'destroier' || def?.id === 'corveta' || def?.id === 'canhoneira_fluvial') {
        // Navio de Guerra de Aço (Couraçado / Destróier / Corveta / Canhoneira Encouraçada)
        const isHeavy = def.id === 'couracado'
        const len = isHeavy ? 0.92 : 0.78
        const wid = isHeavy ? 0.34 : 0.25
        const hull = new THREE.Mesh(new THREE.BoxGeometry(wid, 0.15, len), steelMat)
        hull.position.y = 0.14
        const bow = new THREE.Mesh(new THREE.ConeGeometry(wid * 0.56, 0.22, 4), steelMat)
        bow.rotation.x = Math.PI / 2
        bow.rotation.y = Math.PI / 4
        bow.position.set(0, 0.14, len * 0.5 + 0.08)
        const waterline = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.015, 0.04, len * 0.96), crimsonMat)
        waterline.position.y = 0.085
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.65, isHeavy ? 0.24 : 0.18, 0.24), darkSteelMat)
        bridge.position.set(0, 0.28, -0.02)
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, isHeavy ? 0.24 : 0.18, 6), primaryMat)
        stack.position.set(0, 0.34, -0.14)
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.26, 5), secondaryMat)
        mast.position.set(0, 0.48, 0.04)
        modelGroup.add(hull, bow, waterline, bridge, stack, mast)
        const turretOffsets = isHeavy ? [0.28, -0.28] : [0.24]
        for (const tz of turretOffsets) {
          const turret = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), darkSteelMat)
          turret.position.set(0, 0.25, tz)
          const dir = tz >= 0 ? 1 : -1
          const barrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, isHeavy ? 0.24 : 0.18, 5), secondaryMat)
          barrelL.rotation.x = Math.PI / 2
          barrelL.position.set(-0.03, 0.26, tz + dir * 0.12)
          const barrelR = barrelL.clone()
          barrelR.position.x = 0.03
          modelGroup.add(turret, barrelL, barrelR)
        }
      } else if (role === 'fluvial') {
        // Canoa de Guerra / Jangadeiro: casco afilado de madeira com vela latina (jangada) ou proa tribal
        const isJangada = def?.id === 'jangadeiro'
        const hull = new THREE.Mesh(
          new THREE.BoxGeometry(isJangada ? 0.34 : 0.2, 0.1, 0.72),
          isJangada ? deckMat : woodMat,
        )
        hull.position.y = 0.11
        const prow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 4), primaryMat)
        prow.rotation.x = Math.PI / 2
        prow.position.set(0, 0.13, 0.42)
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.44, 5), woodMat)
        mast.position.set(0, 0.32, 0.02)
        const sail = new THREE.Mesh(
          new THREE.ConeGeometry(isJangada ? 0.22 : 0.15, isJangada ? 0.44 : 0.32, 3),
          secondaryMat,
        )
        sail.position.set(0, 0.36, 0)
        sail.scale.set(0.18, 1, 1.15)
        modelGroup.add(hull, prow, mast, sail)
      } else {
        // Navios à Vela Oceânicos (Caravela / Nau / Fragata / Galeão / Lanchão Juliano)
        const isGaleao = def?.id === 'galeao'
        const hullLen = isGaleao ? 0.86 : 0.72
        const hullWid = isGaleao ? 0.34 : 0.28
        const hull = new THREE.Mesh(new THREE.BoxGeometry(hullWid, 0.17, hullLen), woodMat)
        hull.position.y = 0.15
        const deck = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.9, 0.04, hullLen * 0.88), deckMat)
        deck.position.y = 0.24
        const sternCastle = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.88, 0.12, 0.22), primaryMat)
        sternCastle.position.set(0, 0.28, -hullLen * 0.35)
        const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.28, 5), woodMat)
        bowsprit.rotation.x = Math.PI / 2 - 0.35
        bowsprit.position.set(0, 0.25, hullLen * 0.52)
        modelGroup.add(hull, deck, sternCastle, bowsprit)

        const mastZ = isGaleao ? [-0.2, 0.04, 0.26] : [-0.1, 0.16]
        for (let m = 0; m < mastZ.length; m++) {
          const mz = mastZ[m]!
          const mastH = m === 1 || mastZ.length === 2 ? 0.56 : 0.44
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, mastH, 5), woodMat)
          mast.position.set(0, 0.22 + mastH * 0.5, mz)
          const sailW = isGaleao ? 0.34 : 0.28
          const sailH = mastH * 0.62
          const sail = new THREE.Mesh(new THREE.BoxGeometry(sailW, sailH, 0.035), secondaryMat)
          sail.position.set(0, 0.24 + mastH * 0.52, mz + 0.03)
          modelGroup.add(mast, sail)
        }
        const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.16), primaryMat)
        pennant.position.set(0, 0.78, mastZ[Math.floor(mastZ.length / 2)]! - 0.06)
        modelGroup.add(pennant)
      }
    } else if (cls === 'cavalaria') {
      const horse = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.48), woodMat)
      horse.position.y = 0.22
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.22, 0.14), woodMat)
      neck.position.set(0, 0.36, 0.19)
      neck.rotation.x = 0.35
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 0.18), woodMat)
      muzzle.position.set(0, 0.44, 0.27)
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.20), secondaryMat)
      saddle.position.set(0, 0.34, -0.02)
      const rider = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.28, 6), primaryMat)
      rider.position.set(0, 0.48, -0.02)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), skinMat)
      head.position.set(0, 0.69, -0.02)
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.07, 6), secondaryMat)
      hat.position.set(0, 0.77, -0.02)
      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 5), woodMat)
      lance.position.set(0.15, 0.58, 0.12)
      lance.rotation.x = 0.35
      const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.10, 0.16), secondaryMat)
      pennant.position.set(0.15, 0.86, 0.18)
      modelGroup.add(horse, neck, muzzle, saddle, rider, head, hat, lance, pennant)
    } else if (cls === 'cerco') {
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.44), woodMat)
      carriage.position.y = 0.18
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.11, 0.5, 8),
        new THREE.MeshStandardMaterial({ color: '#3b3d42', metalness: 0.45, roughness: 0.45 }),
      )
      barrel.rotation.x = Math.PI / 2 - 0.15
      barrel.position.set(0, 0.32, 0.08)
      modelGroup.add(carriage, barrel)
    } else {
      // Corpo com túnica, cinto, ombreiras e cabeça detalhada
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.165, 0.34, 7), primaryMat)
      body.position.y = 0.26
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.156, 0.055, 7), woodMat)
      belt.position.y = 0.22
      const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.16), primaryMat)
      shoulders.position.y = 0.40
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.125, 0), skinMat)
      head.position.y = 0.54
      modelGroup.add(body, belt, shoulders, head)

      if (cls === 'heroi') {
        const crown = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.2, 5), secondaryMat)
        crown.position.y = 0.7
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.05), secondaryMat)
        cape.position.set(0, 0.31, -0.14)
        const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.72, 5), woodMat)
        staff.position.set(0.20, 0.46, 0.04)
        const banner = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, 0.022), secondaryMat)
        banner.position.set(0.30, 0.73, 0.04)
        modelGroup.add(crown, cape, staff, banner)
      } else if (cls === 'distancia') {
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 5, 8, Math.PI), woodMat)
        bow.position.set(0.16, 0.34, 0.1)
        bow.rotation.z = -Math.PI / 2
        const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.24, 6), woodMat)
        quiver.position.set(-0.08, 0.37, -0.12)
        quiver.rotation.z = 0.28
        const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.132, 0.045, 7), secondaryMat)
        headband.position.y = 0.59
        modelGroup.add(bow, quiver, headband)
      } else if (def?.canFoundCity) {
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.16), secondaryMat)
        pack.position.set(0, 0.32, -0.14)
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.022, 8), woodMat)
        brim.position.y = 0.63
        const crownHat = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.09, 7), woodMat)
        crownHat.position.y = 0.68
        const walkingStaff = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.58, 5), woodMat)
        walkingStaff.position.set(0.18, 0.36, 0.06)
        modelGroup.add(pack, brim, crownHat, walkingStaff)
      } else if ((def?.buildCharges ?? 0) > 0) {
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.11, 6), secondaryMat)
        hat.position.y = 0.64
        const toolHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 5), woodMat)
        toolHandle.position.set(0.18, 0.34, 0.08)
        toolHandle.rotation.x = 0.25
        const toolHead = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.04), metalMat)
        toolHead.position.set(0.18, 0.55, 0.14)
        modelGroup.add(hat, toolHandle, toolHead)
      } else if (def?.tradeType) {
        const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.28), secondaryMat)
        cargo.position.set(0, 0.32, -0.16)
        modelGroup.add(cargo)
      } else {
        // Guerreiro com escudo + bossa, arma/borduna com ponta e cocar/elmo da facção
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.22), secondaryMat)
        shield.position.set(-0.19, 0.31, 0.07)
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), metalMat)
        boss.position.set(-0.22, 0.31, 0.07)
        const weapon = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.030, 0.54, 5), woodMat)
        weapon.position.set(0.19, 0.39, 0.07)
        const weaponTip = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 5), metalMat)
        weaponTip.position.set(0.19, 0.68, 0.07)
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 5), secondaryMat)
        crest.position.set(0, 0.68, -0.02)
        crest.rotation.x = -0.25
        modelGroup.add(shield, boss, weapon, weaponTip, crest)
      }
    }

    // Modelo ×1,6, limitado para que nada (casco de navio, lança) passe do hexágono quando a unidade gira parada
    const modelBox = new THREE.Box3().setFromObject(modelGroup)
    const footprint = Math.max(
      0.2,
      Math.hypot(
        Math.max(Math.abs(modelBox.min.x), Math.abs(modelBox.max.x)),
        Math.max(Math.abs(modelBox.min.z), Math.abs(modelBox.max.z)),
      ),
    )
    const modelScale = Math.min(UNIT_MODEL_SCALE * scale, UNIT_MAX_FOOTPRINT_RADIUS / footprint)
    modelGroup.scale.setScalar(modelScale)
    modelGroup.position.y = MODEL_BASE_Y
    const modelTop = MODEL_BASE_Y + Math.max(0.3, modelBox.max.y) * modelScale
    if (manifestEntry?.rotationY) modelGroup.rotation.y = manifestEntry.rotationY
    return modelTop
  }
}
