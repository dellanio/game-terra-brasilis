import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'

const HDRI_URL = './assets/hdri/park.hdr'

/** O que a água e o céu precisam saber do quadro: céu em HDR e o quadro anterior para os reflexos. */
export const frameUniforms = {
  uEnvMap: { value: null as THREE.Texture | null },
  /** 0 enquanto o HDRI não chegou: vale o gradiente de reserva */
  uEnvReady: { value: 0 },
  uPrevColor: { value: null as THREE.Texture | null },
  uPrevDepth: { value: null as THREE.Texture | null },
  uPrevViewProjection: { value: new THREE.Matrix4() },
  /** 1 = reflexos do quadro anterior disponíveis */
  uReflections: { value: 0 },
  /** 1 = encrespado fino na água */
  uRipples: { value: 0 },
}

/** Radiância do céu numa direção; `lod` maior = reflexo mais fosco. */
export const SKY_RADIANCE_GLSL = /* glsl */ `
  uniform sampler2D uEnvMap;
  uniform float uEnvReady;
  vec3 tbSky(vec3 dir, float lod) {
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 fallback = mix(mix(vec3(0.90, 0.78, 0.60), vec3(0.34, 0.60, 0.80), smoothstep(0.0, 0.36, h)), vec3(0.10, 0.28, 0.54), smoothstep(0.28, 0.92, h));
    if (uEnvReady < 0.5) return fallback;
    vec2 uv = vec2(atan(dir.z, dir.x) * 0.15915494 + 0.5, asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    return textureLod(uEnvMap, uv, lod).rgb;
  }
`

/**
 * Carrega o HDRI e troca a iluminação ambiente da cena por ele. Falha de rede não quebra nada: a cena segue
 * com o ambiente procedural que já estava lá.
 */
export function loadEnvironment(renderer: THREE.WebGLRenderer, onReady: (env: THREE.WebGLRenderTarget) => void): () => void {
  let cancelled = false
  let source: THREE.DataTexture | null = null
  new HDRLoader().load(
    HDRI_URL,
    tex => {
      if (cancelled) {
        tex.dispose()
        return
      }
      source = tex
      tex.mapping = THREE.EquirectangularReflectionMapping
      tex.wrapS = THREE.RepeatWrapping
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.magFilter = THREE.LinearFilter
      tex.generateMipmaps = true
      tex.needsUpdate = true
      const pmrem = new THREE.PMREMGenerator(renderer)
      const env = pmrem.fromEquirectangular(tex)
      pmrem.dispose()
      frameUniforms.uEnvMap.value = tex
      frameUniforms.uEnvReady.value = 1
      onReady(env)
    },
    undefined,
    err => console.warn('HDRI indisponível; segue o ambiente procedural.', err),
  )
  return () => {
    cancelled = true
    source?.dispose()
    frameUniforms.uEnvMap.value = null
    frameUniforms.uEnvReady.value = 0
  }
}
