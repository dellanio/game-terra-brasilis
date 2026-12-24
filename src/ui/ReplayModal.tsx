import { Glyph } from './ArtIcons'
import { useEffect, useRef, useState } from 'preact/hooks'
import { axialToWorld, exportReplayPayload } from '../core'
import type { GameData, GameState } from '../core'
import { DialogModal } from './DialogModal'

interface ReplayModalProps {
  state: GameState
  data: GameData
  onClose: () => void
}

export function ReplayModal({ state, data, onClose }: ReplayModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const snapshots = state.replay.length > 0
    ? state.replay
    : [{
        turn: state.turn,
        owners: Object.fromEntries(
          Object.entries(state.tiles)
            .filter(([, t]) => t.ownerId)
            .map(([k, t]) => [k, t.ownerId!]),
        ),
        scores: Object.fromEntries(state.players.map(p => [p.id, p.score])),
        highlight: 'Estado final',
      }]

  const [frameIdx, setFrameIdx] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [exportStatus, setExportStatus] = useState<string | null>(null)

  const playerColors: Record<string, string> = {}
  for (const p of state.players) {
    playerColors[p.id] = data.tribes[p.tribeId]?.primaryColor ?? '#3b6ea5'
  }

  // Avança quadros para cobrir toda a partida em ~12–20 segundos
  useEffect(() => {
    if (!playing || snapshots.length <= 1) return
    const msPerFrame = Math.max(120, Math.min(450, Math.round(16000 / snapshots.length)))
    const timer = window.setInterval(() => {
      setFrameIdx(prev => (prev + 1 >= snapshots.length ? 0 : prev + 1))
    }, msPerFrame)
    return () => clearInterval(timer)
  }, [playing, snapshots.length])

  // Desenha o quadro atual no canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const snap = snapshots[frameIdx] ?? snapshots[snapshots.length - 1]!

    ctx.fillStyle = '#0d0a08'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const tiles = Object.values(state.tiles)
    if (tiles.length === 0) return

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    const coords = tiles.map(t => {
      const w = axialToWorld(t, 1)
      if (w.x < minX) minX = w.x
      if (w.x > maxX) maxX = w.x
      if (w.z < minZ) minZ = w.z
      if (w.z > maxZ) maxZ = w.z
      return { tile: t, x: w.x, z: w.z, key: `${t.q},${t.r}` }
    })

    const pad = 28
    const spanX = Math.max(1, maxX - minX)
    const spanZ = Math.max(1, maxZ - minZ)
    const scale = Math.min((canvas.width - pad * 2) / spanX, (canvas.height - pad * 2 - 42) / spanZ)
    const ox = (canvas.width - spanX * scale) / 2 - minX * scale
    const oz = (canvas.height - 42 - spanZ * scale) / 2 - minZ * scale + 32
    const r = Math.max(3, scale * 0.92)

    for (const item of coords) {
      const ownerId = snap.owners[item.key]
      const biome = data.biomes[item.tile.biome]
      ctx.fillStyle = ownerId
        ? (playerColors[ownerId] ?? '#4c956c')
        : item.tile.biome === 'agua'
          ? '#246a82'
          : (biome?.palette.primary ?? '#6a8e4e')
      const cx = item.x * scale + ox
      const cz = item.z * scale + oz
      ctx.beginPath()
      for (let i = 0; i < 6; i += 1) {
        const ang = (Math.PI / 180) * (60 * i - 30)
        const px = cx + r * Math.cos(ang)
        const py = cz + r * Math.sin(ang)
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
      if (ownerId) {
        ctx.strokeStyle = 'rgba(255,248,220,0.45)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      }
    }

    // Cabeçalho sobreposto no quadro para exportação de vídeo
    ctx.fillStyle = '#17110d'
    ctx.fillRect(0, 0, canvas.width, 30)
    ctx.fillStyle = '#f4e9d2'
    ctx.font = '700 14px "Alegreya Sans", sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(`Turno ${snap.turn} de ${state.maxTurns}`, 12, 20)
    if (snap.highlight) {
      ctx.fillStyle = '#ecc468'
      ctx.font = '500 14px "Alegreya Sans", sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(snap.highlight.slice(0, 64), canvas.width - 12, 20)
    }
  }, [frameIdx, state, snapshots, data])

  function handleExportJson() {
    const payload = exportReplayPayload(state)
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `terra-brasilis-replay-${state.seed}.json`
    a.click()
    URL.revokeObjectURL(url)
    setExportStatus('Arquivo do replay salvo.')
  }

  async function handleExportVideo() {
    const canvas = canvasRef.current
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setExportStatus('Este navegador não grava vídeo; salve o arquivo do replay.')
      return
    }
    try {
      setPlaying(false)
      setExportStatus('Gravando vídeo…')
      const stream = canvas.captureStream(20)
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm'
      const recorder = new MediaRecorder(stream, { mimeType })
      const chunks: Blob[] = []
      recorder.ondataavailable = e => {
        if (e.data.size > 0) chunks.push(e.data)
      }
      const done = new Promise<Blob>(resolve => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }))
      })
      recorder.start()
      for (let i = 0; i < snapshots.length; i += 1) {
        setFrameIdx(i)
        await new Promise(r => setTimeout(r, 90))
      }
      await new Promise(r => setTimeout(r, 300))
      recorder.stop()
      const blob = await done
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `terra-brasilis-replay-${state.seed}.webm`
      a.click()
      URL.revokeObjectURL(url)
      setExportStatus('Vídeo salvo.')
    } catch {
      setExportStatus('Este navegador não grava vídeo; salve o arquivo do replay.')
    }
  }

  const currentSnap = snapshots[frameIdx] ?? snapshots[0]!

  return (
    <DialogModal id="modal-replay" labelledBy="modal-replay-title" onClose={onClose}>
        <div class="modal-head">
          <h2 id="modal-replay-title">Replay da partida</h2>
          <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}><Glyph name="close" size={18} /></button>
        </div>
        <canvas
          ref={canvasRef}
          width={620}
          height={360}
          class="replay-frame"
        />
        <div class="replay-bar">
          <button type="button" class="btn" onClick={() => setPlaying(p => !p)}>
            {playing ? 'Pausar' : 'Reproduzir'}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(0, snapshots.length - 1)}
            value={frameIdx}
            onInput={e => {
              setPlaying(false)
              setFrameIdx(Number((e.target as HTMLInputElement).value))
            }}
            aria-label="Turno do replay"
          />
          <span class="num-tabular">Turno {currentSnap.turn}</span>
        </div>
        <div class="online-actions">
          <button class="btn btn-gold" onClick={() => void handleExportVideo()}>
            Salvar vídeo
          </button>
          <button class="btn" onClick={handleExportJson}>
            Salvar arquivo do replay
          </button>
        </div>
        {exportStatus && <p class="modal-note" role="status">{exportStatus}</p>}
    </DialogModal>
  )
}
