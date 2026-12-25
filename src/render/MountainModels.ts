import * as THREE from 'three'
import { applySurfaceDetail } from './pbr/surfaceDetail'

/**
 * Serras do mapa em três formas brasileiras, geradas em código:
 * - `pao`: domo de granito liso com paredão escorrido (Mata Atlântica)
 * - `chapada`: mesa de topo plano, escarpa em estratos e saia de tálus (Cerrado e Caatinga)
 * - `colina`: morros baixos e redondos, cobertos de capim
 * - `crista`: espinhaço com picos e esporões, mata subindo até meia encosta (Amazônia, Pantanal e Pampa)
 *
 * Toda serra nasce com base no y = 0, topo no y = 1 e cabe no hexágono de raio 1: a altura vem da escala.
 */
export type MountainKind = 'pao' | 'chapada' | 'crista' | 'colina'
export type MountainQuality = 'baixa' | 'media' | 'alta'

export const MOUNTAIN_VARIANTS = 3

const KIND_BY_BIOME: Readonly<Record<string, MountainKind>> = {
  mata_atlantica: 'pao',
  cerrado: 'chapada',
  caatinga: 'chapada',
}

export function mountainKindOf(biome: string): MountainKind {
  return KIND_BY_BIOME[biome] ?? 'crista'
}

/** Altura do topo acima do chão do hexágono, por forma (a capital com castelo tem 1,5) */
// A colina já nasce na altura final: usa o material dos hexágonos, que lê a inclinação da própria peça
const HILL_HEIGHT = 0.24
export const MOUNTAIN_HEIGHT: Readonly<Record<MountainKind, number>> = { pao: 1.08, chapada: 0.7, crista: 0.98, colina: 1 }

const hash = (x: number, y: number, seed: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453
  return n - Math.floor(n)
}

function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = hash(ix, iy, seed)
  const b = hash(ix + 1, iy, seed)
  const c = hash(ix, iy + 1, seed)
  const d = hash(ix + 1, iy + 1, seed)
  return a + (b - a) * sx + (c + (d - c) * sx - a - (b - a) * sx) * sy
}

/** Contorno irregular de uma volta: soma de harmônicos, periódico em `ang` */
function outline(ang: number, seed: number, rough: number): number {
  const p = seed * 1.7
  return 1 + rough * (0.5 * Math.sin(ang * 2 + p) + 0.32 * Math.sin(ang * 3 + p * 2.3) + 0.24 * Math.sin(ang * 5 + p * 3.1) + 0.16 * Math.sin(ang * 9 + p * 4.7))
}

/** Raio do hexágono (vértices em ±z, como os tiles) na direção `ang` */
function hexRadiusAt(ang: number): number {
  const a = ((ang % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)
  return Math.cos(Math.PI / 6) / Math.cos(a - Math.PI / 6)
}

class MeshSink {
  readonly pos: number[] = []

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
  }

  /** Superfície de anéis de dentro para fora; o anel 0 é um ponto só */
  rings(segs: number, count: number, at: (ring: number, ang: number) => THREE.Vector3): void {
    const grid: THREE.Vector3[][] = []
    for (let r = 0; r < count; r += 1) {
      const row: THREE.Vector3[] = []
      for (let s = 0; s < segs; s += 1) row.push(at(r, (s / segs) * Math.PI * 2))
      grid.push(row)
    }
    for (let r = 0; r + 1 < count; r += 1) {
      for (let s = 0; s < segs; s += 1) {
        const n = (s + 1) % segs
        const a = grid[r]![s]!
        const b = grid[r + 1]![s]!
        const c = grid[r + 1]![n]!
        const d = grid[r]![n]!
        if (r > 0) this.tri(a, c, d)
        this.tri(a, b, c)
      }
    }
  }
}

/** Planta do domo: oval e um pouco torta, sem gomos */
function domeOutline(ang: number, seed: number): number {
  return 1 + 0.1 * Math.sin(ang * 2 + seed * 1.7) + 0.05 * Math.sin(ang * 3 + seed * 3.9)
}

