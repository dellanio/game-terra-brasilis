import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

// Mantém a galeria portátil fora do pacote distribuído pelo jogo.
const source = readFileSync('docs/atlas/Atlas dos personagens.html', 'utf8')
const { p } = JSON.parse(source.split('const D=')[1].split(',I=')[0])
const files = {}
for (const item of p) {
  const png = './assets/concepts/' + item.k + '.png'
  const glb = './assets/units/atlas/' + item.id + '.glb'
  files[png] = readFileSync(png, 'base64')
  files[glb] = readFileSync('public/' + glb, 'base64')
}
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    target: 'es2022',
    minify: true,
    lib: { entry: 'scripts/atlas/gallery.js', formats: ['es'] },
  },
})
const js = result[0].output.find((chunk) => chunk.isEntry).code
const data = JSON.stringify({ source, files }).replaceAll('<', '\\u003c')
const html = readFileSync('atlas.html', 'utf8').replace(
  /<script type="module" src="\.\/scripts\/atlas\/gallery\.js"><\/script>/,
  () => '<script id="packed" type="application/json">' + data + '</script><script type="module">' + js + '</script>',
)
mkdirSync('shots', { recursive: true })
writeFileSync('shots/atlas-3d.html', html)
console.log('shots/atlas-3d.html', p.length, 'peças')
