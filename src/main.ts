import './styles/main.css'
import { h, render } from 'preact'
import { SceneManager } from './render/SceneManager'
import type { AssetManifest } from './render/EntityRenderer'
import { applyColorblindAttribute, loadSettings } from './storage/settings'
import { App } from './ui/App'
import type { DebugBridge } from './ui/App'
import { ErrorBoundary } from './ui/ErrorBoundary'

declare global {
  interface Window {
    __terraBrasilis?: DebugBridge
    /** Só em desenvolvimento: cena 3D para montar capturas e depurar */
    __scene?: SceneManager
  }
}

const APP_DOCUMENT_TITLE = 'Terra Brasilis — Guerra dos Estados'

function isLocalDevOrigin(): boolean {
  return (
    import.meta.env.DEV ||
    location.hostname === '127.0.0.1' ||
    location.hostname === 'localhost'
  )
}

function syncServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return
  if (isLocalDevOrigin()) {
    navigator.serviceWorker
      .getRegistrations()
      .then(regs => Promise.all(regs.map(r => r.unregister())))
      .catch(() => {})
    if ('caches' in window) {
      caches
        .keys()
        .then(keys =>
          Promise.all(
            keys
              .filter(key => /pindorama|terra-brasilis/i.test(key))
              .map(key => caches.delete(key)),
          ),
        )
        .catch(() => {})
    }
    return
  }
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}

document.title = APP_DOCUMENT_TITLE

async function boot(): Promise<void> {
  document.title = APP_DOCUMENT_TITLE
  const canvas = document.getElementById('game') as HTMLCanvasElement | null
  const uiRoot = document.getElementById('ui')
  if (!canvas || !uiRoot) {
    throw new Error('Elementos #game e #ui não encontrados no documento.')
  }

  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
  if (!gl) {
    throw new Error(
      'Seu navegador ou placa gráfica não suporta WebGL 2. Ative a aceleração por hardware nas configurações do navegador para jogar Terra Brasilis em 3D.',
    )
  }

  const initialSettings = loadSettings()
  applyColorblindAttribute(initialSettings.colorblindMode)

  const scene = new SceneManager(canvas, {
    onHexClick: () => {},
  })
  scene.setQuality(initialSettings.graphicsQuality)
  scene.setAnimationSpeed(initialSettings.animationSpeed)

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
  if (import.meta.env.DEV) window.__scene = scene

  syncServiceWorker()

  render(
    h(
      ErrorBoundary,
      null,
      h(App, {
        scene,
        onExposeDebug: bridge => {
          window.__terraBrasilis = bridge
        },
      }),
    ),
    uiRoot,
  )

  const loader = document.getElementById('boot-loader')
  if (loader) {
    loader.classList.add('boot-loader-hidden')
    window.setTimeout(() => loader.remove(), 350)
  }
}

boot().catch(err => {
  console.error(err)
  document.getElementById('boot-loader')?.remove()
  const ui = document.getElementById('ui')
  if (ui) {
    ui.innerHTML = `<div class="modal-backdrop"><div class="panel-paper modal-card" style="max-width:480px"><h2>Não foi possível iniciar o mapa 3D</h2><p style="font-size:0.88rem;line-height:1.45">${String(err)}</p><button class="btn btn-primary" onclick="location.reload()">Tentar novamente</button></div></div>`
  }
})
