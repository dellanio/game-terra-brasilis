import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { UnitModelLibrary } from '../src/render/UnitModels'
import { resolveUnitLook, resolveHeroLook } from '../src/render/unitLooks'
import { UNIT_MAX_FOOTPRINT_RADIUS } from '../src/render/unitPresentation'
import units from '../src/data/units.json'
import heroes from '../src/data/heroes.json'
import spirits from '../src/data/enchanted.json'

const dir = 'public/assets/units/atlas/'
const html = readFileSync('docs/atlas/Atlas dos personagens.html', 'utf8')
const atlas = JSON.parse(html.split('const D=')[1].split(',I=')[0]).p
const colors = { primary: '#218353', secondary: '#ffd145' }

it('mantém as 102 fichas, inspirações e modelos em sincronia com o jogo', () => {
  const ids = [
    ...units.map((u) => resolveUnitLook(u).atlasId),
    ...heroes.map((h) => resolveHeroLook(h.heroClass, h.id).atlasId),
    ...spirits.map((e) => 'e-' + e.id),
  ].sort()
  expect(new Set(ids).size).toBe(102)
  expect(atlas.map((p) => p.id).sort()).toEqual(ids)
  expect(readdirSync(dir).sort()).toEqual(ids.map((id) => id + '.glb').sort())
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