function buildMounds(sink: MeshSink, seed: number, segs: number, rows: number): void {
  const a = hash(seed, 4, 3) * Math.PI * 2
  const mounds = [
    { x: Math.sin(a) * 0.24, z: Math.cos(a) * 0.24, r: 0.62, h: 1 },
    { x: -Math.sin(a + 0.5) * 0.38, z: -Math.cos(a + 0.5) * 0.38, r: 0.46, h: 0.7 },
    { x: Math.cos(a) * 0.4, z: -Math.sin(a) * 0.4, r: 0.36, h: 0.42 },
  ]
  sink.rings(segs, rows, (ring, ang) => {
    const t = ring / (rows - 1)
    const rim = hexRadiusAt(ang) * 0.9 * t
    const x = Math.sin(ang) * rim
    const z = Math.cos(ang) * rim
    let y = 0
    for (const m of mounds) {
      const d = Math.min(1, Math.hypot(x - m.x, z - m.z) / m.r)
      const bump = m.h * (1 - d * d) * (1 - d * d)
      y = Math.max(y, bump) + 0.25 * Math.min(y, bump)
    }
    return new THREE.Vector3(x, Math.min(1, y) * HILL_HEIGHT * (1 - THREE.MathUtils.smoothstep(t, 0.8, 1)) - (ring === rows - 1 ? 0.012 : 0), z)
  })
}

function buildDome(sink: MeshSink, cx: number, cz: number, radius: number, height: number, lean: number, seed: number, segs: number, rows: number): void {
  const leanAng = hash(seed, 3, 5) * Math.PI * 2
  sink.rings(segs, rows, (ring, ang) => {
    // t vai do cume (0) ao pé (1); a superelipse dá cume redondo e paredão quase vertical
    const t = ring / (rows - 1)
    const a = t * Math.PI * 0.5
    const rad = Math.pow(Math.sin(a), 0.72)
    const y = Math.pow(Math.cos(a), 0.62)
    // Lascas da esfoliação do granito: quebram a curva sem virar gomo
    const flake = 1 + 0.13 * (noise(Math.sin(ang) * 2.2 + seed, Math.cos(ang) * 2.2 + t * 3.1, seed) - 0.5)
    const r = radius * rad * domeOutline(ang, seed) * flake
    // Pé alargado: tálus com mata encostada na rocha
    const foot = 1 + 0.3 * Math.pow(t, 5)
    const push = lean * radius * y
    return new THREE.Vector3(cx + Math.sin(ang) * r * foot + Math.sin(leanAng) * push, y * height, cz + Math.cos(ang) * r * foot + Math.cos(leanAng) * push)
  })
}

function buildMesa(sink: MeshSink, cx: number, cz: number, radius: number, height: number, seed: number, segs: number): void {
  // [raio relativo, altura relativa]: topo, borda, escarpa em dois degraus e tálus
  const profile: ReadonlyArray<readonly [number, number]> = [
    [0, 1.0], [0.4, 1.0], [0.62, 0.985], [0.66, 0.93], [0.675, 0.7], [0.72, 0.665], [0.735, 0.44], [0.82, 0.25], [0.92, 0.09], [1.04, -0.02],
  ]
  sink.rings(segs, profile.length, (ring, ang) => {
    const [pr, py] = profile[ring]!
    const wall = ring >= 2 && ring <= 6
    // Reentrâncias da escarpa: mais fundas na parede, somem no topo e no pé
    const gully = wall ? 0.07 * (noise(Math.cos(ang) * 4 + seed, Math.sin(ang) * 4, seed) - 0.5) * 2 : 0
    const r = radius * (pr + gully) * outline(ang, seed, 0.2)
    const bump = ring > 0 && ring < 3 ? (noise(Math.sin(ang) * 3 + seed, pr * 6, seed + 2) - 0.5) * 0.04 : 0
    return new THREE.Vector3(cx + Math.sin(ang) * r, (py + bump) * height, cz + Math.cos(ang) * r)
  })
}

function buildRange(sink: MeshSink, seed: number, segs: number, rows: number): void {
  // Espinhaço: picos alinhados num eixo, com esporões descendo para os lados
  const axis = hash(seed, 1, 9) * Math.PI
  const peaks = [
    { d: -0.06, h: 1.0, r: 0.74 },
    { d: 0.4, h: 0.72, r: 0.52 },
    { d: -0.44, h: 0.62, r: 0.5 },
  ].map((p, i) => {
    const side = (hash(seed, i, 21) - 0.5) * 0.26
    return { x: Math.sin(axis) * p.d + Math.cos(axis) * side, z: Math.cos(axis) * p.d - Math.sin(axis) * side, h: p.h, r: p.r, i }
  })
  const heightAt = (x: number, z: number): number => {
    let h = 0
    for (const p of peaks) {
      const dx = x - p.x
      const dz = z - p.z
      const ang = Math.atan2(dx, dz)
      const spur = 0.5 + 0.5 * Math.cos(ang * (p.i === 0 ? 5 : 4) + seed * 2.1 + p.i * 1.9)
      const d = Math.hypot(dx, dz) / (p.r * (0.78 + 0.34 * spur))
      h = Math.max(h, p.h * Math.pow(Math.max(0, 1 - d), 1.18))
    }
    const ridge = 1 - Math.abs(2 * noise(x * 4.6 + seed * 3.3, z * 4.6 + 7.1, seed) - 1)
    return h * (0.86 + 0.26 * ridge)
  }
  const top = heightAt(peaks[0]!.x, peaks[0]!.z)
  sink.rings(segs, rows, (ring, ang) => {
    // Malha centrada no pico maior: o cume nunca sai aparado
    const t = Math.pow(ring / (rows - 1), 0.92)
    const rim = hexRadiusAt(ang) * 0.95
    const x = peaks[0]!.x * (1 - t) + Math.sin(ang) * rim * t
    const z = peaks[0]!.z * (1 - t) + Math.cos(ang) * rim * t
    const fall = 1 - THREE.MathUtils.smoothstep(t, 0.72, 1)
    return new THREE.Vector3(x, Math.min(1, heightAt(x, z) / top) * fall - (ring === rows - 1 ? 0.02 : 0), z)
  })
}

