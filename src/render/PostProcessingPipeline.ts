import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

export type PostQuality = 'baixa' | 'media' | 'alta'

export interface PostEffectsStatus {
  enabled: boolean
  tier: number
  gtao: boolean
  bloom: boolean
  tiltShift: boolean
  vignette: boolean
}

/**
 * Shader unificado de lente diorama:
 * - Tilt-shift bokeh suave nas bordas superior/inferior (disco 12 amostras, 1 leitura no centro nítido)
 * - Vinheta quente-escura nas extremidades
 * - Leve aquecimento cinematográfico de realces antes do OutputPass (ACESFilmic)
 */
const DIORAMA_LENS_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusCenter: { value: 0.50 },
    uFocusHalfBand: { value: 0.22 },
    uTiltStrength: { value: 1.0 },
    uBlurRadiusPx: { value: 3.8 },
    uVignetteStrength: { value: 0.36 },
    uWarmth: { value: 0.07 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uFocusCenter;
    uniform float uFocusHalfBand;
    uniform float uTiltStrength;
    uniform float uBlurRadiusPx;
    uniform float uVignetteStrength;
    uniform float uWarmth;
    varying vec2 vUv;

    void main() {
      vec4 baseSample = texture2D(tDiffuse, vUv);
      vec3 col = baseSample.rgb;

      // Tilt-shift suave: faixa central 100% nítida (0 custo extra), bokeh orgânico nas bordas verticais
      float edgeDist = abs(vUv.y - uFocusCenter);
      float blurMask = smoothstep(uFocusHalfBand, 0.52, edgeDist) * uTiltStrength;

      if (blurMask > 0.008) {
        vec2 texel = (uBlurRadiusPx * blurMask) / max(uResolution, vec2(1.0));
        vec3 acc = col * 1.4;
        float wSum = 1.4;

        // 12 amostras em 2 anéis rotacionados (bokeh macio sem bandas)
        const vec2 taps[12] = vec2[12](
          vec2( 0.500,  0.000),
          vec2( 0.250,  0.433),
          vec2(-0.250,  0.433),
          vec2(-0.500,  0.000),
          vec2(-0.250, -0.433),
          vec2( 0.250, -0.433),
          vec2( 0.966,  0.259),
          vec2( 0.259,  0.966),
          vec2(-0.707,  0.707),
          vec2(-0.966, -0.259),
          vec2(-0.259, -0.966),
          vec2( 0.707, -0.707)
        );

        for (int i = 0; i < 12; i++) {
          vec2 suv = clamp(vUv + taps[i] * texel, vec2(0.001), vec2(0.999));
          vec3 s = texture2D(tDiffuse, suv).rgb;
          // Peso ligeiramente maior para realces suaves (sensação óptica de bokeh)
          float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
          float w = 1.0 + smoothstep(0.65, 1.35, luma) * 0.28;
          acc += s * w;
          wSum += w;
        }
        col = acc / wSum;
      }

      // Aquecimento sutil nos realces + leve frescor nas sombras profundas
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 warmHighlights = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.45, 1.0 - uWarmth * 0.65);
      vec3 coolShadows = vec3(1.0 - uWarmth * 0.25, 1.0, 1.0 + uWarmth * 0.35);
      col *= mix(coolShadows, warmHighlights, smoothstep(0.08, 0.78, luma));

      // Vinheta quente-escura nas bordas da lente
      vec2 centered = (vUv - 0.5) * vec2(1.16, 1.04);
      float vig = smoothstep(0.42, 1.05, length(centered));
      vec3 vigTint = vec3(0.035, 0.022, 0.012);
      col = mix(col, vigTint, vig * uVignetteStrength);

      gl_FragColor = vec4(col, baseSample.a);
    }
  `,
}

/**
 * Pipeline modular de pós-processamento (EffectComposer) com adaptação automática para manter 60fps:
 * - Tier 3 (alta): GTAO sutil + Bloom leve só em realces + Tilt-Shift + Vinheta + OutputPass (ACES)
 * - Tier 2 (media ou 1º fallback): Bloom leve + Tilt-Shift moderado + Vinheta + OutputPass
 * - Tier 1 (2º fallback): Vinheta + OutputPass (sem GTAO/Bloom/Tilt-Shift)
 * - Tier 0 (baixa ou 3º fallback): Bypass direto do EffectComposer (renderer.render)
 */
export class PostProcessingPipeline {
  private composer: EffectComposer
  private renderPass: RenderPass
  private gtaoPass: GTAOPass
  private bloomPass: UnrealBloomPass
  private lensPass: ShaderPass
  private outputPass: OutputPass

  private activeTier = 3
  private maxTierForQuality = 3
  private lowFpsAccum = 0
  private highFpsAccum = 0
  private warmupSec = 2.0
  private width: number
  private height: number
  private hiddenForAo: THREE.Object3D[] = []

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)

    const isWebGL2 = this.renderer.capabilities.isWebGL2
    const rt = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType,
      samples: isWebGL2 ? 2 : 0,
    })

    this.composer = new EffectComposer(this.renderer, rt)
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(this.width, this.height)

    this.renderPass = new RenderPass(this.scene, this.camera)
    this.composer.addPass(this.renderPass)

    // GTAO sutil em meia resolução com denoise Poisson (alta performance, 60+ fps, só em geometria opaca)
    const aoW = Math.max(256, Math.round(this.width * 0.5))
    const aoH = Math.max(256, Math.round(this.height * 0.5))
    this.gtaoPass = new GTAOPass(this.scene, this.camera, aoW, aoH)
    this.gtaoPass.output = GTAOPass.OUTPUT.Default
    this.gtaoPass.blendIntensity = 0.56
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.44,
      distanceExponent: 1.45,
      thickness: 0.82,
      scale: 1.0,
      samples: 6,
      distanceFallOff: 1.0,
      screenSpaceRadius: false,
    })
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 3,
      radiusExponent: 1,
      rings: 2,
      samples: 6,
    })
    this.wrapGtaoToExcludeTransparent()
    this.composer.addPass(this.gtaoPass)

    // Bloom leve em meia resolução APENAS em realces especulares e gemas
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(256, Math.round(this.width * 0.5)), Math.max(256, Math.round(this.height * 0.5))),
      0.20, // strength
      0.45, // radius
      0.92, // threshold
    )
    this.composer.addPass(this.bloomPass)

    // Lente diorama: tilt-shift suave nas bordas + vinheta quente
    this.lensPass = new ShaderPass(DIORAMA_LENS_SHADER)
    this.lensPass.uniforms.uResolution.value.set(this.width, this.height)
    this.composer.addPass(this.lensPass)

    // OutputPass aplica ACESFilmicToneMapping + sRGB exatamente uma vez
    this.outputPass = new OutputPass()
    this.composer.addPass(this.outputPass)

    this.applyTier(3)
  }

  setQuality(quality: PostQuality): void {
    this.lowFpsAccum = 0
    this.highFpsAccum = 0
    this.warmupSec = 2.0
    this.maxTierForQuality = quality === 'baixa' ? 0 : quality === 'media' ? 2 : 3
    this.applyTier(this.maxTierForQuality)
  }

  resetWarmup(seconds = 2.2): void {
    this.lowFpsAccum = 0
    this.highFpsAccum = 0
    this.warmupSec = Math.max(this.warmupSec, seconds)
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.composer.setPixelRatio(pixelRatio)
    this.composer.setSize(this.width, this.height)
    // GTAO e Bloom em 50% da resolução para cravar 60+ fps com AO/brilho suaves
    const aoW = Math.max(256, Math.round(this.width * 0.5))
    const aoH = Math.max(256, Math.round(this.height * 0.5))
    this.gtaoPass.setSize(aoW, aoH)
    this.bloomPass.setSize(aoW, aoH)
    this.lensPass.uniforms.uResolution.value.set(this.width * pixelRatio, this.height * pixelRatio)
  }

  /**
   * Monitora o FPS contínuo e desliga efeitos pesados progressivamente para preservar ~60fps:
   * Tier 3 (GTAO+Bloom+Tilt) -> Tier 2 (Bloom+Tilt) -> Tier 1 (Vinheta) -> Tier 0 (Render direto)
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

  render(): void {
    if (this.activeTier === 0) {
      this.renderer.render(this.scene, this.camera)
      return
    }
    this.composer.render()
  }

  getStatus(): PostEffectsStatus {
    return {
      enabled: this.activeTier > 0,
      tier: this.activeTier,
      gtao: this.activeTier >= 3 && this.gtaoPass.enabled,
      bloom: this.activeTier >= 2 && this.bloomPass.enabled,
      tiltShift: this.activeTier >= 2 && this.lensPass.enabled,
      vignette: this.activeTier >= 1 && this.lensPass.enabled,
    }
  }

  dispose(): void {
    this.gtaoPass.dispose()
    this.bloomPass.dispose()
    this.lensPass.dispose()
    this.outputPass.dispose()
    this.composer.dispose()
  }

  private applyTier(tier: number): void {
    const clamped = Math.max(0, Math.min(3, tier))
    this.activeTier = clamped

    this.gtaoPass.enabled = clamped >= 3
    this.bloomPass.enabled = clamped >= 2
    this.lensPass.enabled = clamped >= 1
    this.outputPass.enabled = clamped >= 1

    if (clamped >= 3) {
      this.lensPass.uniforms.uTiltStrength.value = 1.0
      this.lensPass.uniforms.uBlurRadiusPx.value = 3.8
      this.lensPass.uniforms.uVignetteStrength.value = 0.36
    } else if (clamped === 2) {
      this.lensPass.uniforms.uTiltStrength.value = 0.72
      this.lensPass.uniforms.uBlurRadiusPx.value = 3.0
      this.lensPass.uniforms.uVignetteStrength.value = 0.32
    } else if (clamped === 1) {
      this.lensPass.uniforms.uTiltStrength.value = 0.0
      this.lensPass.uniforms.uVignetteStrength.value = 0.28
    }
  }

  /**
   * Impede que meshes transparentes (água, nuvens, sombras de nuvem, anéis, skyDome)
   * contaminem o G-Buffer de normais/profundidade do GTAOPass.
   */
  private wrapGtaoToExcludeTransparent(): void {
    const origRender = this.gtaoPass.render.bind(this.gtaoPass)
    this.gtaoPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      this.hiddenForAo.length = 0
      this.scene.traverse(obj => {
        if (!obj.visible) return
        if (obj.userData?.excludeFromAO) {
          obj.visible = false
          this.hiddenForAo.push(obj)
          return
        }
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material
          const isTransparent = Array.isArray(mat)
            ? mat.some(m => m.transparent || m.side === THREE.BackSide)
            : Boolean(mat && (mat.transparent || mat.side === THREE.BackSide))
          if (isTransparent) {
            obj.visible = false
            this.hiddenForAo.push(obj)
          }
        }
      })
      try {
        origRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
      } finally {
        for (let i = 0; i < this.hiddenForAo.length; i += 1) {
          this.hiddenForAo[i]!.visible = true
        }
        this.hiddenForAo.length = 0
      }
    }
  }
}
