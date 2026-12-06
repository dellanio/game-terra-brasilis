import { useMemo, useRef, useState } from 'preact/hooks'
import { axialToWorld, coordKey, hexNeighbors, worldToAxial } from '../core'
import type { AxialCoord, GameData, GameState } from '../core'
import { AzulejoCorner } from './ArtIcons'

export interface CameraViewBounds {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

export interface MinimapProps {
  state: GameState
  viewerPlayerId: string
  data: GameData
  onFocus: (coord: AxialCoord) => void
  cameraBounds?: CameraViewBounds | null
  isMobileOverlay?: boolean
}

const HEX_POLY_RADIUS = 0.98
const HEX_UNIT_OFFSETS: ReadonlyArray<readonly [number, number]> = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 180) * (60 * i - 90)
  return [Math.cos(angle) * HEX_POLY_RADIUS, Math.sin(angle) * HEX_POLY_RADIUS] as const
})

// Arestas correspondentes a HEX_DIRECTIONS (0:Leste, 1:NE, 2:NO, 3:Oeste, 4:SO, 5:SE)
// Vértices de topo pontudo: 0=Topo(-90°), 1=NE(-30°), 2=SE(30°), 3=Base(90°), 4=SO(150°), 5=NO(210°)
const DIR_TO_EDGE: ReadonlyArray<readonly [number, number]> = [
  [1, 2], // 0: Leste
  [0, 1], // 1: Nordeste
  [5, 0], // 2: Noroeste
  [4, 5], // 3: Oeste
  [3, 4], // 4: Sudoeste
  [2, 3], // 5: Sudeste
]

function hexPointsAt(cx: number, cz: number): string {
  return HEX_UNIT_OFFSETS.map(([dx, dz]) => `${(cx + dx).toFixed(2)},${(cz + dz).toFixed(2)}`).join(' ')
}