const geometryCache = new Map<string, THREE.BufferGeometry>()

export function getMountainGeometry(kind: MountainKind, variant: number, quality: MountainQuality): THREE.BufferGeometry {
  const key = `${kind}|${variant}|${quality}`
  const cached = geometryCache.get(key)
  if (cached) return cached
  const seed = 1 + variant * 3
  const lod = quality === 'alta' ? 1 : quality === 'media' ? 0.75 : 0.5
  const segs = Math.round((kind === 'pao' ? 24 : 36) * lod)
  const sink = new MeshSink()
  if (kind === 'pao') {
    const rows = Math.max(6, Math.round(10 * lod))
    const a = hash(seed, 2, 13) * Math.PI * 2
    buildDome(sink, Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0.42, 1, 0.12, seed, segs, rows)
    buildDome(sink, -Math.sin(a) * 0.4, -Math.cos(a) * 0.4, 0.36, 0.5 + variant * 0.07, 0.12, seed + 4, segs, rows)
    // Morros de mata em volta: o granito brota deles em vez de pousar no capim
    buildDome(sink, Math.cos(a) * 0.34, -Math.sin(a) * 0.34, 0.42, 0.27, 0, seed + 8, Math.round(segs * 0.8), rows)
    buildDome(sink, -Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.4, 0.22, 0, seed + 12, Math.round(segs * 0.8), rows)
  } else if (kind === 'chapada') {
    const a = hash(seed, 2, 13) * Math.PI * 2
    if (variant === 0) {
      buildMesa(sink, 0, 0, 0.8, 1, seed, segs)
    } else {
      buildMesa(sink, Math.sin(a) * 0.14, Math.cos(a) * 0.14, 0.66, 1, seed, segs)
      // Morro-testemunho ao lado da mesa principal
      buildMesa(sink, -Math.sin(a) * 0.5, -Math.cos(a) * 0.5, 0.36, variant === 1 ? 0.62 : 0.82, seed + 5, Math.round(segs * 0.7))
    }
  } else if (kind === 'colina') {
    buildMounds(sink, seed, Math.max(18, Math.round(30 * lod)), Math.max(6, Math.round(10 * lod)))
  } else {
    buildRange(sink, seed, segs, Math.max(7, Math.round(15 * lod)))
  }
  let geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(sink.pos, 3))
  geo.computeVertexNormals()
  if (kind === 'colina') {
    // `createTerrainTileMaterial` lê aqui raio e profundidade: miolo do topo, sem lateral de terra
    const uv = new Float32Array((sink.pos.length / 3) * 2)
    for (let i = 0; i < uv.length; i += 2) uv[i] = 0.3
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  }
  if (kind === 'colina') geo = smoothNormals(geo)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  geometryCache.set(key, geo)
  return geo
}

