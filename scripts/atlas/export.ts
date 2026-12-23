import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { MeshoptEncoder } from 'meshoptimizer'
import { UNIT_MAX_FOOTPRINT_RADIUS } from '../../src/render/unitPresentation'

/**
 * `pnpm atlas`: lê as miniaturas pintadas de `assets/atlas/fonte/` (GLB comum, abre no Blender) e grava as
 * versões do jogo: `public/assets/units/atlas/` (tabuleiro) e `public/assets/units/atlas-perto/` (câmera
 * próxima e galeria). Frente em +Z, pés em Y = 0, raio dentro do hexágono; as duas com o mesmo pivô e escala.
 */

interface Sheet {
  arquivo: string
  nome: string
  /** Altura-alvo em raios de hexágono */
  altura: number
  /** Graus em Y que levam a frente da escultura até +Z */
  frente: number
  /** Graus em Y da pose da referência, contados a partir de +Z: é o descanso da peça no tabuleiro */
  pose: number
  /** Graus de elevação da câmera na referência; só a galeria e as comparações usam */
  inclinacao: number
}
const sheets = JSON.parse(readFileSync('assets/atlas/fichas.json', 'utf8')) as Record<string, Sheet>
const SOURCE = 'assets/atlas/fonte'

interface Gltf {
  nodes: { mesh?: number; name?: string; translation?: number[]; scale?: number[]; rotation?: number[] }[]
  meshes: { name?: string; primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]
  accessors: { bufferView: number; byteOffset?: number; count: number; componentType: number }[]
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[]
  images: { bufferView: number }[]
  textures: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[]
  materials: { pbrMetallicRoughness: { baseColorTexture: { index: number } } }[]
}

const WIDTH: Record<string, number> = { POSITION: 3, NORMAL: 3, TEXCOORD_0: 2, COLOR_0: 4 }

/** Aceita o que o Blender e o gerador gravam: atributos soltos ou intercalados, inteiros normalizados ou float. */
function read(file: string) {
  const buf = readFileSync(file)
  const jsonLength = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength)) as Gltf
  const bin = buf.subarray(28 + jsonLength)
  const array = (index: number, width: number): Float32Array => {
    const a = gltf.accessors[index]!
    const view = gltf.bufferViews[a.bufferView]!
    const size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType]!
    const stride = view.byteStride ?? size * width
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const out = new Float32Array(a.count * width)
    for (let i = 0; i < a.count; i++)
      for (let c = 0; c < width; c++) {
        const at = start + i * stride + c * size
        out[i * width + c] =
          a.componentType === 5126 ? bin.readFloatLE(at)
          : a.componentType === 5125 ? bin.readUInt32LE(at)
          : a.componentType === 5123 ? bin.readUInt16LE(at) / (width === 1 ? 1 : 65535)
          : a.componentType === 5122 ? Math.max(-1, bin.readInt16LE(at) / 32767)
          : a.componentType === 5121 ? bin.readUInt8(at) / (width === 1 ? 1 : 255)
          : Math.max(-1, bin.readInt8(at) / 127)
      }
    return out
  }
  return gltf.nodes
    .filter(n => n.mesh !== undefined)
    .map(node => {
      const mesh = gltf.meshes[node.mesh!]!
      const prim = mesh.primitives[0]!
      const get = (name: string) => array(prim.attributes[name]!, WIDTH[name]!)
      const texture = gltf.textures[gltf.materials[prim.material]!.pbrMetallicRoughness.baseColorTexture.index]!
      const image = gltf.bufferViews[gltf.images[texture.extensions?.EXT_texture_webp?.source ?? texture.source!]!.bufferView]!
      const position = get('POSITION')
      if (node.rotation?.some((v, i) => Math.abs(v - (i === 3 ? 1 : 0)) > 1e-4)) throw new Error('Aplique a rotação antes de exportar: ' + file)
      for (let i = 0; i < position.length; i++)
        position[i] = position[i]! * (node.scale?.[i % 3] ?? 1) + (node.translation?.[i % 3] ?? 0)
      return {
        name: node.name ?? mesh.name ?? '',
        position,
        normal: get('NORMAL'),
        uv: get('TEXCOORD_0'),
        shade: prim.attributes.COLOR_0 === undefined ? null : get('COLOR_0'),
        index: Uint32Array.from(array(prim.indices, 1)),
        image: Buffer.from(bin.subarray(image.byteOffset ?? 0, (image.byteOffset ?? 0) + image.byteLength)),
      }
    })
}
type Body = ReturnType<typeof read>[number]

/** Gira para +Z e mede; o enquadramento sai do corpo do tabuleiro e vale para os dois. */
function turn(b: Body, degrees: number): void {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  for (const v of [b.position, b.normal])
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i]!, z = v[i + 2]!
      v[i] = c * x + s * z
      v[i + 2] = c * z - s * x
    }
}

