import * as THREE from 'three'

/**
 * Micro-relevo de todos os materiais PBR da cena.
 *
 * As peças da maquete não têm UV nem textura; em vez de dar mapas a cada uma, um único `DataArrayTexture`
 * guarda normal + rugosidade + cavidade de cada tipo de superfície, e o shader padrão do three passa a lê-lo
 * projetado pelo eixo dominante da face. Um fetch por pixel, zero bytes de download.
 */
export const SURFACE = { grass: 0, rock: 1, wood: 2, plaster: 3, cloth: 4, metal: 5, foliage: 6, smooth: 7 } as const
export type Surface = keyof typeof SURFACE

const LAYERS = 8
const SIZE = 256

/** Repetições por unidade do mundo e força da normal, por camada. */
const TILING = [1.1, 0.9, 2.6, 1.6, 7.0, 3.0, 2.4, 1.0]
const STRENGTH = [0.55, 0.85, 0.6, 0.5, 0.4, 0.3, 0.55, 0.0]

const frac = (v: number): number => v - Math.floor(v)
const hash = (x: number, y: number, seed: number): number => frac(Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453)

/** Ruído de valor que se repete a cada `period` células (a textura precisa emendar). */
function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const at = (a: number, b: number): number => hash(((a % px) + px) % px, ((b % py) + py) % py, seed)
  const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx
  const bot = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx
  return top + (bot - top) * sy
}

function fbm(u: number, v: number, freqU: number, freqV: number, octaves: number, seed: number): number {
  let sum = 0
  let amp = 0.5
  let norm = 0
  for (let o = 0; o < octaves; o += 1) {
    const k = 2 ** o
    sum += amp * noise(u * freqU * k, v * freqV * k, freqU * k, freqV * k, seed + o)
    norm += amp
    amp *= 0.5
  }
  return sum / norm
}

/** Altura [0..1] de cada superfície em (u, v), ambos em [0, 1) e periódicos. */
const HEIGHT: ReadonlyArray<(u: number, v: number) => number> = [
  // capim: tufos e lâminas curtas
  (u, v) => 0.45 * fbm(u, v, 8, 8, 2, 1) + 0.55 * fbm(u, v, 48, 28, 2, 5),
  // rocha e terra: fraturas largas mais grão
  (u, v) => {
    const ridge = 1 - Math.abs(2 * fbm(u, v, 5, 5, 4, 11) - 1)
    return 0.7 * ridge * ridge + 0.3 * fbm(u, v, 32, 32, 2, 17)
  },
  // madeira: veio comprido e juntas de tábua
  (u, v) => {
    const grain = fbm(u, v, 40, 3, 3, 23)
    const joint = Math.min(1, Math.abs(frac(u * 4) - 0.5) * 22 - 0.0)
    return grain * 0.6 + 0.4 * Math.min(1, joint)
  },
  // reboco e cantaria: ondulação da desempenadeira e poros
  (u, v) => 0.7 * fbm(u, v, 6, 6, 3, 31) + 0.3 * Math.min(1, fbm(u, v, 40, 40, 1, 37) * 2.4),
  // tecido: trama
  (u, v) => {
    const a = Math.sin(u * Math.PI * 2 * 16)
    const b = Math.sin(v * Math.PI * 2 * 16)
    return 0.5 + 0.25 * (a * (b > 0 ? 1 : 0.2) + b * (a > 0 ? 0.2 : 1))
  },
  // metal: riscos de polimento
  (u, v) => 0.75 * fbm(u, v, 90, 4, 2, 43) + 0.25 * fbm(u, v, 5, 5, 2, 47),
  // copa: folhas sobrepostas
  (u, v) => {
    const n = fbm(u, v, 14, 14, 2, 53)
    return Math.abs(frac(n * 3) - 0.5) * 2
  },
  // vidro, pele e esmalte: liso
  () => 0.5,
]

