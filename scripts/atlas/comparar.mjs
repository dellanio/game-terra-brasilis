// Pranchas "referência | render anterior | render novo", todas no ângulo da referência,
// e pranchas "volta" com frente, perfis, costas e alto.
// Uso: ANTES=<pasta com os GLB anteriores> node scripts/atlas/comparar.mjs   (sobe o Vite sozinho)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const before = process.env.ANTES
const out = process.env.SAIDA ?? 'docs/atlas/comparacoes'
const only = process.argv.slice(2)
const sheets = JSON.parse(readFileSync('assets/atlas/fichas.json', 'utf8'))
const ids = Object.keys(sheets).filter((id) => !only.length || only.includes(id))
mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 4317, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
page.on('pageerror', (e) => console.error(e.message))
await page.route('**/antes/*.glb', (route) =>
  route.fulfill({ body: readFileSync(`${before}/${route.request().url().split('/').pop()}`), contentType: 'model/gltf-binary' }),
)
await page.goto('http://127.0.0.1:4317/scripts/atlas/comparar.html')
await page.waitForFunction(() => window.pronto)
const chunk = 12
for (let i = 0; i < ids.length; i += chunk) {
  const part = ids.slice(i, i + chunk)
  const url = await page.evaluate(([list, old]) => window.prancha(list, old), [part.map((id) => ({ id, ...sheets[id] })), !!before])
  const file = `${out}/prancha-${String(i / chunk + 1).padStart(2, '0')}.webp`
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
  console.log(file, part.join(' '))
}
for (let i = 0; i < ids.length; i += 26) {
  const part = ids.slice(i, i + 26)
  const url = await page.evaluate((list) => window.volta(list), part.map((id) => ({ id, ...sheets[id] })))
  const file = `${out}/volta-${String(i / 26 + 1).padStart(2, '0')}.webp`
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
  console.log(file)
}
if (!only.length) {
  const url = await page.evaluate((list) => window.conjunto(list), ids.map((id) => ({ id, ...sheets[id] })))
  writeFileSync('docs/atlas/miniaturas.png', Buffer.from(url.split(',')[1], 'base64'))
}
await browser.close()
await server.close()
