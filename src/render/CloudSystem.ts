import * as THREE from 'three'
import { axialToWorld, hexKey, hexNeighbors } from '../core/hex'
import type { HexKey } from '../core/hex'
import type { GameState } from '../core/types'
import { HEX_RADIUS } from './MapMesh'
import { SUN_DIR } from './lighting'

export type CloudQuality = 'baixa' | 'media' | 'alta'

const FOG_CLOUD_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aEdge;
  uniform float uTime;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vPhase;
  varying float vEdge;
  varying float vLocalY;

  void main() {
    vPhase = aPhase;
    vEdge = aEdge;
    vLocalY = position.y;

    // Gentle volumetric billowing along local normal
    vec3 p = position;
    float billow1 = sin(p.x * 3.1 + uTime * 0.85 + aPhase * 6.2831) * cos(p.z * 2.9 - uTime * 0.65 + aPhase * 3.14);
    float billow2 = sin(p.y * 3.8 + uTime * 1.05 + aPhase * 9.42) * 0.5;
    float disp = (billow1 * 0.085 + billow2 * 0.045);
    p += normal * disp;

    // Subtle breathing and bobbing per cloud puff
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);
    worldPos.y += sin(uTime * 0.9 + aPhase * 6.2831 + worldPos.x * 0.28 + worldPos.z * 0.22) * 0.065;
    worldPos.x += sin(uTime * 0.32 + aPhase * 4.5) * 0.055;
    worldPos.z += cos(uTime * 0.28 + aPhase * 3.7) * 0.045;

    mat3 normMat = mat3(modelMatrix) * mat3(instanceMatrix);
    vNormalWorld = normalize(normMat * normal);
    vWorldPos = worldPos.xyz;

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const FOG_CLOUD_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vPhase;
  varying float vEdge;
  varying float vLocalY;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Soft wrapped sunlight + sky hemisphere gradient for lush cumulus volume
    float ndl = dot(N, L);
    float wrapSun = smoothstep(-0.35, 0.85, ndl);
    float upBias = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);

    // Subtle procedural fluff variation across world coordinates
    float fluff = sin(vWorldPos.x * 2.1 + uTime * 0.35) * cos(vWorldPos.z * 2.0 - uTime * 0.25) * 0.5 + 0.5;

    // Cores autoradas em espaço linear para pergaminho quente (#e6d4b1) sob NeutralToneMapping
    vec3 shadowCol = vec3(0.32, 0.25, 0.17);   // Sombra sépia suave na base da nuvem
    vec3 midCol = vec3(0.66, 0.56, 0.41);      // Corpo em pergaminho velino
    vec3 sunTopCol = vec3(0.90, 0.82, 0.65);   // Topo aquecido pelo sol tropical

    vec3 col = mix(shadowCol, midCol, smoothstep(0.08, 0.75, upBias * 0.65 + wrapSun * 0.45));
    col = mix(col, sunTopCol, smoothstep(0.45, 0.98, wrapSun * 0.75 + fluff * 0.25));

    // Warm golden rim scattering (silver lining)
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.3);
    float sunAlign = clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0);
    col += vec3(0.96, 0.82, 0.52) * fresnel * (0.16 + 0.14 * sunAlign);

    // Slight warm tint near frontier edge puffs so borders blend gently into biomes
    col = mix(col, vec3(0.82, 0.72, 0.54), vEdge * 0.14);

    // Atmospheric distance fog
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.75));

    float alpha = mix(0.70, 0.45, vEdge) * smoothstep(-0.98, -0.35, vLocalY);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const SKY_CLOUD_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vLocalY = position.y;
    vec3 p = position;
    p += normal * (sin(p.x * 2.8 + uTime * 0.6) * cos(p.z * 2.5 - uTime * 0.45) * 0.06);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const SKY_CLOUD_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uOpacity;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    float ndl = smoothstep(-0.3, 0.9, dot(N, L));
    float up = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.0);

    // Cores autoradas em espaço linear para nuvens altas suaves e quentes
    vec3 under = vec3(0.46, 0.42, 0.36);
    vec3 crown = vec3(0.94, 0.87, 0.74);
    vec3 col = mix(under, crown, smoothstep(0.15, 0.9, up * 0.55 + ndl * 0.55));
    col += vec3(0.98, 0.86, 0.62) * fresnel * 0.14;

    // Soft feathered edges so high clouds look airy and never harsh
    float edgeFade = smoothstep(0.0, 0.48, max(dot(N, V), 0.0));
    float alpha = uOpacity * (0.45 + 0.55 * edgeFade) * smoothstep(-0.95, -0.25, vLocalY);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface PartingPuff {
  mesh: THREE.Mesh
  mat: THREE.MeshStandardMaterial
  velocity: THREE.Vector3
  rotSpeed: number
  age: number
  maxAge: number
  baseScale: number
}

