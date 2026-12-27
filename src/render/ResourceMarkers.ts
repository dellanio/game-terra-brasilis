import * as THREE from 'three'
import { markAsOverlay } from './PostProcessingPipeline'
import { RESOURCE_ICONS } from './resourceIcons'

/**
 * Marcadores de recurso: um selo redondo por hexágono, virado para a câmera, com o ícone do próprio recurso.
 * O aro diz a categoria (básico, luxo ou estratégico); presente é selo dourado cheio. Todos saem num desenho só, de um atlas feito em código.
 */
export interface ResourceSpot {
  readonly resource: string
  readonly category: string | undefined
  readonly x: number
  readonly y: number
  readonly z: number
  readonly explored: boolean
}

const RING_COLOR: Readonly<Record<string, string>> = { luxo: '#ecc468', estrategico: '#e07a5f', presente: '#ecc468' }
const RING_BASIC = '#5bc486'
/** Id de ícone e de categoria dos presentes de exploração */
export const GIFT_MARK = 'presente'
const RADIUS = 0.21
const CELL = 128
const COLS = 5

const IDS = Object.keys(RESOURCE_ICONS)
const ROWS = Math.ceil(IDS.length / COLS)

let atlas: THREE.CanvasTexture | null = null

function getAtlas(): THREE.CanvasTexture | null {
  if (atlas) return atlas
  if (typeof document === 'undefined' || typeof Path2D === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = COLS * CELL
  canvas.height = ROWS * CELL
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#fff'
  const pad = 10
  const k = (CELL - pad * 2) / 512
  IDS.forEach((id, i) => {
    ctx.setTransform(k, 0, 0, k, (i % COLS) * CELL + pad, Math.floor(i / COLS) * CELL + pad)
    ctx.fill(new Path2D(RESOURCE_ICONS[id]))
  })
  atlas = new THREE.CanvasTexture(canvas)
  atlas.anisotropy = 4
  return atlas
}

export interface ResourceMarkers {
  readonly mesh: THREE.InstancedMesh
  /** Lente de recursos: selos maiores */
  setFocus(on: boolean): void
}

export function createResourceMarkers(spots: readonly ResourceSpot[]): ResourceMarkers | null {
  if (spots.length === 0) return null
  const geo = new THREE.PlaneGeometry(2, 2)
  const cells = new Float32Array(spots.length * 3)
  const rings = new Float32Array(spots.length * 3)
  const color = new THREE.Color()
  const uniforms = {
    uAtlas: { value: getAtlas() },
    uRadius: { value: RADIUS },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    // A camada de interface é desenhada direto na tela, sem a profundidade da cena
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec3 aCell;
      attribute vec3 aRing;
      uniform float uRadius;
      varying vec2 vP;
      varying vec3 vCell;
      varying vec3 vRing;
      void main() {
        vP = position.xy;
        vCell = aCell;
        vRing = aRing;
        vec4 center = viewMatrix * modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        center.xy += position.xy * uRadius;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      varying vec2 vP;
      varying vec3 vCell;
      varying vec3 vRing;
      void main() {
        float d = length(vP);
        float aa = fwidth(d);
        float disc = 1.0 - smoothstep(0.98 - aa, 0.98, d);
        if (disc < 0.01) discard;
        // vCell.z = brilho (até 1) + 1 quando o selo é cheio
        float solid = step(1.01, vCell.z);
        vec3 ink = vec3(0.0085, 0.0056, 0.0037);
        vec3 col = mix(ink, vRing, solid * (1.0 - smoothstep(0.9 - aa, 0.9, d)));
        float ring = smoothstep(0.80 - aa, 0.80, d) * (1.0 - smoothstep(0.93 - aa, 0.93, d));
        col = mix(col, vRing, ring * (1.0 - solid));
        vec2 uv = vP * 1.45;
        vec2 cellUv = clamp(uv * 0.5 + 0.5, 0.0, 1.0);
        vec2 grid = vec2(${COLS}.0, ${ROWS}.0);
        float icon = texture2D(uAtlas, (vec2(vCell.x, grid.y - 1.0 - vCell.y) + cellUv) / grid).r;
        col = mix(col, mix(vec3(0.905, 0.815, 0.645), ink, solid), icon * (1.0 - step(0.78, d)));
        gl_FragColor = vec4(col * (vCell.z - solid), disc * 0.96);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length)
  const m = new THREE.Matrix4()
  spots.forEach((s, i) => {
    const id = Math.max(0, IDS.indexOf(s.resource))
    cells.set([id % COLS, Math.floor(id / COLS), (s.explored ? 0.55 : 1) + (s.resource === GIFT_MARK ? 1 : 0)], i * 3)
    color.set(RING_COLOR[s.category ?? ''] ?? RING_BASIC)
    rings.set([color.r, color.g, color.b], i * 3)
    mesh.setMatrixAt(i, m.makeTranslation(s.x, s.y, s.z))
  })
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 3))
  geo.setAttribute('aRing', new THREE.InstancedBufferAttribute(rings, 3))
  mesh.instanceMatrix.needsUpdate = true
  mesh.frustumCulled = false
  mesh.renderOrder = 8
  mesh.raycast = () => {}
  markAsOverlay(mesh)
  return {
    mesh,
    setFocus(on) {
      uniforms.uRadius.value = on ? RADIUS * 1.6 : RADIUS
    },
  }
}
