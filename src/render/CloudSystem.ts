import * as THREE from 'three'
import { axialToWorld, hexKey, hexNeighbors } from '../core/hex'
import type { HexKey } from '../core/hex'
import type { GameState } from '../core/types'
import { HEX_RADIUS } from './MapMesh'
import { SUN_DIR } from './lighting'

export type CloudQuality = 'baixa' | 'media' | 'alta'

/**
 * Névoa volumétrica barata em planos/sprites horizontais e levemente inclinados
 * com ruído procedural orgânico (substitui esferas/hexágonos lisos por neblina real
 * com bordas esfumadas e iluminação quente de sol baixo).
 */
const VOLUMETRIC_MIST_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aLayer;
  attribute float aFrontier;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vPhase;
  varying float vLayer;
  varying float vFrontier;

  void main() {
    vUv = uv;
    vPhase = aPhase;
    vLayer = aLayer;
    vFrontier = aFrontier;

    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    // Deriva lenta e respiração orgânica da névoa com os ventos alísios
    float drift = uTime * (0.24 + aLayer * 0.12);
    wp.x += sin(drift + aPhase * 6.2831) * (0.14 + aLayer * 0.10);
    wp.z += cos(drift * 0.82 + aPhase * 4.71) * (0.12 + aLayer * 0.08);
    wp.y += sin(uTime * 0.55 + aPhase * 6.2831 + wp.x * 0.25) * 0.055;

    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const VOLUMETRIC_MIST_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uMistWarmColor;
  uniform vec3 uMistShadowColor;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vPhase;
  varying float vLayer;
  varying float vFrontier;

  float mHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 37.2);
    return fract(p.x * p.y);
  }

  float mNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x),
      mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float mFbm(vec2 p) {
    float v = 0.0;
    float a = 0.56;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 2; i++) {
      v += a * mNoise(p);
      p = rot * p * 2.04;
      a *= 0.44;
    }
    return v;
  }

  void main() {
    // Máscara radial perfeitamente suave (zero quina de quad!)
    vec2 centered = (vUv - 0.5) * 2.0;
    float radialDist = length(centered);
    if (radialDist >= 1.0) discard;
    float radialMask = pow(1.0 - smoothstep(0.08, 1.0, radialDist), 1.45);

    // Ruído em world-space contínuo entre tiles vizinhos -> parece lençol contínuo de névoa real!
    vec2 wind = vec2(uTime * 0.11, -uTime * 0.075);
    vec2 p1 = vWorldPos.xz * 0.52 + wind + vec2(vLayer * 3.7, vLayer * 1.9);
    vec2 p2 = vWorldPos.xz * 1.18 - wind * 0.8 + vec2(vPhase * 5.1, -vPhase * 2.9);
    float nMacro = mFbm(p1);
    float nDetail = mNoise(p2);
    float density = nMacro * 0.68 + nDetail * 0.32;

    // Recorte orgânico de nuvem/neblina: bordas esfumadas e nuvens quebradas na fronteira
    float threshold = mix(0.16, 0.24, vFrontier);
    float wisp = smoothstep(threshold, 0.70, density);
    float alpha = radialMask * wisp;

    // Camada superior mais leve e translúcida; fronteira mais suave para misturar com floresta/pedra
    // Reforma 4X: névoa discreta e sépia sobre o papel de mapa escuro (o desconhecido não pode ser a área mais clara)
    float layerAlpha = mix(0.46, 0.34, vLayer);
    alpha *= mix(layerAlpha, layerAlpha * 0.92, vFrontier);
    if (alpha < 0.015) discard;

    // Iluminação volumétrica barata: gradiente direcional na direção do sol baixo (self-shadowing falso!)
    vec2 sunXZ = normalize(uSunDir.xz);
    float nSunShift = mNoise(p1 + sunXZ * 0.32);
    float sunLit = clamp((density - nSunShift) * 1.95 + 0.50 + vLayer * 0.26, 0.0, 1.0);

    vec3 col = mix(uMistShadowColor, uMistWarmColor, smoothstep(0.18, 0.88, sunLit));
    // Realce quente nas cristas de névoa iluminadas pelo sol baixo
    col += vec3(0.05, 0.038, 0.02) * smoothstep(0.56, 0.96, sunLit) * (0.45 + 0.55 * vLayer);

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const SKY_CLOUD_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const SKY_CLOUD_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float sHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }
  float sNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x),
      mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float r = length((vUv - 0.5) * 2.0);
    if (r >= 1.0) discard;
    float mask = pow(1.0 - smoothstep(0.1, 1.0, r), 1.6);
    float n = sNoise(vUv * 3.8 + vec2(uTime * 0.04, 0.0)) * 0.65 + sNoise(vUv * 7.5) * 0.35;
    float alpha = mask * smoothstep(0.32, 0.85, n) * uOpacity;
    if (alpha < 0.01) discard;
    vec3 col = mix(vec3(0.2, 0.16, 0.1), vec3(0.42, 0.34, 0.23), smoothstep(0.35, 0.9, n));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface PartingWisp {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  velocity: THREE.Vector3
  rotSpeed: number
  age: number
  maxAge: number
  baseScale: number
}

