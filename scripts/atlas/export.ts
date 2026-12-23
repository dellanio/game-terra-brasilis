import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { MeshoptEncoder } from 'meshoptimizer'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Carving } from './carving'
import { carveUnit } from './machines'
import { spirit } from './folklore'
import { people } from './people'
import { UNIT_LOOKS } from '../../src/render/unitLooks'
import { UNIT_MAX_FOOTPRINT_RADIUS } from '../../src/render/unitPresentation'

/** Uma primitiva por arquivo. Metais, tecido e madeira usam o atributo do shader da maquete. */
function encode(b: Carving, name: string, height: number) {
  const raw = b.build()
  const box = raw.boundingBox!
  const x = (box.min.x + box.max.x) / 2,
    z = (box.min.z + box.max.z) / 2
  raw.translate(-x, -box.min.y, -z)
  const p = raw.getAttribute('position')
  let radius = 0
  for (let i = 0; i < p.count; i++) radius = Math.max(radius, Math.hypot(p.getX(i), p.getZ(i)))
  const scale = Math.min(height / raw.boundingBox!.max.y, (UNIT_MAX_FOOTPRINT_RADIUS - 0.001) / radius)
  raw.scale(scale, scale, scale)
  const g = mergeVertices(raw, 0.00001)
  g.computeBoundingBox()
  const count = g.getAttribute('position').count
  const chunks: Buffer[] = []
  const bufferViews: object[] = [],
    accessors: object[] = []
  let length = 0,
    decoded = 0
  function push(bytes: Uint8Array, stride: number, type: string, componentType: number, opts: object = {}) {
    const index = type === 'SCALAR'
    const mode = index ? 'TRIANGLES' : 'ATTRIBUTES'
    const size = bytes.length / stride
    const encoded = Buffer.from(MeshoptEncoder.encodeGltfBuffer(bytes, size, stride, mode))
    const compression = { buffer: 0, byteOffset: length, byteLength: encoded.length, byteStride: stride, count: size, mode }
    bufferViews.push({
      buffer: 1,
      byteOffset: decoded,
      byteLength: bytes.length,
      byteStride: index ? undefined : stride,
      target: index ? 34963 : 34962,
      extensions: { EXT_meshopt_compression: compression },
    })
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count: size, type, ...opts })
    const padding = (4 - (encoded.length % 4)) % 4
    chunks.push(encoded, Buffer.alloc(padding))
    length += encoded.length + padding
    decoded += Math.ceil(bytes.length / 4) * 4
    return accessors.length - 1
  }
  const floats = (key: string) => new Uint8Array(g.getAttribute(key).array.buffer)
  const norm = g.getAttribute('normal')
  for (let i = 0; i < count; i++) if (norm.getX(i) === 0 && norm.getY(i) === 0 && norm.getZ(i) === 0) norm.setY(i, 1)
  const colors = Uint8Array.from(g.getAttribute('color').array, (v) => Math.min(255, Math.round(v * 255)))
  const rgba = new Uint8Array(count * 4).fill(255)
  for (let i = 0; i < count; i++) rgba.set(colors.subarray(i * 3, i * 3 + 3), i * 4)
  const attributes = {
    POSITION: push(floats('position'), 12, 'VEC3', 5126, {
      min: g.boundingBox!.min.toArray(),
      max: g.boundingBox!.max.toArray(),
    }),
    NORMAL: push(floats('normal'), 12, 'VEC3', 5126),
    COLOR_0: push(rgba, 4, 'VEC4', 5121, { normalized: true }),
    _SURFACE: push(floats('surface'), 12, 'VEC3', 5126),
  }
  if (count > 65535) throw new Error('Índices excedidos em ' + name)
  const indices = push(new Uint8Array(Uint16Array.from(g.index!.array).buffer), 2, 'SCALAR', 5123)
  const ext = ['EXT_meshopt_compression']
  const gltf = {
    asset: { version: '2.0', generator: 'Terra Brasilis / Three.js' },
    extensionsUsed: ext,
    extensionsRequired: ext,
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name }],
    meshes: [{ name, primitives: [{ attributes, material: 0, indices }] }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { roughnessFactor: 0.8, metallicFactor: 0.02 } }],
    buffers: [{ byteLength: length }, { byteLength: decoded, extensions: { EXT_meshopt_compression: { fallback: true } } }],
    bufferViews,
    accessors,
  }
  const json = Buffer.from(JSON.stringify(gltf))
  const header = (...words: number[]) => {
    const h = Buffer.alloc(words.length * 4)
    words.forEach((w, i) => h.writeUInt32LE(w, 4 * i))
    return h
  }
  const len = Math.ceil(json.length / 4) * 4
  const out = Buffer.concat([
    header(0x46546c67, 2, 28 + len + length, len, 0x4e4f534a),
    json,
    Buffer.alloc(len - json.length, 32),
    header(length, 0x004e4942),
    ...chunks,
  ])
  raw.dispose()
  g.dispose()
  return out
}

await MeshoptEncoder.ready
const dir = 'public/assets/units/atlas'
mkdirSync(dir, { recursive: true })
const html = readFileSync('docs/atlas/Atlas dos personagens.html', 'utf8')
const { p } = JSON.parse(html.split('const D=')[1].split(',I=')[0]) as { p: { id: string; k: string; g: string }[] }
const stats = []
for (const { k: id, g: kind, id: key } of p) {
  if (!existsSync('assets/concepts/' + id + '.png')) throw new Error('Falta conceito de ' + id)
  const b = new Carving()
  if (kind === 'e') spirit(b, id)
  else carveUnit(b, id)
  const look = UNIT_LOOKS[id]
  const height = kind === 'e' ? 1 : kind === 'h' ? 1.38 : people[id]?.[7] ? 1.31 : people[id] ? 1.18 : look.height
  const bytes = encode(b, key, height)
  writeFileSync(dir + '/' + key + '.glb', bytes)
  stats.push({ id, tri: b.triangles, bytes: bytes.length })
}
console.log(
  stats.length,
  'modelos,',
  stats.reduce((n, t) => n + t.bytes, 0),
  'bytes',
)
console.table(stats.sort((a, b) => b.tri - a.tri).slice(0, 6))