/** RG = normal tangente, B = desvio de rugosidade (0,5 = neutro), A = cavidade. */
export function buildDetailData(size = SIZE): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * size * 4 * LAYERS)
  const h = new Float32Array(size * size)
  for (let layer = 0; layer < LAYERS; layer += 1) {
    const height = HEIGHT[layer]!
    let mean = 0
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) mean += h[y * size + x] = height(x / size, y / size)
    mean /= size * size
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const at = (dx: number, dy: number): number => h[((y + dy + size) % size) * size + ((x + dx + size) % size)]!
        const nx = (at(-1, 0) - at(1, 0)) * 4
        const ny = (at(0, -1) - at(0, 1)) * 4
        const inv = 1 / Math.hypot(nx, ny, 1)
        const rel = at(0, 0) - mean
        const i = (layer * size * size + y * size + x) * 4
        data[i] = Math.round((nx * inv * 0.5 + 0.5) * 255)
        data[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255)
        // Fundo do relevo acumula pó e fica fosco; a crista é polida pelo uso
        data[i + 2] = Math.round(Math.min(1, Math.max(0, 0.5 - rel * 0.9)) * 255)
        data[i + 3] = Math.round(Math.min(1, Math.max(0, 0.86 + rel * 0.6)) * 255)
      }
    }
  }
  return data
}

/** 0 desliga (qualidade baixa ou alívio de desempenho), 1 liga; a água usa o mesmo interruptor */
export const detailAmount = { value: 0 }

const uniforms = {
  tbDetail: { value: null as THREE.DataArrayTexture | null },
  tbDetailAmount: detailAmount,
  /** x = repetições por unidade, y = força da normal */
  tbLayerSpec: { value: TILING.map((t, i) => new THREE.Vector2(t, STRENGTH[i])) },
}

const VERTEX_PARS = /* glsl */ `
#define TB_DETAIL
varying vec3 vTbPos;
#ifdef TB_SURFACE_ATTRIBUTE
  attribute vec3 surface;
  varying vec3 vTbSurface;
#endif
`

const FRAGMENT_PARS = /* glsl */ `
#define TB_DETAIL
precision highp sampler2DArray;
uniform sampler2DArray tbDetail;
uniform float tbDetailAmount;
uniform vec3 tbSurfaceBase;
varying vec3 vTbPos;
#ifdef TB_SURFACE_ATTRIBUTE
  varying vec3 vTbSurface;
#endif
float tbLayer = 0.0;
vec4 tbTexel = vec4(0.5, 0.5, 0.5, 1.0);
vec2 tbUv = vec2(0.0);
uniform vec2 tbLayerSpec[${LAYERS}];
vec2 tbSpec = vec2(0.0);
void tbSampleDetail() {
  if (tbDetailAmount <= 0.0) return;
  tbSpec = tbLayerSpec[int(tbLayer + 0.5)];
  if (tbSpec.y <= 0.0) return;
  vec3 dx = dFdx(vTbPos);
  vec3 dy = dFdy(vTbPos);
  vec3 face = abs(cross(dx, dy));
  float k = tbSpec.x;
  vec2 gx;
  vec2 gy;
  // u segue a horizontal e v a vertical: o veio da madeira sobe a parede
  if (face.y > face.x && face.y > face.z) { tbUv = vTbPos.xz; gx = dx.xz; gy = dy.xz; }
  else if (face.x > face.z) { tbUv = vTbPos.zy; gx = dx.zy; gy = dy.zy; }
  else { tbUv = vTbPos.xy; gx = dx.xy; gy = dy.xy; }
  tbUv *= k;
  tbTexel = textureGrad(tbDetail, vec3(tbUv, tbLayer), gx * k, gy * k);
}
vec3 tbPerturb(vec3 n, vec3 viewPos) {
  float amount = tbSpec.y * tbDetailAmount;
  if (amount <= 0.0) return n;
  vec3 q0 = dFdx(viewPos);
  vec3 q1 = dFdy(viewPos);
  vec2 st0 = dFdx(tbUv);
  vec2 st1 = dFdy(tbUv);
  vec3 q1p = cross(q1, n);
  vec3 q0p = cross(n, q0);
  vec3 T = q1p * st0.x + q0p * st1.x;
  vec3 B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B));
  if (det <= 0.0) return n;
  vec2 d = (tbTexel.xy * 2.0 - 1.0) * amount;
  return normalize(n + (T * d.x + B * d.y) * inversesqrt(det));
}
`

