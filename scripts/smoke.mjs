import { createServer } from 'node:http'
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, extname, resolve } from 'node:path'
import { chromium } from 'playwright'

const distDir = resolve('dist')
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
}

const server = createServer((req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0]
  let filePath = join(distDir, urlPath === '/' ? 'index.html' : urlPath)
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = join(distDir, 'index.html')
  }
  try {
    const body = readFileSync(filePath)
    const mime = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
    res.writeHead(200, { 'Content-Type': mime })
    res.end(body)
  } catch (err) {
    res.writeHead(404)
    res.end(String(err))
  }
})

let browser
const guard = setTimeout(() => fail('timed out'), 120_000)

function cleanup() {
  clearTimeout(guard)
  try { server.close() } catch {}
}

async function fail(msg) {
  console.error(`smoke: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}

try {
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', () => resolveListen())
  })
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 4173
  const url = `http://127.0.0.1:${port}/`

  const args = ['--ignore-gpu-blocklist']
  browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }))
  const errors = []

  // Desktop 1366x768
  const desktop = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'pt-BR' })
  const page = await desktop.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))

  const t0 = Date.now()
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-screen="title"]', { timeout: 25_000 })
  const loadMs = Date.now() - t0
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${out}/01-title.png` })

  await page.click('[data-action="play"]')
  await page.waitForSelector('[data-screen="hud"]', { timeout: 15_000 })
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${out}/02-hud-desktop.png` })

  const beforeTurn = await page.evaluate(() => window.__pindorama?.getState()?.turn ?? 0)
  await page.click('[data-action="end-turn"]')
  await page.waitForTimeout(450)
  await page.click('[data-action="end-turn"]')
  await page.waitForTimeout(450)
  const afterTurn = await page.evaluate(() => window.__pindorama?.getState()?.turn ?? 0)
  if (!(afterTurn >= beforeTurn + 2)) {
    throw new Error(`Turno não avançou com IA (antes=${beforeTurn}, depois=${afterTurn})`)
  }

  // Testar salvamento e carregamento exato em IndexedDB no navegador
  const savedSnap = await page.evaluate(async () => {
    const st = window.__pindorama?.getState()
    await window.__pindorama?.saveNow('smoke_slot', 'Smoke Save')
    return JSON.stringify(st)
  })
  const loadedSnap = await page.evaluate(async () => {
    const ok = await window.__pindorama?.loadNow('smoke_slot')
    if (!ok) return null
    return JSON.stringify(window.__pindorama?.getState())
  })
  if (savedSnap !== loadedSnap) {
    throw new Error('Estado carregado do IndexedDB difere do estado salvo!')
  }

  // M8: Testar Enciclopédia via atalho 'h' e fechar via 'Escape'
  await page.keyboard.press('h')
  await page.waitForSelector('[aria-label="Enciclopédia Pindorama-pédia"]', { timeout: 5_000 })
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/04-encyclopedia.png` })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)

  // M8: Testar Opções via atalho 'o' e alternar modo de daltonismo
  await page.keyboard.press('o')
  await page.waitForSelector('[aria-label="Opções do jogo"]', { timeout: 5_000 })
  await page.selectOption('[data-control="colorblind-select"]', 'deuteranopia')
  await page.waitForFunction(() => document.documentElement.dataset.colorblind === 'deuteranopia', null, { timeout: 3_000 })
  await page.selectOption('[data-control="colorblind-select"]', 'padrao')
  await page.waitForFunction(() => document.documentElement.dataset.colorblind === 'padrao', null, { timeout: 3_000 })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)

  const fps = await page.evaluate(() => window.__pindorama?.getFps() ?? 0)
  console.log(`smoke: desktop OK (carga ${loadMs}ms, turno ${beforeTurn} -> ${afterTurn}, save/load OK, enciclopédia/opções/teclado OK, fps ~${fps})`)
  await desktop.close()

  // Celular vertical 390x844
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
  })
  const mPage = await mobile.newPage()
  mPage.on('console', m => m.type() === 'error' && errors.push(m.text()))
  mPage.on('pageerror', e => errors.push(String(e)))
  await mPage.goto(url, { waitUntil: 'domcontentloaded' })
  await mPage.waitForSelector('[data-screen="title"]', { timeout: 20_000 })
  await mPage.tap('[data-action="play"]')
  await mPage.waitForSelector('[data-screen="hud"]', { timeout: 15_000 })
  await mPage.waitForTimeout(800)
  const mFps = await mPage.evaluate(() => window.__pindorama?.getFps() ?? 0)
  await mPage.screenshot({ path: `${out}/03-hud-mobile.png` })
  console.log(`smoke: mobile OK (390x844, fps ~${mFps})`)
  await mobile.close()

  if (errors.length) {
    throw new Error(`console/network errors:\n  ${errors.join('\n  ')}`)
  }

  await browser.close()
  cleanup()
  console.log(`smoke: OK — screenshots salvos em ${out}/`)
} catch (err) {
  await fail(err?.message ?? String(err))
}
