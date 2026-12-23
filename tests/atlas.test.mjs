import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { UnitModelLibrary } from '../src/render/UnitModels'
import { resolveUnitLook, resolveHeroLook } from '../src/render/unitLooks'
import { UNIT_MAX_FOOTPRINT_RADIUS } from '../src/render/unitPresentation'
import units from '../src/data/units.json'
import heroes from '../src/data/heroes.json'
import spirits from '../src/data/enchanted.json'

const dir = 'public/assets/units/atlas/'
const nearDir = 'public/assets/units/atlas-perto/'
const html = readFileSync('docs/atlas/Atlas dos personagens.html', 'utf8')
const atlas = JSON.parse(html.split('const D=')[1].split(',I=')[0]).p

// O Node não decodifica imagens. A textura chega ao carregador como o Blob embutido no GLB; aqui ele é
// conferido (WebP, com o lado esperado) e devolvido como imagem. Geometria e materiais seguem os do jogo.
const textures = []
beforeAll(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async (blob) => {
    const b = Buffer.from(await blob.arrayBuffer())
    expect(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12)).toBe('RIFFWEBP')
    expect(b.toString('latin1', 12, 16)).toBe('VP8 ')
    const image = { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, close() {} }
    textures.push(image)
    return image
  })
})
afterAll(() => vi.unstubAllGlobals())

const colors = { primary: '#218353', secondary: '#ffd145' }

it('mantém as 102 fichas, inspirações e modelos em sincronia com o jogo', () => {
  const ids = [
    ...units.map((u) => resolveUnitLook(u).atlasId),
    ...heroes.map((h) => resolveHeroLook(h.heroClass, h.id).atlasId),
    ...spirits.map((e) => 'e-' + e.id),
  ].sort()
  expect(new Set(ids).size).toBe(102)
  expect(atlas.map((p) => p.id).sort()).toEqual(ids)
  for (const d of [dir, nearDir]) expect(readdirSync(d).sort()).toEqual(ids.map((id) => id + '.glb').sort())
  expect(readdirSync('assets/atlas/fonte').sort()).toEqual(atlas.map((p) => p.k + '.glb').sort())
  expect(
    readdirSync('assets/concepts')
      .filter((f) => f.endsWith('.png'))
      .sort(),
  ).toEqual(atlas.map((p) => p.k + '.png').sort())
})

it('decodifica cada GLB usando o carregador do jogo, com pivô no chão e uma malha distinta por ficha', async () => {
  const lib = new UnitModelLibrary()
  // Substitui somente a leitura HTTP. O decoder Meshopt e a montagem são os do jogo.
  const loader = vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(function (path, ready, _, error) {
    const bytes = readFileSync('public/' + path.slice(2))
    this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '').then(ready, error)
  })
  const meshes = new Set()
  try {
    for (const { id, k } of atlas) {
      const done = new Promise((resolve) => {
        lib.onModelReady = resolve
      })
      expect(lib.request(id)).toBeNull()
      expect(await done).toBe(id)
      const template = lib.request(id)
      expect(template, id).toBeTruthy()
      expect(template.radius, id).toBeLessThanOrEqual(UNIT_MAX_FOOTPRINT_RADIUS)
      expect(template.height, id).toBeGreaterThan(0.2)
      const g = template.parts[0].geometry
      expect(g.boundingBox.min.y, id).toBeCloseTo(0, 5)
      expect(g.getAttribute('surface').count).toBe(g.getAttribute('position').count)
      expect(g.index.count / 3, id).toBeLessThanOrEqual(id.startsWith('h-') ? 8000 : 3000)
      expect(template.parts[0].material.map?.image.width, id).toBe(384)
      expect(g.getAttribute('uv').count).toBe(g.getAttribute('position').count)
      // Normal nula vira mancha preta em velas e bandeiras
      const n = g.getAttribute('normal')
      let shortest = 1
      for (let i = 0; i < n.count; i++) shortest = Math.min(shortest, Math.hypot(n.getX(i), n.getY(i), n.getZ(i)))
      expect(shortest, id).toBeGreaterThan(0.4)
      const hash = createHash('sha256')
      for (const name of ['position', 'normal', 'color', 'surface']) {
        const a = g.getAttribute(name).array
        expect(a.every(Number.isFinite), id).toBe(true)
        hash.update(a)
      }
      meshes.add(hash.digest('hex'))
      const look = id.startsWith('u-')
        ? resolveUnitLook(units.find((u) => u.id === k))
        : id.startsWith('h-')
          ? resolveHeroLook(heroes.find((h) => h.id === k).heroClass, k)
          : null
      if (look) {
        const result = lib.compose(look, colors)
        expect(result.pending).toBe(false)
        expect(result.template.parts[0].geometry).toBe(g)
        expect(result.template.parts.length).toBe(look.standard ? 2 : 1)
      }
    }
    expect(meshes.size).toBe(atlas.length)
    expect(loader).toHaveBeenCalledTimes(atlas.length)
  } finally {
    loader.mockRestore()
    lib.dispose()
  }
}, 60000)

it('a versão de perto é a mesma peça: mesmo pivô, mesma escala e mesma pintura, com mais detalhe', async () => {
  const lib = new UnitModelLibrary()
  const loader = vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(function (path, ready, _, error) {
    const bytes = readFileSync('public/' + path.slice(2))
    this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '').then(ready, error)
  })
  try {
    for (const { id } of atlas) {
      const board = new Promise((resolve) => (lib.onModelReady = resolve))
      lib.request(id)
      await board
      const near = new Promise((resolve) => (lib.onNearReady = resolve))
      expect(lib.requestNear(id)).toBeNull()
      expect(await near).toBe(id)
      const a = lib.request(id).parts[0].geometry
      const { geometry: b, material } = lib.requestNear(id)
      expect(b.index.count / 3, id).toBeGreaterThan(a.index.count / 3)
      expect(b.index.count / 3, id).toBeLessThanOrEqual(8000)
      expect(material.map.image.width, id).toBe(512)
      expect(b.boundingBox?.min.y ?? 0, id).toBeCloseTo(0, 5)
      // A decimação move as pontas finas alguns centésimos; a silhueta não pode saltar na troca
      for (const end of ['min', 'max'])
        for (const axis of ['x', 'y', 'z'])
          expect(Math.abs(b.boundingBox[end][axis] - a.boundingBox[end][axis]), `${id} ${end}.${axis}`).toBeLessThan(0.05)
    }
    expect(loader).toHaveBeenCalledTimes(atlas.length * 2)
  } finally {
    loader.mockRestore()
    lib.dispose()
  }
}, 60000)

it('usa a miniatura de reserva após falha de carga, sem repetir pedidos', () => {
  const loader = vi
    .spyOn(GLTFLoader.prototype, 'load')
    .mockImplementation((_path, _ready, _progress, fail) => fail(new Error('404')))
  const lib = new UnitModelLibrary()
  try {
    const look = resolveUnitLook(units.find((u) => u.id === 'guerreiro_borduna'))
    const result = lib.compose(look, colors)
    expect(result.pending).toBe(false)
    expect(result.template.parts.length).toBeGreaterThan(0)
    expect(lib.compose(look, colors).template).toBe(result.template)
    expect(loader).toHaveBeenCalledTimes(2)
  } finally {
    loader.mockRestore()
    lib.dispose()
  }
})