/** Superfície declarada no material (`userData.surface`); sem ela, o metal se revela pelo `metalness`. */
export function surfaceOf(material: THREE.MeshStandardMaterial): Surface {
  const declared = material.userData.surface as Surface | undefined
  if (declared) return declared
  return material.metalness >= 0.4 ? 'metal' : 'plaster'
}

/** Liga o micro-relevo num shader em compilação. Materiais com `onBeforeCompile` próprio devem chamar isto. */
export function applySurfaceDetail(shader: THREE.WebGLProgramParametersWithUniforms, material: THREE.MeshStandardMaterial): void {
  Object.assign(shader.uniforms, uniforms, {
    tbSurfaceBase: { value: new THREE.Vector3(SURFACE[surfaceOf(material)], material.metalness, material.roughness) },
  })
  shader.vertexShader = VERTEX_PARS + shader.vertexShader
  shader.fragmentShader = FRAGMENT_PARS + shader.fragmentShader
}

let installed = false

/** Faz todo `MeshStandardMaterial` da cena usar o micro-relevo, sem tocar em cada um. */
export function installSurfaceDetail(): void {
  if (installed) return
  installed = true
  const chunk = THREE.ShaderChunk as Record<string, string>
  chunk.begin_vertex += /* glsl */ `
#ifdef TB_DETAIL
  {
    // Espaço do objeto na escala do mundo: o relevo acompanha a peça que anda. Instância soma a posição
    // dela, para hexágonos vizinhos não repetirem o mesmo desenho.
    vec3 tbScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
    vTbPos = position;
    #ifdef USE_INSTANCING
      vTbPos = vTbPos * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + instanceMatrix[3].xyz;
    #endif
    vTbPos *= tbScale;
    #ifdef TB_SURFACE_ATTRIBUTE
      vTbSurface = surface;
    #endif
  }
#endif`
  chunk.color_fragment += /* glsl */ `
#ifdef TB_DETAIL
  tbLayer = tbSurfaceBase.x;
  #ifdef TB_SURFACE_ATTRIBUTE
    if (vTbSurface.z > 0.0) tbLayer = vTbSurface.x;
  #endif
#endif`
  chunk.roughnessmap_fragment = /* glsl */ `
#ifdef TB_DETAIL
  tbSampleDetail();
  diffuseColor.rgb *= mix(1.0, tbTexel.a, tbDetailAmount);
#endif
` + chunk.roughnessmap_fragment + /* glsl */ `
#ifdef TB_DETAIL
  #ifdef TB_SURFACE_ATTRIBUTE
    if (vTbSurface.z > 0.0) roughnessFactor = vTbSurface.z;
  #endif
  roughnessFactor = clamp(roughnessFactor + (tbTexel.b - 0.5) * 0.45, 0.06, 1.0);
#endif`
  chunk.metalnessmap_fragment += /* glsl */ `
#if defined(TB_DETAIL) && defined(TB_SURFACE_ATTRIBUTE)
  if (vTbSurface.z > 0.0) metalnessFactor = vTbSurface.y;
#endif`
  chunk.normal_fragment_maps += /* glsl */ `
#ifdef TB_DETAIL
  normal = tbPerturb(normal, -vViewPosition);
#endif`
  THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (this: THREE.MeshStandardMaterial, shader) {
    applySurfaceDetail(shader, this)
  }
}

/** Cria a textura na primeira vez que for pedida e liga ou desliga o relevo em todos os materiais. */
export function setSurfaceDetail(enabled: boolean): void {
  if (enabled && !uniforms.tbDetail.value) {
    const tex = new THREE.DataArrayTexture(buildDetailData(), SIZE, SIZE, LAYERS)
    tex.format = THREE.RGBAFormat
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    uniforms.tbDetail.value = tex
  }
  uniforms.tbDetailAmount.value = enabled ? 1 : 0
}
