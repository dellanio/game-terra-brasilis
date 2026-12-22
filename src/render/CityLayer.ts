import * as THREE from 'three'
import { axialToWorld, coordKey } from '../core/hex'
import type { AxialCoord } from '../core/hex'
import type { CityState, GameData, GameState } from '../core/types'
import { HEX_RADIUS } from './MapMesh'
import type { MapMesh } from './MapMesh'
import { buildCity, cityLookKey, cityStageForEra } from './kit/CityModels'
import type { CityLook } from './kit/CityModels'
import { getPaintMaterial, ModelCache, PAL } from './kit/ModelBuilder'
import {
  CITY_MAIN_HEIGHT_CAPITAL,
  CITY_MAIN_HEIGHT_TOWN,
  getCityDamageTier,
  getCityPresentationTransform,
} from './unitPresentation'
import type { CityDamageTier } from './unitPresentation'

export type CityMoment = 'captured' | 'era' | 'built' | 'grown'

export interface CityMomentEvent {
  readonly kind: CityMoment
  readonly pos: THREE.Vector3
  readonly primary: string
  readonly secondary: string
}

export interface CityLayerHooks {
  /** Sombra de contato compartilhada com as unidades */
  readonly createShadow: (diameter: number, opacity: number, y: number) => THREE.Mesh
}

interface CityVisual {
  readonly group: THREE.Group
  /** Só o casario: é ele que treme e dá o "pulo" de obra pronta */
  readonly body: THREE.Group
  readonly mesh: THREE.Mesh
  readonly flag: THREE.Group
  readonly clothMat: THREE.MeshStandardMaterial
  readonly stripeMat: THREE.MeshStandardMaterial
  readonly fires: THREE.Group
  readonly lanterns: THREE.Group
  readonly phase: number
  flagTop: number
  key: string
  ownerId: string
  stage: string
  notable: number
  population: number
  tier: CityDamageTier
  popT: number
  popAmp: number
  shakeT: number
  flagT: number
  nextColors: { primary: string; secondary: string } | null
  smokeT: number
}

type SyncArgs = {
  state: GameState
  fog: Record<string, number>
  data: GameData
  mapMesh: MapMesh
  garrisoned: ReadonlySet<string>
}

const FLAG_SWAP_S = 0.9
const POP_S = 0.55
const SHAKE_S = 0.32
/** Focos de incêndio no casario, do primeiro ao último a acender */
const FIRE_SPOTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.5, 0.2, 0.38, 1],
  [0.52, 0.16, 0.05, 1.15],
  [0.14, 0.5, 0.05, 1.3],
  [-0.4, 0.16, -0.42, 1],
  [0.45, 0.2, 0.42, 0.9],
]
const FEST_COLORS = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#457b9d', '#9b5de5']

/**
 * Cidades do mapa. Ao contrário das versões anteriores, a cidade PERSISTE entre sincronizações: é isso que
 * permite ver a troca de bandeira, o tremor do golpe, o fogo crescendo e a obra terminando.
 */
export class CityLayer {
  readonly group = new THREE.Group()
  readonly pickTargets: Array<{ coord: AxialCoord; center: THREE.Vector3; radius: number }> = []
  readonly clearKeys = new Set<string>()
  private visuals = new Map<string, CityVisual>()
  private cache = new ModelCache()
  private holds = new Map<string, number>()
  private last: SyncArgs | null = null
  private session = ''
  private lastTurn = 0
  private instant = false
  private flameGeo = new THREE.ConeGeometry(0.075, 0.24, 6)
  private flameCoreGeo = new THREE.ConeGeometry(0.04, 0.14, 5)
  private flameMat = new THREE.MeshBasicMaterial({ color: '#ff7a1f', transparent: true, opacity: 0.92 })
  private flameCoreMat = new THREE.MeshBasicMaterial({ color: '#ffd25a' })
  private lanternGeo = new THREE.OctahedronGeometry(0.08, 0)
  private lanternMats = FEST_COLORS.map(color => new THREE.MeshBasicMaterial({ color }))
  private poleGeo = new THREE.CylinderGeometry(0.02, 0.028, 1, 6)
  private poleMat = new THREE.MeshStandardMaterial({ color: PAL.woodDark, roughness: 0.88 })
  private clothGeo = new THREE.BoxGeometry(0.44, 0.27, 0.024)
  private stripeGeo = new THREE.BoxGeometry(0.44, 0.07, 0.03)

