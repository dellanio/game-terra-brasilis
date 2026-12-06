import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

describe('Título da aba do navegador e cache PWA', () => {
  it('index.html usa título Terra Brasilis sem Pindorama', () => {
    const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8')
    const titleMatch = html.match(/<title>([^<]*)<\/title>/i)
    expect(titleMatch?.[1]).toBe('Terra Brasilis — Guerra dos Estados')
    expect(html.toLowerCase()).not.toContain('pindorama')
  })

  it('manifest.webmanifest e manus-webdev.json não contêm Pindorama', () => {
    const manifest = readFileSync(resolve(ROOT, 'public/manifest.webmanifest'), 'utf8')
    const webdev = readFileSync(resolve(ROOT, 'manus-webdev.json'), 'utf8')
    expect(manifest.toLowerCase()).not.toContain('pindorama')
    expect(webdev.toLowerCase()).not.toContain('pindorama')
  })

  it('src/main.ts sincroniza document.title e desregistra SW antigo em dev/localhost', () => {
    const mainTs = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8')
    expect(mainTs).toContain("const APP_DOCUMENT_TITLE = 'Terra Brasilis — Guerra dos Estados'")
    expect(mainTs).toContain('document.title = APP_DOCUMENT_TITLE')
    expect(mainTs).toContain('r.unregister()')
    expect(mainTs).toContain('caches.delete(key)')
  })

  it('public/sw.js usa versão de cache atualizada e network-first para navegações HTML', () => {
    const sw = readFileSync(resolve(ROOT, 'public/sw.js'), 'utf8')
    expect(sw).toContain("const CACHE_NAME = 'terra-brasilis-pwa-v3'")
    expect(sw).toContain("event.request.mode === 'navigate'")
    expect(sw.toLowerCase()).not.toContain('pindorama')
  })
})