/**
 * Em lâminas finas (velas, bandeiras, abas) as duas faces dividem o vértice e as normais se anulam ou apontam
 * para o lado errado, o que deixa manchas pretas. Esses cantos ganham vértice próprio com a normal da face.
 */
function splitThinSheets(b: Body): void {
  const position = [...b.position], normal = [...b.normal], uv = [...b.uv], shade = b.shade && [...b.shade]
  const at = (v: number) => [b.position[v * 3]!, b.position[v * 3 + 1]!, b.position[v * 3 + 2]!] as const
  for (let t = 0; t < b.index.length; t += 3) {
    const [p, q, r] = [at(b.index[t]!), at(b.index[t + 1]!), at(b.index[t + 2]!)]
    const [ux, uy, uz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], [vx, vy, vz] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const size = Math.hypot(...n)
    if (size < 1e-12) continue
    for (let k = 0; k < 3; k++) {
      const v = b.index[t + k]!, own = [0, 1, 2].map(c => b.normal[v * 3 + c]!)
      if (Math.hypot(...own) > 0.5 && own.reduce((sum, x, c) => sum + x * n[c]!, 0) / size > -0.1) continue
      b.index[t + k] = position.length / 3
      position.push(...at(v))
      normal.push(...n.map(x => x / size))
      uv.push(b.uv[v * 2]!, b.uv[v * 2 + 1]!)
      shade?.push(...[0, 1, 2, 3].map(c => b.shade![v * 4 + c]!))
    }
  }
  b.position = Float32Array.from(position)
  b.normal = Float32Array.from(normal)
  b.uv = Float32Array.from(uv)
  if (shade) b.shade = Float32Array.from(shade)
}

function frame(bodies: Body[], height: number) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const each = (f: (x: number, y: number, z: number) => void) => {
    for (const { position: p } of bodies) for (let i = 0; i < p.length; i += 3) f(p[i]!, p[i + 1]!, p[i + 2]!)
  }
  each((...p) => p.forEach((v, k) => { min[k] = Math.min(min[k]!, v); max[k] = Math.max(max[k]!, v) }))
  const x = (min[0]! + max[0]!) / 2, z = (min[2]! + max[2]!) / 2
  let radius = 0
  each((px, _, pz) => { radius = Math.max(radius, Math.hypot(px - x, pz - z)) })
  const scale = Math.min(height / (max[1]! - min[1]!), (UNIT_MAX_FOOTPRINT_RADIUS - 0.002) / radius)
  return { x, z, scale }
}