  private momentListener: ((e: CityMomentEvent) => void) | null = null
  private smokeListener: ((pos: THREE.Vector3, heavy: boolean) => void) | null = null

  constructor(private hooks: CityLayerHooks) {
    this.flameGeo.translate(0, 0.12, 0)
    this.flameCoreGeo.translate(0, 0.07, 0)
  }

  onMoment(listener: (e: CityMomentEvent) => void): void {
    this.momentListener = listener
  }

  /** Pedido de um tufo de fumaça sobre uma cidade ferida */
  onSmoke(listener: (pos: THREE.Vector3, heavy: boolean) => void): void {
    this.smokeListener = listener
  }

  setInstant(instant: boolean): void {
    this.instant = instant
    if (instant && this.holds.size > 0) {
      this.holds.clear()
      this.resync()
    }
  }

  hasCityAt(coord: AxialCoord): boolean {
    const k = coordKey(coord)
    return [...this.visuals.keys()].some(id => id.endsWith(`@${k}`))
  }

  /**
   * Segura a aparência ANTIGA da cidade até o golpe chegar: o estado do jogo já mudou, mas a bandeira só
   * pode cair e o fogo só pode subir no quadro do impacto.
   */
  hold(coord: AxialCoord): void {
    if (this.instant) return
    const k = coordKey(coord)
    this.holds.set(k, (this.holds.get(k) ?? 0) + 1)
  }

  release(coord: AxialCoord): void {
    const k = coordKey(coord)
    const n = this.holds.get(k)
    if (n === undefined) return
    if (n > 1) this.holds.set(k, n - 1)
    else {
      this.holds.delete(k)
      this.resync()
    }
  }

  /** Tremor do casario no quadro do impacto. */
  hit(coord: AxialCoord): void {
    const v = this.find(coord)
    if (v && !this.instant) v.shakeT = SHAKE_S
  }

  sync(args: SyncArgs): void {
    // Outra partida (ou um salvamento anterior): recomeça sem disparar festejo de coisa que já existia
    const session = `${args.state.seed}|${args.state.scenarioId}`
    if (session !== this.session || args.state.turn < this.lastTurn) this.clear()
    this.session = session
    this.lastTurn = args.state.turn
    this.last = args
    this.resync()
  }

