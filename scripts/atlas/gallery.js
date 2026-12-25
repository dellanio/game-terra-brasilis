import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { UnitModelLibrary } from '../../src/render/UnitModels'
import { atlasPose } from '../../src/render/unitLooks'
import sheets from '../../assets/atlas/fichas.json'

const $ = (id) => document.getElementById(id)
const packed = document.getElementById('packed')
const embedded = packed ? JSON.parse(packed.textContent) : null
const source = embedded?.source ?? (await fetch('./docs/atlas/Atlas dos personagens.html').then((r) => r.text()))
const { p: roster } = JSON.parse(source.split('const D=')[1].split(',I=')[0])
if (embedded) {
  // URLs locais também permitem que o GLTFLoader funcione via file://.
  for (const [path, value] of Object.entries(embedded.files)) {
    const bytes = Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0))
    const type = path.endsWith('.png') ? 'image/png' : 'model/gltf-binary'
    embedded.files[path] = URL.createObjectURL(new Blob([bytes], { type }))
  }
  T.DefaultLoadingManager.setURLModifier((url) => embedded.files[url] ?? url)
  document.querySelector('header a').href = URL.createObjectURL(new Blob([source], { type: 'text/html;charset=utf-8' }))
  document.querySelector('header a:last-child').remove()
  packed.remove()
}
const urlFor = (url) => embedded?.files[url] ?? url
const lib = new UnitModelLibrary()
const scene = new T.Scene()
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 40)
const canvas = document.querySelector('canvas')
const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
const controls = new OrbitControls(camera, canvas)
controls.enablePan = false
controls.minZoom = 0.6
controls.maxZoom = 4
controls.maxPolarAngle = Math.PI * 0.6
const draw = () => renderer.render(scene, camera)
controls.addEventListener('change', draw)
const model = new T.Group()
scene.add(model, new T.HemisphereLight(0xfffaff, 0xffdcb0, 1.65))
for (const [x, y, z, i] of [
  [-4, 6, 5, 2.1],
  [3, 5, -4, 1.55],
]) {
  const lamp = new T.DirectionalLight(0xffefdb, i)
  lamp.position.set(x, y, z)
  scene.add(lamp)
}
new ResizeObserver(() => {
  const { clientWidth: w, clientHeight: h } = canvas
  renderer.setSize(w, h, false)
  const aspect = w / h
  camera.left = -Math.max(1, aspect)
  camera.right = -camera.left
  camera.top = Math.max(1, 1 / aspect)
  camera.bottom = -camera.top
  camera.updateProjectionMatrix()
  draw()
}).observe(canvas)

let shown,
  active,
  filtered = roster
const png = (p) => urlFor('./assets/concepts/' + p.k + '.png')
function present() {
  const t = lib.request(active.id)
  if (!t) {
    $('stats').textContent = 'Não foi possível abrir a malha.'
    return
  }
  const mesh = lib.instantiate(t)[0]
  // A versão de perto substitui a do tabuleiro assim que chega; pivô, escala e pintura são os mesmos.
  const near = $('level').value === 'perto' ? lib.requestNear(active.id) : null
  if (near) {
    mesh.geometry = near.geometry
    mesh.material = near.material
  }
  model.clear()
  model.add(mesh)
  model.scale.setScalar(1)
  model.position.set(0, 0, 0)
  // Mesmo ângulo da arte de referência ao lado
  model.rotation.y = atlasPose(active.id)
  const scale = 1.6 / Math.max(t.height, 2 * t.radius)
  model.scale.setScalar(scale)
  model.position.y = (-scale * t.height) / 2
  if (shown !== active.id) {
    shown = active.id
    const pitch = (sheets[active.k].inclinacao * Math.PI) / 180
    camera.position.set(0, 5.3 * Math.sin(pitch), 5.3 * Math.cos(pitch))
    camera.zoom = 1
    camera.updateProjectionMatrix()
  }
  controls.update()
  $('stats').textContent = (mesh.geometry.index.count / 3).toLocaleString('pt-BR') + ' triângulos · ' + active.id
  draw()
}
const refresh = (id) => {
  if (id === active.id) present()
}
lib.onModelReady = refresh
lib.onNearReady = refresh
$('level').onchange = () => present()
function select(p) {
  if (!p) return
  active = p
  location.hash = p.id
  $('category').textContent = [{ u: 'Unidades', h: 'Heróis', e: 'Encantados' }[p.g], p.gr].filter(Boolean).join('  /  ')
  $('name').textContent = p.n
  $('sub').textContent = [p.s, p.uf].filter(Boolean).join(' · ')
  $('art').src = $('png').href = png(p)
  $('art').alt = 'Conceito de ' + p.n
  $('png').download = p.k + '.png'
  $('glb').download = p.id + '.glb'
  $('glb').href = urlFor('./assets/units/atlas-perto/' + p.id + '.glb')
  $('list')
    .querySelectorAll('button')
    .forEach((btn) => btn.setAttribute('aria-current', String(btn.dataset.id === p.id)))
  model.clear()
  draw()
  $('stats').textContent = 'Carregando…'
  if (lib.request(p.id)) present()
}
const normalize = (str) =>
  str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
function filter() {
  const text = normalize($('query').value)
  filtered = roster.filter(
    (p) => (!$('type').value || p.g === $('type').value) && normalize([p.n, p.uf, p.s].join(' ')).includes(text),
  )
  $('count').textContent = filtered.length + ' de ' + roster.length
  $('list').replaceChildren(
    ...filtered.map((p) => {
      const button = document.createElement('button'),
        img = new Image()
      img.loading = 'lazy'
      img.src = png(p)
      img.alt = ''
      button.dataset.id = p.id
      button.append(img, p.n)
      button.onclick = () => {
        select(p)
        window.scrollTo(0, 0)
      }
      button.setAttribute('aria-current', String(active === p))
      return button
    }),
  )
  if (!filtered.includes(active)) select(filtered[0])
}
function move(d) {
  if (filtered.length) select(filtered[(filtered.indexOf(active) + d + filtered.length) % filtered.length])
}
$('query').oninput = filter
$('type').onchange = filter
$('prev').onclick = () => move(-1)
$('next').onclick = () => move(1)
window.onhashchange = () => {
  if (location.hash.slice(1) !== active.id) select(roster.find((p) => p.id === location.hash.slice(1)))
}
window.onkeydown = (e) => {
  if (e.target.matches('input,select')) return
  if (e.key === 'ArrowRight') move(1)
  if (e.key === 'ArrowLeft') move(-1)
}
select(roster.find((p) => p.id === (location.hash.slice(1) || 'u-guerreiro_borduna')) || roster[0])
filter()
