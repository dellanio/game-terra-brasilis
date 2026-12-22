import * as THREE from 'three'
import { axialToWorld, coordKey } from '../core/hex'
import type { GameData, GameState } from '../core/types'
import type { CityMomentEvent } from './CityLayer'
import { HEX_RADIUS, MapMesh } from './MapMesh'

export type VfxQuality = 'baixa' | 'media' | 'alta'

interface ExpandingRing {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
  maxAge: number
  startScale: number
  endScale: number
  baseOpacity: number
  riseSpeed: number
}

interface BurstParticle {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  velocity: THREE.Vector3
  gravity: number
  age: number
  maxAge: number
  startScale: number
  endScale: number
  spin: number
  /** Opacidade máxima (1 = padrão) */
  opacityScale: number
}

interface ProjectileVfx {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  from: THREE.Vector3
  to: THREE.Vector3
  arcHeight: number
  age: number
  maxAge: number
  color: string
  trailTimer: number
  onImpact?: () => void
}

interface CelebrationBeam {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
  maxAge: number
}

interface FloatingLabel {
  sprite: THREE.Sprite
  mat: THREE.SpriteMaterial
  tex: THREE.CanvasTexture
  age: number
  maxAge: number
  riseSpeed: number
  /** Escala base do sprite e "estalo" de entrada (números de dano) */
  baseX?: number
  baseY?: number
  pop?: boolean
  /** Onde o número nasceu (para empilhar números do mesmo hexágono sem sobrepor) */
  originX?: number
  originZ?: number
}

interface SmokeSource {
  x: number
  y: number
  z: number
  color: string
  isFestival?: boolean
  isEnchanted?: boolean
  isGift?: boolean
}

interface ForestLeafSource {
  x: number
  y: number
  z: number
}

interface FallingLeaf {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
  maxAge: number
  swayAmp: number
  swayFreq: number
  phase: number
  fallSpeed: number
  driftX: number
  driftZ: number
}

interface AmbientBird {
  group: THREE.Group
  leftWing: THREE.Mesh
  rightWing: THREE.Mesh
  centerX: number
  centerZ: number
  radiusX: number
  radiusZ: number
  altitude: number
  speed: number
  angle: number
  flapPhase: number
  flapRate: number
}

/**
 * Sistema unificado de efeitos visuais 3D (VFX) do Terra Brasilis:
 * - Ondas de confirmação de ordem (clique direito para mover/atacar)
 * - Poeira de marcha e respingos d'água
 * - Projéteis em arco parabólico, impactos, faíscas e anéis de choque
 * - Pilares luminosos de fundação, conquista, festa e pacto com Encantados
 * - Textos flutuantes 3D (dano, conquista, bônus)
 * - Partículas ambientais por bioma (pólen dourado, névoa, fumaça de aldeias, auras)
 */
export class VfxSystem {
  readonly group = new THREE.Group()

  private dynamicGroup = new THREE.Group()
  private atmosphereGroup = new THREE.Group()
  private ambientPoints: THREE.Points | null = null
  private ambientBaseX: Float32Array | null = null
  private ambientBaseY: Float32Array | null = null
  private ambientBaseZ: Float32Array | null = null
  private ambientPhase: Float32Array | null = null
  private softDustTex: THREE.CanvasTexture | null = null
  private ambientBirds: AmbientBird[] = []
  private leafSources: ForestLeafSource[] = []
  private fallingLeaves: FallingLeaf[] = []
  private leafTimer = 0
  private ambientTime = 0

  private rings: ExpandingRing[] = []
  private particles: BurstParticle[] = []
  private projectiles: ProjectileVfx[] = []
  private beams: CelebrationBeam[] = []
  private labels: FloatingLabel[] = []
  private smokeSources: SmokeSource[] = []
  private smokeTimer = 0
  private quality: VfxQuality = 'alta'

  private sharedRingGeo = new THREE.RingGeometry(0.42, 0.56, 24)
  private sharedHexRingGeo = new THREE.RingGeometry(HEX_RADIUS * 0.62, HEX_RADIUS * 0.86, 6)
  private sharedParticleGeo = new THREE.OctahedronGeometry(0.08, 0)
  private sharedDustGeo = new THREE.IcosahedronGeometry(0.11, 1)
  private sharedBeamGeo = new THREE.CylinderGeometry(0.22, 0.48, 3.6, 12, 1, true)
  private sharedProjectileGeo = new THREE.ConeGeometry(0.065, 0.34, 6)
  private sharedLeafGeo = new THREE.PlaneGeometry(0.095, 0.055)
  private sharedWingGeo = new THREE.PlaneGeometry(0.14, 0.055)
  private sharedBirdBodyGeo = new THREE.ConeGeometry(0.022, 0.12, 4)

  constructor() {
    this.sharedProjectileGeo.rotateX(Math.PI / 2)
    this.sharedBirdBodyGeo.rotateX(Math.PI / 2)
    this.group.add(this.atmosphereGroup, this.dynamicGroup)
  }

