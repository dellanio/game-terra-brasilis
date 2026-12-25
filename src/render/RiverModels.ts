import * as THREE from 'three'
import { axialToWorld, hexKey, hexNeighbors } from '../core/hex'
import type { GameState, HexTile } from '../core/types'
import { applySurfaceDetail } from './pbr/surfaceDetail'

/**
 * Rios navegáveis: um leito contínuo de hexágono em hexágono, com margem de areia, desaguando no mar.
 * Cada hexágono desenha o próprio trecho, do meio até o ponto médio das arestas por onde o rio passa;
 * os dois lados da aresta usam a mesma altura e a mesma largura, então os trechos se encontram.
 */
const APOTHEM = 0.8660254
const HALF_WATER = 0.17
const HALF_BANK = 0.25
const STEPS = 7
const LIFT = 0.024
const SEA_Y = 0.15

const BASIN_COLOR: Readonly<Record<string, string>> = { negro: '#1d5566', solimoes: '#3c9384' }
const DEFAULT_COLOR = '#2a8f9c'
const BANK_COLOR = '#b39a66'

export interface RiverOptions {
  readonly state: GameState
  readonly fogOf: (key: string) => number
  readonly heightOf: (tile: HexTile) => number
  readonly explore: (color: THREE.Color) => void
}

interface Arm {
  readonly dx: number
  readonly dz: number
  readonly edgeY: number
  /** Nível em que a água cai logo depois da aresta (foz ou degrau); `null` = segue no mesmo nível */
  readonly fallTo: number | null
}

