import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from 'playwright'

// Mantém a galeria portátil fora do pacote distribuído pelo jogo.
const source = readFileSync('docs/atlas/Atlas dos personagens.html', 'utf8')
const { p } = JSON.parse(source.split('const D=')[1].split(',I=')[0])
const files = {}
// As referências entram no arquivo como WebP para caber no limite do repositório; os PNG não são alterados.
const browser = await chromium.launch()
const page = await browser.newPage()
const webp = (png) =>
  page.evaluate(async (src) => {
    const image = Object.assign(new Image(), { src: 'data:image/png;base64,' + src })
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL('image/webp', 0.9).split(',')[1]
  }, png)
for (const item of p) {
  const png = './assets/concepts/' + item.k + '.png'
  files[png] = await webp(readFileSync(png, 'base64'))
  for (const dir of ['atlas', 'atlas-perto']) {
    const glb = `./assets/units/${dir}/${item.id}.glb`
    files[glb] = readFileSync('public/' + glb, 'base64')
  }
}
await browser.close()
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