  setQuality(quality: VfxQuality): void {
    this.quality = quality
  }

  /** Onda dupla luminosa ao ordenar movimento com botão direito */
  spawnMoveOrderRipple(x: number, y: number, z: number, color = '#46e6c3'): void {
    this.addRing(x, y + 0.06, z, color, 0.45, 1.15, 0.48, 0.92, true, 0.1)
    this.addRing(x, y + 0.08, z, '#fff4b8', 0.25, 0.85, 0.38, 0.85, false, 0.25)
    const count = this.quality === 'baixa' ? 4 : 8
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2
      this.addParticle(
        new THREE.Vector3(x + Math.cos(ang) * 0.28, y + 0.1, z + Math.sin(ang) * 0.28),
        new THREE.Vector3(Math.cos(ang) * 0.65, 1.15 + Math.random() * 0.55, Math.sin(ang) * 0.65),
        color,
        0.52,
        1.1,
        0.15,
        2.2,
        false,
      )
    }
  }

  /** Anel pulsante rubro ao ordenar ataque com botão direito */
  spawnAttackOrderRipple(x: number, y: number, z: number): void {
    this.addRing(x, y + 0.07, z, '#ff4d4d', 1.15, 0.45, 0.44, 0.95, true, 0.05)
    this.addRing(x, y + 0.09, z, '#ffbe55', 0.4, 1.12, 0.36, 0.82, false, 0.18)
  }

  /** Poeira ou respingos d'água durante a marcha de uma unidade */
  spawnMoveDust(from: THREE.Vector3, to: THREE.Vector3, isWater: boolean): void {
    const count = this.quality === 'baixa' ? 3 : 6
    const color = isWater ? '#c8f2ff' : '#d8c29d'
    if (isWater) {
      this.addRing(to.x, to.y + 0.05, to.z, '#9ce8ff', 0.28, 1.05, 0.55, 0.72, false, 0)
    }
    for (let i = 0; i < count; i += 1) {
      const frac = i / Math.max(1, count - 1)
      const px = THREE.MathUtils.lerp(from.x, to.x, frac) + (Math.random() - 0.5) * 0.26
      const pz = THREE.MathUtils.lerp(from.z, to.z, frac) + (Math.random() - 0.5) * 0.26
      const py = THREE.MathUtils.lerp(from.y, to.y, frac) + 0.08
      this.addParticle(
        new THREE.Vector3(px, py, pz),
        new THREE.Vector3((Math.random() - 0.5) * 0.65, 0.65 + Math.random() * 0.6, (Math.random() - 0.5) * 0.65),
        color,
        0.55 + Math.random() * 0.25,
        isWater ? 0.75 : 1.0,
        isWater ? 0.12 : 1.6,
        isWater ? 2.4 : 0.6,
        true,
      )
    }
  }

  /** Projétil em arco 3D (flecha, bala de canhão, bombardeio de muralha) */
  spawnProjectile(
    from: THREE.Vector3,
    to: THREE.Vector3,
    kind: 'arrow' | 'cannon' | 'magic' = 'arrow',
    onImpact?: () => void,
  ): void {
    const color = kind === 'cannon' ? '#ff9f43' : kind === 'magic' ? '#4de8d0' : '#fff0a8'
    const mat = new THREE.MeshBasicMaterial({ color })
    const mesh = new THREE.Mesh(
      kind === 'cannon' ? this.sharedDustGeo : this.sharedProjectileGeo,
      mat,
    )
    mesh.position.copy(from)
    mesh.scale.setScalar(kind === 'cannon' ? 1.05 : 1.1)
    mesh.raycast = () => {}
    this.dynamicGroup.add(mesh)

    const dist = from.distanceTo(to)
    this.projectiles.push({
      mesh,
      mat,
      from: from.clone().add(new THREE.Vector3(0, 0.45, 0)),
      to: to.clone().add(new THREE.Vector3(0, 0.35, 0)),
      arcHeight: Math.max(0.75, Math.min(2.6, dist * 0.42)),
      age: 0,
      maxAge: Math.max(0.24, Math.min(0.55, dist * 0.14)),
      color,
      trailTimer: 0,
      onImpact,
    })
  }

  /** Explosão de impacto de combate com choque e faíscas */
  spawnImpactBurst(pos: THREE.Vector3, color = '#ff8c42', heavy = false): void {
    // O anel externo termina em ~0,6 R (raio da malha 0,56): o golpe não cobre o hexágono nem o número de dano.
    // Nada aqui é branco puro: com o bloom ligado, branco opaco virava uma mancha que apagava a cena.
    this.addRing(pos.x, pos.y + 0.08, pos.z, color, 0.22, heavy ? 1.05 : 0.85, 0.36, 0.7, false, 0.1)
    this.addRing(pos.x, pos.y + 0.1, pos.z, '#ffcf8a', 0.12, heavy ? 0.62 : 0.5, 0.22, 0.6, false, 0.16)

    const sparkCount = this.quality === 'baixa' ? 5 : heavy ? 12 : 8
    for (let i = 0; i < sparkCount; i += 1) {
      const ang = Math.random() * Math.PI * 2
      const speed = (heavy ? 1.1 : 0.85) + Math.random() * 0.7
      const sparkCol = i % 3 === 0 ? '#ffd27a' : i % 3 === 1 ? color : '#ff4d4d'
      this.addParticle(
        new THREE.Vector3(pos.x, pos.y + 0.35, pos.z),
        new THREE.Vector3(Math.cos(ang) * speed, 1.3 + Math.random() * 1.2, Math.sin(ang) * speed),
        sparkCol,
        0.3 + Math.random() * 0.18,
        heavy ? 0.8 : 0.65,
        0.06,
        5.5,
        false,
      )
    }

    // Poeira na morte: poucos tufos cinza-terra, translúcidos, perto do chão
    if (heavy) {
      for (let i = 0; i < 4; i += 1) {
        const ang = (i / 4) * Math.PI * 2 + 0.4
        this.addParticle(
          new THREE.Vector3(pos.x + Math.cos(ang) * 0.16, pos.y + 0.18, pos.z + Math.sin(ang) * 0.16),
          new THREE.Vector3(Math.cos(ang) * 0.42, 0.45 + Math.random() * 0.3, Math.sin(ang) * 0.42),
          '#a89a88',
          0.6,
          0.8,
          1.35,
          -0.15,
          true,
          0.5,
        )
      }
    }
  }

  /** Tufo de fumaça sobre cidade ferida: claro quando só fumega, escuro quando há fogo */
  spawnSmokePuff(pos: THREE.Vector3, heavy: boolean): void {
    if (this.quality === 'baixa' && Math.random() < 0.5) return
    this.addParticle(
      pos,
      new THREE.Vector3(0.12 + Math.random() * 0.1, 0.5 + Math.random() * 0.2, -0.05 + Math.random() * 0.1),
      heavy ? '#4a423c' : '#a79d92',
      heavy ? 1.25 : 1.05,
      heavy ? 0.7 : 0.5,
      heavy ? 2.3 : 1.6,
      -0.08,
      true,
      heavy ? 0.62 : 0.5,
    )
  }

  /** Instante da cidade: conquista, mudança de era, obra pronta ou crescimento */
  spawnCityMoment(e: CityMomentEvent): void {
    const { pos, primary, secondary } = e
    const few = this.quality === 'baixa'
    // Poeira de obra em volta do hexágono (todos os casos)
    const dust = e.kind === 'grown' ? 5 : few ? 6 : 11
    for (let i = 0; i < dust; i += 1) {
      const a = (i / dust) * Math.PI * 2
      this.addParticle(
        new THREE.Vector3(pos.x + Math.cos(a) * 0.72, pos.y + 0.1, pos.z + Math.sin(a) * 0.72),
        new THREE.Vector3(Math.cos(a) * 0.55, 0.35 + Math.random() * 0.25, Math.sin(a) * 0.55),
        '#dcc7a0', 0.7, 0.9, 1.9, 0, true, 0.55,
      )
    }
    if (e.kind === 'grown') return
    // Onda na cor do novo dono varrendo o território
    this.addRing(pos.x, pos.y + 0.1, pos.z, primary, 0.6, e.kind === 'captured' ? 3.4 : 2.2, 0.8, 0.85, true, 0.05)
    this.addRing(pos.x, pos.y + 0.13, pos.z, secondary, 0.4, e.kind === 'captured' ? 2.7 : 1.7, 0.65, 0.8, true, 0.05)
    // Papel picado nas duas cores do estado
    const n = few ? 10 : e.kind === 'built' ? 14 : 26
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2
      const sp = 0.4 + Math.random() * 0.8
      this.addParticle(
        new THREE.Vector3(pos.x + Math.cos(a) * 0.2, pos.y + 0.95, pos.z + Math.sin(a) * 0.2),
        new THREE.Vector3(Math.cos(a) * sp, 1.5 + Math.random() * 1.3, Math.sin(a) * sp),
        i % 3 === 0 ? '#ffe9a8' : i % 3 === 1 ? primary : secondary,
        0.95 + Math.random() * 0.35, 0.62, 0.3, 2.7, false,
      )
    }
    if (e.kind === 'captured') this.spawnFloatingText(pos, 'Conquistada!', '#ffe07a')
    else if (e.kind === 'era') this.spawnFloatingText(pos, 'Nova era!', '#ffe9a8')
  }

  /** Pilar luminoso de celebração (fundar cidade, conquista, maravilha, festa, encantado) */
  spawnCelebrationBeam(pos: THREE.Vector3, color = '#ffd166'): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const mesh = new THREE.Mesh(this.sharedBeamGeo, mat)
    mesh.position.set(pos.x, pos.y + 1.8, pos.z)
    mesh.raycast = () => {}
    this.dynamicGroup.add(mesh)
    this.beams.push({ mesh, mat, age: 0, maxAge: 1.05 })

    this.addRing(pos.x, pos.y + 0.08, pos.z, color, 0.35, 1.2, 0.85, 0.7, true, 0.12)
    const count = this.quality === 'baixa' ? 8 : 16
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2
      this.addParticle(
        new THREE.Vector3(pos.x + Math.cos(ang) * 0.36, pos.y + 0.25, pos.z + Math.sin(ang) * 0.36),
        new THREE.Vector3(Math.cos(ang) * 0.9, 1.8 + Math.random() * 1.4, Math.sin(ang) * 0.9),
        i % 2 === 0 ? color : '#ffe9a8',
        0.95 + Math.random() * 0.3,
        0.9,
        0.1,
        1.2,
        false,
      )
    }
  }

  /** Texto flutuante 3D legível (dano, conquista, bônus) */
  spawnFloatingText(pos: THREE.Vector3, text: string, color = '#fff4c2'): void {
    if (this.labels.length > 14) return
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 80
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.font = 'bold 40px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 7
    ctx.strokeStyle = 'rgba(26, 16, 8, 0.92)'
    ctx.strokeText(text, 128, 42)
    ctx.fillStyle = color
    ctx.fillText(text, 128, 42)

    const tex = new THREE.CanvasTexture(canvas)
    tex.needsUpdate = true
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    const sprite = new THREE.Sprite(mat)
    sprite.position.set(pos.x, pos.y + 1.05, pos.z)
    sprite.scale.set(1.75, 0.55, 1)
    sprite.renderOrder = 20
    this.dynamicGroup.add(sprite)
    this.labels.push({ sprite, mat, tex, age: 0, maxAge: 1.25, riseSpeed: 0.95 })
  }

  /**
   * Número de dano flutuante. 'defender' (golpe recebido) sai em vermelho vivo; 'attacker' (contra-ataque)
   * sai em âmbar e deslocado para o lado, para os dois números não se sobreporem em hexágonos vizinhos.
   */
  spawnDamageNumber(pos: THREE.Vector3, amount: number, side: 'defender' | 'attacker' = 'defender'): void {
    if (this.labels.length > 20 || !(amount > 0)) return
    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 96
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const text = `-${Math.round(amount)}`
    ctx.font = '900 64px "Trebuchet MS", "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 12
    ctx.strokeStyle = 'rgba(24, 10, 6, 0.95)'
    ctx.strokeText(text, 96, 50)
    ctx.fillStyle = side === 'defender' ? '#ff5d4d' : '#ffb347'
    ctx.fillText(text, 96, 50)

    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false })
    const sprite = new THREE.Sprite(mat)
    // Outro número ainda na tela no mesmo hexágono: o novo sobe um degrau e vai para o outro lado
    let stacked = 0
    for (const l of this.labels) {
      if (!l.pop || l.originX === undefined || l.originZ === undefined) continue
      if (Math.abs(l.originX - pos.x) < 0.9 && Math.abs(l.originZ - pos.z) < 0.9) stacked += 1
    }
    const sideSign = side === 'attacker' ? -1 : 1
    const stackX = stacked === 0 ? 0.18 * sideSign : (stacked % 2 === 1 ? -0.55 : 0.55) * sideSign
    sprite.position.set(pos.x + stackX, pos.y + 1.5 + stacked * 0.5, pos.z)
    const baseX = 1.15
    const baseY = 0.575
    sprite.scale.set(baseX * 1.6, baseY * 1.6, 1)
    sprite.renderOrder = 21
    this.dynamicGroup.add(sprite)
    this.labels.push({ sprite, mat, tex, age: 0, maxAge: 1.05, riseSpeed: 0.7, baseX, baseY, pop: true, originX: pos.x, originZ: pos.z })
  }

  /** Sincroniza partículas ambientais por bioma e emissores de fumaça/auras das cidades e encantados */
  syncAmbient(state: GameState, viewerPlayerId: string, _data: GameData, mapMesh: MapMesh): void {
    if (this.ambientPoints) {
      this.atmosphereGroup.remove(this.ambientPoints)
      this.ambientPoints.geometry.dispose()
      ;(this.ambientPoints.material as THREE.Material).dispose()
      this.ambientPoints = null
    }
    for (const bird of this.ambientBirds) {
      this.atmosphereGroup.remove(bird.group)
    }
    this.ambientBirds = []
    for (const lf of this.fallingLeaves) {
      this.atmosphereGroup.remove(lf.mesh)
      lf.mat.dispose()
    }
    this.fallingLeaves = []
    this.leafSources = []
    this.smokeSources = []

    const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
    const fog = viewer?.fog ?? {}

    // City hearth smoke + festival sparkles
    for (const city of Object.values(state.cities)) {
      const k = coordKey(city.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      const { x, z } = axialToWorld(city.coord, HEX_RADIUS)
      this.smokeSources.push({
        x: x + 0.14,
        y: mapMesh.getTileSurfaceY(tile) + (city.isCapital ? 0.72 : 0.52),
        z: z - 0.1,
        color: city.festivalTurnsRemaining > 0 ? '#ffd166' : '#f2ede4',
        isFestival: city.festivalTurnsRemaining > 0,
      })
    }

    // Enchanted mystical aura motes
    for (const enc of Object.values(state.enchanted)) {
      if (!enc.active) continue
      const k = coordKey(enc.coord)
      if ((fog[k] ?? 0) < 2) continue
      const tile = state.tiles[k]
      if (!tile) continue
      const { x, z } = axialToWorld(enc.coord, HEX_RADIUS)
      this.smokeSources.push({
        x,
        y: mapMesh.getTileSurfaceY(tile) + 0.45,
        z,
        color: enc.pactOwnerId ? '#38e8d2' : '#ffe066',
        isEnchanted: true,
      })
    }

    // Exploration gift golden glint motes
    for (const gift of Object.values(state.mapGifts ?? {})) {
      const k = coordKey(gift.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      const { x, z } = axialToWorld(gift.coord, HEX_RADIUS)
      this.smokeSources.push({
        x,
        y: mapMesh.getTileSurfaceY(tile) + 0.48,
        z,
        color: '#ffe27a',
        isGift: true,
      })
    }

    if (this.quality === 'baixa') return

    // 1) Poeira dourada rara flutuando nos raios do sol baixo (sprite radial macio, 1 draw call)
    const positions: number[] = []
    const colors: number[] = []
    const baseX: number[] = []
    const baseY: number[] = []
    const baseZ: number[] = []
    const phases: number[] = []
    const col = new THREE.Color()
    const maxMotes = this.quality === 'media' ? 24 : 46

    const visibleTiles = Object.values(state.tiles).filter(tile => (fog[coordKey(tile)] ?? 0) === 2)
    let sumX = 0
    let sumZ = 0
    for (const tile of visibleTiles) {
      const p = axialToWorld(tile, HEX_RADIUS)
      sumX += p.x
      sumZ += p.z
      if (tile.nativeForest && tile.biome !== 'agua' && !tile.cityId && this.leafSources.length < 36) {
        this.leafSources.push({
          x: p.x,
          y: mapMesh.getTileSurfaceY(tile) + 0.85,
          z: p.z,
        })
      }
    }
    const stride = Math.max(1, Math.floor(visibleTiles.length / maxMotes))

    for (let i = 0; i < visibleTiles.length && baseY.length < maxMotes; i += stride) {
      const tile = visibleTiles[i]!
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      const surf = mapMesh.getTileSurfaceY(tile)
      const seed = Math.abs(Math.sin(tile.q * 19.3 + tile.r * 57.1) * 43758.5) % 1
      const px = x + (seed - 0.5) * 1.35
      const pz = z + (((seed * 7.3) % 1) - 0.5) * 1.35
      const py = surf + 0.45 + seed * 1.35

      if (tile.biome === 'amazonia' || tile.biome === 'mata_atlantica') {
        col.set('#ffeab0') // Poeira solar dourada na floresta
      } else if (tile.biome === 'pantanal' || tile.biome === 'agua') {
        col.set('#f4ead4') // Brisa quente costeira
      } else if (tile.biome === 'caatinga') {
        col.set('#f3cf92') // Poeira seca do sertão
      } else if (tile.biome === 'cerrado') {
        col.set('#ffe094') // Pólen dourado de ipê
      } else {
        col.set('#f6edd4') // Poeira suave dos campos
      }

      positions.push(px, py, pz)
      colors.push(col.r, col.g, col.b)
      baseX.push(px)
      baseY.push(py)
      baseZ.push(pz)
      phases.push(seed * Math.PI * 2)
    }

    if (positions.length > 0) {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      const mat = new THREE.PointsMaterial({
        size: 0.22,
        map: this.getSoftDustTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      this.ambientPoints = new THREE.Points(geo, mat)
      this.ambientPoints.raycast = () => {}
      this.ambientBaseX = new Float32Array(baseX)
      this.ambientBaseY = new Float32Array(baseY)
      this.ambientBaseZ = new Float32Array(baseZ)
      this.ambientPhase = new Float32Array(phases)
      this.atmosphereGroup.add(this.ambientPoints)
    }

    // 2) Bandos raros de pássaros (garças/gaviões) sobrevoando calmamente a área explorada
    if (visibleTiles.length > 0) {
      const cx = sumX / visibleTiles.length
      const cz = sumZ / visibleTiles.length
      const birdCount = this.quality === 'alta' ? 4 : 2
      const wingMat = new THREE.MeshStandardMaterial({
        color: '#f5efe2',
        roughness: 0.75,
        side: THREE.DoubleSide,
      })
      const bodyMat = new THREE.MeshStandardMaterial({ color: '#ddd2be', roughness: 0.8 })
      for (let b = 0; b < birdCount; b += 1) {
        const flockIdx = Math.floor(b / 2)
        const memberIdx = b % 2
        const g = new THREE.Group()
        const body = new THREE.Mesh(this.sharedBirdBodyGeo, bodyMat)
        const leftWing = new THREE.Mesh(this.sharedWingGeo, wingMat)
        leftWing.rotation.x = -Math.PI / 2
        leftWing.position.set(-0.075, 0, 0)
        const rightWing = new THREE.Mesh(this.sharedWingGeo, wingMat)
        rightWing.rotation.x = -Math.PI / 2
        rightWing.position.set(0.075, 0, 0)
        g.add(body, leftWing, rightWing)
        g.traverse(o => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true
            o.raycast = () => {}
          }
        })
        this.atmosphereGroup.add(g)
        this.ambientBirds.push({
          group: g,
          leftWing,
          rightWing,
          centerX: cx + (flockIdx === 0 ? -0.8 : 1.4),
          centerZ: cz + (flockIdx === 0 ? -0.5 : 1.1),
          radiusX: (flockIdx === 0 ? 3.8 : 4.9) + memberIdx * 0.45,
          radiusZ: (flockIdx === 0 ? 3.1 : 3.9) + memberIdx * 0.35,
          altitude: 2.35 + flockIdx * 0.65 + memberIdx * 0.14,
          speed: (flockIdx === 0 ? 0.24 : -0.19),
          angle: flockIdx * 2.6 + memberIdx * 0.22,
          flapPhase: b * 1.4,
          flapRate: 5.6 + memberIdx * 0.4,
        })
      }
    }
  }

  private getSoftDustTexture(): THREE.CanvasTexture {
    if (this.softDustTex) return this.softDustTex
    const size = 32
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
      grad.addColorStop(0, 'rgba(255, 248, 224, 1.0)')
      grad.addColorStop(0.42, 'rgba(255, 232, 178, 0.55)')
      grad.addColorStop(1, 'rgba(255, 224, 160, 0.0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, size, size)
    }
    this.softDustTex = new THREE.CanvasTexture(canvas)
    this.softDustTex.needsUpdate = true
    return this.softDustTex
  }

  update(dt: number): void {
    this.ambientTime += dt

    // Animate ambient warm sunlit dust motes gently drifting in the breeze
    if (this.ambientPoints && this.ambientBaseX && this.ambientBaseY && this.ambientBaseZ && this.ambientPhase) {
      const posAttr = this.ambientPoints.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < this.ambientBaseY.length; i += 1) {
        const ph = this.ambientPhase[i]!
        posAttr.setXYZ(
          i,
          this.ambientBaseX[i]! + Math.sin(this.ambientTime * 0.52 + ph) * 0.34,
          this.ambientBaseY[i]! + Math.sin(this.ambientTime * 0.95 + ph * 1.3) * 0.22,
          this.ambientBaseZ[i]! + Math.cos(this.ambientTime * 0.44 + ph) * 0.28,
        )
      }
      posAttr.needsUpdate = true
    }

    // Animate soaring birds with periodic wing-flap and gliding segments
    for (const b of this.ambientBirds) {
      b.angle += b.speed * dt
      const x = b.centerX + Math.cos(b.angle) * b.radiusX
      const z = b.centerZ + Math.sin(b.angle) * b.radiusZ
      const y = b.altitude + Math.sin(this.ambientTime * 0.7 + b.flapPhase) * 0.16
      b.group.position.set(x, y, z)
      const tx = -Math.sin(b.angle) * b.radiusX * Math.sign(b.speed)
      const tz = Math.cos(b.angle) * b.radiusZ * Math.sign(b.speed)
      b.group.rotation.y = Math.atan2(tx, tz)
      // Alterna batidas suaves com momentos planando
      const glideEnvelope = Math.max(0.15, Math.sin(this.ambientTime * 0.85 + b.flapPhase) * 0.55 + 0.55)
      const flap = Math.sin(this.ambientTime * b.flapRate + b.flapPhase) * 0.52 * glideEnvelope
      b.leftWing.rotation.z = flap
      b.rightWing.rotation.z = -flap
    }

    // Sparse falling leaves drifting down from forest canopies
    if (this.leafSources.length > 0 && this.quality !== 'baixa') {
      this.leafTimer += dt
      const leafInterval = this.quality === 'alta' ? 0.95 : 1.75
      const maxLeaves = this.quality === 'alta' ? 10 : 5
      if (this.leafTimer >= leafInterval && this.fallingLeaves.length < maxLeaves) {
        this.leafTimer = 0
        const src = this.leafSources[Math.floor(Math.random() * this.leafSources.length)]!
        const palette = ['#6fa842', '#8db64a', '#c9a64b', '#5d8e36']
        const color = palette[Math.floor(Math.random() * palette.length)]!
        const mat = new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        })
        const mesh = new THREE.Mesh(this.sharedLeafGeo, mat)
        mesh.position.set(
          src.x + (Math.random() - 0.5) * 0.75,
          src.y + Math.random() * 0.35,
          src.z + (Math.random() - 0.5) * 0.75,
        )
        mesh.raycast = () => {}
        this.atmosphereGroup.add(mesh)
        this.fallingLeaves.push({
          mesh,
          mat,
          age: 0,
          maxAge: 3.4 + Math.random() * 1.8,
          swayAmp: 0.22 + Math.random() * 0.16,
          swayFreq: 2.1 + Math.random() * 1.1,
          phase: Math.random() * Math.PI * 2,
          fallSpeed: 0.22 + Math.random() * 0.12,
          driftX: 0.14 + Math.random() * 0.10,
          driftZ: -0.08 + Math.random() * 0.16,
        })
      }
    }
    for (let i = this.fallingLeaves.length - 1; i >= 0; i -= 1) {
      const lf = this.fallingLeaves[i]!
      lf.age += dt
      const t = lf.age / lf.maxAge
      if (t >= 1) {
        this.atmosphereGroup.remove(lf.mesh)
        lf.mat.dispose()
        this.fallingLeaves.splice(i, 1)
        continue
      }
      lf.mesh.position.x += (lf.driftX + Math.cos(lf.age * lf.swayFreq + lf.phase) * lf.swayAmp) * dt
      lf.mesh.position.y -= lf.fallSpeed * dt
      lf.mesh.position.z += (lf.driftZ + Math.sin(lf.age * lf.swayFreq * 0.8 + lf.phase) * lf.swayAmp * 0.7) * dt
      lf.mesh.rotation.x += dt * 1.8
      lf.mesh.rotation.y += dt * 2.4
      lf.mesh.rotation.z = Math.sin(lf.age * lf.swayFreq + lf.phase) * 0.65
      lf.mat.opacity = t < 0.15 ? (t / 0.15) * 0.82 : (1 - t) * 0.82
    }

    // Subtle rising city hearth smoke & enchanted aura sparkles
    if (this.smokeSources.length > 0 && this.quality !== 'baixa') {
      this.smokeTimer += dt
      const interval = this.quality === 'alta' ? 0.24 : 0.42
      if (this.smokeTimer >= interval) {
        this.smokeTimer = 0
        const src = this.smokeSources[Math.floor(Math.random() * this.smokeSources.length)]!
        if (src.isEnchanted) {
          const ang = Math.random() * Math.PI * 2
          this.addParticle(
            new THREE.Vector3(src.x + Math.cos(ang) * 0.26, src.y, src.z + Math.sin(ang) * 0.26),
            new THREE.Vector3(Math.cos(ang) * 0.15, 0.55, Math.sin(ang) * 0.15),
            src.color,
            1.0,
            0.75,
            0.12,
            0,
            false,
          )
        } else if (src.isGift) {
          const ang = Math.random() * Math.PI * 2
          this.addParticle(
            new THREE.Vector3(src.x + Math.cos(ang) * 0.2, src.y, src.z + Math.sin(ang) * 0.2),
            new THREE.Vector3(Math.cos(ang) * 0.12, 0.65, Math.sin(ang) * 0.12),
            Math.random() > 0.35 ? '#ffe27a' : '#fff7d6',
            0.85,
            0.68,
            0.08,
            0,
            false,
          )
        } else if (src.isFestival) {
          const festCols = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#ff924c']
          const c = festCols[Math.floor(Math.random() * festCols.length)]!
          this.addParticle(
            new THREE.Vector3(src.x + (Math.random() - 0.5) * 0.55, src.y + 0.1, src.z + (Math.random() - 0.5) * 0.55),
            new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.85, (Math.random() - 0.5) * 0.5),
            c,
            1.1,
            0.8,
            0.15,
            0.35,
            false,
          )
        } else {
          // Gentle warm hearth smoke puff drifting with trade winds
          this.addParticle(
            new THREE.Vector3(src.x, src.y, src.z),
            new THREE.Vector3(-0.16 + (Math.random() - 0.5) * 0.08, 0.42, 0.1 + (Math.random() - 0.5) * 0.08),
            '#f2ece4',
            1.35,
            0.48,
            1.35,
            -0.05,
            true,
          )
        }
      }
    }

    // Update expanding rings
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i]!
      r.age += dt
      const t = r.age / r.maxAge
      if (t >= 1) {
        this.dynamicGroup.remove(r.mesh)
        r.mat.dispose()
        this.rings.splice(i, 1)
        continue
      }
      const ease = 1 - Math.pow(1 - t, 2.2)
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, ease))
      r.mesh.position.y += r.riseSpeed * dt
      r.mat.opacity = r.baseOpacity * (1 - t)
    }

    // Update burst particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!
      p.age += dt
      const t = p.age / p.maxAge
      if (t >= 1) {
        this.dynamicGroup.remove(p.mesh)
        p.mat.dispose()
        this.particles.splice(i, 1)
        continue
      }
      p.velocity.y -= p.gravity * dt
      p.mesh.position.addScaledVector(p.velocity, dt)
      p.mesh.rotation.y += p.spin * dt
      p.mesh.rotation.x += p.spin * 0.6 * dt
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, t))
      p.mat.opacity = (1 - t) * (1 - t * 0.35) * 0.9 * p.opacityScale
    }

    // Update parabolic projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const pr = this.projectiles[i]!
      pr.age += dt
      const t = Math.min(1, pr.age / pr.maxAge)
      const prevPos = pr.mesh.position.clone()

      const pos = new THREE.Vector3().lerpVectors(pr.from, pr.to, t)
      pos.y += Math.sin(t * Math.PI) * pr.arcHeight
      pr.mesh.position.copy(pos)

      if (t > 0.02) {
        const nextT = Math.min(1, t + 0.04)
        const nextPos = new THREE.Vector3().lerpVectors(pr.from, pr.to, nextT)
        nextPos.y += Math.sin(nextT * Math.PI) * pr.arcHeight
        pr.mesh.lookAt(nextPos)
      }

      pr.trailTimer += dt
      if (pr.trailTimer >= 0.028) {
        pr.trailTimer = 0
        this.addParticle(prevPos, new THREE.Vector3(0, 0.15, 0), pr.color, 0.24, 0.55, 0.05, 0, false)
      }

      if (t >= 1) {
        this.dynamicGroup.remove(pr.mesh)
        pr.mat.dispose()
        this.projectiles.splice(i, 1)
        if (pr.onImpact) pr.onImpact()
      }
    }

    // Update celebration beams
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const b = this.beams[i]!
      b.age += dt
      const t = b.age / b.maxAge
      if (t >= 1) {
        this.dynamicGroup.remove(b.mesh)
        b.mat.dispose()
        this.beams.splice(i, 1)
        continue
      }
      // Pilar fino e translúcido: é aditivo e de dois lados, então opacidade alta estourava em branco no bloom
      const scaleXZ = 0.55 + t * 0.4
      b.mesh.scale.set(scaleXZ, 1 + t * 0.35, scaleXZ)
      b.mesh.rotation.y += dt * 1.4
      b.mat.opacity = Math.sin(t * Math.PI) * 0.2
    }

    // Update floating text sprites
    for (let i = this.labels.length - 1; i >= 0; i -= 1) {
      const l = this.labels[i]!
      l.age += dt
      const t = l.age / l.maxAge
      if (t >= 1) {
        this.dynamicGroup.remove(l.sprite)
        l.mat.dispose()
        l.tex.dispose()
        this.labels.splice(i, 1)
        continue
      }
      l.sprite.position.y += l.riseSpeed * dt * (1 - t * 0.5)
      if (l.pop && l.baseX !== undefined && l.baseY !== undefined) {
        // Estalo: entra 60% maior e assenta em ~140 ms; fica opaco e só esmaece no terço final
        const k = 1 + 0.6 * Math.max(0, 1 - l.age / 0.14)
        l.sprite.scale.set(l.baseX * k, l.baseY * k, 1)
        l.mat.opacity = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35
        continue
      }
      l.mat.opacity = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8
    }
  }

  dispose(): void {
    if (this.ambientPoints) {
      this.atmosphereGroup.remove(this.ambientPoints)
      this.ambientPoints.geometry.dispose()
      ;(this.ambientPoints.material as THREE.Material).dispose()
      this.ambientPoints = null
    }
    for (const lf of this.fallingLeaves) {
      this.atmosphereGroup.remove(lf.mesh)
      lf.mat.dispose()
    }
    this.fallingLeaves = []
    this.softDustTex?.dispose()
    this.softDustTex = null
    this.sharedRingGeo.dispose()
    this.sharedHexRingGeo.dispose()
    this.sharedParticleGeo.dispose()
    this.sharedDustGeo.dispose()
    this.sharedBeamGeo.dispose()
    this.sharedProjectileGeo.dispose()
    this.sharedLeafGeo.dispose()
    this.sharedWingGeo.dispose()
    this.sharedBirdBodyGeo.dispose()
  }

  private addRing(
    x: number,
    y: number,
    z: number,
    color: string,
    startScale: number,
    endScale: number,
    maxAge: number,
    baseOpacity: number,
    hexShape: boolean,
    riseSpeed: number,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(hexShape ? this.sharedHexRingGeo : this.sharedRingGeo, mat)
    mesh.rotation.x = -Math.PI / 2
    if (hexShape) mesh.rotation.z = Math.PI / 6
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(startScale)
    mesh.raycast = () => {}
    this.dynamicGroup.add(mesh)
    this.rings.push({ mesh, mat, age: 0, maxAge, startScale, endScale, baseOpacity, riseSpeed })
  }

  private addParticle(
    pos: THREE.Vector3,
    velocity: THREE.Vector3,
    color: string,
    maxAge: number,
    startScale: number,
    endScale: number,
    gravity: number,
    isDust: boolean,
    opacityScale = 1,
  ): void {
    if (this.particles.length > 160) return
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85 * opacityScale,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(isDust ? this.sharedDustGeo : this.sharedParticleGeo, mat)
    mesh.position.copy(pos)
    mesh.scale.setScalar(startScale)
    mesh.raycast = () => {}
    this.dynamicGroup.add(mesh)
    this.particles.push({
      mesh,
      mat,
      velocity,
      gravity,
      age: 0,
      maxAge,
      startScale,
      endScale,
      spin: (Math.random() - 0.5) * 6,
      opacityScale,
    })
  }
}