interface DriftingSkyCloud {
  group: THREE.Group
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

function createSoftShadowTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48)
    grad.addColorStop(0, 'rgba(38, 26, 16, 0.32)')
    grad.addColorStop(0.55, 'rgba(38, 26, 16, 0.14)')
    grad.addColorStop(1, 'rgba(38, 26, 16, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * Sistema 3D dedicado de nuvens estilizadas:
 * 1. Banco volumétrico de nuvens cúmulus sobre hexágonos inexplorados (névoa de guerra),
 *    com shader de iluminação solar + subsurface/Fresnel + respiração animada.
 * 2. Dissipação dinâmica em espiral quando o jogador revela novos hexágonos.
 * 3. Nuvens altas flutuando nos ventos alísios com sombras suaves deslizando no terreno.
 */
export class CloudSystem {
  readonly group = new THREE.Group()

  private fogBankGroup = new THREE.Group()
  private partingGroup = new THREE.Group()
  private skyCloudGroup = new THREE.Group()
  private skyShadowGroup = new THREE.Group()

  private fogPuffMesh: THREE.InstancedMesh | null = null
  private fogMistMesh: THREE.InstancedMesh | null = null
  private fogUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    uFogColor: { value: new THREE.Color('#e6d4b1') },
    uFogDensity: { value: 0.0068 },
  }
  private skyUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    uOpacity: { value: 0.30 },
  }

  private sharedPuffGeo = new THREE.IcosahedronGeometry(1, 2)
  private sharedMistGeo = new THREE.CylinderGeometry(HEX_RADIUS * 1.12, HEX_RADIUS * 1.18, 0.24, 6)
  private shadowTex: THREE.CanvasTexture | null = null
  private skyClouds: DriftingSkyCloud[] = []
  private partingPuffs: PartingPuff[] = []

  private prevFogZero = new Set<HexKey>()
  private lastFogEntries: Array<{ key: HexKey; x: number; z: number; q: number; r: number; isFrontier: boolean }> = []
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
    const fogEntries: Array<{ key: HexKey; x: number; z: number; q: number; r: number; isFrontier: boolean }> = []

    for (const tile of tiles) {
      const key = hexKey(tile.q, tile.r)
      const vis = viewer ? (viewer.fog[key] ?? 0) : 2
      if (vis === 0) {
        currentFogZero.add(key)
        const isFrontier = hexNeighbors(tile).some(nb => {
          const nk = hexKey(nb.q, nb.r)
          return Boolean(state.tiles[nk]) && (viewer ? (viewer.fog[nk] ?? 0) : 2) > 0
        })
        const { x, z } = axialToWorld(tile, HEX_RADIUS)
        fogEntries.push({ key, x, z, q: tile.q, r: tile.r, isFrontier })
      }
    }

    // Spawn dynamic parting cloud puffs on newly explored hexes!
    if (!mapChanged && this.prevFogZero.size > 0) {
      let spawnedTiles = 0
      for (const oldKey of this.prevFogZero) {
        if (!currentFogZero.has(oldKey) && spawnedTiles < 14) {
          const tile = state.tiles[oldKey]
          if (tile) {
            const { x, z } = axialToWorld(tile, HEX_RADIUS)
            this.spawnPartingCloud(x, z)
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

    // Drift high-altitude sky clouds along Brazilian northeast trade winds (ventos alísios)
    const pad = 10
    const spanX = Math.max(20, this.bounds.maxX - this.bounds.minX + pad * 2)
    const spanZ = Math.max(20, this.bounds.maxZ - this.bounds.minZ + pad * 2)
    const minX = this.bounds.minX - pad
    const maxX = this.bounds.maxX + pad
    const minZ = this.bounds.minZ - pad
    const maxZ = this.bounds.maxZ + pad
    const t = this.skyUniforms.uTime.value

    for (const sc of this.skyClouds) {
      sc.group.position.x += sc.speedX * dt
      sc.group.position.z += sc.speedZ * dt
      sc.group.position.y = sc.baseY + Math.sin(t * 0.55 + sc.bobPhase) * 0.14

      if (sc.group.position.x < minX) sc.group.position.x += spanX
      else if (sc.group.position.x > maxX) sc.group.position.x -= spanX
      if (sc.group.position.z < minZ) sc.group.position.z += spanZ
      else if (sc.group.position.z > maxZ) sc.group.position.z -= spanZ

      // Soft ground cloud shadow offset opposite sun direction
      sc.shadow.position.set(sc.group.position.x - 1.35, 0.29, sc.group.position.z - 1.15)
    }

    // Update parting fog-reveal cloud puffs
    for (let i = this.partingPuffs.length - 1; i >= 0; i -= 1) {
      const p = this.partingPuffs[i]!
      p.age += dt
      const progress = p.age / p.maxAge
      if (progress >= 1) {
        this.partingGroup.remove(p.mesh)
        p.mat.dispose()
        this.partingPuffs.splice(i, 1)
        continue
      }
      const easeOut = 1 - Math.pow(1 - progress, 2.4)
      p.mesh.position.addScaledVector(p.velocity, dt * (1 - progress * 0.55))
      p.mesh.rotation.y += p.rotSpeed * dt
      const scale = p.baseScale * (1 + easeOut * 0.65)
      p.mesh.scale.set(scale * 1.12, scale * (0.72 - progress * 0.25), scale * 1.05)
      p.mat.opacity = (1 - progress) * (1 - progress) * 0.88
    }
  }

  dispose(): void {
    this.clearFogBank()
    this.clearSkyClouds()
    for (const p of this.partingPuffs) {
      this.partingGroup.remove(p.mesh)
      p.mat.dispose()
    }
    this.partingPuffs = []
    this.sharedPuffGeo.dispose()
    this.sharedMistGeo.dispose()
    this.shadowTex?.dispose()
    this.shadowTex = null
  }

  private spawnPartingCloud(x: number, z: number): void {
    if (this.partingPuffs.length > 56) return
    const puffCount = this.quality === 'baixa' ? 0 : this.quality === 'media' ? 2 : 3
    for (let i = 0; i < puffCount; i += 1) {
      const ang = (i / puffCount) * Math.PI * 2 + Math.random() * 0.7
      const speed = 1.2 + Math.random() * 1.15
      const mat = new THREE.MeshStandardMaterial({
        color: '#f4e9d2',
        emissive: '#e6d4b1',
        emissiveIntensity: 0.18,
        roughness: 0.92,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(this.sharedPuffGeo, mat)
      const baseScale = 0.42 + Math.random() * 0.26
      mesh.position.set(
        x + Math.cos(ang) * 0.22,
        0.72 + Math.random() * 0.25,
        z + Math.sin(ang) * 0.22,
      )
      mesh.scale.set(baseScale * 1.15, baseScale * 0.72, baseScale * 1.05)
      mesh.raycast = () => {}
      this.partingGroup.add(mesh)
      this.partingPuffs.push({
        mesh,
        mat,
        velocity: new THREE.Vector3(Math.cos(ang) * speed, 0.85 + Math.random() * 0.55, Math.sin(ang) * speed),
        rotSpeed: (Math.random() - 0.5) * 1.6,
        age: 0,
        maxAge: 0.75 + Math.random() * 0.35,
        baseScale,
      })
    }
  }

  private rebuildFogBank(
    entries: Array<{ key: HexKey; x: number; z: number; q: number; r: number; isFrontier: boolean }>,
  ): void {
    this.clearFogBank()
    if (entries.length === 0) return

    // Qualidade: alta=2, media=1, baixa=0 (em baixa, sem bolhas de neblina)
    const puffsPerTile = this.quality === 'baixa' ? 0 : this.quality === 'media' ? 1 : 2
    // Modo pergaminho: névoa suave apenas nos tiles de fronteira; interior permanece hex plano #e6d4b1
    const frontierEntries = entries.filter(e => e.isFrontier)
    if (puffsPerTile === 0 || frontierEntries.length === 0) return

    const totalPuffs = frontierEntries.length * puffsPerTile

    const puffGeo = this.sharedPuffGeo.clone()
    const phases = new Float32Array(totalPuffs)
    const edges = new Float32Array(totalPuffs)

    const puffMat = new THREE.ShaderMaterial({
      vertexShader: FOG_CLOUD_VERTEX,
      fragmentShader: FOG_CLOUD_FRAGMENT,
      uniforms: this.fogUniforms,
      transparent: true,
      depthWrite: false,
    })

    this.fogPuffMesh = new THREE.InstancedMesh(puffGeo, puffMat, totalPuffs)
    this.fogPuffMesh.raycast = () => {}
    this.fogPuffMesh.frustumCulled = false

    const mistMat = new THREE.MeshStandardMaterial({
      color: '#e6d4b1',
      emissive: '#c9b086',
      emissiveIntensity: 0.12,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
    this.fogMistMesh = new THREE.InstancedMesh(this.sharedMistGeo, mistMat, frontierEntries.length)
    this.fogMistMesh.raycast = () => {}
    this.fogMistMesh.frustumCulled = false

    const dummy = new THREE.Object3D()
    let puffIdx = 0

    frontierEntries.forEach((entry, tileIdx) => {
      const h1 = hash2d(entry.q, entry.r, 1)
      const h2 = hash2d(entry.q, entry.r, 2)
      const frontierScale = 0.82

      // Lower continuous mist deck under fog clouds
      dummy.position.set(entry.x, 0.30, entry.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(0.92, 0.72, 0.92)
      dummy.updateMatrix()
      this.fogMistMesh!.setMatrixAt(tileIdx, dummy.matrix)

      // Puff 0: Main cumulus dome
      const mainR = (0.72 + h1 * 0.22) * frontierScale
      const mainH = (0.19 + h2 * 0.09) * frontierScale
      dummy.position.set(
        entry.x + (h1 - 0.5) * 0.22,
        0.38 + h2 * 0.08,
        entry.z + (h2 - 0.5) * 0.22,
      )
      dummy.rotation.set(h1 * 0.4, h2 * Math.PI * 2, (h1 - 0.5) * 0.3)
      dummy.scale.set(mainR * 1.18, mainH, mainR)
      dummy.updateMatrix()
      this.fogPuffMesh!.setMatrixAt(puffIdx, dummy.matrix)
      phases[puffIdx] = h1
      edges[puffIdx] = 0
      puffIdx += 1

      // Satellite cumulus puffs overlapping neighboring hexes organically
      for (let s = 1; s < puffsPerTile; s += 1) {
        const hs1 = hash2d(entry.q, entry.r, 10 + s * 3)
        const hs2 = hash2d(entry.q, entry.r, 20 + s * 3)
        const ang = ((s - 1) / Math.max(1, puffsPerTile - 1)) * Math.PI * 2 + h1 * 2.1 + hs1 * 0.9
        const dist = (0.38 + hs2 * 0.26) * frontierScale
        const sr = (0.52 + hs1 * 0.20) * frontierScale
        const sh = (0.14 + hs2 * 0.08) * frontierScale
        dummy.position.set(
          entry.x + Math.cos(ang) * dist,
          0.33 + hs2 * 0.08,
          entry.z + Math.sin(ang) * dist,
        )
        dummy.rotation.set(hs2 * 0.5, hs1 * Math.PI * 2, hs1 * 0.3)
        dummy.scale.set(sr * 1.15, sh, sr * 0.95)
        dummy.updateMatrix()
        this.fogPuffMesh!.setMatrixAt(puffIdx, dummy.matrix)
        phases[puffIdx] = hs1
        edges[puffIdx] = 1
        puffIdx += 1
      }
    })

    puffGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1))
    puffGeo.setAttribute('aEdge', new THREE.InstancedBufferAttribute(edges, 1))
    this.fogPuffMesh.instanceMatrix.needsUpdate = true
    this.fogMistMesh.instanceMatrix.needsUpdate = true
    this.fogBankGroup.add(this.fogMistMesh, this.fogPuffMesh)
  }

  private rebuildSkyClouds(): void {
    this.clearSkyClouds()
    const count = this.quality === 'baixa' ? 0 : this.quality === 'media' ? 5 : 8
    if (count === 0) return
    if (!this.shadowTex) this.shadowTex = createSoftShadowTexture()

    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_CLOUD_VERTEX,
      fragmentShader: SKY_CLOUD_FRAGMENT,
      uniforms: this.skyUniforms,
      transparent: true,
      depthWrite: false,
    })

    const pad = 8
    const minX = this.bounds.minX - pad
    const maxX = this.bounds.maxX + pad
    const minZ = this.bounds.minZ - pad
    const maxZ = this.bounds.maxZ + pad
    const spanX = Math.max(20, maxX - minX)
    const spanZ = Math.max(20, maxZ - minZ)

    for (let i = 0; i < count; i += 1) {
      const h1 = hash2d(i * 3.1, i * 7.3, 41)
      const h2 = hash2d(i * 5.7, i * 2.9, 53)
      const h3 = hash2d(i * 1.9, i * 4.3, 67)

      const cloud = new THREE.Group()
      const baseScale = 0.85 + h3 * 0.95
      const lobes = this.quality === 'media' ? 4 : 5

      for (let j = 0; j < lobes; j += 1) {
        const lh = hash2d(i, j, 91)
        const lx = (j - (lobes - 1) / 2) * 0.72 * baseScale
        const lz = (lh - 0.5) * 0.55 * baseScale
        const ly = (j === Math.floor(lobes / 2) ? 0.24 : 0.04) * baseScale
        const puff = new THREE.Mesh(this.sharedPuffGeo, skyMat)
        const pr = (j === Math.floor(lobes / 2) ? 0.78 : 0.48 + lh * 0.24) * baseScale
        puff.position.set(lx, ly, lz)
        puff.scale.set(pr * 1.25, pr * 0.58, pr * 0.96)
        puff.raycast = () => {}
        cloud.add(puff)
      }

      const startX = minX + h1 * spanX
      const startZ = minZ + h2 * spanZ
      const baseY = 5.4 + h3 * 2.4
      cloud.position.set(startX, baseY, startZ)
      cloud.rotation.y = h3 * Math.PI * 2
      this.skyCloudGroup.add(cloud)

      // Matching subtle drifting cloud shadow on the terrain
      const shadowMat = new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: this.quality === 'media' ? 0.09 : 0.12,
        depthWrite: false,
      })
      const shadowSize = 3.2 * baseScale
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(shadowSize * 1.25, shadowSize), shadowMat)
      shadow.rotation.x = -Math.PI / 2
      shadow.position.set(startX - 1.35, 0.29, startZ - 1.15)
      shadow.raycast = () => {}
      this.skyShadowGroup.add(shadow)

      // Trade winds drift gently from Atlantic NE toward interior SW
      const speedFactor = 0.24 + h3 * 0.22
      this.skyClouds.push({
        group: cloud,
        shadow,
        speedX: -speedFactor * 0.82,
        speedZ: speedFactor * 0.48,
        bobPhase: h1 * Math.PI * 2,
        baseY,
      })
    }
  }

  private clearFogBank(): void {
    if (this.fogPuffMesh) {
      this.fogBankGroup.remove(this.fogPuffMesh)
      this.fogPuffMesh.geometry.dispose()
      ;(this.fogPuffMesh.material as THREE.Material).dispose()
      this.fogPuffMesh = null
    }
    if (this.fogMistMesh) {
      this.fogBankGroup.remove(this.fogMistMesh)
      ;(this.fogMistMesh.material as THREE.Material).dispose()
      this.fogMistMesh = null
    }
  }

  private clearSkyClouds(): void {
    const disposedMats = new Set<THREE.Material>()
    for (const sc of this.skyClouds) {
      this.skyCloudGroup.remove(sc.group)
      sc.group.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material as THREE.Material
          if (!disposedMats.has(mat)) {
            disposedMats.add(mat)
            mat.dispose()
          }
        }
      })
      this.skyShadowGroup.remove(sc.shadow)
      sc.shadow.geometry.dispose()
      ;(sc.shadow.material as THREE.Material).dispose()
    }
    this.skyClouds = []
  }
}