function encode(b: Body, name: string, { x, z, scale }: ReturnType<typeof frame>): Buffer {
  const count = b.position.length / 3
  if (count > 65535) throw new Error('Índices excedidos em ' + name)
  const position = new Float32Array(count * 3)
  let floor = Infinity
  for (let i = 0; i < count; i++) floor = Math.min(floor, b.position[i * 3 + 1]!)
  // Grade de 1/8192 do raio do hexágono: invisível, e o Meshopt comprime muito melhor
  const grid = (v: number) => Math.round(v * 8192) / 8192
  for (let i = 0; i < count; i++) {
    position[i * 3] = grid((b.position[i * 3]! - x) * scale)
    position[i * 3 + 1] = grid((b.position[i * 3 + 1]! - floor) * scale)
    position[i * 3 + 2] = grid((b.position[i * 3 + 2]! - z) * scale)
  }
  const normal = new Int8Array(count * 4)
  const uv = new Uint16Array(count * 2)
  const color = new Uint8Array(count * 4).fill(255)
  const surface = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) normal[i * 4 + c] = Math.round(b.normal[i * 3 + c]! * 127)
    for (let c = 0; c < 2; c++) uv[i * 2 + c] = Math.round(Math.min(1, Math.max(0, b.uv[i * 2 + c]!)) * 65535)
    if (b.shade) for (let c = 0; c < 3; c++) color[i * 4 + c] = Math.round(b.shade[i * 4 + c]! * 255)
    // Camada lisa, sem metal, tinta fosca de miniatura
    surface.set([0, 0, 0.78], i * 3)
  }
  const [remap, unique] = MeshoptEncoder.reorderMesh(b.index, true, true)
  const reorder = <T extends Float32Array | Int8Array | Uint8Array | Uint16Array>(src: T, width: number): T => {
    const out = new (src.constructor as new (n: number) => T)(unique * width)
    for (let i = 0; i < count; i++) {
      const to = remap[i]!
      if (to !== 0xffffffff) for (let c = 0; c < width; c++) out[to * width + c] = src[i * width + c]!
    }
    return out
  }
  const chunks: Buffer[] = [], bufferViews: object[] = [], accessors: object[] = []
  let length = 0, decoded = 0
  const store = (data: Buffer) => {
    const at = length
    const padding = (4 - (data.length % 4)) % 4
    chunks.push(data, Buffer.alloc(padding))
    length += data.length + padding
    return at
  }
  const push = (src: Float32Array | Int8Array | Uint8Array | Uint16Array, items: number, stride: number, type: string, componentType: number, opts: object = {}) => {
    const mode = type === 'SCALAR' ? 'TRIANGLES' : 'ATTRIBUTES'
    const bytes = new Uint8Array(src.buffer, src.byteOffset, src.byteLength)
    const data = Buffer.from(MeshoptEncoder.encodeGltfBuffer(bytes, items, stride, mode))
    const compression = { buffer: 0, byteOffset: store(data), byteLength: data.length, byteStride: stride, count: items, mode }
    bufferViews.push({
      buffer: 1, byteOffset: decoded, byteLength: bytes.length,
      ...(mode === 'ATTRIBUTES' ? { byteStride: stride, target: 34962 } : { target: 34963 }),
      extensions: { EXT_meshopt_compression: compression },
    })
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count: items, type, ...opts })
    decoded += Math.ceil(bytes.length / 4) * 4
    return accessors.length - 1
  }
  const ordered = reorder(position, 3)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  ordered.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3]!, v); max[i % 3] = Math.max(max[i % 3]!, v) })
  const attributes = {
    POSITION: push(ordered, unique, 12, 'VEC3', 5126, { min, max }),
    NORMAL: push(reorder(normal, 4), unique, 4, 'VEC3', 5120, { normalized: true }),
    TEXCOORD_0: push(reorder(uv, 2), unique, 4, 'VEC2', 5123, { normalized: true }),
    COLOR_0: push(reorder(color, 4), unique, 4, 'VEC4', 5121, { normalized: true }),
    _SURFACE: push(reorder(surface, 3), unique, 12, 'VEC3', 5126),
  }
  const indices = push(Uint16Array.from(b.index), b.index.length, 2, 'SCALAR', 5123)
  bufferViews.push({ buffer: 0, byteOffset: store(b.image), byteLength: b.image.length })
  const required = ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp']
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0', generator: 'Terra Brasilis / scripts/atlas' },
    extensionsUsed: required,
    extensionsRequired: required,
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name }],
    meshes: [{ name, primitives: [{ attributes, material: 0, indices }] }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, roughnessFactor: 0.8, metallicFactor: 0 } }],
    textures: [{ sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: bufferViews.length - 1, mimeType: 'image/webp' }],
    buffers: [{ byteLength: length }, { byteLength: decoded, extensions: { EXT_meshopt_compression: { fallback: true } } }],
    bufferViews,
    accessors,
  }))
  const header = (...words: number[]) => {
    const h = Buffer.alloc(words.length * 4)
    words.forEach((w, i) => h.writeUInt32LE(w, 4 * i))
    return h
  }
  const len = Math.ceil(json.length / 4) * 4
  return Buffer.concat([
    header(0x46546c67, 2, 28 + len + length, len, 0x4e4f534a),
    json, Buffer.alloc(len - json.length, 32),
    header(length, 0x004e4942),
    ...chunks,
  ])
}

await MeshoptEncoder.ready
const out = { tabuleiro: 'public/assets/units/atlas', perto: 'public/assets/units/atlas-perto' }
for (const dir of Object.values(out)) mkdirSync(dir, { recursive: true })
const html = readFileSync('docs/atlas/Atlas dos personagens.html', 'utf8')
const roster = JSON.parse(html.split('const D=')[1]!.split(',I=')[0]!).p as { id: string; k: string }[]
const concepts = new Set(readdirSync('assets/concepts'))
const poses: Record<string, number> = {}
const total = { tabuleiro: 0, perto: 0 }
for (const { k: id, id: key } of roster) {
  const sheet = sheets[id]
  if (!sheet || sheet.arquivo !== key) throw new Error('Ficha ausente em assets/atlas/fichas.json: ' + key)
  if (!concepts.has(id + '.png')) throw new Error('Falta conceito de ' + id)
  const bodies = read(`${SOURCE}/${id}.glb`)
  for (const b of bodies) turn(b, sheet.frente)
  bodies.forEach(splitThinSheets)
  const fit = frame(bodies, sheet.altura)
  for (const level of ['tabuleiro', 'perto'] as const) {
    const body = bodies.find(b => b.name === level)
    if (!body) throw new Error(`Falta a malha "${level}" em ${SOURCE}/${id}.glb`)
    const bytes = encode(body, key, fit)
    writeFileSync(`${out[level]}/${key}.glb`, bytes)
    total[level] += bytes.length
  }
  poses[key] = Math.round((sheet.pose * Math.PI) / 1.8) / 100
}
writeFileSync('src/render/atlasPoses.json', JSON.stringify(poses, null, 2) + '\n')
console.log(roster.length, 'miniaturas ·', (total.tabuleiro / 1e6).toFixed(2), 'MB no tabuleiro ·', (total.perto / 1e6).toFixed(2), 'MB de perto')
