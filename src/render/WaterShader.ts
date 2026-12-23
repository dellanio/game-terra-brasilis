import * as THREE from 'three'
import { axialToWorld } from '../core/hex'
import type { HexTile } from '../core/types'
import { ATMOSPHERE_GLSL } from './pbr/atmosphere'
import { SKY_RADIANCE_GLSL } from './pbr/environment'

export interface WaterDistanceFieldResult {
  texture: THREE.DataTexture
  bounds: THREE.Vector4 // (minX, minZ, invSpanX, invSpanZ)
}

/**
 * Distância assinada (SDF) exata de um ponto (px, pz) a um hexágono pointy-top centrado na origem
 * com raio externo R (vértices em ângulos 0, 60°, 120°... => apótema = R * sqrt(3)/2 no eixo X).
 * Retorna <= 0 dentro do hexágono, > 0 fora (distância real à borda mais próxima).
 */
function pointyHexSdf(px: number, pz: number, radius: number): number {
  const ax = Math.abs(px)
  const az = Math.abs(pz)
  // Apótema de hex pointy-top: planos normais em (1, 0) e (0.5, sqrt(3)/2)
  const apothem = radius * 0.8660254
  const d1 = ax - apothem
  const d2 = 0.5 * ax + 0.8660254 * az - apothem
  const outside = Math.max(d1, d2)
  if (outside <= 0) return outside
  // Distância precisa nos cantos para evitar "bicos" na espuma costeira
  const kx = -0.8660254
  const kz = 0.5
  const px2 = ax
  const pz2 = az
  const dot = 2.0 * Math.min(kx * px2 + kz * pz2, 0.0)
  const rx = px2 - dot * kx
  const rz = pz2 - dot * kz
  const clampedZ = Math.max(-radius * 0.5, Math.min(radius * 0.5, rz))
  const dx = rx - apothem
  const dz = rz - clampedZ
  const cornerDist = Math.hypot(dx, dz)
  return rx >= apothem ? cornerDist : Math.max(outside, 0)
}

/**
 * Gera uma DataTexture RGBA contendo o campo de distância contínua até a costa:
 * - R: distância normalizada [0..1] (0 = borda de terra/pedra, 1 = >= maxDist unidades de distância)
 * - G: distância até tiles de terra explorados/visíveis (para espuma mais vibrante em ilhas exploradas)
 * - B: máscara de hexágonos de água explorados (1 = água explorada, 0 = fora/inexplorado)
 * - A: 255
 */
