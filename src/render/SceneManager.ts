import * as THREE from 'three'
import { axialToWorld } from '../core/hex'
import type { AxialCoord } from '../core/hex'
import type { GameData, GameState } from '../core/types'
import { EntityRenderer } from './EntityRenderer'
import type { AssetManifest } from './EntityRenderer'
import { HEX_RADIUS, MapMesh } from './MapMesh'
import type { HighlightSet } from './MapMesh'

export type GraphicsQuality = 'baixa' | 'media' | 'alta'

export interface SceneCallbacks {
  onHexClick: (coord: AxialCoord) => void
  onHexRightClick?: (coord: AxialCoord) => void
  onHexHover?: (coord: AxialCoord | null) => void
  onCameraRegionChange?: (normY: number) => void
}

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly mapMesh = new MapMesh()
  readonly entityRenderer = new EntityRenderer()

  private target = new THREE.Vector3(10, 0, 10)
  private distance = 16
  private yaw = 0
  private pitch = 0.88 // ~50° top-down maquete
  private isDragging = false
  private isRotating = false
  private dragMoved = false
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
  private sunLight: THREE.DirectionalLight
  private activeKeys = new Set<string>()
  private animationSpeed = 1

  constructor(private canvas: HTMLCanvasElement, callbacks: SceneCallbacks) {
    this.callbacks = callbacks
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08

    // Céu tropical claro
    this.scene.background = new THREE.Color('#a7d7e8')
    this.scene.fog = new THREE.Fog('#a7d7e8', 35, 95)

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 220)

    // Iluminação tropical: sol alto, sombras curtas e nítidas
    const hemi = new THREE.HemisphereLight('#fff8e6', '#5b7d53', 0.85)
    this.scene.add(hemi)

    this.sunLight = new THREE.DirectionalLight('#fff6db', 1.45)
    this.sunLight.position.set(18, 34, 14)
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(1024, 1024)
    this.sunLight.shadow.camera.near = 2
    this.sunLight.shadow.camera.far = 120
    const d = 32
    this.sunLight.shadow.camera.left = -d
    this.sunLight.shadow.camera.right = d
    this.sunLight.shadow.camera.top = d
    this.sunLight.shadow.camera.bottom = -d
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    this.scene.add(this.mapMesh.group)
    this.scene.add(this.entityRenderer.group)

    this.bindEvents()
    this.updateCameraTransform()
  }

  setManifest(manifest: AssetManifest): void {
    this.entityRenderer.setManifest(manifest)
  }

  setQuality(quality: GraphicsQuality): void {
    if (quality === 'baixa') {
      this.renderer.setPixelRatio(1)
      this.renderer.shadowMap.enabled = false
    } else if (quality === 'media') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
      this.renderer.shadowMap.enabled = true
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      this.renderer.shadowMap.enabled = true
    }
  }

  setFov(fov: number): void {
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  setAnimationSpeed(mult: number): void {
    this.animationSpeed = Math.max(0, Math.min(2, mult))
  }

  getFps(): number {
    return Math.round(this.currentFps)
  }

  syncState(state: GameState, viewerPlayerId: string, data: GameData, highlights: HighlightSet): void {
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

    this.mapMesh.rebuild(state, viewerPlayerId, data)
    this.mapMesh.updateHighlights(state, highlights)
    this.entityRenderer.sync(state, viewerPlayerId, data, this.mapMesh)
  }

  updateHighlightsOnly(state: GameState, highlights: HighlightSet): void {
    this.mapMesh.updateHighlights(state, highlights)
  }

  focusOnCoord(coord: AxialCoord): void {
    const { x, z } = axialToWorld(coord, HEX_RADIUS)
    this.target.set(x, 0, z)
    this.clampTarget()
    this.updateCameraTransform()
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

      this.handleKeyboardPan(dt)
      const animDt = dt * this.animationSpeed
      this.mapMesh.updateAnimation(animDt)
      this.entityRenderer.update(animDt, this.elapsed * (this.animationSpeed || 0))
      this.renderer.render(this.scene, this.camera)
    }
    this.rafId = requestAnimationFrame(loop)
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId)
    this.renderer.dispose()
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
      this.yaw = Math.max(-0.85, Math.min(0.85, this.yaw - 1.15 * dt))
      moved = true
    }
    if (this.activeKeys.has('KeyE')) {
      this.yaw = Math.max(-0.85, Math.min(0.85, this.yaw + 1.15 * dt))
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
    const horiz = Math.cos(this.pitch) * this.distance
    const vert = Math.sin(this.pitch) * this.distance
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horiz,
      this.target.y + vert,
      this.target.z + Math.cos(this.yaw) * horiz,
    )
    this.camera.lookAt(this.target)
    this.sunLight.position.set(this.target.x + 14, 32, this.target.z + 12)
    this.sunLight.target.position.copy(this.target)
  }

  private pickHexAt(clientX: number, clientY: number): AxialCoord | null {
    const rect = this.canvas.getBoundingClientRect()
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointerNdc, this.camera)
    const mesh = this.mapMesh.getRaycastTarget()
    if (!mesh) return null
    const hits = this.raycaster.intersectObject(mesh, false)
    if (hits.length === 0 || hits[0]!.instanceId === undefined) return null
    return this.mapMesh.getCoordFromInstanceId(hits[0]!.instanceId)
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(window.innerWidth, window.innerHeight)
    })

    window.addEventListener('keydown', e => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      this.activeKeys.add(e.code)
    })
    window.addEventListener('keyup', e => {
      this.activeKeys.delete(e.code)
    })

    this.canvas.addEventListener('contextmenu', e => e.preventDefault())

    this.canvas.addEventListener('pointerdown', e => {
      if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
        this.isRotating = true
      } else if (e.button === 0) {
        this.isDragging = true
      }
      this.dragMoved = false
      this.lastPointer = { x: e.clientX, y: e.clientY }
    })

    window.addEventListener('pointermove', e => {
      const dx = e.clientX - this.lastPointer.x
      const dy = e.clientY - this.lastPointer.y
      if (this.isDragging || this.isRotating) {
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true
      }

      if (this.isRotating) {
        this.yaw = Math.max(-0.85, Math.min(0.85, this.yaw - dx * 0.005))
        this.pitch = Math.max(0.55, Math.min(1.22, this.pitch + dy * 0.004))
        this.updateCameraTransform()
      } else if (this.isDragging && this.dragMoved) {
        const panScale = this.distance * 0.0018
        const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
        const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
        this.target.addScaledVector(right, -dx * panScale)
        this.target.addScaledVector(forward, dy * panScale)
        this.clampTarget()
        this.updateCameraTransform()
      } else if (!this.isDragging && !this.isRotating && this.callbacks.onHexHover) {
        const hovered = this.pickHexAt(e.clientX, e.clientY)
        this.callbacks.onHexHover(hovered)
      }
      this.lastPointer = { x: e.clientX, y: e.clientY }
    })

    window.addEventListener('pointerup', e => {
      if (!this.dragMoved) {
        const picked = this.pickHexAt(e.clientX, e.clientY)
        if (picked) {
          if (e.button === 2 && this.callbacks.onHexRightClick) {
            this.callbacks.onHexRightClick(picked)
          } else if (e.button === 0) {
            this.callbacks.onHexClick(picked)
          }
        }
      }
      this.isDragging = false
      this.isRotating = false
    })

    this.canvas.addEventListener('wheel', e => {
      e.preventDefault()
      this.distance = Math.max(6, Math.min(38, this.distance + e.deltaY * 0.014))
      this.updateCameraTransform()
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
