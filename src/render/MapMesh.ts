import * as THREE from 'three'
import { axialToWorld, coordKey, hexKey } from '../core/hex'
import type { AxialCoord, HexKey } from '../core/hex'
import type { GameData, GameState, HexTile } from '../core/types'

export const HEX_RADIUS = 1.0
export const TILE_HEIGHT_BASE = 0.24

const WATER_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.y += sin(wp.x * 0.7 + uTime * 1.4) * 0.025 + cos(wp.z * 0.65 + uTime * 1.1) * 0.02;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const WATER_FRAGMENT_SHADER = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;
  void main() {
    float w1 = sin(vWorldPos.x * 0.55 + vWorldPos.z * 0.35 + uTime * 0.9);
    float w2 = cos(vWorldPos.z * 0.65 - vWorldPos.x * 0.25 + uTime * 0.7);
    float wave = (w1 + w2) * 0.5;
    float northFactor = clamp((-vWorldPos.z + 18.0) / 36.0, 0.0, 1.0);
    vec3 deepCoast = vec3(0.08, 0.41, 0.51);
    vec3 shallowTurq = vec3(0.14, 0.58, 0.64);
    vec3 riverTea = vec3(0.16, 0.34, 0.38);
    vec3 baseCol = mix(deepCoast, shallowTurq, 0.45 + 0.16 * wave);
    baseCol = mix(baseCol, riverTea, northFactor * 0.22);
    float sparkle = smoothstep(0.84, 0.98, w1 * w2) * 0.08;
    gl_FragColor = vec4(baseCol + vec3(sparkle), 0.94);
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
  private treeCanopyMesh: THREE.InstancedMesh | null = null
  private treeTrunkMesh: THREE.InstancedMesh | null = null
  private hillConeMesh: THREE.InstancedMesh | null = null
  private borderGroup = new THREE.Group()
  private riverGroup = new THREE.Group()
  private resourceGroup = new THREE.Group()
  private highlightGroup = new THREE.Group()
  private waterPlane: THREE.Mesh | null = null
  private waterUniforms = { uTime: { value: 0 } }
  private colorblindMode: 'nenhum' | 'deuteranopia' | 'protanopia' | 'tritanopia' = 'nenhum'

  constructor() {
    this.group.add(this.riverGroup, this.borderGroup, this.resourceGroup, this.highlightGroup)
  }

  setColorblindMode(mode: 'nenhum' | 'deuteranopia' | 'protanopia' | 'tritanopia'): void {
    this.colorblindMode = mode
  }

  getTileHeight(tile: HexTile): number {
    if (tile.biome === 'agua') return 0.08
    if (tile.relief === 'serra') return TILE_HEIGHT_BASE + 0.55
    if (tile.relief === 'colina') return TILE_HEIGHT_BASE + 0.26
    return TILE_HEIGHT_BASE + (tile.seasonalState === 'alagado' ? -0.08 : 0)
  }

  getTileSurfaceY(tile: HexTile): number {
    return this.getTileHeight(tile)
  }

  rebuild(state: GameState, viewerPlayerId: string, data: GameData): void {
    this.clearMeshes()
    const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
    const tiles = Object.values(state.tiles)
    this.tileKeys = tiles.map(t => hexKey(t.q, t.r))

    // 1. Hexágonos com InstancedMesh (topo pontudo: CylinderGeometry com 6 lados, rotação Y = 0)
    const hexGeo = new THREE.CylinderGeometry(HEX_RADIUS * 0.985, HEX_RADIUS * 0.985, 1, 6)
    const hexMat = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.04,
      flatShading: true,
    })
    this.tileMesh = new THREE.InstancedMesh(hexGeo, hexMat, tiles.length)
    this.tileMesh.receiveShadow = true
    this.tileMesh.castShadow = false
    this.tileMesh.userData.isHexGrid = true

    const dummy = new THREE.Object3D()
    const col = new THREE.Color()

    const treePositions: Array<{ x: number; y: number; z: number; scale: number; color: string; isCactus?: boolean }> = []
    const mountainPositions: Array<{ x: number; y: number; z: number; scale: number; color: string }> = []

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
      const h = fog === 0 ? 0.16 : this.getTileHeight(tile)

      dummy.position.set(x, h / 2, z)
      dummy.scale.set(1, h, 1)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      this.tileMesh!.setMatrixAt(index, dummy.matrix)

      this.computeTileColor(tile, fog, data, col)
      this.tileMesh!.setColorAt(index, col)

      if (fog === 0) return

      // Vegetação low-poly por bioma
      if (tile.biome !== 'agua' && !tile.cityId) {
        const hash = Math.abs(Math.sin(tile.q * 12.9898 + tile.r * 78.233) * 43758.5453) % 1
        if (tile.nativeForest && !tile.deforested) {
          const count = tile.biome === 'amazonia' ? 3 : 2
          for (let i = 0; i < count; i += 1) {
            const ang = (i / count) * Math.PI * 2 + hash * 4
            const rad = 0.25 + ((hash * (i + 2)) % 0.32)
            treePositions.push({
              x: x + Math.cos(ang) * rad,
              y: h,
              z: z + Math.sin(ang) * rad,
              scale: tile.biome === 'amazonia' ? 0.34 : 0.28,
              color: tile.biome === 'amazonia' ? '#174f29' : '#236e42',
            })
          }
        } else if (tile.biome === 'cerrado' && hash > 0.35) {
          treePositions.push({
            x: x + (hash - 0.5) * 0.4,
            y: h,
            z: z + ((hash * 3) % 0.4) - 0.2,
            scale: 0.22,
            color: hash > 0.72 ? '#ecc02a' : '#7b8034', // Ipê amarelo e árvores tortas
          })
        } else if (tile.biome === 'caatinga' && hash > 0.35) {
          treePositions.push({
            x: x + (hash - 0.5) * 0.4,
            y: h,
            z: z + ((hash * 5) % 0.4) - 0.2,
            scale: 0.2,
            color: tile.seasonalState === 'chuva' ? '#589c3b' : '#7d9258',
            isCactus: true,
          })
        } else if (tile.biome === 'pampa' && hash > 0.65) {
          treePositions.push({
            x: x + (hash - 0.5) * 0.45,
            y: h,
            z: z + ((hash * 7) % 0.45) - 0.22,
            scale: 0.2,
            color: '#467a34',
          })
        } else if (tile.biome === 'pantanal' && hash > 0.45) {
          treePositions.push({
            x: x + (hash - 0.5) * 0.4,
            y: h,
            z: z + ((hash * 3) % 0.4) - 0.2,
            scale: 0.22,
            color: hash > 0.72 ? '#e377a6' : '#3d8a52', // Ipê rosa
          })
        }
      }

      // Serras em destaque de diorama
      if (tile.relief === 'serra') {
        mountainPositions.push({
          x,
          y: h,
          z,
          scale: 0.55,
          color: tile.biome === 'mata_atlantica' ? '#3d6b5e' : '#7e7366',
        })
      }

      // Rio navegável (faixa brilhante)
      if (tile.navigableRiver && fog > 0) {
        const riverMat = new THREE.MeshStandardMaterial({
          color: tile.riverBasin === 'negro' ? '#23303a' : tile.riverBasin === 'solimoes' ? '#8c6e46' : '#2a8da3',
          roughness: 0.3,
          metalness: 0.1,
        })
        const riverRibbon = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 6), riverMat)
        riverRibbon.position.set(x, h + 0.025, z)
        this.riverGroup.add(riverRibbon)
      }

      // Indicador discreto de recurso
      if (tile.resource && fog > 0) {
        const res = data.resources[tile.resource]
        const rColor = res?.category === 'luxo' ? '#f5c542' : res?.category === 'estrategico' ? '#d95b43' : '#8ed973'
        const marker = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.14, 0),
          new THREE.MeshStandardMaterial({ color: rColor, roughness: 0.4, flatShading: true }),
        )
        marker.position.set(x + 0.36, h + 0.18, z - 0.28)
        this.resourceGroup.add(marker)
      }

      // Indicador visual de melhoria de terreno construída por Trabalhador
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
            new THREE.CylinderGeometry(0.24, 0.28, 0.34, 6),
            new THREE.MeshStandardMaterial({ color: '#8a857b', roughness: 0.85, flatShading: true }),
          )
          fortTower.position.set(x, h + 0.17, z)
          this.resourceGroup.add(fortTower)
        } else {
          const impMesh = new THREE.Mesh(
            tile.improvement === 'mina' || tile.improvement === 'garimpo'
              ? new THREE.ConeGeometry(0.18, 0.22, 5)
              : new THREE.BoxGeometry(0.28, 0.12, 0.22),
            new THREE.MeshStandardMaterial({ color: impColor, roughness: 0.8, flatShading: true }),
          )
          impMesh.position.set(x - 0.3, h + 0.08, z + 0.26)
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
          new THREE.MeshStandardMaterial({ color: '#e3d5bc', roughness: 0.85, flatShading: true }),
        )
        distBase.position.set(x, h + 0.12, z)
        const distRoof = new THREE.Mesh(
          new THREE.ConeGeometry(0.32, 0.2, 4),
          new THREE.MeshStandardMaterial({ color: dCol, roughness: 0.7, flatShading: true }),
        )
        distRoof.position.set(x, h + 0.34, z)
        distRoof.rotation.y = Math.PI / 4
        this.resourceGroup.add(distBase, distRoof)
      }

      // Estrada / Ferrovia
      if (tile.road > 0 && fog > 0) {
        const roadColor = tile.road === 3 ? '#3b3b42' : tile.road === 2 ? '#c2b08d' : '#a88959'
        const roadDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.2, 0.03, 8),
          new THREE.MeshStandardMaterial({ color: roadColor, roughness: 0.9 }),
        )
        roadDisc.position.set(x, h + 0.02, z)
        this.riverGroup.add(roadDisc)
      }

      // Fronteira colorida na cor da tribo dona do hexágono
      if (tile.ownerId && fog > 0) {
        const owner = state.players.find(p => p.id === tile.ownerId)
        const tribe = owner ? data.tribes[owner.tribeId] : undefined
        if (tribe) {
          const ringGeo = new THREE.RingGeometry(HEX_RADIUS * 0.84, HEX_RADIUS * 0.96, 6)
          const ringMat = new THREE.MeshBasicMaterial({
            color: tribe.primaryColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: fog === 2 ? 0.72 : 0.35,
          })
          const ring = new THREE.Mesh(ringGeo, ringMat)
          ring.rotation.x = -Math.PI / 2
          ring.rotation.z = Math.PI / 6
          ring.position.set(x, h + 0.025, z)
          this.borderGroup.add(ring)
        }
      }
    })

    this.tileMesh.instanceMatrix.needsUpdate = true
    if (this.tileMesh.instanceColor) this.tileMesh.instanceColor.needsUpdate = true
    this.group.add(this.tileMesh)

    // 2. Vegetação instanciada (troncos + copas)
    if (treePositions.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.26, 5)
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4728', roughness: 0.95, flatShading: true })
      const canopyGeo = new THREE.DodecahedronGeometry(0.28, 0)
      const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true })

      this.treeTrunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length)
      this.treeCanopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length)
      this.treeCanopyMesh.castShadow = true

      treePositions.forEach((tp, idx) => {
        const s = tp.scale / 0.28
        dummy.position.set(tp.x, tp.y + 0.12 * s, tp.z)
        dummy.scale.set(s, tp.isCactus ? s * 1.5 : s, s)
        dummy.rotation.set(0, idx * 0.7, 0)
        dummy.updateMatrix()
        this.treeTrunkMesh!.setMatrixAt(idx, dummy.matrix)

        dummy.position.set(tp.x, tp.y + (tp.isCactus ? 0.24 : 0.34) * s, tp.z)
        dummy.scale.set(tp.isCactus ? s * 0.45 : s, tp.isCactus ? s * 1.3 : s * 0.9, tp.isCactus ? s * 0.45 : s)
        dummy.updateMatrix()
        this.treeCanopyMesh!.setMatrixAt(idx, dummy.matrix)
        col.set(tp.color)
        this.treeCanopyMesh!.setColorAt(idx, col)
      })
      this.treeTrunkMesh.instanceMatrix.needsUpdate = true
      this.treeCanopyMesh.instanceMatrix.needsUpdate = true
      if (this.treeCanopyMesh.instanceColor) this.treeCanopyMesh.instanceColor.needsUpdate = true
      this.group.add(this.treeTrunkMesh, this.treeCanopyMesh)
    }

    // 3. Picos de serra instanciados
    if (mountainPositions.length > 0) {
      const peakGeo = new THREE.ConeGeometry(0.55, 0.72, 6)
      const peakMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true })
      this.hillConeMesh = new THREE.InstancedMesh(peakGeo, peakMat, mountainPositions.length)
      this.hillConeMesh.castShadow = true
      mountainPositions.forEach((mp, idx) => {
        dummy.position.set(mp.x, mp.y + 0.3, mp.z)
        dummy.scale.set(1, 1, 1)
        dummy.rotation.set(0, idx * 0.5, 0)
        dummy.updateMatrix()
        this.hillConeMesh!.setMatrixAt(idx, dummy.matrix)
        col.set(mp.color)
        this.hillConeMesh!.setColorAt(idx, col)
      })
      this.hillConeMesh.instanceMatrix.needsUpdate = true
      if (this.hillConeMesh.instanceColor) this.hillConeMesh.instanceColor.needsUpdate = true
      this.group.add(this.hillConeMesh)
    }

    // 4. Plano de água com shader próprio
    const wSpan = Math.max(24, maxX - minX + 14)
    const zSpan = Math.max(24, maxZ - minZ + 14)
    const waterGeo = new THREE.PlaneGeometry(wSpan, zSpan, 32, 32)
    const waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      uniforms: this.waterUniforms,
      transparent: true,
    })
    this.waterPlane = new THREE.Mesh(waterGeo, waterMat)
    this.waterPlane.rotation.x = -Math.PI / 2
    this.waterPlane.position.set((minX + maxX) / 2, 0.13, (minZ + maxZ) / 2)
    this.group.add(this.waterPlane)
  }

  updateHighlights(state: GameState, highlights: HighlightSet): void {
    while (this.highlightGroup.children.length > 0) {
      const child = this.highlightGroup.children[0]!
      this.highlightGroup.remove(child)
    }

    const addHexRing = (coord: AxialCoord, color: string, opacity: number, inner = 0.68, outer = 0.94) => {
      const tile = state.tiles[coordKey(coord)]
      if (!tile) return
      const { x, z } = axialToWorld(coord, HEX_RADIUS)
      const h = this.getTileSurfaceY(tile)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(HEX_RADIUS * inner, HEX_RADIUS * outer, 6),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.rotation.z = Math.PI / 6
      ring.position.set(x, h + 0.05, z)
      this.highlightGroup.add(ring)
    }

    if (highlights.selected) {
      addHexRing(highlights.selected, '#fff1a8', 0.95, 0.72, 0.98)
    }
    for (const k of highlights.reachable) {
      const tile = state.tiles[k]
      if (tile) addHexRing(tile, '#4dd2ff', 0.72, 0.58, 0.82)
    }
    for (const k of highlights.attackable) {
      const tile = state.tiles[k]
      if (tile) addHexRing(tile, '#ff4d4d', 0.88, 0.62, 0.92)
    }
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

  updateAnimation(dt: number): void {
    this.waterUniforms.uTime.value += dt
  }

  private computeTileColor(tile: HexTile, fog: number, data: GameData, target: THREE.Color): void {
    if (fog === 0) {
      target.set('#d9ccb4') // Pergaminho / névoa desconhecida
      return
    }
    const biome = data.biomes[tile.biome]
    let hexCol = biome?.palette.primary ?? '#7ea04d'
    if (tile.seasonalState === 'chuva' && biome?.palette.seasonalAlt) {
      hexCol = biome.palette.seasonalAlt
    } else if (tile.seasonalState === 'alagado' && biome?.palette.seasonalAlt) {
      hexCol = biome.palette.seasonalAlt
    } else if (tile.seasonalState === 'geada') {
      hexCol = '#c8dde4'
    } else if (tile.deforested) {
      hexCol = '#9c8652'
    }

    target.set(hexCol)
    if (tile.relief === 'colina') target.multiplyScalar(0.92)
    if (tile.relief === 'serra') target.multiplyScalar(0.84)
    if (fog === 1) {
      // Explored (não visível atualmente): mais escuro e dessaturado
      target.lerp(new THREE.Color('#4a463c'), 0.45)
    }
    if (this.colorblindMode !== 'nenhum') {
      const hsl = { h: 0, s: 0, l: 0 }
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
    disposeMesh(this.treeCanopyMesh)
    disposeMesh(this.treeTrunkMesh)
    disposeMesh(this.hillConeMesh)
    disposeMesh(this.waterPlane)
    this.tileMesh = null
    this.treeCanopyMesh = null
    this.treeTrunkMesh = null
    this.hillConeMesh = null
    this.waterPlane = null

    for (const grp of [this.borderGroup, this.riverGroup, this.resourceGroup, this.highlightGroup]) {
      while (grp.children.length > 0) {
        const c = grp.children[0]!
        grp.remove(c)
      }
    }
  }
}