export function buildCoastDistanceTexture(
  tiles: HexTile[],
  viewerFog: Record<string, number> | undefined,
  hexRadius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  resolution = 160,
  extraSolidCenters?: ReadonlyArray<{ x: number; z: number }>,
): WaterDistanceFieldResult {
  const pad = 6.0
  const bMinX = minX - pad
  const bMaxX = maxX + pad
  const bMinZ = minZ - pad
  const bMaxZ = maxZ + pad
  const spanX = Math.max(1, bMaxX - bMinX)
  const spanZ = Math.max(1, bMaxZ - bMinZ)
  const maxDist = 4.8

  // Coletar centros de tiles sólidos (terra visível ou borda de pedra) e água explorada
  const solidCenters: Array<{ x: number; z: number; isLand: boolean }> = []
  const exploredWaterCenters: Array<{ x: number; z: number }> = []

  for (const t of tiles) {
    const { x, z } = axialToWorld(t, hexRadius)
    const fog = viewerFog ? (viewerFog[`${t.q},${t.r}`] ?? 0) : 2
    if (t.biome !== 'agua') {
      // Terra explorada/visível ou borda elevada inexplorada também cria espuma na linha d'água
      solidCenters.push({ x, z, isLand: fog > 0 })
    } else if (fog === 0) {
      // Tiles inexplorados sobre o mar também têm relevo de névoa/pedra; mantém água limpa fora deles
      solidCenters.push({ x, z, isLand: false })
    } else {
      exploredWaterCenters.push({ x, z })
    }
  }
  if (extraSolidCenters) {
    for (const ec of extraSolidCenters) {
      solidCenters.push({ x: ec.x, z: ec.z, isLand: false })
    }
  }

  // Grade espacial simples para lookup O(1) de tiles próximos durante geração (leva ~2ms!)
  const cellSize = 3.0
  const gridCols = Math.max(1, Math.ceil(spanX / cellSize))
  const gridRows = Math.max(1, Math.ceil(spanZ / cellSize))
  const solidGrid: Array<Array<{ x: number; z: number; isLand: boolean }>> = Array.from(
    { length: gridCols * gridRows },
    () => [],
  )
  for (const c of solidCenters) {
    const gx = Math.max(0, Math.min(gridCols - 1, Math.floor((c.x - bMinX) / cellSize)))
    const gz = Math.max(0, Math.min(gridRows - 1, Math.floor((c.z - bMinZ) / cellSize)))
    solidGrid[gz * gridCols + gx]!.push(c)
  }

  const waterGrid: Array<Array<{ x: number; z: number }>> = Array.from(
    { length: gridCols * gridRows },
    () => [],
  )
  for (const w of exploredWaterCenters) {
    const gx = Math.max(0, Math.min(gridCols - 1, Math.floor((w.x - bMinX) / cellSize)))
    const gz = Math.max(0, Math.min(gridRows - 1, Math.floor((w.z - bMinZ) / cellSize)))
    waterGrid[gz * gridCols + gx]!.push(w)
  }

  const data = new Uint8Array(resolution * resolution * 4)
  const searchRadiusCells = Math.ceil((maxDist + hexRadius) / cellSize)

  for (let iy = 0; iy < resolution; iy += 1) {
    const wz = bMinZ + ((iy + 0.5) / resolution) * spanZ
    const gz0 = Math.max(0, Math.min(gridRows - 1, Math.floor((wz - bMinZ) / cellSize)))
    const zStart = Math.max(0, gz0 - searchRadiusCells)
    const zEnd = Math.min(gridRows - 1, gz0 + searchRadiusCells)

    for (let ix = 0; ix < resolution; ix += 1) {
      const wx = bMinX + ((ix + 0.5) / resolution) * spanX
      const gx0 = Math.max(0, Math.min(gridCols - 1, Math.floor((wx - bMinX) / cellSize)))
      const xStart = Math.max(0, gx0 - searchRadiusCells)
      const xEnd = Math.min(gridCols - 1, gx0 + searchRadiusCells)

      let minDistAny = maxDist
      let minDistLand = maxDist

      for (let gz = zStart; gz <= zEnd; gz += 1) {
        const rowOff = gz * gridCols
        for (let gx = xStart; gx <= xEnd; gx += 1) {
          const bucket = solidGrid[rowOff + gx]!
          for (let k = 0; k < bucket.length; k += 1) {
            const c = bucket[k]!
            const dx = wx - c.x
            const dz = wz - c.z
            // Rejeição rápida por caixa
            if (Math.abs(dx) > maxDist + hexRadius || Math.abs(dz) > maxDist + hexRadius) continue
            const d = Math.max(0, pointyHexSdf(dx, dz, hexRadius * 0.995))
            if (d < minDistAny) minDistAny = d
            if (c.isLand && d < minDistLand) minDistLand = d
          }
        }
      }

      // Verificar se o texel está sobre água explorada (para destaque sutil da grade tática)
      let inExploredWater = 0
      const wZStart = Math.max(0, gz0 - 1)
      const wZEnd = Math.min(gridRows - 1, gz0 + 1)
      const wXStart = Math.max(0, gx0 - 1)
      const wXEnd = Math.min(gridCols - 1, gx0 + 1)
      outer: for (let gz = wZStart; gz <= wZEnd; gz += 1) {
        const rowOff = gz * gridCols
        for (let gx = wXStart; gx <= wXEnd; gx += 1) {
          const wb = waterGrid[rowOff + gx]!
          for (let k = 0; k < wb.length; k += 1) {
            const w = wb[k]!
            if (pointyHexSdf(wx - w.x, wz - w.z, hexRadius * 1.04) <= 0) {
              inExploredWater = 255
              break outer
            }
          }
        }
      }

      const idx = (iy * resolution + ix) * 4
      data[idx] = Math.round(Math.max(0, Math.min(1, minDistAny / maxDist)) * 255)
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, minDistLand / maxDist)) * 255)
      data[idx + 2] = inExploredWater
      data[idx + 3] = 255
    }
  }

  const texture = new THREE.DataTexture(data, resolution, resolution, THREE.RGBAFormat)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.needsUpdate = true

  return {
    texture,
    bounds: new THREE.Vector4(bMinX, bMinZ, 1 / spanX, 1 / spanZ),
  }
}

