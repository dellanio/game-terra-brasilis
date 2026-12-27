import * as THREE from 'three'
import type { HexTile } from '../core/types'
import { applySurfaceDetail } from './pbr/surfaceDetail'

/**
 * Terreno nunca visto: uma folha única de mapa antigo, rasgada em volta do que já foi explorado.
 *
 * A folha é um plano só. O shader descobre em que hexágono cada pixel está, lê a máscara de explorados e
 * mede a distância até a fronteira; a borda rasgada avança um pouco sobre a água conhecida e se esconde
 * sob a terra, que é mais alta. O desenho da folha é o mesmo em qualquer mapa: não revela nada do que há embaixo.
 */

/** Altura da folha: acima da crista das ondas e abaixo do topo dos hexágonos de terra (alagado: 0,29) */
export const UNKNOWN_MAP_Y = 0.27

/** Lado, em raios de hexágono, de uma repetição do desenho */
const CHART_SPAN = 34
/** Quanto a folha passa do limite do mapa */
const MARGIN = 60

let chartTexture: THREE.CanvasTexture | null = null

/** Desenho a bico de pena: linhas de rumo que emendam entre repetições, rosas dos ventos e legendas */
function getChartTexture(): THREE.CanvasTexture | null {
  if (chartTexture) return chartTexture
  if (typeof document === 'undefined') return null
  const S = 2048
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = '#fff'
  ctx.fillStyle = '#fff'
  const wrap = (x: number, y: number, r: number, draw: () => void): void => {
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue
        ctx.save()
        ctx.translate(x + ox, y + oy)
        draw()
        ctx.restore()
      }
    }
  }
  // Rumos com inclinação racional fecham sobre si mesmos: a linha que sai de um lado entra no outro
  const slopes: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]]
  const roses: ReadonlyArray<{ x: number; y: number; r: number }> = [
    { x: S * 0.25, y: S * 0.25, r: 150 },
    { x: S * 0.75, y: S * 0.75, r: 88 },
  ]
  for (const [dx, dy] of slopes) {
    const main = Math.abs(dx) + Math.abs(dy) < 3
    ctx.globalAlpha = main ? 0.42 : 0.26
    ctx.lineWidth = main ? 2.4 : 1.8
    for (const rose of roses) {
      // Cópias deslocadas cobrem as voltas que a reta dá na folha
      for (let k = -3; k <= 3; k += 1) {
        const ox = dy === 0 ? 0 : k * S
        const oy = dy === 0 ? k * S : 0
        ctx.beginPath()
        ctx.moveTo(rose.x + ox - dx * S * 4, rose.y + oy - dy * S * 4)
        ctx.lineTo(rose.x + ox + dx * S * 4, rose.y + oy + dy * S * 4)
        ctx.stroke()
      }
    }
  }
  for (const rose of roses) {
    wrap(rose.x, rose.y, rose.r * 1.4, () => {
      const R = rose.r
      ctx.globalAlpha = 1
      ctx.fillStyle = '#000'
      ctx.beginPath()
      ctx.arc(0, 0, R * 0.78, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.globalAlpha = 0.8
      for (const [r, w] of [[0.78, 4], [0.7, 2], [0.3, 2]] as const) {
        ctx.lineWidth = w
        ctx.beginPath()
        ctx.arc(0, 0, R * r, 0, Math.PI * 2)
        ctx.stroke()
      }
      for (let i = 0; i < 32; i += 1) {
        const a = (i / 32) * Math.PI * 2
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(Math.sin(a) * R * 0.7, Math.cos(a) * R * 0.7)
        ctx.lineTo(Math.sin(a) * R * 0.78, Math.cos(a) * R * 0.78)
        ctx.stroke()
      }
      for (const [n, off, len, wid] of [[8, 0.5, 0.62, 0.09], [4, 0.5, 0.74, 0.13], [4, 0, 1.0, 0.17]] as const) {
        for (let i = 0; i < n; i += 1) {
          ctx.save()
          ctx.rotate(((i + off) / n) * Math.PI * 2)
          const L = R * len
          const W = R * wid
          ctx.globalAlpha = 1
          ctx.beginPath()
          ctx.moveTo(0, -L)
          ctx.lineTo(W, -W)
          ctx.lineTo(0, 0)
          ctx.lineTo(-W, -W)
          ctx.closePath()
          ctx.fillStyle = '#000'
          ctx.fill()
          ctx.globalAlpha = 0.9
          ctx.lineWidth = 2.5
          ctx.stroke()
          ctx.fillStyle = '#fff'
          ctx.beginPath()
          ctx.moveTo(0, -L)
          ctx.lineTo(W, -W)
          ctx.lineTo(0, 0)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }
      }
      ctx.globalAlpha = 0.9
      ctx.font = `700 ${Math.round(R * 0.26)}px Fraunces, Georgia, serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('N', 0, -R * 1.18)
    })
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const legends: ReadonlyArray<readonly [string, number, number, number, number]> = [
    ['Terra Incógnita', 0.74, 0.3, 92, -0.05],
    ['Sertões por descobrir', 0.27, 0.74, 62, 0.04],
  ]
  for (const [text, x, y, size, rot] of legends) {
    wrap(x * S, y * S, 520, () => {
      ctx.rotate(rot)
      ctx.font = `italic 600 ${size}px Fraunces, Georgia, serif`
      ctx.globalAlpha = 1
      ctx.strokeStyle = '#000'
      ctx.lineWidth = 22
      ctx.strokeText(text, 0, 0)
      ctx.strokeStyle = '#fff'
      ctx.globalAlpha = 0.72
      ctx.fillText(text, 0, 0)
    })
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  chartTexture = tex
  return tex
}

export interface UnknownMapOptions {
  readonly tiles: readonly HexTile[]
  readonly fog: Readonly<Record<string, number>>
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  readonly quality: 'baixa' | 'media' | 'alta'
}

/** Folha do terreno nunca visto, ou `null` quando tudo já foi explorado */
export function createUnknownMap({ tiles, fog, bounds, quality }: UnknownMapOptions): THREE.Mesh | null {
  let minQ = Infinity
  let maxQ = -Infinity
  let minR = Infinity
  let maxR = -Infinity
  let unknown = 0
  for (const t of tiles) {
    minQ = Math.min(minQ, t.q)
    maxQ = Math.max(maxQ, t.q)
    minR = Math.min(minR, t.r)
    maxR = Math.max(maxR, t.r)
    if (!((fog[`${t.q},${t.r}`] ?? 0) > 0)) unknown += 1
  }
  if (unknown === 0) return null

  const w = maxQ - minQ + 1
  const h = maxR - minR + 1
  const data = new Uint8Array(w * h)
  for (const t of tiles) {
    if ((fog[`${t.q},${t.r}`] ?? 0) > 0) data[(t.r - minR) * w + (t.q - minQ)] = 255
  }
  const mask = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType)
  mask.unpackAlignment = 1
  mask.needsUpdate = true

  const width = bounds.maxX - bounds.minX + MARGIN * 2
  const depth = bounds.maxZ - bounds.minZ + MARGIN * 2
  const geo = new THREE.PlaneGeometry(width, depth)
  geo.rotateX(-Math.PI / 2)

  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0 })
  mat.userData.surface = 'smooth'
  const uniforms = {
    umMask: { value: mask },
    umOrigin: { value: new THREE.Vector4(minQ, minR, w, h) },
    umChart: { value: getChartTexture() },
  }
  mat.onBeforeCompile = shader => {
    if (quality !== 'baixa') applySurfaceDetail(shader, mat)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vUmPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUmPos = (modelMatrix * vec4(transformed, 1.0)).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vUmPos;
        uniform sampler2D umMask;
        uniform sampler2D umChart;
        uniform vec4 umOrigin;
        const float UM_APOTHEM = 0.8660254;
        float umHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 41.2);
          return fract(p.x * p.y);
        }
        float umNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(umHash(i), umHash(i + vec2(1.0, 0.0)), f.x), mix(umHash(i + vec2(0.0, 1.0)), umHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float umKnown(vec2 qr) {
          vec2 t = qr - umOrigin.xy;
          if (t.x < -0.5 || t.y < -0.5 || t.x > umOrigin.z - 0.5 || t.y > umOrigin.w - 0.5) return 0.0;
          return step(0.5, texelFetch(umMask, ivec2(t + 0.5), 0).r);
        }
        vec2 umHexAt(vec2 p) {
          vec2 f = vec2(0.5773503 * p.x - p.y / 3.0, p.y * 2.0 / 3.0);
          vec3 c = vec3(f, -f.x - f.y);
          vec3 r = floor(c + 0.5);
          vec3 d = abs(r - c);
          if (d.x > d.y && d.x > d.z) r.x = -r.y - r.z;
          else if (d.y > d.z) r.y = -r.x - r.z;
          return r.xy;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 umQr = umHexAt(vUmPos);
        vec2 umLocal = vUmPos - vec2(1.7320508 * (umQr.x + umQr.y * 0.5), 1.5 * umQr.y);
        float umSelf = umKnown(umQr);
        float umEdge = 2.0;
        float umGrid = 2.0;
        for (int i = 0; i < 6; i++) {
          vec2 o = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(0.0, 1.0) : i == 2 ? vec2(-1.0, 1.0) : i == 3 ? vec2(-1.0, 0.0) : i == 4 ? vec2(0.0, -1.0) : vec2(1.0, -1.0);
          vec2 dir = normalize(vec2(1.7320508 * (o.x + o.y * 0.5), 1.5 * o.y));
          float e = UM_APOTHEM - dot(umLocal, dir);
          umGrid = min(umGrid, e);
          if (abs(umKnown(umQr + o) - umSelf) > 0.5) {
            float side = max(abs(dot(umLocal, vec2(-dir.y, dir.x))) - 0.5, 0.0);
            umEdge = min(umEdge, length(vec2(max(e, 0.0), side)));
          }
        }
        // Rasgo: ondas largas mais fibra fina, sempre para fora do que é desconhecido
        float umTear = 0.03 + 0.3 * smoothstep(0.25, 0.9, umNoise(vUmPos * 1.3 + 5.3)) + 0.1 * umNoise(vUmPos * 3.7) + 0.04 * umNoise(vUmPos * 9.0) + 0.02 * umNoise(vUmPos * 27.0);
        float umIn = (umSelf > 0.5 ? -umEdge : umEdge) + umTear;
        if (umIn < 0.0) discard;

        float umBlot = umNoise(vUmPos * 0.16 + 3.1) * 0.6 + umNoise(vUmPos * 0.53 + 7.7) * 0.4;
        float umFibre = mix(umNoise(vUmPos * vec2(13.0, 5.0)), 0.5, smoothstep(0.015, 0.05, fwidth(vUmPos.y)));
        vec3 umPaper = mix(vec3(0.25, 0.165, 0.075), vec3(0.4, 0.285, 0.14), smoothstep(0.2, 0.8, umBlot));
        umPaper *= 0.955 + 0.09 * umFibre;
        // Tinta sépia: carta de rumos e a grade de hexágonos, bem de leve
        float umInk = texture2D(umChart, vec2(vUmPos.x, -vUmPos.y) / ${CHART_SPAN.toFixed(1)}).r * 0.62;
        float umPx = max(fwidth(vUmPos.x), fwidth(vUmPos.y));
        umInk = max(umInk, (1.0 - smoothstep(0.008, 0.016 + umPx, umGrid)) * 0.13);
        umPaper = mix(umPaper, vec3(0.075, 0.036, 0.016), umInk * smoothstep(0.08, 0.3, umIn));
        // Borda: miolo claro do papel rasgado e, logo depois, a mancha escura de manuseio
        float umStain = exp(-umIn * 3.2);
        umPaper *= 1.0 - 0.42 * umStain;
        umPaper = mix(vec3(0.66, 0.55, 0.38), umPaper, smoothstep(0.012, 0.045 + 0.03 * umFibre, umIn));
        diffuseColor.rgb = umPaper;`)
  }
  mat.customProgramCacheKey = () => `tb-unknown-map-${quality}-v1`

  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set((bounds.minX + bounds.maxX) / 2, UNKNOWN_MAP_Y, (bounds.minZ + bounds.maxZ) / 2)
  mesh.receiveShadow = quality !== 'baixa'
  mesh.raycast = () => {}
  mesh.addEventListener('removed', () => mask.dispose())
  return mesh
}
