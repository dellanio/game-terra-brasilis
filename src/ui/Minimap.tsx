import { axialToWorld, coordKey } from '../core'
import type { AxialCoord, GameData, GameState } from '../core'

export interface MinimapProps {
  state: GameState
  viewerPlayerId: string
  data: GameData
  onFocus: (coord: AxialCoord) => void
}

export function Minimap({ state, viewerPlayerId, data, onFocus }: MinimapProps) {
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
      <svg
        class="minimap-svg"
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {projected.map(({ tile, x, z }) => {
          const k = coordKey(tile)
          const fog = viewer.fog[k] ?? 0
          let fill = '#d8cba9'
          if (fog > 0) {
            fill = data.biomes[tile.biome]?.palette.primary ?? '#4b7a40'
            if (tile.ownerId) {
              const owner = state.players.find(p => p.id === tile.ownerId)
              const tribe = owner ? data.tribes[owner.tribeId] : null
              if (tribe) fill = tribe.primaryColor
            }
          }
          return (
            <circle
              key={k}
              cx={x}
              cy={z}
              r={0.86}
              fill={fill}
              opacity={fog === 1 ? 0.65 : 1}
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
      </svg>
    </div>
  )
}