const hash = (q: number, r: number, salt: number): number => {
  const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

/**
 * Por quais arestas o rio passa em cada hexágono. Parte do que o mapa registrou (`riverEdges`), liga trechos
 * vizinhos que ficaram soltos e leva as pontas ao mar. Só usa hexágonos já vistos para inventar ligação.
 */
function linkRivers({ state, fogOf }: RiverOptions): Map<string, Set<number>> {
  const rivers = Object.values(state.tiles).filter(t => t.navigableRiver && t.biome !== 'agua' && fogOf(hexKey(t.q, t.r)) > 0)
  const links = new Map<string, Set<number>>()
  const parent = new Map<string, string>()
  const root = (k: string): string => {
    const p = parent.get(k) ?? k
    return p === k ? k : root(p)
  }
  for (const t of rivers) links.set(hexKey(t.q, t.r), new Set(t.riverEdges))
  const join = (t: HexTile, i: number): void => {
    const nb = hexNeighbors(t)[i]!
    parent.set(root(hexKey(t.q, t.r)), root(hexKey(nb.q, nb.r)))
  }
  for (const t of rivers) for (const i of t.riverEdges) join(t, i)
  for (const t of rivers) {
    const key = hexKey(t.q, t.r)
    const own = links.get(key)!
    hexNeighbors(t).forEach((nb, i) => {
      const nk = hexKey(nb.q, nb.r)
      const other = links.get(nk)
      if (own.size >= 2 || !other || root(key) === root(nk)) return
      own.add(i)
      other.add((i + 3) % 6)
      join(t, i)
    })
  }
  for (const t of rivers) {
    const own = links.get(hexKey(t.q, t.r))!
    if (own.size >= 2) continue
    // Foz: a aresta de mar mais oposta ao trecho que chega
    const from = [...own][0]
    const apart = (i: number): number => (from === undefined ? 0 : Math.min((i - from + 6) % 6, (from - i + 6) % 6))
    const mouth = hexNeighbors(t)
      .map((nb, i) => ({ i, key: hexKey(nb.q, nb.r) }))
      .filter(({ i, key }) => !own.has(i) && state.tiles[key]?.biome === 'agua' && fogOf(key) > 0)
      .sort((a, b) => apart(b.i) - apart(a.i))[0]
    if (mouth) own.add(mouth.i)
  }
  return links
}

function armsOf(tile: HexTile, h: number, dirs: ReadonlySet<number>, { state, heightOf }: RiverOptions): Arm[] {
  const here = axialToWorld(tile)
  const neighbors = hexNeighbors(tile)
  const arms: Arm[] = []
  for (const i of dirs) {
    const nb = neighbors[i]
    if (!nb) continue
    const w = axialToWorld(nb)
    const dx = (w.x - here.x) / (APOTHEM * 2)
    const dz = (w.z - here.z) / (APOTHEM * 2)
    const nt = state.tiles[hexKey(nb.q, nb.r)]
    const nh = nt && nt.biome !== 'agua' ? heightOf(nt) : SEA_Y - LIFT
    // Desnível pequeno vira rampa suave no meio da aresta; grande vira queda no lado mais alto
    if (Math.abs(nh - h) < 0.09) arms.push({ dx, dz, edgeY: (nh + h) / 2, fallTo: null })
    else arms.push({ dx, dz, edgeY: h, fallTo: nh < h ? nh : null })
  }
  return arms
}

export function buildRiverMesh(options: RiverOptions, quality: 'baixa' | 'media' | 'alta', time: { value: number }): THREE.Mesh | null {
  const positions: number[] = []
  const colors: number[] = []
  const flows: number[] = []

  const vertex = (x: number, y: number, z: number, c: THREE.Color, water: number): void => {
    positions.push(x, y, z)
    colors.push(c.r, c.g, c.b)
    flows.push(water)
  }

  for (const [key, dirs] of linkRivers(options)) {
    const tile = options.state.tiles[key]!
    const fog = options.fogOf(key)
    const { x: cx, z: cz } = axialToWorld(tile)
    const h = options.heightOf(tile)
    const arms = armsOf(tile, h, dirs, options)
    const water = new THREE.Color(BASIN_COLOR[tile.riverBasin ?? ''] ?? DEFAULT_COLOR)
    const bank = new THREE.Color(BANK_COLOR)
    if (fog === 1) {
      options.explore(water)
      options.explore(bank)
    }

    /** Fita ao longo de uma linha de pontos: areia embaixo, água por cima */
    const ribbon = (pts: ReadonlyArray<{ x: number; y: number; z: number; w: number }>): void => {
      for (const [half, lift, color, isWater] of [[HALF_BANK, LIFT * 0.55, bank, 0], [HALF_WATER, LIFT, water, 1]] as const) {
        let prev: { lx: number; lz: number; rx: number; rz: number; y: number } | null = null
        pts.forEach((p, i) => {
          const a = pts[Math.max(0, i - 1)]!
          const b = pts[Math.min(pts.length - 1, i + 1)]!
          const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
          const nx = (-(b.z - a.z) / len) * half * p.w
          const nz = ((b.x - a.x) / len) * half * p.w
          const cur = { lx: cx + p.x + nx, lz: cz + p.z + nz, rx: cx + p.x - nx, rz: cz + p.z - nz, y: p.y + lift }
          if (prev) {
            vertex(prev.lx, prev.y, prev.lz, color, isWater)
            vertex(cur.lx, cur.y, cur.lz, color, isWater)
            vertex(cur.rx, cur.y, cur.rz, color, isWater)
            vertex(prev.lx, prev.y, prev.lz, color, isWater)
            vertex(cur.rx, cur.y, cur.rz, color, isWater)
            vertex(prev.rx, prev.y, prev.rz, color, isWater)
          }
          prev = cur
        })
      }
    }

    /** Fim do trecho na aresta: segue até ela e, se for o caso, cai para o nível de baixo */
    const tail = (arm: Arm): Array<{ x: number; y: number; z: number; w: number }> => {
      const at = (d: number, y: number): { x: number; y: number; z: number; w: number } => ({ x: arm.dx * d, y, z: arm.dz * d, w: 1 })
      if (arm.fallTo === null) return [at(APOTHEM * 0.93, arm.edgeY), at(APOTHEM + 0.004, arm.edgeY)]
      return [at(APOTHEM * 0.95, arm.edgeY - 0.012), at(APOTHEM + 0.015, arm.edgeY - 0.07), at(APOTHEM + 0.03, arm.fallTo)]
    }

    // Meandro: o meio do rio foge um pouco do centro do hexágono
    const mx = (hash(tile.q, tile.r, 41) - 0.5) * 0.34
    const mz = (hash(tile.q, tile.r, 42) - 0.5) * 0.34
    const curve = (a: Arm, b: Arm | null): void => {
      const pts: Array<{ x: number; y: number; z: number; w: number }> = []
      const R = APOTHEM * 0.86
      if (b) {
        for (const p of tail(a).reverse()) pts.push(p)
        for (let i = 0; i <= STEPS; i += 1) {
          const t = i / STEPS
          const u = 1 - t
          pts.push({
            x: u * u * a.dx * R + 2 * u * t * mx + t * t * b.dx * R,
            y: h,
            z: u * u * a.dz * R + 2 * u * t * mz + t * t * b.dz * R,
            w: 1 + 0.18 * Math.sin(Math.PI * t),
          })
        }
        pts.push(...tail(b))
      } else {
        // Nascente: começa em ponta e engrossa até a aresta
        for (let i = 0; i <= STEPS; i += 1) {
          const t = i / STEPS
          pts.push({ x: mx * (1 - t) + a.dx * R * t, y: h, z: mz * (1 - t) + a.dz * R * t, w: Math.min(1, Math.sqrt(0.02 + 2.2 * t)) })
        }
        pts.push(...tail(a))
      }
      ribbon(pts)
    }

    if (arms.length === 0) {
      // Trecho isolado: lagoa de contorno macio
      const pts: Array<{ x: number; y: number; z: number; w: number }> = []
      for (let i = 0; i <= STEPS; i += 1) {
        const t = i / STEPS
        pts.push({ x: mx + (t - 0.5) * 0.7, y: h, z: mz, w: 1.4 * Math.sqrt(Math.sin(Math.PI * (0.03 + 0.94 * t))) })
      }
      ribbon(pts)
    } else if (arms.length === 1) {
      curve(arms[0]!, null)
    } else {
      for (let i = 1; i < arms.length; i += 1) curve(arms[0]!, arms[i]!)
    }
  }

  if (positions.length === 0) return null
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('aWater', new THREE.Float32BufferAttribute(flows, 1))
  const normals = new Float32Array(positions.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide })
  mat.userData.surface = 'smooth'
  mat.onBeforeCompile = shader => {
    if (quality !== 'baixa') applySurfaceDetail(shader, mat)
    shader.uniforms.uRiverTime = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWater;\nvarying float vWater;\nvarying vec2 vRiverPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = aWater;\nvRiverPos = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vWater;
        varying vec2 vRiverPos;
        uniform float uRiverTime;
        float rvHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float rvNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rvHash(i), rvHash(i + vec2(1.0, 0.0)), f.x), mix(rvHash(i + vec2(0.0, 1.0)), rvHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rv = rvNoise(vRiverPos * vec2(5.0, 9.0) + vec2(uRiverTime * 0.5, uRiverTime * 0.32));
        float rvGlint = smoothstep(0.72, 0.9, rvNoise(vRiverPos * vec2(9.0, 15.0) - uRiverTime * 0.6)) * step(0.5, vWater) * (1.0 - smoothstep(0.02, 0.05, fwidth(vRiverPos.y)));
        diffuseColor.rgb *= mix(0.86 + 0.28 * rv, 0.8 + 0.4 * rv, vWater);
        diffuseColor.rgb += rvGlint * 0.05;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, step(0.5, vWater));')
  }
  mat.customProgramCacheKey = () => `tb-river-${quality}-v1`
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = quality !== 'baixa'
  mesh.raycast = () => {}
  return mesh
}
