import { axialToWorld, coordKey } from '../core'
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
}

const HEX_POLY_RADIUS = 0.98
const HEX_UNIT_OFFSETS: ReadonlyArray<readonly [number, number]> = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 180) * (60 * i - 90)
  return [Math.cos(angle) * HEX_POLY_RADIUS, Math.sin(angle) * HEX_POLY_RADIUS] as const
})

function hexPointsAt(cx: number, cz: number): string {
  return HEX_UNIT_OFFSETS.map(([dx, dz]) => `${(cx + dx).toFixed(2)},${(cz + dz).toFixed(2)}`).join(' ')
}

export function Minimap({ state, viewerPlayerId, data, onFocus, cameraBounds }: MinimapProps) {
  const viewer = state.players.find(p => p.id === viewerPlayerId) ?? state.players[0]
  const tiles = Object.values(state.tiles)
  if (!viewer || tiles.length === 0) return null

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  const projected = tiles.map(tile => {
    const p = axialToWorld(tile, 1)
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
    return { tile, x: p.x, z: p.z }
  })

  const pad = 1.5
  const vbX = minX - pad
  const vbY = minZ - pad
  const vbW = Math.max(4, maxX - minX + pad * 2)
  const vbH = Math.max(4, maxZ - minZ + pad * 2)

  return (
    <div class="panel-paper minimap-box" aria-label="Minimapa">
      <AzulejoCorner position="tl" size={14} />
      <AzulejoCorner position="tr" size={14} />
      <AzulejoCorner position="bl" size={14} />
      <AzulejoCorner position="br" size={14} />
      <svg
        class="minimap-svg"
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {projected.map(({ tile, x, z }) => {
          const k = coordKey(tile)
          const fog = viewer.fog[k] ?? 0
          let fill = '#5b4230'
          let opacity = 0.55
          if (fog > 0) {
            fill = data.biomes[tile.biome]?.palette.primary ?? '#4b7a40'
            if (tile.ownerId) {
              const owner = state.players.find(p => p.id === tile.ownerId)
              const tribe = owner ? data.tribes[owner.tribeId] : null
              if (tribe) fill = tribe.primaryColor
            }
            opacity = fog === 1 ? 0.65 : 1
          }
          return (
            <polygon
              key={k}
              points={hexPointsAt(x, z)}
              fill={fill}
              opacity={opacity}
              onClick={() => onFocus({ q: tile.q, r: tile.r })}
            />
          )
        })}

        {Object.values(state.cities).map(city => {
          const fog = viewer.fog[coordKey(city.coord)] ?? 0
          if (fog === 0) return null
          const p = axialToWorld(city.coord, 1)
          const owner = state.players.find(pl => pl.id === city.ownerId)
          const tribe = owner ? data.tribes[owner.tribeId] : null
          return (
            <rect
              key={city.id}
              x={p.x - 0.65}
              y={p.z - 0.65}
              width={1.3}
              height={1.3}
              fill="#fff7e2"
              stroke={tribe?.primaryColor ?? '#22160c'}
              stroke-width={0.35}
              onClick={() => onFocus(city.coord)}
            />
          )
        })}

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
              r={0.45}
              fill={tribe?.secondaryColor ?? '#d63230'}
              stroke="#1e1208"
              stroke-width={0.18}
              onClick={() => onFocus(u.coord)}
            />
          )
        })}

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
      </svg>
    </div>
  )
}