export const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vWaveH;
  uniform float uTime;
  uniform sampler2D uCoastMap;
  uniform vec4 uWaterBounds;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 coastUv = clamp((wp.xz - uWaterBounds.xy) * uWaterBounds.zw, vec2(0.002), vec2(0.998));
    float coastDist = texture2D(uCoastMap, coastUv).r;
    float calmNearShore = mix(0.28, 1.0, smoothstep(0.0, 0.35, coastDist));

    float w1 = sin(wp.x * 0.72 + uTime * 1.15 + wp.z * 0.25) * 0.020;
    float w2 = cos(wp.z * 0.66 - uTime * 0.92 + wp.x * 0.31) * 0.017;
    float w3 = sin((wp.x - wp.z) * 1.35 + uTime * 1.55) * 0.008;
    vWaveH = (w1 + w2 + w3) * calmNearShore;
    wp.y += vWaveH;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

export const WATER_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vWaveH;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform sampler2D uCoastMap;
  uniform vec4 uWaterBounds;
  uniform float uHexRadius;
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  uniform sampler2D uPrevColor;
  uniform sampler2D uPrevDepth;
  uniform mat4 uPrevViewProjection;
  uniform float uReflections;
  uniform float tbDetailAmount;
  ${SKY_RADIANCE_GLSL}
  ${ATMOSPHERE_GLSL}

  float wHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x),
      mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  // Distância à borda da grade hexagonal pointy-top em world-space (para linhas sutis sobre a água como na referência)
  float hexGridEdgeDist(vec2 wp, float R) {
    float s3 = 1.7320508;
    // Converte world (x, z) -> axial fracionário pointy-top
    float q = (s3 / 3.0 * wp.x - (1.0 / 3.0) * wp.y) / R;
    float r = ((2.0 / 3.0) * wp.y) / R;
    float s = -q - r;
    float rq = floor(q + 0.5);
    float rr = floor(r + 0.5);
    float rs = floor(s + 0.5);
    float dq = abs(rq - q);
    float dr = abs(rr - r);
    float ds = abs(rs - s);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;

    // Centro do hexágono mais próximo em world-space
    vec2 center = vec2(R * s3 * (rq + rr * 0.5), R * 1.5 * rr);
    vec2 d = abs(wp - center);
    float hexMetric = max(d.x, 0.5 * d.x + 0.8660254 * d.y);
    float apothem = R * 0.8660254;
    return max(0.0, apothem - hexMetric);
  }

  /**
   * Reflexo do que está na tela: marcha o raio refletido contra a profundidade do quadro anterior.
   * RGB = cor atingida, A = confiança (cai na borda da tela e no fim do raio).
   */
  vec4 traceReflection(vec3 origin, vec3 dir, float jitter) {
    float t = 0.0;
    float stepLen = 0.11;
    float before = 0.0;
    for (int i = 0; i < 14; i++) {
      before = t;
      t += stepLen * (i == 0 ? 0.4 + jitter : 1.0);
      stepLen *= 1.22;
      vec4 clip = uPrevViewProjection * vec4(origin + dir * t, 1.0);
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (clip.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
      float scene = textureLod(uPrevDepth, uv, 0.0).r;
      float gap = clip.w - scene;
      if (scene > 0.0 && gap > 0.0 && gap < 0.35 + stepLen) {
        float a = before;
        float b = t;
        for (int k = 0; k < 4; k++) {
          float m = (a + b) * 0.5;
          clip = uPrevViewProjection * vec4(origin + dir * m, 1.0);
          uv = clip.xy / clip.w * 0.5 + 0.5;
          if (clip.w > textureLod(uPrevDepth, uv, 0.0).r) b = m; else a = m;
        }
        vec2 edge = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv);
        return vec4(min(textureLod(uPrevColor, uv, 0.0).rgb, vec3(4.0)), edge.x * edge.y * (1.0 - float(i) / 14.0 * 0.5));
      }
    }
    return vec4(0.0);
  }

  void main() {
    vec2 coastUv = clamp((vWorldPos.xz - uWaterBounds.xy) * uWaterBounds.zw, vec2(0.002), vec2(0.998));
    vec4 coastSample = texture2D(uCoastMap, coastUv);
    // Distância em unidades do mundo (maxDist = 4.8)
    float distAny = coastSample.r * 4.8;
    float distLand = coastSample.g * 4.8;
    float exploredWater = coastSample.b;

    // Profundidade combinando proximidade da terra (peso forte) e bordas gerais
    float effDist = min(distLand, distAny * 1.25 + 0.18);
    float macroWave = sin(vWorldPos.x * 0.42 + vWorldPos.z * 0.31 + uTime * 0.25) * 0.5
                    + cos(vWorldPos.z * 0.53 - vWorldPos.x * 0.27 - uTime * 0.18) * 0.5;
    float depthT = clamp((effDist + macroWave * 0.18) / 3.6, 0.0, 1.0);

    // 1. Gradiente realista de profundidade em espaço linear (turquesa raso -> ciano médio -> azul oceânico fundo)
    vec3 shallowTurq = vec3(0.068, 0.445, 0.460);   // Raso turquesa luminoso junto à costa
    vec3 midTeal     = vec3(0.022, 0.205, 0.275);   // Água costeira média
    vec3 deepBlue    = vec3(0.009, 0.072, 0.138);   // Azul profundo de mar aberto

    vec3 col = mix(shallowTurq, midTeal, smoothstep(0.04, 0.46, depthT));
    col = mix(col, deepBlue, smoothstep(0.38, 0.96, depthT));

    // Cáusticas leves no fundo raso (calculadas apenas onde água é rasa)
    if (effDist < 1.85) {
      float cA = sin(vWorldPos.x * 3.1 + vWorldPos.z * 2.4 + uTime * 1.1) * cos(vWorldPos.z * 3.7 - vWorldPos.x * 1.9 - uTime * 0.9);
      float caustics = smoothstep(0.28, 0.88, cA * 0.5 + 0.5);
      float shallowMask = 1.0 - smoothstep(0.15, 1.75, effDist);
      col += vec3(0.07, 0.22, 0.20) * caustics * shallowMask * 0.52;
    }

    // Leve oclusão de sombra logo colada à parede de terra (profundidade visual do bloco no mar)
    float wallShadow = 1.0 - smoothstep(0.0, 0.16, distAny);
    col *= 1.0 - wallShadow * 0.24;

    // 2. Superfície: ondas largas analíticas + encrespado fino, que some com a distância
    float p1 = vWorldPos.x * 1.65 + vWorldPos.z * 0.82 + uTime * 1.15;
    float p2 = vWorldPos.z * 2.10 - vWorldPos.x * 1.25 - uTime * 0.92;
    float p3 = (vWorldPos.x + vWorldPos.z) * 3.45 + uTime * 1.55;
    float p4 = (vWorldPos.x * 2.7 - vWorldPos.z * 3.1) - uTime * 1.35;
    vec3 ray = vWorldPos - cameraPosition;
    float camDist = length(ray);
    float calm = mix(0.45, 1.0, smoothstep(0.0, 1.6, distAny));
    vec2 slope = vec2(
      cos(p1) * 0.060 - cos(p2) * 0.046 + cos(p3) * 0.030 + cos(p4) * 0.024,
      cos(p1) * 0.030 + cos(p2) * 0.067 + cos(p3) * 0.030 - cos(p4) * 0.027
    ) * calm;
    float near = 1.0 - smoothstep(9.0, 26.0, camDist);
    if (near > 0.0 && tbDetailAmount > 0.0) {
      vec2 q = vWorldPos.xz * 6.5;
      float r0 = wNoise(q + vec2(uTime * 0.7, uTime * 0.45));
      slope += (vec2(wNoise(q + vec2(0.35 + uTime * 0.7, uTime * 0.45)), wNoise(q + vec2(uTime * 0.7, 0.35 + uTime * 0.45))) - r0) * 0.20 * near * calm;
    }
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 V = -ray / camDist;
    vec3 L = uSunDir;
    vec3 H = normalize(L + V);
    float NoV = max(dot(N, V), 0.001);
    float NoL = max(dot(N, L), 0.0);

    // Água: F0 = 0,02 (índice de refração 1,33). O que não reflete entra e volta como cor do fundo
    float fresnel = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y);
    vec3 mirrored = tbSky(R, 2.5);
    if (uReflections > 0.5) {
      vec4 hit = traceReflection(vWorldPos + vec3(0.0, 0.01, 0.0), R, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))));
      mirrored = mix(mirrored, hit.rgb, hit.a);
    }
    // A câmera alta de tabuleiro quase não pega ângulo rasante; o piso mantém o espelho legível
    float mirror = max(fresnel, 0.09);
    col = mix(col, mirrored, mirror);

    // 3. Espuma orgânica na linha de costa (calculada apenas na faixa costeira distAny < 0.72)
    float totalFoam = 0.0;
    if (distAny < 0.72) {
      float foamNoise = wNoise(vWorldPos.xz * 3.9 + vec2(uTime * 0.22, -uTime * 0.16));
      float foamDetail = wNoise(vWorldPos.xz * 9.2 - vec2(uTime * 0.30, uTime * 0.20));
      float shoreDistWarped = distAny + (foamNoise - 0.5) * 0.22 + (foamDetail - 0.5) * 0.06;
      float shoreFoam = 1.0 - smoothstep(0.04, 0.25, shoreDistWarped);
      shoreFoam *= smoothstep(0.22, 0.66, foamNoise * 0.62 + foamDetail * 0.48);
      float wavePhase = sin(distAny * 14.5 - uTime * 2.1 + foamNoise * 4.2) * 0.5 + 0.5;
      float surfBand = smoothstep(0.56, 0.92, wavePhase) * (1.0 - smoothstep(0.10, 0.58, distAny)) * smoothstep(0.02, 0.14, distAny);
      float landBoost = mix(0.70, 1.10, 1.0 - smoothstep(0.0, 0.68, distLand));
      totalFoam = clamp((shoreFoam * 0.90 + surfBand * 0.48) * landBoost, 0.0, 1.0);
      vec3 foamColor = vec3(0.94, 0.91, 0.84);
      col = mix(col, foamColor, totalFoam * 0.84);
    }

    // 4. Grade hexagonal tática sutil sobre a água (como na referência)
    float edgeDist = hexGridEdgeDist(vWorldPos.xz, uHexRadius);
    float hexLine = 1.0 - smoothstep(0.008, 0.036, edgeDist);
    float gridVis = mix(0.07, 0.20, exploredWater) * (1.0 - totalFoam * 0.7);
    col = mix(col, vec3(0.42, 0.74, 0.78), hexLine * gridVis);

    // 5. Sol na água: lobo GGX; o encrespado que a distância apaga volta como rugosidade
    float rough = mix(0.30, 0.17, near);
    float a2 = rough * rough * rough * rough;
    float NoH = max(dot(N, H), 0.0);
    float dGgx = NoH * NoH * (a2 - 1.0) + 1.0;
    float visG = 0.25 / mix(NoL * NoV, 1.0, rough * rough * 0.5 + 0.05);
    float spec = a2 / (3.14159265 * dGgx * dGgx) * visG * (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0));
    col += vec3(1.0, 0.84, 0.60) * min(spec * NoL * 3.65 * 3.14159265, 6.0) * (1.0 - totalFoam * 0.7);

    // Alpha suave: levemente translúcida bem no raso, densa no azul profundo
    float alpha = mix(0.86, 0.97, smoothstep(0.02, 0.55, depthT));
    alpha = max(alpha, totalFoam * 0.95);

    gl_FragColor = vec4(tbAtmosphere(col, ray, vWorldPos.y, fogColor, fogNear, fogFar), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