export function Minimap({
  state,
  viewerPlayerId,
  data,
  onFocus,
  cameraBounds,
  isMobileOverlay = false,
}: MinimapProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const draggingRef = useRef(false)
  const keyboardFocusRef = useRef<AxialCoord | null>(null)
  const [crosshair, setCrosshair] = useState<{ x: number; y: number } | null>(null)

  const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
  const tiles = Object.values(state.tiles)

  const { projected, vbX, vbY, vbW, vbH, exploredPct, borderSegments } = useMemo(() => {
    if (!viewer || tiles.length === 0) {
      return {
        projected: [] as Array<{ tile: (typeof tiles)[number]; x: number; z: number }>,
        vbX: 0,
        vbY: 0,
        vbW: 10,
        vbH: 10,
        exploredPct: 0,
        borderSegments: [] as Array<{ x1: number; y1: number; x2: number; y2: number; fog: number }>,
      }
    }

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    let exploredCount = 0

    const proj = tiles.map(tile => {
      const p = axialToWorld(tile, 1)
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.z < minZ) minZ = p.z
      if (p.z > maxZ) maxZ = p.z
      if ((viewer.fog[coordKey(tile)] ?? 0) > 0) exploredCount += 1
      return { tile, x: p.x, z: p.z }
    })

    // Fronteiras externas de cada território para garantir contraste mesmo em facções escuras (PB, SP)
    const segs: Array<{ x1: number; y1: number; x2: number; y2: number; fog: number }> = []
    for (const { tile, x, z } of proj) {
      const fog = viewer.fog[coordKey(tile)] ?? 0
      if (fog <= 0 || !tile.ownerId) continue
      const neighbors = hexNeighbors(tile)
      for (let d = 0; d < neighbors.length; d += 1) {
        const nbTile = state.tiles[coordKey(neighbors[d]!)]
        if (!nbTile || nbTile.ownerId !== tile.ownerId) {
          const [vA, vB] = DIR_TO_EDGE[d]!
          const [ax, az] = HEX_UNIT_OFFSETS[vA]!
          const [bx, bz] = HEX_UNIT_OFFSETS[vB]!
          segs.push({
            x1: x + ax,
            y1: z + az,
            x2: x + bx,
            y2: z + bz,
            fog,
          })
        }
      }
    }

    const pad = 1.5
    return {
      projected: proj,
      vbX: minX - pad,
      vbY: minZ - pad,
      vbW: Math.max(4, maxX - minX + pad * 2),
      vbH: Math.max(4, maxZ - minZ + pad * 2),
      exploredPct: Math.round((exploredCount / Math.max(1, tiles.length)) * 100),
      borderSegments: segs,
    }
  }, [state.tiles, tiles, viewer])

  if (!viewer || tiles.length === 0) return null

  // Combates ocorridos no turno atual (marca X em lacre 500 por 1 turno)
  const battleCoords = useMemo(() => {
    const seen = new Set<string>()
    const out: Array<{ key: string; x: number; z: number }> = []
    for (const entry of state.log) {
      if (entry.turn !== state.turn || entry.kind !== 'battle' || !entry.coord) continue
      const k = coordKey(entry.coord)
      if (seen.has(k) || (viewer.fog[k] ?? 0) <= 0) continue
      seen.add(k)
      const p = axialToWorld(entry.coord, 1)
      out.push({ key: k, x: p.x, z: p.z })
    }
    return out
  }, [state.log, state.turn, viewer.fog])

  const capitalCoord: AxialCoord = useMemo(() => {
    const cap =
      Object.values(state.cities).find(c => c.ownerId === viewer.id && c.isCapital) ??
      Object.values(state.cities).find(c => c.ownerId === viewer.id)
    if (cap) return cap.coord
    const firstUnit = Object.values(state.units).find(u => u.ownerId === viewer.id)
    if (firstUnit) return firstUnit.coord
    return { q: projected[0]!.tile.q, r: projected[0]!.tile.r }
  }, [state.cities, state.units, viewer.id, projected])

  const findNearestTile = (target: AxialCoord): AxialCoord => {
    if (state.tiles[coordKey(target)]) return target
    const tp = axialToWorld(target, 1)
    let best = projected[0]!.tile
    let bestDist = Infinity
    for (const { tile, x, z } of projected) {
      const dx = x - tp.x
      const dz = z - tp.z
      const d = dx * dx + dz * dz
      if (d < bestDist) {
        bestDist = d
        best = tile
      }
    }
    return { q: best.q, r: best.r }
  }

  const clientToViewBox = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    // Compensa preserveAspectRatio="xMidYMid meet"
    const scale = Math.min(rect.width / vbW, rect.height / vbH)
    const renderedW = vbW * scale
    const renderedH = vbH * scale
    const offsetX = rect.left + (rect.width - renderedW) / 2
    const offsetY = rect.top + (rect.height - renderedH) / 2
    const x = vbX + (clientX - offsetX) / scale
    const y = vbY + (clientY - offsetY) / scale
    return {
      x: Math.max(vbX, Math.min(vbX + vbW, x)),
      y: Math.max(vbY, Math.min(vbY + vbH, y)),
    }
  }

  const focusAtClientPoint = (clientX: number, clientY: number) => {
    const pt = clientToViewBox(clientX, clientY)
    if (!pt) return
    const axial = findNearestTile(worldToAxial(pt.x, pt.y, 1))
    keyboardFocusRef.current = axial
    onFocus(axial)
  }

  const handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    draggingRef.current = true
    const svg = svgRef.current
    if (svg && typeof svg.setPointerCapture === 'function') {
      try {
        svg.setPointerCapture(e.pointerId)
      } catch {
        // Ignora captura indisponível em ambientes sintéticos
      }
    }
    focusAtClientPoint(e.clientX, e.clientY)
  }

  const handlePointerMove = (e: PointerEvent) => {
    const pt = clientToViewBox(e.clientX, e.clientY)
    setCrosshair(pt)
    if (draggingRef.current) {
      focusAtClientPoint(e.clientX, e.clientY)
    }
  }

  const handlePointerUp = (e: PointerEvent) => {
    draggingRef.current = false
    const svg = svgRef.current
    if (svg && typeof svg.releasePointerCapture === 'function') {
      try {
        svg.releasePointerCapture(e.pointerId)
      } catch {
        // Ignora
      }
    }
  }

  const handlePointerLeave = () => {
    draggingRef.current = false
    setCrosshair(null)
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    const step = 3
    let dq = 0
    let dr = 0
    if (e.key === 'ArrowRight') {
      dq = step
    } else if (e.key === 'ArrowLeft') {
      dq = -step
    } else if (e.key === 'ArrowUp') {
      dr = -step
      dq = Math.round(step / 2)
    } else if (e.key === 'ArrowDown') {
      dr = step
      dq = -Math.round(step / 2)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      keyboardFocusRef.current = capitalCoord
      onFocus(capitalCoord)
      return
    } else {
      return
    }

    e.preventDefault()
    e.stopPropagation()
    const baseCoord = keyboardFocusRef.current
      ?? (cameraBounds
        ? worldToAxial((cameraBounds.minX + cameraBounds.maxX) / 2, (cameraBounds.minZ + cameraBounds.maxZ) / 2, 1)
        : capitalCoord)
    const nextCoord = findNearestTile({ q: baseCoord.q + dq, r: baseCoord.r + dr })
    keyboardFocusRef.current = nextCoord
    onFocus(nextCoord)
  }

  return (
    <div class={`minimap-wrap ${isMobileOverlay ? 'is-mobile-overlay' : ''}`}>
      <div class={isMobileOverlay ? 'minimap-mobile-body' : 'panel-paper minimap-box'} aria-label="Moldura do minimapa">
        {!isMobileOverlay && (
          <>
            <AzulejoCorner position="tl" size={14} />
            <AzulejoCorner position="tr" size={14} />
            <AzulejoCorner position="bl" size={14} />
            <AzulejoCorner position="br" size={14} />
          </>
        )}
        <div class="minimap-frieze" aria-hidden="true" />
        <svg
          ref={svgRef}
          class="minimap-svg"
          role="application"
          tabindex={0}
          aria-label="Minimapa. Setas movem a câmera, Enter centraliza na capital"
          data-hint="Minimapa Interativo|Clique ou arraste para mover a câmera. Pelo teclado: setas movem 3 hexes e Enter centraliza na capital."
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerLeave}
          onPointerLeave={handlePointerLeave}
          onKeyDown={handleKeyDown}
        >
          {projected.map(({ tile, x, z }) => {
            const k = coordKey(tile)
            const fog = viewer.fog[k] ?? 0
            // Não explorado: pergaminho #e6d4b1 a 12% sobre jacarandá 950
            let fill = '#e6d4b1'
            let opacity = 0.12
            let stroke = 'none'
            let strokeWidth = 0
            if (fog > 0) {
              fill = data.biomes[tile.biome]?.palette.primary ?? '#4b7a40'
              if (tile.ownerId) {
                const owner = state.players.find(p => p.id === tile.ownerId)
                const tribe = owner ? data.tribes[owner.tribeId] : null
                if (tribe) {
                  fill = tribe.primaryColor
                  // Contorno velino sutil nos hexes de facção para legibilidade em cores escuras (PB, SP)
                  stroke = 'rgba(244, 233, 210, 0.34)'
                  strokeWidth = 0.09
                }
              }
              opacity = fog === 1 ? 0.65 : 1
            }
            return (
              <polygon
                key={k}
                points={hexPointsAt(x, z)}
                fill={fill}
                fill-opacity={opacity}
                stroke={stroke}
                stroke-width={strokeWidth}
              />
            )
          })}

          {/* Anel de fronteira de facção (tinta + velino) — destaca PB, SP e demais estados sobre jacarandá */}
          {borderSegments.length > 0 && (
            <g class="minimap-faction-borders" pointer-events="none">
              {borderSegments.map((s, idx) => (
                <line
                  key={`b-ink-${idx}`}
                  x1={s.x1.toFixed(2)}
                  y1={s.y1.toFixed(2)}
                  x2={s.x2.toFixed(2)}
                  y2={s.y2.toFixed(2)}
                  stroke="#140c07"
                  stroke-width={0.34}
                  stroke-linecap="round"
                  stroke-opacity={s.fog === 2 ? 0.92 : 0.6}
                />
              ))}
              {borderSegments.map((s, idx) => (
                <line
                  key={`b-vel-${idx}`}
                  x1={s.x1.toFixed(2)}
                  y1={s.y1.toFixed(2)}
                  x2={s.x2.toFixed(2)}
                  y2={s.y2.toFixed(2)}
                  stroke="#f4e9d2"
                  stroke-width={0.18}
                  stroke-linecap="round"
                  stroke-opacity={s.fog === 2 ? 0.92 : 0.62}
                />
              ))}
            </g>
          )}

          {/* Cidades: quadrado #fff7e2 com contorno duplo da facção + anel velino */}
          {Object.values(state.cities).map(city => {
            const fog = viewer.fog[coordKey(city.coord)] ?? 0
            if (fog === 0) return null
            const p = axialToWorld(city.coord, 1)
            const owner = state.players.find(pl => pl.id === city.ownerId)
            const tribe = owner ? data.tribes[owner.tribeId] : null
            return (
              <g key={city.id} pointer-events="none">
                <rect
                  x={p.x - 0.85}
                  y={p.z - 0.85}
                  width={1.7}
                  height={1.7}
                  fill="none"
                  stroke="#f4e9d2"
                  stroke-width={0.22}
                />
                <rect
                  x={p.x - 0.65}
                  y={p.z - 0.65}
                  width={1.3}
                  height={1.3}
                  fill="#fff7e2"
                  stroke={tribe?.primaryColor ?? '#140c07'}
                  stroke-width={0.36}
                />
              </g>
            )
          })}

          {/* Presentes de exploração descobertos: losango dourado brilhante */}
          {Object.values(state.mapGifts ?? {}).map(gift => {
            const fog = viewer.fog[coordKey(gift.coord)] ?? 0
            if (fog === 0) return null
            const p = axialToWorld(gift.coord, 1)
            const s = 0.56
            const pts = `${p.x.toFixed(2)},${(p.z - s).toFixed(2)} ${(p.x + s).toFixed(2)},${p.z.toFixed(2)} ${p.x.toFixed(2)},${(p.z + s).toFixed(2)} ${(p.x - s).toFixed(2)},${p.z.toFixed(2)}`
            return (
              <polygon
                key={gift.id}
                points={pts}
                fill="#ffd166"
                stroke="#140c07"
                stroke-width={0.22}
                pointer-events="none"
              />
            )
          })}

          {/* Unidades: círculo com cor secundária e anel de tinta + velino */}
          {Object.values(state.units).map(u => {
            const fog = viewer.fog[coordKey(u.coord)] ?? 0
            if (fog < 2 && u.ownerId !== viewer.id) return null
            const p = axialToWorld(u.coord, 1)
            const owner = state.players.find(pl => pl.id === u.ownerId)
            const tribe = owner ? data.tribes[owner.tribeId] : null
            return (
              <circle
                key={u.id}
                cx={p.x}
                cy={p.z}
                r={0.48}
                fill={tribe?.secondaryColor ?? '#e0564c'}
                stroke="#140c07"
                stroke-width={0.2}
                pointer-events="none"
              />
            )
          })}

          {/* Marca X de combate do turno atual */}
          {battleCoords.map(b => (
            <g key={`battle-${b.key}`} pointer-events="none">
              <line x1={b.x - 0.7} y1={b.z - 0.7} x2={b.x + 0.7} y2={b.z + 0.7} stroke="#140c07" stroke-width={0.48} stroke-linecap="round" />
              <line x1={b.x + 0.7} y1={b.z - 0.7} x2={b.x - 0.7} y2={b.z + 0.7} stroke="#140c07" stroke-width={0.48} stroke-linecap="round" />
              <line x1={b.x - 0.7} y1={b.z - 0.7} x2={b.x + 0.7} y2={b.z + 0.7} stroke="#e0564c" stroke-width={0.26} stroke-linecap="round" />
              <line x1={b.x + 0.7} y1={b.z - 0.7} x2={b.x - 0.7} y2={b.z + 0.7} stroke="#e0564c" stroke-width={0.26} stroke-linecap="round" />
            </g>
          ))}

          {/* Retângulo da câmera atual */}
          {cameraBounds && (() => {
            const rx1 = Math.max(vbX, Math.min(vbX + vbW, cameraBounds.minX))
            const rz1 = Math.max(vbY, Math.min(vbY + vbH, cameraBounds.minZ))
            const rx2 = Math.max(vbX, Math.min(vbX + vbW, cameraBounds.maxX))
            const rz2 = Math.max(vbY, Math.min(vbY + vbH, cameraBounds.maxZ))
            const rw = Math.max(1.2, rx2 - rx1)
            const rh = Math.max(1.2, rz2 - rz1)
            return (
              <rect
                x={rx1}
                y={rz1}
                width={rw}
                height={rh}
                fill="none"
                stroke="#ecc468"
                stroke-width={1.5}
                vector-effect="non-scaling-stroke"
                pointer-events="none"
              />
            )
          })()}

          {/* Cruz de mira 1 px velino .6 no hover */}
          {crosshair && (
            <g class="minimap-crosshair" pointer-events="none">
              <line
                x1={vbX}
                y1={crosshair.y}
                x2={vbX + vbW}
                y2={crosshair.y}
                stroke="rgba(244, 233, 210, 0.6)"
                stroke-width={1}
                vector-effect="non-scaling-stroke"
              />
              <line
                x1={crosshair.x}
                y1={vbY}
                x2={crosshair.x}
                y2={vbY + vbH}
                stroke="rgba(244, 233, 210, 0.6)"
                stroke-width={1}
                vector-effect="non-scaling-stroke"
              />
            </g>
          )}
        </svg>
        <div class="minimap-footer num-tabular">
          <span>Explorado {exploredPct}%</span>
          <span class="minimap-shortcut-hint">Setas · Enter</span>
        </div>
      </div>
    </div>
  )
}
