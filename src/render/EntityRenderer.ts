import * as THREE from 'three'
import { axialToWorld, coordKey } from '../core/hex'
import type { CityState, GameData, GameState, UnitState } from '../core/types'
import { HEX_RADIUS, MapMesh } from './MapMesh'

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
  baseY: number
  anim: AnimState
  animTimer: number
  targetPos: THREE.Vector3
}

/**
 * Renderiza unidades, heróis, cidades, distritos, povos livres e encantados
 * com geometria low-poly estilizada em escala de maquete e cor da tribo.
 * Todos os IDs consultam `assets/manifest.json` para troca futura por GLB sem alterar código.
 */
export class EntityRenderer {
  readonly group = new THREE.Group()
  private manifest: AssetManifest | null = null
  private unitVisuals = new Map<string, VisualEntity>()
  private cityGroup = new THREE.Group()
  private unitGroup = new THREE.Group()
  private extrasGroup = new THREE.Group()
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

  sync(state: GameState, viewerPlayerId: string, data: GameData, mapMesh: MapMesh): void {
    const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
    this.syncCities(state, viewer?.fog ?? {}, data, mapMesh)
    this.syncUnits(state, viewer?.fog ?? {}, data, mapMesh)
    this.syncExtras(state, viewer?.fog ?? {}, data, mapMesh)
  }

  triggerUnitAnim(unitId: string, anim: AnimState): void {
    const v = this.unitVisuals.get(unitId)
    if (!v) return
    v.anim = anim
    v.animTimer = 0
  }

  update(dt: number, elapsed: number): void {
    const step = dt * this.animSpeed
    for (const v of this.unitVisuals.values()) {
      v.group.position.lerp(v.targetPos, Math.min(1, step * 10))
      v.animTimer += step
      if (v.anim === 'idle') {
        v.group.position.y = v.baseY + Math.sin(elapsed * 2.4 + v.targetPos.x) * 0.03
      } else if (v.anim === 'attack') {
        const pulse = Math.sin(Math.min(1, v.animTimer * 3.5) * Math.PI)
        v.group.scale.setScalar(1 + pulse * 0.22)
        if (v.animTimer > 0.35) {
          v.anim = 'idle'
          v.group.scale.setScalar(1)
        }
      } else if (v.anim === 'hit') {
        v.group.rotation.z = Math.sin(v.animTimer * 30) * 0.2
        if (v.animTimer > 0.3) {
          v.anim = 'idle'
          v.group.rotation.z = 0
        }
      } else if (v.anim === 'walk') {
        v.group.position.y = v.baseY + Math.abs(Math.sin(v.animTimer * 12)) * 0.12
        if (v.animTimer > 0.4) v.anim = 'idle'
      }
    }
  }

