import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { SUN_DIR } from './lighting'
import { frameUniforms } from './pbr/environment'
import { setSurfaceDetail } from './pbr/surfaceDetail'
import {
  COMPOSE_FRAGMENT,
  FULLSCREEN_VERTEX,
  LENS_FRAGMENT,
  LINEAR_DEPTH_FRAGMENT,
  MOTION_BLUR_FRAGMENT,
  OCCLUSION_BLUR_FRAGMENT,
  OCCLUSION_FRAGMENT,
  TEMPORAL_FRAGMENT,
  VELOCITY_FRAGMENT,
  VELOCITY_VERTEX,
} from './pbr/postShaders'

export type PostQuality = 'baixa' | 'media' | 'alta'

export interface PostEffectsStatus {
  enabled: boolean
  tier: number
  occlusion: boolean
  temporalAA: boolean
  reflections: boolean
  motionBlur: boolean
  bloom: boolean
  tiltShift: boolean
  vignette: boolean
}

/**
 * Camada das marcas de interface em 3D (barra de vida, número de dano, selos). São desenhadas depois da
 * revelação, direto na tela: nenhum efeito borra, escurece ou deixa rastro no que o jogador precisa ler.
 */
export const OVERLAY_LAYER = 1

export function markAsOverlay(root: THREE.Object3D): void {
  root.traverse(o => o.layers.set(OVERLAY_LAYER))
}

const JITTER_LENGTH = 8

/** Sequência de Halton: cobre o pixel por igual em poucos quadros. */
export function halton(index: number, base: number): number {
  let f = 1
  let r = 0
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base
    r += f * (i % base)
  }
  return r
}

interface VelocityProxy {
  readonly mesh: THREE.Mesh
  readonly material: THREE.ShaderMaterial
}

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): FullScreenQuad {
  return new FullScreenQuad(
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NoBlending,
    }),
  )
}

/**
 * Compositor da cena. A geometria é desenhada UMA vez; a profundidade desse passe alimenta todos os efeitos.
 *
 * - Nível 3 (alta): oclusão + sombra de contato, TAA, reflexos na água, desfoque de movimento, bloom, lente
 * - Nível 2 (média): o mesmo sem micro-relevo, reflexos de tela e desfoque de movimento
 * - Nível 1 (alívio): TAA + revelação
 * - Nível 0 (baixa): desenho direto na tela, com o ACES do próprio renderer
 */
