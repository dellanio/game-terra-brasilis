import type { GameData } from '../core'
import type { SeasonLeaderboard, StateSeasonStanding } from '../services'

export interface BrazilWarMapProps {
  leaderboard: SeasonLeaderboard
  data: GameData
  heartStateId: string
  compact?: boolean
  onSelectState?: (tribeId: string) => void
}

function rankFill(standing: StateSeasonStanding): string {
  if (standing.rank === 1) return '#d4a017' // Ouro - Campeão
  if (standing.rank === 2) return '#9ea7b3' // Prata - Vice
  if (standing.rank === 3) return '#b87333' // Bronze - 3º
  if (standing.rank <= 10) return '#2f7a44' // Top 10
  if (standing.badge === 'lanterna') return '#a63226' // Lanterna
  if (standing.rank <= 19) return '#59824f'
  return '#8a623c'
}

// Silhueta poligonal estilizada do Brasil em viewBox 0..100 x 0..100
const BRAZIL_SILHOUETTE_POINTS =
  '28,5 36,6 44,10 51,9 58,15 67,18 76,22 86,28 91,34 89,42 82,50 78,58 75,66 67,74 60,82 54,93 48,96 44,89 47,80 42,72 38,63 36,52 24,49 14,44 9,38 11,30 16,21 22,12'

export function BrazilWarMap({
  leaderboard,
  data,
  heartStateId,
  compact = false,
  onSelectState,
}: BrazilWarMapProps) {
  const byId = new Map(leaderboard.standings.map(s => [s.tribeId, s]))
  const size = compact ? 150 : 280

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label="Mapa ao vivo da Guerra dos Estados do Brasil"
        style={{
          background: 'radial-gradient(circle at 48% 45%, #d9ebee 0%, #bad7df 100%)',
          borderRadius: 10,
          border: '1px solid #8c6a3e',
          boxShadow: 'inset 0 0 10px rgba(40,30,15,0.14)',
        }}
      >
        {/* Silhueta do território brasileiro */}
        <polygon
          points={BRAZIL_SILHOUETTE_POINTS}
          fill="#eadcc1"
          stroke="#6b4e2e"
          stroke-width="1.3"
          stroke-linejoin="round"
        />

        {/* Marcadores dos 27 estados posicionados em suas coordenadas históricas */}
        {data.tribeList.map(tribe => {
          const standing = byId.get(tribe.id)
          if (!standing) return null
          const norm = tribe.historicalCapitalNorm ?? { x: 0.5, y: 0.5 }
          const cx = Math.max(10, Math.min(90, norm.x * 100))
          const cy = Math.max(8, Math.min(92, norm.y * 100))
          const isHeart = tribe.id === heartStateId
          const fill = rankFill(standing)
          const r = compact ? (isHeart || standing.rank <= 3 ? 4.4 : 3.2) : isHeart ? 5.2 : standing.rank <= 3 ? 4.8 : 4.0

          return (
            <g
              key={tribe.id}
              style={{ cursor: onSelectState ? 'pointer' : 'default' }}
              onClick={() => onSelectState?.(tribe.id)}
            >
              <title>
                {`#${standing.rank} ${standing.stateName} (${standing.uf}) — ${standing.weightedScore} pts ponderados (${standing.rawPoints} brutos · ${standing.activePlayers} jogadores)`}
              </title>
              {isHeart && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={r + 2}
                  fill="none"
                  stroke="#3b2611"
                  stroke-width="1.1"
                  stroke-dasharray="2 1"
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill={fill}
                stroke={isHeart ? '#fff8e1' : '#3a2713'}
                stroke-width={isHeart ? '1.2' : '0.65'}
              />
              {!compact && (
                <text
                  x={cx}
                  y={cy + 1.1}
                  text-anchor="middle"
                  font-size="2.8"
                  font-weight="700"
                  fill="#ffffff"
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  {standing.uf}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      {!compact && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 8,
            fontSize: 10.5,
            color: '#4e371f',
          }}
        >
          <span>
            <b style={{ color: '#b5840a' }}>●</b> 1º Campeão
          </span>
          <span>
            <b style={{ color: '#7b8594' }}>●</b> 2º Vice
          </span>
          <span>
            <b style={{ color: '#2f7a44' }}>●</b> Top 10
          </span>
          <span>
            <b style={{ color: '#a63226' }}>●</b> Lanterna
          </span>
          <span>◌ Seu Estado</span>
        </div>
      )}
    </div>
  )
}
