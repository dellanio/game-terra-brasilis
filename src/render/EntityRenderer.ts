import * as THREE from 'three'
import { axialToWorld, coordKey } from '../core/hex'
import type { AxialCoord } from '../core/hex'
import type { CityState, GameData, GameState, MapGiftKind, UnitState } from '../core/types'
import { HEX_RADIUS, MapMesh } from './MapMesh'
import {
  getCityPresentationTransform,
  getUnitHexOffset,
  getUnitHpVisual,
  UNIT_HP_COLORS,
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

type AnimState = 'idle' | 'walk' | 'attack' | 'hit' | 'die'

interface VisualEntity {
  group: THREE.Group
  bodyGroup: THREE.Group
  statusRing: THREE.Mesh
  hpBarBg: THREE.Mesh
  hpBarFill: THREE.Mesh
  fortShield: THREE.Mesh
  coord: AxialCoord
  baseY: number
  anim: AnimState
  animTimer: number
  targetPos: THREE.Vector3
  startPos: THREE.Vector3
  targetYaw: number
  lastHpRatio: number
  lastHpColor: string
  lastFortified: boolean
  lastReady: boolean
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
  private animSpeed = 1

  constructor() {
    this.group.add(this.cityGroup, this.extrasGroup, this.unitGroup)
  }

  setManifest(manifest: AssetManifest): void {
    this.manifest = manifest
  }

  setAnimationSpeed(speed: number): void {
    this.animSpeed = Math.max(0.5, Math.min(3, speed))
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
      this.pickSphereTmp.center.set(v.group.position.x, v.group.position.y + 0.44, v.group.position.z)
      this.pickSphereTmp.radius = 0.48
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
    this.syncCities(state, fog, data, mapMesh, visibleUnitsByCoord)
    this.syncUnits(state, viewerPlayerId, data, mapMesh, visibleUnitsByCoord, cityCoords)
    this.syncExtras(state, fog, data, mapMesh)
  }

  triggerUnitAnim(unitId: string, anim: AnimState, lookAtWorldPos?: THREE.Vector3): void {
    const v = this.unitVisuals.get(unitId)
    if (!v) return
    v.anim = anim
    v.animTimer = 0
    if (lookAtWorldPos) {
      const dx = lookAtWorldPos.x - v.group.position.x
      const dz = lookAtWorldPos.z - v.group.position.z
      if (Math.hypot(dx, dz) > 0.05) {
        v.targetYaw = Math.atan2(dx, dz)
      }
    }
  }

  update(dt: number, elapsed: number, camera?: THREE.Camera): void {
    const step = dt * this.animSpeed
    for (const v of this.unitVisuals.values()) {
      v.group.position.x = THREE.MathUtils.lerp(v.group.position.x, v.targetPos.x, Math.min(1, step * 11))
      v.group.position.z = THREE.MathUtils.lerp(v.group.position.z, v.targetPos.z, Math.min(1, step * 11))

      // Smoothly rotate body toward facing yaw
      let diff = v.targetYaw - v.bodyGroup.rotation.y
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      v.bodyGroup.rotation.y += diff * Math.min(1, step * 12)

      // Billboard HP bar toward camera
      if (camera && v.hpBarBg.visible) {
        v.hpBarBg.quaternion.copy(camera.quaternion)
      }

      v.animTimer += step
      if (v.anim === 'idle') {
        v.group.position.y = v.baseY + Math.sin(elapsed * 2.4 + v.targetPos.x) * 0.025
        v.bodyGroup.scale.setScalar(1)
        v.bodyGroup.rotation.z = 0
      } else if (v.anim === 'attack') {
        const p = Math.min(1, v.animTimer / 0.36)
        const pulse = Math.sin(p * Math.PI)
        v.bodyGroup.scale.setScalar(1 + pulse * 0.2)
        v.bodyGroup.position.z = pulse * 0.24
        v.group.position.y = v.baseY + pulse * 0.14
        if (v.animTimer >= 0.36) {
          v.anim = 'idle'
          v.bodyGroup.scale.setScalar(1)
          v.bodyGroup.position.z = 0
        }
      } else if (v.anim === 'hit') {
        v.bodyGroup.rotation.z = Math.sin(v.animTimer * 36) * 0.24
        if (v.animTimer > 0.32) {
          v.anim = 'idle'
          v.bodyGroup.rotation.z = 0
        }
      } else if (v.anim === 'walk') {
        const hop = Math.abs(Math.sin(v.animTimer * 13)) * 0.18
        v.group.position.y = v.baseY + hop
        if (v.animTimer > 0.42) {
          v.anim = 'idle'
          v.group.position.y = v.baseY
        }
      }

      // Gently spin fort shield badge when fortified
      if (v.fortShield.visible) {
        v.fortShield.rotation.y += step * 1.4
      }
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
  }

  private syncCities(
    state: GameState,
    fog: Record<string, number>,
    data: GameData,
    mapMesh: MapMesh,
    visibleUnitsByCoord: Map<string, UnitState[]>,
  ): void {
    while (this.cityGroup.children.length > 0) {
      this.cityGroup.remove(this.cityGroup.children[0]!)
    }

    for (const city of Object.values(state.cities)) {
      const k = coordKey(city.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      const owner = state.players.find(p => p.id === city.ownerId)
      const tribe = owner ? data.tribes[owner.tribeId] : undefined
      const primary = tribe?.primaryColor ?? '#3b6ea5'
      const secondary = tribe?.secondaryColor ?? '#e3b341'
      const mesh = this.createCityMesh(city, primary, secondary)
      const { x, z } = axialToWorld(city.coord, HEX_RADIUS)
      const baseY = mapMesh.getTileSurfaceY(tile)
      const hasGarrison = (visibleUnitsByCoord.get(k)?.length ?? 0) > 0
      const cityTf = getCityPresentationTransform(hasGarrison)
      mesh.position.set(x + cityTf.offsetX, baseY, z + cityTf.offsetZ)
      mesh.scale.setScalar(cityTf.scale)
      this.staticPickTargets.push({
        coord: { q: city.coord.q, r: city.coord.r },
        center: new THREE.Vector3(x + cityTf.offsetX, baseY + 0.42 * cityTf.scale, z + cityTf.offsetZ),
        radius: 0.54 * cityTf.scale,
      })
      mesh.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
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
        const baseY = mapMesh.getTileSurfaceY(tile) + placement.yLift
        const isReady = unit.ownerId === viewerPlayerId && unit.movement > 0 && !unit.fortified
        const existing = this.unitVisuals.get(unit.id)

        if (existing) {
          const nextTarget = new THREE.Vector3(x + placement.offsetX, baseY, z + placement.offsetZ)
          if (existing.targetPos.distanceTo(nextTarget) > 0.1) {
            const dx = nextTarget.x - existing.targetPos.x
            const dz = nextTarget.z - existing.targetPos.z
            existing.targetYaw = Math.atan2(dx, dz)
            existing.startPos.copy(existing.group.position)
            existing.anim = 'walk'
            existing.animTimer = 0
          }
          existing.baseY = baseY
          existing.targetPos.copy(nextTarget)
          existing.coord = { q: unit.coord.q, r: unit.coord.r }
          this.applyUnitIndicators(existing, unit.hp, unit.maxHp, unit.fortified, isReady)
        } else {
          const owner = state.players.find(p => p.id === unit.ownerId)
          const tribe = owner ? data.tribes[owner.tribeId] : undefined
          const built = this.createUnitEntity(unit, tribe?.primaryColor ?? '#3366aa', tribe?.secondaryColor ?? '#f2c94c', data)
          built.group.position.set(x + placement.offsetX, baseY, z + placement.offsetZ)
          this.unitGroup.add(built.group)
          const ent: VisualEntity = {
            ...built,
            coord: { q: unit.coord.q, r: unit.coord.r },
            baseY,
            anim: 'idle',
            animTimer: 0,
            targetPos: new THREE.Vector3(x + placement.offsetX, baseY, z + placement.offsetZ),
            startPos: new THREE.Vector3(x + placement.offsetX, baseY, z + placement.offsetZ),
            targetYaw: 0,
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

    for (const [id, vis] of this.unitVisuals.entries()) {
      if (!seen.has(id)) {
        this.unitGroup.remove(vis.group)
        this.unitVisuals.delete(id)
      }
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

    // Povos livres, Encantados e Acampamentos de Saqueadores
    for (const fp of Object.values(state.freePeoples)) {
      if (fp.defeated) continue
      const k = coordKey(fp.coord)
      if ((fog[k] ?? 0) === 0) continue
      const tile = state.tiles[k]
      if (!tile) continue
      const { x, z } = axialToWorld(fp.coord, HEX_RADIUS)
      const hut = new THREE.Group()
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.34, 0.22, 6),
        new THREE.MeshStandardMaterial({ color: '#b57b42', flatShading: true }),
      )
      base.position.y = 0.11
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.38, 0.28, 6),
        new THREE.MeshStandardMaterial({ color: fp.type === 'quilombo' ? '#9e2b25' : fp.type === 'missao' ? '#d9d3c7' : '#d6a44e', flatShading: true }),
      )
      roof.position.y = 0.34
      hut.add(base, roof)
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
          o.castShadow = true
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
      const { x, z } = axialToWorld(rc.coord, HEX_RADIUS)
      const camp = new THREE.Group()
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
      camp.add(tent, pole, flag)
      camp.position.set(x, mapMesh.getTileSurfaceY(tile), z)
      camp.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true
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
      const baseY = mapMesh.getTileSurfaceY(tile) + (tile.relief === 'colina' ? 0.34 : 0)
      const { group: giftGroup, orb, halo, orbBaseY } = this.createGiftMesh(gift.kind)
      giftGroup.position.set(x, baseY, z)
      giftGroup.scale.setScalar(1.16)
      giftGroup.traverse(o => {
        if (o instanceof THREE.Mesh) {
          if (o !== halo && o !== orb) o.castShadow = true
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
  }

  private createCityMesh(city: CityState, primary: string, secondary: string): THREE.Group {
    const g = new THREE.Group()
    const wallMat = new THREE.MeshStandardMaterial({ color: '#efe1c6', roughness: 0.82, flatShading: true })
    const roofMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.68, flatShading: true })
    const accentMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.58, flatShading: true })

    // Casario / Maloca / Estância central
    const mainH = city.isCapital ? 0.58 : 0.42
    const mainHouse = new THREE.Mesh(new THREE.BoxGeometry(0.46, mainH, 0.42), wallMat)
    mainHouse.position.y = mainH / 2
    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.28, 4), roofMat)
    mainRoof.position.y = mainH + 0.14
    mainRoof.rotation.y = Math.PI / 4
    g.add(mainHouse, mainRoof)

    // Casas satélite proporcional à população
    const extraCount = Math.min(4, Math.max(1, city.population))
    for (let i = 0; i < extraCount; i += 1) {
      const ang = (i / extraCount) * Math.PI * 2 + 0.4
      const bx = Math.cos(ang) * 0.44
      const bz = Math.sin(ang) * 0.44
      const h = 0.22 + (i % 2) * 0.08
      const house = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, 0.22), wallMat)
      house.position.set(bx, h / 2, bz)
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.14, 4), i % 2 === 0 ? accentMat : roofMat)
      roof.position.set(bx, h + 0.07, bz)
      roof.rotation.y = Math.PI / 4
      g.add(house, roof)
    }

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

    // Estandarte da capital ou festa
    if (city.isCapital || city.festivalTurnsRemaining > 0) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.98, 5),
        new THREE.MeshStandardMaterial({ color: '#5c4024' }),
      )
      pole.position.set(0.28, 0.49, 0.28)
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.17, 0.03), accentMat)
      flag.position.set(0.43, 0.86, 0.28)
      g.add(pole, flag)
    }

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

  private createUnitEntity(
    unit: UnitState,
    primary: string,
    secondary: string,
    data: GameData,
  ): {
    group: THREE.Group
    bodyGroup: THREE.Group
    statusRing: THREE.Mesh
    hpBarBg: THREE.Mesh
    hpBarFill: THREE.Mesh
    fortShield: THREE.Mesh
  } {
    const g = new THREE.Group()
    const bodyGroup = new THREE.Group()
    g.add(bodyGroup)

    const def = unit.isHero ? null : data.units[unit.defId]
    const assetId = unit.isHero ? `hero_${data.heroes[unit.heroId ?? '']?.heroClass ?? 'general'}` : (def?.assetId ?? 'unit_infantaria_1')
    const manifestEntry = this.manifest?.models[assetId]
    const scale = manifestEntry?.scale ?? 1

    const primaryMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.58, metalness: 0.08, flatShading: true })
    const secondaryMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.5, metalness: 0.14, flatShading: true })
    const skinMat = new THREE.MeshStandardMaterial({ color: '#c68c5e', roughness: 0.78, flatShading: true })
    const woodMat = new THREE.MeshStandardMaterial({ color: '#694324', roughness: 0.88, flatShading: true })

    // Base estilo peça de tabuleiro com aro contrastante
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.29, 0.34, 0.075, 10),
      new THREE.MeshStandardMaterial({ color: primary, roughness: 0.65, flatShading: true }),
    )
    pedestal.position.y = 0.038
    bodyGroup.add(pedestal)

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
        bodyGroup.add(hull, tower, stripe, periscope, fin)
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
        bodyGroup.add(lowerHull, waterline, flightDeck, runwayStripe, island, radar, flag)
        for (let p = 0; p < 3; p++) {
          const jet = new THREE.Group()
          const fuse = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.12, 4), secondaryMat)
          fuse.rotation.x = Math.PI / 2
          const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.035), primaryMat)
          jet.add(fuse, wing)
          jet.position.set(-0.08 + p * 0.03, 0.26, -0.24 + p * 0.24)
          bodyGroup.add(jet)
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
        bodyGroup.add(hull, bow, waterline, bridge, stack, mast)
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
          bodyGroup.add(turret, barrelL, barrelR)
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
        bodyGroup.add(hull, prow, mast, sail)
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
        bodyGroup.add(hull, deck, sternCastle, bowsprit)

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
          bodyGroup.add(mast, sail)
        }
        const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.16), primaryMat)
        pennant.position.set(0, 0.78, mastZ[Math.floor(mastZ.length / 2)]! - 0.06)
        bodyGroup.add(pennant)
      }
    } else if (cls === 'cavalaria') {
      const horse = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.48), woodMat)
      horse.position.y = 0.22
      const rider = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.28, 6), primaryMat)
      rider.position.set(0, 0.44, -0.02)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), skinMat)
      head.position.set(0, 0.65, -0.02)
      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 5), secondaryMat)
      lance.position.set(0.14, 0.54, 0.12)
      lance.rotation.x = 0.35
      bodyGroup.add(horse, rider, head, lance)
    } else if (cls === 'cerco') {
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.44), woodMat)
      carriage.position.y = 0.18
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.11, 0.5, 8),
        new THREE.MeshStandardMaterial({ color: '#3b3d42', metalness: 0.45, roughness: 0.45 }),
      )
      barrel.rotation.x = Math.PI / 2 - 0.15
      barrel.position.set(0, 0.32, 0.08)
      bodyGroup.add(carriage, barrel)
    } else {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.35, 6), primaryMat)
      body.position.y = 0.25
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), skinMat)
      head.position.y = 0.53
      bodyGroup.add(body, head)

      if (cls === 'heroi') {
        const crown = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.2, 5), secondaryMat)
        crown.position.y = 0.7
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.05), secondaryMat)
        cape.position.set(0, 0.31, -0.14)
        bodyGroup.add(crown, cape)
      } else if (cls === 'distancia') {
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 5, 8, Math.PI), woodMat)
        bow.position.set(0.16, 0.34, 0.1)
        bow.rotation.z = -Math.PI / 2
        bodyGroup.add(bow)
      } else if (def?.canFoundCity) {
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.16), secondaryMat)
        pack.position.set(0, 0.32, -0.14)
        bodyGroup.add(pack)
      } else if ((def?.buildCharges ?? 0) > 0) {
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.11, 6), secondaryMat)
        hat.position.y = 0.64
        bodyGroup.add(hat)
      } else if (def?.tradeType) {
        const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.28), secondaryMat)
        cargo.position.set(0, 0.32, -0.16)
        bodyGroup.add(cargo)
      } else {
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.25, 0.21), secondaryMat)
        shield.position.set(-0.18, 0.3, 0.06)
        const weapon = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.5, 5), woodMat)
        weapon.position.set(0.18, 0.38, 0.06)
        bodyGroup.add(shield, weapon)
      }
    }

    bodyGroup.scale.setScalar(scale)
    if (manifestEntry?.rotationY) bodyGroup.rotation.y = manifestEntry.rotationY
    bodyGroup.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.raycast = () => {}
      }
    })

    // Status ring under unit (turquoise = ready to act, sky-blue = fortified)
    const statusRing = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.46, 16),
      new THREE.MeshBasicMaterial({ color: '#5ef2c8', side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false }),
    )
    statusRing.rotation.x = -Math.PI / 2
    statusRing.position.y = 0.03
    statusRing.raycast = () => {}
    g.add(statusRing)

    // Floating blue diamond badge when fortified (+20% defense & healing)
    const fortShield = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshStandardMaterial({ color: '#5ec2ff', emissive: '#1766a8', roughness: 0.25, metalness: 0.35, flatShading: true }),
    )
    fortShield.position.set(0.28, 0.76, 0)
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
    hpBarBg.position.set(0, 0.96, 0)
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

    return { group: g, bodyGroup, statusRing, hpBarBg, hpBarFill, fortShield }
  }
}