export class PostProcessingPipeline {
  private sceneTarget: THREE.WebGLRenderTarget
  private linearTarget: THREE.WebGLRenderTarget
  private occlusionTargets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]
  private composeTarget: THREE.WebGLRenderTarget
  private history: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]
  private velocityTarget: THREE.WebGLRenderTarget
  private workTarget: THREE.WebGLRenderTarget
  private bloomPass: UnrealBloomPass

  private linearPass: FullScreenQuad
  private occlusionPass: FullScreenQuad
  private occlusionBlurPass: FullScreenQuad
  private composePass: FullScreenQuad
  private temporalPass: FullScreenQuad
  private motionPass: FullScreenQuad
  private copyPass: FullScreenQuad
  private lensPass: FullScreenQuad

  private velocityScene = new THREE.Scene()
  private proxies: VelocityProxy[] = []
  private lastWorld = new WeakMap<THREE.Object3D, THREE.Matrix4>()
  private movingCount = 0

  private viewProjection = new THREE.Matrix4()
  private jitteredInverse = new THREE.Matrix4()
  private previousViewProjection = new THREE.Matrix4()
  private lastCameraPosition = new THREE.Vector3()
  private sunView = new THREE.Vector3()
  private drawSize = new THREE.Vector2()
  private frustum = new THREE.Frustum()
  private sphere = new THREE.Sphere()
  private previousCenter = new THREE.Vector3()

  private frame = 0
  private historyValid = false
  private cameraMoved = false
  private motionBlurAllowed = true
  private motionBlurHeld = false

  private activeTier = 3
  private maxTierForQuality = 3
  private lowFpsAccum = 0
  private highFpsAccum = 0
  private warmupSec = 2.0

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    /** Raízes cujas peças se movem sozinhas (unidades, bandeiras): só elas escrevem velocidade própria */
    private movingRoots: readonly THREE.Object3D[] = [],
  ) {
    const hdr = (depth = false): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })

    this.sceneTarget = hdr(true)
    this.sceneTarget.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
    const floatOk = this.renderer.extensions.has('EXT_color_buffer_float')
    this.linearTarget = new THREE.WebGLRenderTarget(4, 4, {
      type: floatOk ? THREE.FloatType : THREE.HalfFloatType,
      format: THREE.RedFormat,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    })
    const occ = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGFormat, depthBuffer: false })
    this.occlusionTargets = [occ(), occ()]
    this.composeTarget = hdr()
    this.history = [hdr(), hdr()]
    this.workTarget = hdr()
    this.velocityTarget = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    })

    const depth = { value: this.sceneTarget.depthTexture }
    const near = { value: camera.near }
    const far = { value: camera.far }
    const size = { value: this.drawSize }
    const frame = { value: 0 }
    const linear = { value: this.linearTarget.texture }
    const halfTexel = { value: new THREE.Vector2() }
    const velocity = {
      tDepth: depth,
      tVelocity: { value: this.velocityTarget.texture },
      uHasVelocity: { value: 0 },
      uInverseViewProjection: { value: this.jitteredInverse },
      uViewProjection: { value: this.viewProjection },
      uPreviousViewProjection: { value: this.previousViewProjection },
    }
    this.linearPass = pass(LINEAR_DEPTH_FRAGMENT, { tDepth: depth, uNear: near, uFar: far })
    this.occlusionPass = pass(OCCLUSION_FRAGMENT, {
      tLinear: linear,
      uTexel: halfTexel,
      uProj: { value: new THREE.Vector2() },
      uSunView: { value: this.sunView },
      uFrame: frame,
      uFadeFar: { value: 60 },
    })
    this.occlusionBlurPass = pass(OCCLUSION_BLUR_FRAGMENT, { tOcclusion: { value: this.occlusionTargets[0].texture }, tLinear: linear, uTexel: halfTexel })
    this.composePass = pass(COMPOSE_FRAGMENT, {
      tColor: { value: this.sceneTarget.texture },
      tOcclusion: { value: this.occlusionTargets[1].texture },
      tLinear: linear,
      tDepth: depth,
      uTexel: halfTexel,
      uNear: near,
      uFar: far,
    })
    this.temporalPass = pass(TEMPORAL_FRAGMENT, { ...velocity, tColor: { value: null }, tHistory: { value: null }, uSize: size, uReset: { value: 1 } })
    this.motionPass = pass(MOTION_BLUR_FRAGMENT, { ...velocity, tColor: { value: null }, uSize: size, uShutter: { value: 0.4 }, uMaxPixels: { value: 16 }, uFrame: frame })
    this.copyPass = pass(/* glsl */ `precision highp float; uniform sampler2D tColor; in vec2 vUv; out vec4 outColor; void main() { outColor = texelFetch(tColor, ivec2(gl_FragCoord.xy), 0); }`, { tColor: { value: null } })
    this.lensPass = pass(LENS_FRAGMENT, {
      tColor: { value: null },
      uSize: size,
      uFrame: frame,
      uTilt: { value: 1 },
      uSharpen: { value: 0.16 },
      uVignette: { value: 0.3 },
      toneMappingExposure: { value: 1 },
    })

    // Limiar acima de 1: só o que é mais claro que papel branco ao sol transborda (reflexo, brasa, clarão)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.5, 1.05)
    this.applyTier(3)
  }

  setQuality(quality: PostQuality): void {
    this.lowFpsAccum = 0
    this.highFpsAccum = 0
    this.warmupSec = 2.0
    this.maxTierForQuality = quality === 'baixa' ? 0 : quality === 'media' ? 2 : 3
    this.applyTier(this.maxTierForQuality)
  }

  /** Preferência do sistema por menos movimento, ou opção do jogador. */
  setMotionBlur(allowed: boolean): void {
    this.motionBlurAllowed = allowed
  }

  /** Tremor de impacto e cortes não viram borrão. */
  holdMotionBlur(held: boolean): void {
    this.motionBlurHeld = held
  }

  resetWarmup(seconds = 2.2): void {
    this.lowFpsAccum = 0
    this.highFpsAccum = 0
    this.warmupSec = Math.max(this.warmupSec, seconds)
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    const w = Math.max(2, Math.floor(width * pixelRatio))
    const h = Math.max(2, Math.floor(height * pixelRatio))
    if (this.drawSize.x === w && this.drawSize.y === h) return
    this.drawSize.set(w, h)
    const hw = Math.ceil(w / 2)
    const hh = Math.ceil(h / 2)
    for (const t of [this.sceneTarget, this.composeTarget, this.workTarget, this.velocityTarget, ...this.history]) t.setSize(w, h)
    for (const t of [this.linearTarget, ...this.occlusionTargets]) t.setSize(hw, hh)
    this.bloomPass.setSize(hw, hh)
    this.uniform(this.occlusionPass, 'uTexel').value.set(1 / hw, 1 / hh)
    this.uniform(this.motionPass, 'uMaxPixels').value = h * 0.016
    this.historyValid = false
  }

  /**
   * Monitora o FPS contínuo e desliga efeitos pesados progressivamente para preservar ~60fps.
   */
  stepAdaptivePerformance(currentFps: number, dt: number): void {
    if (this.maxTierForQuality === 0) return
    if (this.warmupSec > 0) {
      this.warmupSec = Math.max(0, this.warmupSec - dt)
      return
    }

    if (currentFps < 50 && this.activeTier > 0) {
      this.lowFpsAccum += dt
      this.highFpsAccum = 0
      if (this.lowFpsAccum >= 1.8) {
        this.lowFpsAccum = 0
        this.warmupSec = 1.6
        this.applyTier(this.activeTier - 1)
      }
    } else if (currentFps >= 58 && this.activeTier < this.maxTierForQuality) {
      this.highFpsAccum += dt
      this.lowFpsAccum = 0
      if (this.highFpsAccum >= 4.5) {
        this.highFpsAccum = 0
        this.warmupSec = 1.5
        this.applyTier(this.activeTier + 1)
      }
    } else {
      this.lowFpsAccum = Math.max(0, this.lowFpsAccum - dt * 0.5)
      this.highFpsAccum = Math.max(0, this.highFpsAccum - dt * 0.5)
    }
  }

  render(dt = 1 / 60): void {
    const { renderer, scene, camera } = this
    if (this.activeTier === 0) {
      camera.layers.enable(OVERLAY_LAYER)
      renderer.render(scene, camera)
      return
    }
    camera.layers.disable(OVERLAY_LAYER)
    const tier = this.activeTier
    const { x: w, y: h } = this.drawSize
    this.frame = (this.frame + 1) % 1024
    this.uniform(this.occlusionPass, 'uFrame').value = this.frame % 64

    // Corte de câmera (foco instantâneo, carregar partida): o histórico é de outro lugar
    camera.updateMatrixWorld()
    const jump = camera.position.distanceTo(this.lastCameraPosition)
    if (jump > Math.max(3, camera.position.y * 0.35)) this.historyValid = false
    this.lastCameraPosition.copy(camera.position)

    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (!this.historyValid) this.previousViewProjection.copy(this.viewProjection)
    this.cameraMoved = !matricesClose(this.viewProjection, this.previousViewProjection)

    // Reflexos da água leem o quadro anterior, já resolvido
    const [write, read] = this.frame % 2 === 0 ? this.history : [this.history[1], this.history[0]]
    frameUniforms.uPrevColor.value = read!.texture
    frameUniforms.uPrevDepth.value = this.linearTarget.texture
    frameUniforms.uPrevViewProjection.value.copy(this.previousViewProjection)
    frameUniforms.uReflections.value = tier >= 3 && this.historyValid ? 1 : 0

    // 1. Cena com deslocamento de subpixel
    const j = (this.frame % JITTER_LENGTH) + 1
    camera.setViewOffset(w, h, halton(j, 2) - 0.5, halton(j, 3) - 0.5, w, h)
    this.jitteredInverse.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
    renderer.setRenderTarget(this.sceneTarget)
    renderer.render(scene, camera)

    // 2. Velocidade das peças que andam sozinhas
    this.collectMoving()
    if (this.movingCount > 0) this.renderVelocity()
    for (const p of [this.temporalPass, this.motionPass]) this.uniform(p, 'uHasVelocity').value = this.movingCount > 0 ? 1 : 0

    // 3. Oclusão ambiente e sombras de contato em meia resolução
    let color = this.sceneTarget.texture
    if (tier >= 2) {
      this.draw(this.linearPass, this.linearTarget)
      const e = camera.projectionMatrix.elements
      this.uniform(this.occlusionPass, 'uProj').value.set(e[0], e[5])
      this.sunView.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse)
      this.draw(this.occlusionPass, this.occlusionTargets[0])
      this.draw(this.occlusionBlurPass, this.occlusionTargets[1])
      this.draw(this.composePass, this.composeTarget)
      color = this.composeTarget.texture
    }
    camera.clearViewOffset()

    // 4. Acumulação temporal
    this.uniform(this.temporalPass, 'tColor').value = color
    this.uniform(this.temporalPass, 'tHistory').value = read!.texture
    this.uniform(this.temporalPass, 'uReset').value = this.historyValid ? 0 : 1
    this.draw(this.temporalPass, write!)
    let out = write!

    // 5. Desfoque de movimento: só quando algo se move
    const blur = tier >= 3 && this.motionBlurAllowed && !this.motionBlurHeld && this.historyValid && (this.cameraMoved || this.movingCount > 0)
    if (blur) {
      // Obturador em tempo, não em quadros: a 30 fps o borrão não dobra
      this.uniform(this.motionPass, 'uShutter').value = Math.min(1, 0.0075 / Math.max(dt, 0.004))
      this.uniform(this.motionPass, 'tColor').value = out.texture
      this.draw(this.motionPass, this.workTarget)
      out = this.workTarget
    }

    // 6. Bloom, somado numa cópia: o histórico não pode realimentar o brilho
    if (tier >= 2) {
      if (out !== this.workTarget) {
        this.uniform(this.copyPass, 'tColor').value = out.texture
        this.draw(this.copyPass, this.workTarget)
        out = this.workTarget
      }
      this.bloomPass.render(renderer, this.workTarget, this.workTarget, dt, false)
    }

    // 7. Lente e revelação na tela
    this.uniform(this.lensPass, 'tColor').value = out.texture
    this.uniform(this.lensPass, 'toneMappingExposure').value = renderer.toneMappingExposure
    this.draw(this.lensPass, null)

    // 8. Barras e números por cima, nítidos
    this.renderOverlay()

    this.previousViewProjection.copy(this.viewProjection)
    this.historyValid = true
  }

  getStatus(): PostEffectsStatus {
    const t = this.activeTier
    return {
      enabled: t > 0,
      tier: t,
      occlusion: t >= 2,
      temporalAA: t >= 1,
      reflections: t >= 3,
      motionBlur: t >= 3 && this.motionBlurAllowed,
      bloom: t >= 2,
      tiltShift: t >= 2,
      vignette: t >= 1,
    }
  }

  dispose(): void {
    this.sceneTarget.depthTexture?.dispose()
    for (const t of [this.sceneTarget, this.linearTarget, this.composeTarget, this.workTarget, this.velocityTarget, ...this.history, ...this.occlusionTargets]) t.dispose()
    for (const p of [this.linearPass, this.occlusionPass, this.occlusionBlurPass, this.composePass, this.temporalPass, this.motionPass, this.copyPass, this.lensPass]) {
      ;(p.material as THREE.Material).dispose()
      p.dispose()
    }
    for (const p of this.proxies) p.material.dispose()
    this.bloomPass.dispose()
    frameUniforms.uPrevColor.value = null
    frameUniforms.uPrevDepth.value = null
    frameUniforms.uReflections.value = 0
  }

  private uniform(p: FullScreenQuad, name: string): THREE.IUniform {
    return (p.material as THREE.ShaderMaterial).uniforms[name]!
  }

  private draw(p: FullScreenQuad, target: THREE.WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(target)
    p.render(this.renderer)
  }

  /** Compara a matriz de cada peça opaca com a do quadro anterior e prepara uma cópia para o passe de velocidade. */
  private collectMoving(): void {
    this.movingCount = 0
    this.frustum.setFromProjectionMatrix(this.viewProjection)
    const visit = (o: THREE.Object3D): void => {
      if (!o.visible) return
      if (o instanceof THREE.Mesh && o.layers.isEnabled(0)) {
        const last = this.lastWorld.get(o)
        if (!last) this.lastWorld.set(o, o.matrixWorld.clone())
        else if (!last.equals(o.matrixWorld)) {
          const mat = o.material as THREE.Material
          if (!Array.isArray(o.material) && !mat.transparent && !(o instanceof THREE.InstancedMesh) && this.movesOnScreen(o, last)) this.pushProxy(o, last)
          last.copy(o.matrixWorld)
        }
      }
      for (const c of o.children) visit(c)
    }
    for (const root of this.movingRoots) visit(root)
  }

  /** Balanço menor que um terço de pixel, ou peça fora da tela, não paga um desenho a mais. */
  private movesOnScreen(mesh: THREE.Mesh, previous: THREE.Matrix4): boolean {
    const geo = mesh.geometry as THREE.BufferGeometry
    if (!geo.boundingSphere) geo.computeBoundingSphere()
    this.sphere.copy(geo.boundingSphere!).applyMatrix4(mesh.matrixWorld)
    if (!this.frustum.intersectsSphere(this.sphere)) return false
    this.previousCenter.copy(geo.boundingSphere!.center).applyMatrix4(previous)
    let turn = 0
    for (let i = 0; i < 11; i += 1) turn = Math.max(turn, Math.abs(mesh.matrixWorld.elements[i]! - previous.elements[i]!))
    const moved = this.previousCenter.distanceTo(this.sphere.center) + turn * geo.boundingSphere!.radius
    const dist = Math.max(this.sphere.center.distanceTo(this.camera.position), 0.1)
    return ((moved * this.camera.projectionMatrix.elements[5]!) / dist) * this.drawSize.y * 0.5 > 0.33
  }

  private pushProxy(source: THREE.Mesh, previous: THREE.Matrix4): void {
    let proxy = this.proxies[this.movingCount]
    if (!proxy) {
      const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VELOCITY_VERTEX,
        fragmentShader: VELOCITY_FRAGMENT,
        uniforms: {
          uCurrent: { value: new THREE.Matrix4() },
          uPrevious: { value: new THREE.Matrix4() },
          tDepth: { value: this.sceneTarget.depthTexture },
        },
        side: THREE.DoubleSide,
        blending: THREE.NoBlending,
      })
      const mesh = new THREE.Mesh(source.geometry, material)
      mesh.matrixAutoUpdate = false
      mesh.matrixWorldAutoUpdate = false
      mesh.frustumCulled = false
      this.velocityScene.add(mesh)
      proxy = { mesh, material }
      this.proxies.push(proxy)
    }
    proxy.mesh.geometry = source.geometry
    proxy.mesh.matrixWorld.copy(source.matrixWorld)
    proxy.mesh.visible = true
    proxy.material.uniforms.uCurrent!.value.multiplyMatrices(this.viewProjection, source.matrixWorld)
    proxy.material.uniforms.uPrevious!.value.multiplyMatrices(this.previousViewProjection, previous)
    this.movingCount += 1
  }

  private renderVelocity(): void {
    for (let i = this.movingCount; i < this.proxies.length; i += 1) this.proxies[i]!.mesh.visible = false
    const { renderer } = this
    const alpha = renderer.getClearAlpha()
    renderer.setClearAlpha(0)
    renderer.setRenderTarget(this.velocityTarget)
    renderer.render(this.velocityScene, this.camera)
    renderer.setClearAlpha(alpha)
  }

  private renderOverlay(): void {
    const { renderer, scene, camera } = this
    const { autoClear } = renderer
    const { autoUpdate } = renderer.shadowMap
    const { background } = scene
    renderer.autoClear = false
    renderer.shadowMap.autoUpdate = false
    scene.background = null
    camera.layers.set(OVERLAY_LAYER)
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
    camera.layers.set(0)
    scene.background = background
    renderer.shadowMap.autoUpdate = autoUpdate
    renderer.autoClear = autoClear
  }

  private applyTier(tier: number): void {
    const t = Math.max(0, Math.min(3, tier))
    if (t !== this.activeTier) this.historyValid = false
    this.activeTier = t
    this.uniform(this.lensPass, 'uTilt').value = t >= 3 ? 1 : t === 2 ? 0.72 : 0
    this.uniform(this.lensPass, 'uVignette').value = t >= 2 ? 0.3 : 0.26
    if (t < 3) frameUniforms.uReflections.value = 0
    frameUniforms.uRipples.value = t >= 2 ? 1 : 0
    setSurfaceDetail(t >= 3)
  }
}

function matricesClose(a: THREE.Matrix4, b: THREE.Matrix4): boolean {
  for (let i = 0; i < 16; i += 1) if (Math.abs(a.elements[i]! - b.elements[i]!) > 1e-5) return false
  return true
}