interface DriftingSkyCloud {
  mesh: THREE.Mesh
  shadow: THREE.Mesh
  speedX: number
  speedZ: number
  bobPhase: number
  baseY: number
}

function hash2d(q: number, r: number, salt = 0): number {
  const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453123
  return n - Math.floor(n)
}

function createSoftCloudSpriteTexture(rgbaCenter: string, rgbaMid: string): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.48)
    grad.addColorStop(0, rgbaCenter)
    grad.addColorStop(0.5, rgbaMid)
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * Sistema 3D de névoa volumétrica barata (Fog of War + nuvens altas):
 * 1. Camadas de planos/sprites com ruído fBM contínuo em world-space cobrindo
 *    áreas inexploradas com transição orgânica e suave nas fronteiras (sem bolinhas).
 * 2. Dissipação fluida em espiral quando novos hexágonos são explorados.
 * 3. Nuvens altas sutis deslizando com sombras suaves sobre o território.
 */
export class CloudSystem {
  readonly group = new THREE.Group()

  private fogBankGroup = new THREE.Group()
  private partingGroup = new THREE.Group()
  private skyCloudGroup = new THREE.Group()
  private skyShadowGroup = new THREE.Group()

  private fogMistMesh: THREE.InstancedMesh | null = null
  private fogUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    // Cores em espaço linear para névoa quente sob sol baixo ACESFilmic
    uMistWarmColor: { value: new THREE.Color(0.4, 0.32, 0.21) },
    uMistShadowColor: { value: new THREE.Color(0.17, 0.13, 0.08) },
  }
  private skyUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.22 },
  }

  private sharedPlaneGeo = new THREE.PlaneGeometry(1, 1)
  private shadowTex: THREE.CanvasTexture | null = null
  private wispTex: THREE.CanvasTexture | null = null
  private skyClouds: DriftingSkyCloud[] = []
  private partingWisps: PartingWisp[] = []

  private prevFogZero = new Set<HexKey>()
  private lastFogEntries: Array<{ key: HexKey; x: number; z: number; q: number; r: number; isFrontier: boolean; isMapEdge: boolean }> = []
  private lastMapSignature = ''
  private quality: CloudQuality = 'alta'
  private bounds = { minX: -12, maxX: 38, minZ: -12, maxZ: 38 }

  constructor() {
    this.group.add(this.fogBankGroup, this.partingGroup, this.skyShadowGroup, this.skyCloudGroup)
  }

  setQuality(quality: CloudQuality): void {
    if (this.quality === quality) return
    this.quality = quality
    this.rebuildSkyClouds()
    this.rebuildFogBank(this.lastFogEntries)
  }

  sync(state: GameState, viewerPlayerId: string): void {
    const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
    const tiles = Object.values(state.tiles)

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const tile of tiles) {
      const { x, z } = axialToWorld(tile, HEX_RADIUS)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    const newBounds = { minX, maxX, minZ, maxZ }
    const mapSig = `${state.scenarioId}:${state.seed}:${tiles.length}:${viewerPlayerId}`
    const mapChanged = mapSig !== this.lastMapSignature

    this.bounds = newBounds
    if (mapChanged || this.skyClouds.length === 0) {
      this.rebuildSkyClouds()
    }

    const currentFogZero = new Set<HexKey>()
    const fogEntries: Array<{
      key: HexKey
      x: number
      z: number
      q: number
      r: number
      isFrontier: boolean
      isMapEdge: boolean
    }> = []

    for (const tile of tiles) {
      const key = hexKey(tile.q, tile.r)
      const vis = viewer ? (viewer.fog[key] ?? 0) : 2
      if (vis === 0) {
        currentFogZero.add(key)
        const neighbors = hexNeighbors(tile)
        const isMapEdge = neighbors.some(nb => !state.tiles[hexKey(nb.q, nb.r)])
        const isFrontier = neighbors.some(nb => {
          const nk = hexKey(nb.q, nb.r)
          return Boolean(state.tiles[nk]) && (viewer ? (viewer.fog[nk] ?? 0) : 2) > 0
        })
        const { x, z } = axialToWorld(tile, HEX_RADIUS)
        fogEntries.push({ key, x, z, q: tile.q, r: tile.r, isFrontier, isMapEdge })
      }
    }

    // Dissipação fluida em espiral ao descobrir novos hexágonos
    if (!mapChanged && this.prevFogZero.size > 0) {
      let spawnedTiles = 0
      for (const oldKey of this.prevFogZero) {
        if (!currentFogZero.has(oldKey) && spawnedTiles < 14) {
          const tile = state.tiles[oldKey]
          if (tile) {
            const { x, z } = axialToWorld(tile, HEX_RADIUS)
            this.spawnPartingMist(x, z)
            spawnedTiles += 1
          }
        }
      }
    }

    this.prevFogZero = currentFogZero
    this.lastMapSignature = mapSig
    this.lastFogEntries = fogEntries
    this.rebuildFogBank(fogEntries)
  }

  update(dt: number): void {
    this.fogUniforms.uTime.value += dt
    this.skyUniforms.uTime.value += dt

    const pad = 10
    const spanX = Math.max(20, this.bounds.maxX - this.bounds.minX + pad * 2)
    const spanZ = Math.max(20, this.bounds.maxZ - this.bounds.minZ + pad * 2)
    const minX = this.bounds.minX - pad
    const maxX = this.bounds.maxX + pad
    const minZ = this.bounds.minZ - pad
    const maxZ = this.bounds.maxZ + pad
    const t = this.skyUniforms.uTime.value

    for (const sc of this.skyClouds) {
      sc.mesh.position.x += sc.speedX * dt
      sc.mesh.position.z += sc.speedZ * dt
      sc.mesh.position.y = sc.baseY + Math.sin(t * 0.45 + sc.bobPhase) * 0.12

      if (sc.mesh.position.x < minX) sc.mesh.position.x += spanX
      else if (sc.mesh.position.x > maxX) sc.mesh.position.x -= spanX
      if (sc.mesh.position.z < minZ) sc.mesh.position.z += spanZ
      else if (sc.mesh.position.z > maxZ) sc.mesh.position.z -= spanZ

      sc.shadow.position.set(sc.mesh.position.x + 1.85, 0.44, sc.mesh.position.z - 1.15)
    }

    for (let i = this.partingWisps.length - 1; i >= 0; i -= 1) {
      const p = this.partingWisps[i]!
      p.age += dt
      const progress = p.age / p.maxAge
      if (progress >= 1) {
        this.partingGroup.remove(p.mesh)
        p.mat.dispose()
        this.partingWisps.splice(i, 1)
        continue
      }
      const easeOut = 1 - Math.pow(1 - progress, 2.2)
      p.mesh.position.addScaledVector(p.velocity, dt * (1 - progress * 0.5))
      p.mesh.rotation.z += p.rotSpeed * dt
      const s = p.baseScale * (1 + easeOut * 0.9)
      p.mesh.scale.set(s, s, 1)
      p.mat.opacity = (1 - progress) * (1 - progress) * 0.58
    }
  }

  dispose(): void {
    this.clearFogBank()
    this.clearSkyClouds()
    for (const p of this.partingWisps) {
      this.partingGroup.remove(p.mesh)
      p.mat.dispose()
    }
    this.partingWisps = []
    this.sharedPlaneGeo.dispose()
    this.shadowTex?.dispose()
    this.shadowTex = null
    this.wispTex?.dispose()
    this.wispTex = null
  }

  private spawnPartingMist(x: number, z: number): void {
    if (this.partingWisps.length > 48 || this.quality === 'baixa') return
    if (!this.wispTex) {
      this.wispTex = createSoftCloudSpriteTexture('rgba(246, 236, 214, 0.72)', 'rgba(235, 222, 196, 0.28)')
    }
    const count = this.quality === 'media' ? 2 : 3
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.8
      const speed = 1.0 + Math.random() * 0.9
      const mat = new THREE.MeshBasicMaterial({
        map: this.wispTex,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(this.sharedPlaneGeo, mat)
      const baseScale = 1.6 + Math.random() * 0.8
      mesh.rotation.x = -Math.PI / 2 + (Math.random() - 0.5) * 0.25
      mesh.rotation.z = Math.random() * Math.PI * 2
      mesh.position.set(x + Math.cos(ang) * 0.25, 0.65 + i * 0.14, z + Math.sin(ang) * 0.25)
      mesh.scale.set(baseScale, baseScale, 1)
      mesh.raycast = () => {}
      this.partingGroup.add(mesh)
      this.partingWisps.push({
        mesh,
        mat,
        velocity: new THREE.Vector3(Math.cos(ang) * speed, 0.65 + Math.random() * 0.45, Math.sin(ang) * speed),
        rotSpeed: (Math.random() - 0.5) * 1.1,
        age: 0,
        maxAge: 0.8 + Math.random() * 0.35,
        baseScale,
      })
    }
  }

  private rebuildFogBank(
    entries: Array<{ key: HexKey; x: number; z: number; q: number; r: number; isFrontier: boolean; isMapEdge: boolean }>,
  ): void {
    this.clearFogBank()
    if (entries.length === 0) return

    // Em qualidade baixa, apenas 1 camada esparsa; média/alta, 2 camadas volumétricas suaves
    // Deixa os tiles de pedra clara nas bordas mais visíveis e envolve o interior inexplorado em névoa real
    const layersPerTile = this.quality === 'baixa' ? 1 : 2
    const filtered = entries.filter(e => {
      if (this.quality === 'baixa') return e.isFrontier || ((Math.abs(e.q + e.r) % 2) === 0)
      return true
    })
    if (filtered.length === 0) return

    // Evita sobreposição excessiva no interior: coloca 1 plano grande por tile + 1 camada extra elevada na fronteira e em 55% do interior
    const planes: Array<{
      x: number
      y: number
      z: number
      scaleX: number
      scaleY: number
      rotX: number
      rotY: number
      rotZ: number
      phase: number
      layer: number
      frontier: number
    }> = []

    for (const e of filtered) {
      const h1 = hash2d(e.q, e.r, 1)
      const h2 = hash2d(e.q, e.r, 2)
      const h3 = hash2d(e.q, e.r, 3)

      // Nas pedras da margem externa da água (isMapEdge && !isFrontier), névoa bem leve para mostrar a moldura de pedras!
      const edgeScale = e.isMapEdge ? 0.72 : 1.0

      // Camada 0: lençol baixo macio que esconde as emendas dos hexágonos inexplorados
      if (!e.isMapEdge) {
        planes.push({
          x: e.x + (h1 - 0.5) * 0.42,
          y: 0.54 + h2 * 0.14 + (e.isFrontier ? 0.04 : 0.08),
          z: e.z + (h2 - 0.5) * 0.42,
          scaleX: (3.05 + h3 * 0.85) * edgeScale,
          scaleY: (2.85 + h1 * 0.85) * edgeScale,
          rotX: -Math.PI / 2 + (h1 - 0.5) * 0.16,
          rotY: 0,
          rotZ: h3 * Math.PI * 2,
          phase: h1,
          layer: 0.0,
          frontier: e.isFrontier ? 1.0 : 0.0,
        })
      }

      // Camada 1: planos elevados inclinados (volume fofo na fronteira e interior)
      if (layersPerTile >= 2 && (e.isFrontier || h2 > 0.25) && !e.isMapEdge) {
        planes.push({
          x: e.x + (h2 - 0.5) * 0.55,
          y: 0.84 + h3 * 0.24,
          z: e.z + (h3 - 0.5) * 0.55,
          scaleX: 2.75 + h1 * 0.90,
          scaleY: 2.55 + h2 * 0.80,
          // Levemente inclinado em direção à câmera isométrica -> dá profundidade volumétrica barata!
          rotX: -Math.PI / 2 + 0.36 + (h3 - 0.5) * 0.14,
          rotY: (h1 - 0.5) * 0.28,
          rotZ: h2 * Math.PI * 2,
          phase: h2,
          layer: 1.0,
          frontier: e.isFrontier ? 1.0 : 0.0,
        })
      }
    }

    if (planes.length === 0) return

    const geo = this.sharedPlaneGeo.clone()
    const phases = new Float32Array(planes.length)
    const layers = new Float32Array(planes.length)
    const frontiers = new Float32Array(planes.length)

    const mat = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_MIST_VERTEX,
      fragmentShader: VOLUMETRIC_MIST_FRAGMENT,
      uniforms: this.fogUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    this.fogMistMesh = new THREE.InstancedMesh(geo, mat, planes.length)
    this.fogMistMesh.raycast = () => {}
    this.fogMistMesh.frustumCulled = false
    this.fogMistMesh.renderOrder = 3

    const dummy = new THREE.Object3D()
    planes.forEach((pl, idx) => {
      dummy.position.set(pl.x, pl.y, pl.z)
      dummy.rotation.set(pl.rotX, pl.rotY, pl.rotZ)
      dummy.scale.set(pl.scaleX, pl.scaleY, 1)
      dummy.updateMatrix()
      this.fogMistMesh!.setMatrixAt(idx, dummy.matrix)
      phases[idx] = pl.phase
      layers[idx] = pl.layer
      frontiers[idx] = pl.frontier
    })

    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1))
    geo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(layers, 1))
    geo.setAttribute('aFrontier', new THREE.InstancedBufferAttribute(frontiers, 1))
    this.fogMistMesh.instanceMatrix.needsUpdate = true
    this.fogBankGroup.add(this.fogMistMesh)
  }

  private clearFogBank(): void {
    if (this.fogMistMesh) {
      this.fogBankGroup.remove(this.fogMistMesh)
      this.fogMistMesh.geometry.dispose()
      ;(this.fogMistMesh.material as THREE.Material).dispose()
      this.fogMistMesh = null
    }
  }

  private rebuildSkyClouds(): void {
    this.clearSkyClouds()
    const cloudCount = this.quality === 'baixa' ? 2 : this.quality === 'media' ? 4 : 6
    if (!this.shadowTex) {
      this.shadowTex = createSoftCloudSpriteTexture('rgba(34, 22, 12, 0.24)', 'rgba(34, 22, 12, 0.10)')
    }

    const spanX = Math.max(22, this.bounds.maxX - this.bounds.minX + 18)
    const spanZ = Math.max(22, this.bounds.maxZ - this.bounds.minZ + 18)
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_CLOUD_VERTEX,
      fragmentShader: SKY_CLOUD_FRAGMENT,
      uniforms: this.skyUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    for (let i = 0; i < cloudCount; i += 1) {
      const h1 = hash2d(i + 7, i * 3 + 11, 5)
      const h2 = hash2d(i + 13, i * 5 + 17, 6)
      const h3 = hash2d(i + 19, i * 7 + 23, 7)

      const mesh = new THREE.Mesh(this.sharedPlaneGeo, skyMat)
      const baseY = 6.2 + h3 * 1.8
      mesh.rotation.x = -Math.PI / 2
      mesh.rotation.z = h1 * Math.PI * 2
      const sx = 5.5 + h2 * 3.8
      const sy = 4.2 + h3 * 2.8
      mesh.scale.set(sx, sy, 1)
      mesh.position.set(this.bounds.minX - 6 + h1 * spanX, baseY, this.bounds.minZ - 6 + h2 * spanZ)
      mesh.raycast = () => {}
      this.skyCloudGroup.add(mesh)

      const shadowMat = new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
      const shadow = new THREE.Mesh(this.sharedPlaneGeo, shadowMat)
      shadow.rotation.x = -Math.PI / 2
      shadow.scale.set(sx * 0.92, sy * 0.85, 1)
      shadow.position.set(mesh.position.x + 1.85, 0.44, mesh.position.z - 1.15)
      shadow.raycast = () => {}
      this.skyShadowGroup.add(shadow)

      this.skyClouds.push({
        mesh,
        shadow,
        speedX: 0.24 + h3 * 0.16,
        speedZ: -0.08 - h1 * 0.08,
        bobPhase: h2 * Math.PI * 2,
        baseY,
      })
    }
  }

  private clearSkyClouds(): void {
    const disposedMats = new Set<THREE.Material>()
    for (const sc of this.skyClouds) {
      this.skyCloudGroup.remove(sc.mesh)
      this.skyShadowGroup.remove(sc.shadow)
      const m1 = sc.mesh.material as THREE.Material
      const m2 = sc.shadow.material as THREE.Material
      if (!disposedMats.has(m1)) {
        m1.dispose()
        disposedMats.add(m1)
      }
      if (!disposedMats.has(m2)) {
        m2.dispose()
        disposedMats.add(m2)
      }
    }
    this.skyClouds = []
  }
}