  update(dt: number, elapsed: number): void {
    for (const v of this.visuals.values()) {
      // Obra pronta: estica e assenta
      if (v.popT > 0) {
        v.popT = Math.max(0, v.popT - dt)
        const p = 1 - v.popT / POP_S
        const s = Math.sin(p * Math.PI * 2.5) * (1 - p) * v.popAmp
        v.body.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5)
      }
      if (v.shakeT > 0) {
        v.shakeT = Math.max(0, v.shakeT - dt)
        const k = v.shakeT / SHAKE_S
        v.body.position.x = Math.sin(v.shakeT * 95) * 0.045 * k
        v.body.rotation.z = Math.sin(v.shakeT * 70) * 0.03 * k
      }
      if (v.flagT > 0) {
        // A bandeira velha desce, troca de cor embaixo e a nova sobe com um estalo
        v.flagT = Math.max(0, v.flagT - dt)
        const p = 1 - v.flagT / FLAG_SWAP_S
        if (p >= 0.4 && v.nextColors) {
          v.clothMat.color.set(v.nextColors.primary)
          v.stripeMat.color.set(v.nextColors.secondary)
          v.nextColors = null
        }
        const h = p < 0.4 ? 1 - p / 0.4 : Math.min(1, (p - 0.4) / 0.5)
        v.flag.position.y = 0.2 + (v.flagTop - 0.2) * (h * h * (3 - 2 * h))
      }
      v.flag.rotation.y = 0.15 + Math.sin(elapsed * 4.2 + v.phase) * 0.18
      if (v.tier > 0) {
        v.fires.children.forEach((f, i) => {
          if (!f.visible) return
          const n = Math.sin(elapsed * 11 + i * 2.1 + v.phase) * 0.5 + Math.sin(elapsed * 17.3 + i) * 0.5
          const base = f.userData.size as number
          f.scale.set(base * (1 - n * 0.1), base * (1 + n * 0.28), base * (1 - n * 0.1))
          f.rotation.y = elapsed * 2 + i
        })
        v.smokeT -= dt
        if (v.smokeT <= 0) {
          v.smokeT = v.tier === 1 ? 0.55 : v.tier === 2 ? 0.3 : 0.18
          const spots = v.tier === 1 ? 1 : v.tier === 2 ? 2 : FIRE_SPOTS.length
          const [x, y, z] = FIRE_SPOTS[Math.floor(Math.random() * spots)]!
          const k = v.group.scale.x
          this.smokeListener?.(
            new THREE.Vector3(v.group.position.x + x * k, v.group.position.y + (y + 0.2) * k, v.group.position.z + z * k),
            v.tier >= 2,
          )
        }
      }
    }
  }

  dispose(): void {
    this.clear()
    this.cache.dispose()
    for (const g of [this.flameGeo, this.flameCoreGeo, this.lanternGeo, this.poleGeo, this.clothGeo, this.stripeGeo]) g.dispose()
    for (const m of [this.flameMat, this.flameCoreMat, this.poleMat, ...this.lanternMats]) m.dispose()
  }

  private find(coord: AxialCoord): CityVisual | null {
    const suffix = `@${coordKey(coord)}`
    for (const [id, v] of this.visuals) if (id.endsWith(suffix)) return v
    return null
  }

  private clear(): void {
    for (const id of [...this.visuals.keys()]) this.remove(id)
    this.holds.clear()
  }

  private remove(id: string): void {
    const v = this.visuals.get(id)
    if (!v) return
    this.group.remove(v.group)
    v.clothMat.dispose()
    v.stripeMat.dispose()
    v.group.traverse(o => {
      if (o instanceof THREE.Mesh && o.userData.isContactShadow) (o.material as THREE.Material).dispose()
    })
    this.visuals.delete(id)
  }

  private resync(): void {
    const args = this.last
    if (!args) return
    this.pickTargets.length = 0
    this.clearKeys.clear()
    const seen = new Set<string>()
    for (const city of Object.values(args.state.cities)) {
      const k = coordKey(city.coord)
      const fog = args.fog[k] ?? 0
      const tile = args.state.tiles[k]
      if (fog === 0 || !tile) continue
      const id = `${city.id}@${k}`
      seen.add(id)
      this.clearKeys.add(k)
      const { x, z } = axialToWorld(city.coord, HEX_RADIUS)
      const y = args.mapMesh.getTileSurfaceY(tile)
      const tf = getCityPresentationTransform(args.garrisoned.has(k))
      this.pickTargets.push({
        coord: { q: city.coord.q, r: city.coord.r },
        center: new THREE.Vector3(x + tf.offsetX, y + 0.46 * tf.scale, z + tf.offsetZ),
        radius: 0.72 * tf.scale,
      })
      let v = this.visuals.get(id)
      if (v && this.holds.has(k)) continue
      const isNew = !v
      if (!v) {
        v = this.create(city)
        this.visuals.set(id, v)
        this.group.add(v.group)
      }
      v.group.position.set(x + tf.offsetX, y, z + tf.offsetZ)
      v.group.scale.setScalar(tf.scale)
      this.apply(v, city, args, fog, isNew)
    }
    for (const id of [...this.visuals.keys()]) if (!seen.has(id)) this.remove(id)
  }

  private lookOf(city: CityState, args: SyncArgs): CityLook {
    const owner = args.state.players.find(p => p.id === city.ownerId)
    const tribe = owner ? args.data.tribes[owner.tribeId] : undefined
    const founder = args.state.players.find(p => p.id === city.originalOwnerId)
    // O sotaque regional é de quem fundou; as cores e a era são de quem manda hoje
    const region = (founder ? args.data.tribes[founder.tribeId]?.region : undefined) ?? tribe?.region ?? 'sudeste'
    return {
      era: owner?.era ?? 1,
      region,
      biomeStyle: city.architectureStyle,
      population: city.population,
      isCapital: city.isCapital,
      fortLevel: city.fortificationLevel,
      primary: tribe?.primaryColor ?? '#3b6ea5',
      secondary: tribe?.secondaryColor ?? '#e3b341',
      buildings: city.buildings,
      wonders: city.wonders,
    }
  }

  private create(city: CityState): CityVisual {
    const group = new THREE.Group()
    const body = new THREE.Group()
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), getPaintMaterial())
    const flagTop = Math.max(0.78, (city.isCapital ? CITY_MAIN_HEIGHT_CAPITAL * 0.72 : CITY_MAIN_HEIGHT_TOWN) * 1)
    const clothMat = new THREE.MeshStandardMaterial({ roughness: 0.65 })
    const stripeMat = new THREE.MeshStandardMaterial({ roughness: 0.6 })
    const pole = new THREE.Mesh(this.poleGeo, this.poleMat)
    const poleH = flagTop + 0.16
    pole.scale.y = poleH
    pole.position.set(0.4, poleH / 2, 0.42)
    const flag = new THREE.Group()
    flag.position.set(0.4, flagTop, 0.42)
    const cloth = new THREE.Mesh(this.clothGeo, clothMat)
    cloth.position.x = 0.22
    const stripe = new THREE.Mesh(this.stripeGeo, stripeMat)
    stripe.position.x = 0.22
    flag.add(cloth, stripe)

    const fires = new THREE.Group()
    for (const [x, y, z, size] of FIRE_SPOTS) {
      const f = new THREE.Group()
      f.add(new THREE.Mesh(this.flameGeo, this.flameMat), new THREE.Mesh(this.flameCoreGeo, this.flameCoreMat))
      f.position.set(x, y, z)
      f.userData.size = size
      f.visible = false
      fires.add(f)
    }
    const lanterns = new THREE.Group()
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2
      const l = new THREE.Mesh(this.lanternGeo, this.lanternMats[i]!)
      l.position.set(Math.cos(a) * 0.8, 0.78 + (i % 2) * 0.08, Math.sin(a) * 0.8)
      lanterns.add(l)
    }
    lanterns.visible = false
    body.add(mesh, fires, lanterns)
    group.add(this.hooks.createShadow(2.05, 0.6, 0.01), body, pole, flag)
    group.traverse(o => {
      o.raycast = () => {}
      if (o instanceof THREE.Mesh && !o.userData.isContactShadow) {
        const lit = o.material instanceof THREE.MeshStandardMaterial
        o.castShadow = lit
        o.receiveShadow = lit
      }
    })
    return {
      group, body, mesh, flag, clothMat, stripeMat, fires, lanterns,
      phase: city.coord.q * 0.8 + city.coord.r * 1.1,
      flagTop,
      key: '', ownerId: city.ownerId, stage: '', notable: 0, population: city.population,
      tier: 0, popT: 0, popAmp: 0, shakeT: 0, flagT: 0, nextColors: null, smokeT: 0,
    }
  }

  private apply(v: CityVisual, city: CityState, args: SyncArgs, fog: number, isNew: boolean): void {
    const look = this.lookOf(city, args)
    const key = cityLookKey(look)
    const stage = `${cityStageForEra(look.era)}${look.era}`
    const notable = look.wonders.length * 100 + look.buildings.length + look.fortLevel
    const live = !isNew && !this.instant && fog >= 2

    if (key !== v.key) {
      // A geometria vem da memória compartilhada; a vazia inicial é descartada na primeira troca
      if (v.key === '') v.mesh.geometry.dispose()
      v.mesh.geometry = this.cache.get(key, b => buildCity(b, look))
      v.key = key
    }

    let moment: CityMoment | null = null
    if (city.ownerId !== v.ownerId) moment = 'captured'
    else if (cityStageForEra(look.era) !== v.stage.replace(/\d+$/, '') && v.stage) moment = 'era'
    else if (notable > v.notable) moment = 'built'
    else if (city.population > v.population) moment = 'grown'
    v.ownerId = city.ownerId
    v.stage = stage
    v.notable = notable
    v.population = city.population

    if (moment === 'captured' && live) {
      v.flagT = FLAG_SWAP_S
      v.nextColors = { primary: look.primary, secondary: look.secondary }
    } else if (v.flagT <= 0) {
      v.clothMat.color.set(look.primary)
      v.stripeMat.color.set(look.secondary)
    }
    if (moment && live) {
      v.popT = POP_S
      v.popAmp = moment === 'grown' ? 0.07 : moment === 'built' ? 0.14 : 0.2
      this.momentListener?.({ kind: moment, pos: v.group.position.clone(), primary: look.primary, secondary: look.secondary })
    }

    v.tier = fog >= 2 ? getCityDamageTier(city.hp, city.maxHp) : 0
    const burning = v.tier <= 1 ? 0 : v.tier === 2 ? 2 : FIRE_SPOTS.length
    v.fires.children.forEach((f, i) => {
      f.visible = i < burning
    })
    v.lanterns.visible = city.festivalTurnsRemaining > 0
    v.mesh.material = getPaintMaterial(fog === 1 ? 'explored' : v.tier === 3 ? 'scorched' : 'normal')
  }
}
