import './styles/main.css'
import { h, render } from 'preact'
import { SceneManager } from './render/SceneManager'
import type { AssetManifest } from './render/EntityRenderer'
import { App } from './ui/App'
import type { DebugBridge } from './ui/App'

declare global {
  interface Window {
    __pindorama?: DebugBridge
  }
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement | null
  const uiRoot = document.getElementById('ui')
  if (!canvas || !uiRoot) {
    throw new Error('Elementos #game e #ui não encontrados no documento.')
  }

  const scene = new SceneManager(canvas, {
    onHexClick: () => {},
  })

  try {
    const res = await fetch('./assets/manifest.json')
    if (res.ok) {
      const manifest = (await res.json()) as AssetManifest
      scene.setManifest(manifest)
    }
  } catch {
    // Fallback procedural automático
  }

  scene.start()

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  }

  render(
    h(App, {
      scene,
      onExposeDebug: bridge => {
        window.__pindorama = bridge
      },
    }),
    uiRoot,
  )
}

boot().catch(err => {
  console.error(err)
  const ui = document.getElementById('ui')
  if (ui) {
    ui.innerHTML = `<div class="panel-paper" style="margin:24px;padding:16px">Erro ao iniciar Pindorama: ${String(err)}</div>`
  }
})