/** Média das normais por posição: o morro é macio, sem facetas */
function smoothNormals(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  const sum = new Map<string, THREE.Vector3>()
  const keyOf = (i: number): string => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`
  for (let i = 0; i < pos.count; i += 1) {
    const k = keyOf(i)
    const v = sum.get(k) ?? new THREE.Vector3()
    v.add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)))
    sum.set(k, v)
  }
  for (const v of sum.values()) v.normalize()
  for (let i = 0; i < pos.count; i += 1) {
    const v = sum.get(keyOf(i))!
    nor.setXYZ(i, v.x, v.y, v.z)
  }
  return geo
}

const KIND_ID: Readonly<Record<Exclude<MountainKind, 'colina'>, number>> = { pao: 0, chapada: 1, crista: 2 }

/**
 * Rocha com vegetação: `instanceColor` é a cor do capim do hexágono, que sobe pelas partes menos íngremes e
 * emenda a serra no chão. `explored` apaga a rocha do terreno já visto, como o resto do mapa.
 */
export function createMountainMaterial(kind: Exclude<MountainKind, 'colina'>, quality: MountainQuality, explored: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, metalness: 0 })
  mat.userData.surface = 'rock'
  mat.onBeforeCompile = shader => {
    if (quality !== 'baixa') applySurfaceDetail(shader, mat)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMtnWorld;
        varying vec3 vMtnNormal;
        varying float vMtnY;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMtnY = position.y;
        #ifdef USE_INSTANCING
          vMtnWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          mat3 mtnM = mat3(instanceMatrix);
          vMtnNormal = mtnM * (normal / vec3(dot(mtnM[0], mtnM[0]), dot(mtnM[1], mtnM[1]), dot(mtnM[2], mtnM[2])));
        #else
          vMtnWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vMtnNormal = normal;
        #endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMtnWorld;
        varying vec3 vMtnNormal;
        varying float vMtnY;
        float mtnHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float mtnNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mtnHash(i), mtnHash(i + vec2(1.0, 0.0)), f.x), mix(mtnHash(i + vec2(0.0, 1.0)), mtnHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
      .replace('#include <color_fragment>', `
        vec3 mtnGrass = diffuseColor.rgb;
        #ifdef USE_COLOR
          mtnGrass *= vColor.rgb;
        #endif
        float slope = clamp(normalize(vMtnNormal).y, 0.0, 1.0);
        float nBig = mtnNoise(vMtnWorld.xz * 2.6 + vMtnWorld.y * 1.3);
        float nFine = mtnNoise(vMtnWorld.xz * 11.0 + vMtnWorld.y * 7.0);
        vec3 rock;
        float cover;
        #if MTN_KIND == 0
          // Granito: cinza quente, com escorridos escuros de água pela parede
          float run = mtnNoise(vec2((vMtnWorld.x + vMtnWorld.z) * 6.5, vMtnY * 1.6 + 9.0));
          rock = mix(vec3(0.15, 0.112, 0.078), vec3(0.32, 0.25, 0.175), smoothstep(0.1, 0.9, vMtnY));
          rock *= mix(0.62, 1.1, smoothstep(0.3, 0.62, run)) * (0.9 + 0.2 * nFine);
          cover = smoothstep(0.38 + 0.12 * nBig, 0.2, vMtnY) + 0.75 * smoothstep(0.86, 0.97, slope) * smoothstep(0.35, 0.65, nBig);
        #elif MTN_KIND == 1
          // Arenito: faixas de ocre e vermelho onduladas; capim no topo e na saia
          float band = vMtnY * 13.0 + (nBig - 0.5) * 1.5;
          float strata = smoothstep(0.25, 0.75, mtnNoise(vec2(band, 3.7)));
          rock = mix(vec3(0.33, 0.125, 0.055), vec3(0.56, 0.31, 0.155), strata);
          rock *= 0.82 + 0.3 * nFine;
          cover = smoothstep(0.62, 0.86, slope + (nBig - 0.5) * 0.3) * smoothstep(0.9, 0.97, vMtnY) + smoothstep(0.34, 0.12, vMtnY + (nBig - 0.5) * 0.22);
        #else
          // Crista: rocha parda, mata até meia encosta e onde a face deita
          rock = mix(vec3(0.17, 0.14, 0.115), vec3(0.4, 0.345, 0.275), smoothstep(0.3, 1.0, vMtnY));
          rock *= 0.8 + 0.4 * nFine;
          cover = smoothstep(0.62, 0.3, vMtnY + (nBig - 0.5) * 0.4) * smoothstep(0.16, 0.42, slope) + 0.6 * smoothstep(0.74, 0.92, slope);
        #endif
        #ifdef MTN_EXPLORED
          rock = mix(vec3(dot(rock, vec3(0.2126, 0.7152, 0.0722))), rock, 0.4) * 0.56;
        #endif
        // Mata na encosta: mais escura que o capim do hexágono e salpicada de copas
        vec3 wood = mtnGrass * mix(1.0, 0.52 + 0.5 * nFine, smoothstep(0.02, 0.16, vMtnY));
        diffuseColor.rgb = mix(rock, wood, clamp(cover, 0.0, 1.0));`)
    shader.fragmentShader = `#define MTN_KIND ${KIND_ID[kind]}\n${explored ? '#define MTN_EXPLORED\n' : ''}${shader.fragmentShader}`
  }
  mat.customProgramCacheKey = () => `tb-mountain-${kind}-${quality}-${explored ? 1 : 0}-v4`
  return mat
}
