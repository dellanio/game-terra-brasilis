import * as THREE from 'three'
import { SUN_DIR } from '../lighting'

const f = (n: number): string => n.toFixed(4)

/** Cor da bruma no horizonte (espaço linear, antes do tone mapping). */
export const HAZE_COLOR = '#c9d6d8'

/**
 * Perspectiva aérea: o ar absorve cada comprimento de onda num ritmo próprio (o azul se perde primeiro) e
 * devolve a cor da bruma, dourada para o lado do sol. É a mesma função para todo material: a névoa padrão do
 * three é trocada por ela, e a água a chama diretamente.
 *
 * `ray` vai da câmera ao ponto, em espaço do mundo; `near`/`far` são os da `THREE.Fog` da cena.
 */
export const ATMOSPHERE_GLSL = /* glsl */ `
  vec3 tbAtmosphere(vec3 color, vec3 ray, float worldY, vec3 haze, float near, float far) {
    float dist = length(ray);
    float air = max(dist - near, 0.0) / max(far - near, 0.001);
    if (air <= 0.0) return color;
    // Ar mais denso junto ao chão: picos emergem da bruma
    float depth = air * mix(1.25, 0.8, smoothstep(0.0, 1.6, worldY));
    vec3 through = exp(-depth * vec3(1.05, 1.25, 1.55));
    float toSun = max(dot(ray / dist, vec3(${f(SUN_DIR.x)}, ${f(SUN_DIR.y)}, ${f(SUN_DIR.z)})), 0.0);
    vec3 inscatter = mix(haze, vec3(1.0, 0.76, 0.46), pow(toSun, 4.0) * 0.6);
    return color * through + inscatter * (1.0 - through);
  }
`

let installed = false

/** Troca a névoa linear do three pela perspectiva aérea em todos os materiais da biblioteca. */
export function installAtmosphere(): void {
  if (installed) return
  installed = true
  const chunk = THREE.ShaderChunk as Record<string, string>
  chunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`
  chunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`
  chunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogRay;
  uniform float fogNear;
  uniform float fogFar;
  ${ATMOSPHERE_GLSL}
#endif`
  chunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = tbAtmosphere(gl_FragColor.rgb, vFogRay, cameraPosition.y + vFogRay.y, fogColor, fogNear, fogFar);
#endif`
}