  private syncCities(state: GameState, fog: Record<string, number>, data: GameData, mapMesh: MapMesh): void {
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
      mesh.position.set(x, mapMesh.getTileSurfaceY(tile), z)
      this.cityGroup.add(mesh)
    }
  }

  private syncUnits(state: GameState, fog: Record<string, number>, data: GameData, mapMesh: MapMesh): void {
    const seen = new Set<string>()
    for (const unit of Object.values(state.units)) {
      const k = coordKey(unit.coord)
      const vis = fog[k] ?? 0
      if (vis < 2 && unit.ownerId !== state.players[0]?.id) continue
      const tile = state.tiles[k]
      if (!tile) continue
      seen.add(unit.id)

      const { x, z } = axialToWorld(unit.coord, HEX_RADIUS)
      const offsetX = unit.isHero ? -0.26 : 0
      const offsetZ = unit.isHero ? 0.22 : 0
      const baseY = mapMesh.getTileSurfaceY(tile)
      const existing = this.unitVisuals.get(unit.id)

      if (existing) {
        if (existing.targetPos.distanceTo(new THREE.Vector3(x + offsetX, baseY, z + offsetZ)) > 0.1) {
          existing.anim = 'walk'
          existing.animTimer = 0
        }
        existing.baseY = baseY
        existing.targetPos.set(x + offsetX, baseY, z + offsetZ)
      } else {
        const owner = state.players.find(p => p.id === unit.ownerId)
        const tribe = owner ? data.tribes[owner.tribeId] : undefined
        const g = this.createUnitMesh(unit, tribe?.primaryColor ?? '#3366aa', tribe?.secondaryColor ?? '#f2c94c', data)
        g.position.set(x + offsetX, baseY, z + offsetZ)
        this.unitGroup.add(g)
        this.unitVisuals.set(unit.id, {
          group: g,
          baseY,
          anim: 'idle',
          animTimer: 0,
          targetPos: new THREE.Vector3(x + offsetX, baseY, z + offsetZ),
        })
      }
    }

    for (const [id, vis] of this.unitVisuals.entries()) {
      if (!seen.has(id)) {
        this.unitGroup.remove(vis.group)
        this.unitVisuals.delete(id)
      }
    }
  }

  private syncExtras(state: GameState, fog: Record<string, number>, _data: GameData, mapMesh: MapMesh): void {
    while (this.extrasGroup.children.length > 0) {
      this.extrasGroup.remove(this.extrasGroup.children[0]!)
    }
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
      mesh.position.set(x, mapMesh.getTileSurfaceY(tile), z)
      this.extrasGroup.add(mesh)
    }

    // Acampamentos de saqueadores (piratas / contrabandistas)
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
      this.extrasGroup.add(camp)
    }
  }

  private createCityMesh(city: CityState, primary: string, secondary: string): THREE.Group {
    const g = new THREE.Group()
    const wallMat = new THREE.MeshStandardMaterial({ color: '#e6d7b9', roughness: 0.85, flatShading: true })
    const roofMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.75, flatShading: true })
    const accentMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.65, flatShading: true })

    // Casario / Maloca / Estância central
    const mainH = city.isCapital ? 0.56 : 0.4
    const mainHouse = new THREE.Mesh(new THREE.BoxGeometry(0.46, mainH, 0.42), wallMat)
    mainHouse.position.y = mainH / 2
    mainHouse.castShadow = true
    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.28, 4), roofMat)
    mainRoof.position.y = mainH + 0.14
    mainRoof.rotation.y = Math.PI / 4
    mainRoof.castShadow = true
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
        new THREE.MeshStandardMaterial({ color: '#f2c12e', metalness: 0.4, roughness: 0.3, flatShading: true }),
      )
      spire.position.set(-0.34, 0.68, -0.3)
      g.add(spire)
    }

    // Estandarte da capital ou festa
    if (city.isCapital || city.festivalTurnsRemaining > 0) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.95, 5),
        new THREE.MeshStandardMaterial({ color: '#5c4024' }),
      )
      pole.position.set(0.28, 0.48, 0.28)
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.03), accentMat)
      flag.position.set(0.42, 0.84, 0.28)
      g.add(pole, flag)
    }

    // Festa Regional ativa: anel luminoso + bandeirinhas coloridas ao redor da cidade
    if (city.festivalTurnsRemaining > 0) {
      const festColors = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#457b9d', '#9b5de5']
      for (let i = 0; i < 6; i += 1) {
        const ang = (i / 6) * Math.PI * 2
        const lantern = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.09, 0),
          new THREE.MeshBasicMaterial({ color: festColors[i % festColors.length] }),
        )
        lantern.position.set(Math.cos(ang) * 0.62, 0.72 + (i % 2) * 0.08, Math.sin(ang) * 0.62)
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

  private createEnchantedMesh(defId: string, allied: boolean): THREE.Group {
    const g = new THREE.Group()
    const haloColor = allied ? '#2ec4b6' : '#ffe066'
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.035, 6, 14),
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
          new THREE.MeshStandardMaterial({ color: '#e63946', emissive: '#6a1208', flatShading: true }),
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
          new THREE.MeshStandardMaterial({ color: '#d62828', emissive: '#4d0808', flatShading: true }),
        )
        cap.position.y = 0.56
        g.add(swirl, cap)
        break
      }
      case 'iara': {
        const wave = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.26, 0.46, 7),
          new THREE.MeshStandardMaterial({ color: '#00a896', emissive: '#024d47', flatShading: true }),
        )
        wave.position.y = 0.26
        const crown = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.14, 0),
          new THREE.MeshStandardMaterial({ color: '#f4d35e', emissive: '#6e5607', flatShading: true }),
        )
        crown.position.y = 0.58
        g.add(wave, crown)
        break
      }
      case 'boitata': {
        const coil1 = new THREE.Mesh(
          new THREE.TorusGeometry(0.22, 0.08, 6, 10),
          new THREE.MeshStandardMaterial({ color: '#f77f00', emissive: '#8f2d00', flatShading: true }),
        )
        coil1.rotation.x = Math.PI / 2
        coil1.position.y = 0.2
        const head = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.16, 0),
          new THREE.MeshStandardMaterial({ color: '#fcbf49', emissive: '#aa4400', flatShading: true }),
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
          new THREE.MeshStandardMaterial({ color: '#ff8fab', emissive: '#6b1d35', flatShading: true }),
        )
        arc.rotation.z = Math.PI / 3
        arc.position.y = 0.36
        g.add(arc)
        break
      }
      default: {
        // Caipora / padrão
        const body = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.24, 0),
          new THREE.MeshStandardMaterial({ color: '#c9a227', emissive: '#594205', flatShading: true }),
        )
        body.position.y = 0.38
        g.add(body)
        break
      }
    }
    return g
  }

  private createUnitMesh(unit: UnitState, primary: string, secondary: string, data: GameData): THREE.Group {
    const g = new THREE.Group()
    const def = unit.isHero ? null : data.units[unit.defId]
    const assetId = unit.isHero ? `hero_${data.heroes[unit.heroId ?? '']?.heroClass ?? 'general'}` : (def?.assetId ?? 'unit_infantaria_1')
    const manifestEntry = this.manifest?.models[assetId]
    const scale = manifestEntry?.scale ?? 1

    const primaryMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.65, flatShading: true })
    const secondaryMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.6, flatShading: true })
    const skinMat = new THREE.MeshStandardMaterial({ color: '#c68c5e', roughness: 0.8, flatShading: true })
    const woodMat = new THREE.MeshStandardMaterial({ color: '#694324', roughness: 0.9, flatShading: true })

    // Base estilo peça de tabuleiro
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.32, 0.07, 8),
      new THREE.MeshStandardMaterial({ color: primary, roughness: 0.7, flatShading: true }),
    )
    pedestal.position.y = 0.035
    g.add(pedestal)

    const cls = unit.isHero ? 'heroi' : (def?.unitClass ?? 'infantaria')

    if (cls === 'naval') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.68), woodMat)
      hull.position.y = 0.14
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.32), secondaryMat)
      sail.position.set(0, 0.38, 0)
      g.add(hull, sail)
    } else if (cls === 'cavalaria') {
      const horse = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.46), woodMat)
      horse.position.y = 0.22
      const rider = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.28, 6), primaryMat)
      rider.position.set(0, 0.44, -0.02)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), skinMat)
      head.position.set(0, 0.65, -0.02)
      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.68, 5), secondaryMat)
      lance.position.set(0.14, 0.52, 0.12)
      lance.rotation.x = 0.35
      g.add(horse, rider, head, lance)
    } else if (cls === 'cerco') {
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.44), woodMat)
      carriage.position.y = 0.18
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.11, 0.48, 8),
        new THREE.MeshStandardMaterial({ color: '#3b3d42', metalness: 0.4, roughness: 0.5 }),
      )
      barrel.rotation.x = Math.PI / 2 - 0.15
      barrel.position.set(0, 0.32, 0.08)
      g.add(carriage, barrel)
    } else {
      // Humanoide em proporção heroica (cabeça e acessórios legíveis de longe)
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.34, 6), primaryMat)
      body.position.y = 0.25
      body.castShadow = true
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), skinMat)
      head.position.y = 0.52
      head.castShadow = true
      g.add(body, head)

      if (cls === 'heroi') {
        const crown = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 5), secondaryMat)
        crown.position.y = 0.68
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.05), secondaryMat)
        cape.position.set(0, 0.3, -0.14)
        g.add(crown, cape)
      } else if (cls === 'distancia') {
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 5, 8, Math.PI), woodMat)
        bow.position.set(0.16, 0.34, 0.1)
        bow.rotation.z = -Math.PI / 2
        g.add(bow)
      } else if (def?.canFoundCity) {
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.16), secondaryMat)
        pack.position.set(0, 0.32, -0.14)
        g.add(pack)
      } else if ((def?.buildCharges ?? 0) > 0) {
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.1, 6), secondaryMat)
        hat.position.y = 0.63
        g.add(hat)
      } else if (def?.tradeType) {
        const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.28), secondaryMat)
        cargo.position.set(0, 0.32, -0.16)
        g.add(cargo)
      } else {
        // Infantaria: escudo + borduna/lança
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.2), secondaryMat)
        shield.position.set(-0.18, 0.3, 0.06)
        const weapon = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.48, 5), woodMat)
        weapon.position.set(0.18, 0.38, 0.06)
        g.add(shield, weapon)
      }
    }

    g.scale.setScalar(scale)
    if (manifestEntry?.rotationY) g.rotation.y = manifestEntry.rotationY
    return g
  }
}
