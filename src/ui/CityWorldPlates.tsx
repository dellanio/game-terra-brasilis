import { useEffect, useMemo, useRef } from 'preact/hooks'
import type { CityState, GameData, GameState, PlayerState } from '../core'
import { computeCityYields, coordKey, getProductionName } from '../core'
import type { SceneManager } from '../render/SceneManager'
import { StateFlag } from './StateFlag'

export interface CityTurnProductionUpdate {
  readonly turn: number
  readonly kind: 'progress' | 'completed' | 'paused' | 'blocked'
  readonly itemName: string
  readonly delta?: number
  readonly progress?: number
  readonly totalCost?: number
  readonly turnsLeft?: number
}

export interface CityWorldPlatesProps {
  scene: SceneManager
  state: GameState
  humanPlayer: PlayerState
  data: GameData
  selectedCityId: string | null
  turnUpdates: Record<string, CityTurnProductionUpdate>
  onSelectCity: (city: CityState) => void
  onHoverEnemyCity?: (city: CityState | null, pointer?: { x: number; y: number }) => void
}

export function CityWorldPlates({
  scene,
  state,
  humanPlayer,
  data,
  selectedCityId,
  turnUpdates,
  onSelectCity,
  onHoverEnemyCity,
}: CityWorldPlatesProps) {
  const plateRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const fog = humanPlayer.fog

  const visibleCities = useMemo(
    () => Object.values(state.cities).filter(city => (fog[coordKey(city.coord)] ?? 0) > 0),
    [state.cities, fog],
  )

  useEffect(() => {
    const updatePositions = () => {
      for (const city of visibleCities) {
        const el = plateRefs.current.get(city.id)
        if (!el) continue
        const yOffset = city.isCapital ? 1.18 : 0.98
        const proj = scene.projectCoordToScreen(state, city.coord, yOffset)
        if (!proj.visible) {
          el.style.visibility = 'hidden'
          continue
        }
        el.style.visibility = 'visible'
        el.style.transform = `translate3d(${Math.round(proj.x)}px, ${Math.round(proj.y)}px, 0) translate(-50%, -100%)`
      }
    }

    updatePositions()
    return scene.subscribeFrame(updatePositions)
  }, [scene, state, visibleCities])

  return (
    <div class="city-world-layer" aria-label="Placas das cidades no mapa">
      {visibleCities.map(city => {
        const owner = state.players.find(p => p.id === city.ownerId)
        const tribe = owner ? data.tribes[owner.tribeId] : undefined
        const isOwnedByHuman = city.ownerId === humanPlayer.id
        const isSelected = selectedCityId === city.id
        const cur = isOwnedByHuman ? city.currentProduction : null
        const curName = cur ? getProductionName(cur.kind, cur.id, data) : null
        const yields = isOwnedByHuman ? computeCityYields(city, state, humanPlayer, data) : null
        const prodPerTurn = yields ? Math.max(1, yields.production) : 1
        const pct = cur ? Math.min(100, Math.round((cur.progress / Math.max(1, cur.totalCost)) * 100)) : 0
        const remaining = cur ? Math.max(0, cur.totalCost - cur.progress) : 0
        const turnsLeft = cur ? Math.max(1, Math.ceil(remaining / prodPerTurn)) : 0
        const pausedByFestival = Boolean(cur && city.festivalTurnsRemaining > 0 && cur.kind === 'unit')
        const blockedBySpace = Boolean(cur && cur.kind === 'unit' && cur.progress >= cur.totalCost)
        const recentUpdate = isOwnedByHuman ? turnUpdates[city.id] : undefined
        const showRecentUpdate = Boolean(recentUpdate && recentUpdate.turn === state.turn)

        const hintTitle = `${city.name}${city.isCapital ? ' (Capital)' : ''} · Pop. ${city.population}`
        const hintBody = isOwnedByHuman
          ? cur && curName
            ? pausedByFestival
              ? `Produzindo ${curName} (${cur.progress}/${cur.totalCost}) — pausado durante a Festa Regional. Clique para abrir a cidade.`
              : blockedBySpace
                ? `${curName} concluído (${cur.progress}/${cur.totalCost}), mas aguardando uma casa livre ao redor da cidade para nascer.`
                : `Produzindo ${curName}: ${cur.progress}/${cur.totalCost} (${pct}%) · +${yields?.production ?? 0}/turno · ${turnsLeft === 1 ? 'pronto no próximo turno' : `${turnsLeft} turnos restantes`}. Clique para gerenciar.`
            : `Nenhuma obra em andamento (+${yields?.production ?? 0} Produção/turno disponíveis). Clique para escolher produção.`
          : `Cidade de ${tribe?.name ?? owner?.name ?? 'Outro Estado'} · Integridade ${city.hp}/${city.maxHp}.`

        const ariaLabel = isOwnedByHuman
          ? cur && curName
            ? blockedBySpace
              ? `${city.name}, ${curName} pronto aguardando casa livre`
              : `${city.name}, produzindo ${curName}, ${cur.progress} de ${cur.totalCost}, ${turnsLeft} ${turnsLeft === 1 ? 'turno restante' : 'turnos restantes'}`
            : `${city.name}, sem produção ativa`
          : `${city.name}, cidade de ${tribe?.name ?? 'outro estado'}`

        return (
          <button
            key={city.id}
            ref={el => {
              if (el) plateRefs.current.set(city.id, el)
              else plateRefs.current.delete(city.id)
            }}
            type="button"
            class={`city-world-plate${isSelected ? ' is-selected' : ''}${isOwnedByHuman && !cur ? ' is-idle' : ''}${showRecentUpdate ? ' is-turn-updated' : ''}`}
            data-city-plate={city.id}
            data-city-owner={isOwnedByHuman ? 'human' : 'other'}
            data-turn={state.turn}
            data-hint={isOwnedByHuman ? `${hintTitle}|${hintBody}` : undefined}
            aria-label={ariaLabel}
            onClick={() => onSelectCity(city)}
            onPointerEnter={
              !isOwnedByHuman && onHoverEnemyCity
                ? e => onHoverEnemyCity(city, { x: e.clientX, y: e.clientY })
                : undefined
            }
            onPointerMove={
              !isOwnedByHuman && onHoverEnemyCity
                ? e => onHoverEnemyCity(city, { x: e.clientX, y: e.clientY })
                : undefined
            }
            onPointerLeave={
              !isOwnedByHuman && onHoverEnemyCity ? () => onHoverEnemyCity(null) : undefined
            }
          >
            <span class="city-plate-head">
              <span class="city-plate-flag" aria-hidden="true">
                <StateFlag uf={tribe?.code ?? 'BR'} width={18} height={12} />
              </span>
              <span class="city-plate-pop num-tabular" title={`População ${city.population}`}>
                {city.population}
              </span>
              <span class="city-plate-name">
                {city.name}
                {city.isCapital && <span class="city-plate-star" aria-hidden="true">★</span>}
              </span>
            </span>

            {isOwnedByHuman && (
              <span class="city-plate-prod" data-city-production={city.id}>
                {cur && curName ? (
                  <>
                    <span class="city-plate-prod-row">
                      <span class="city-plate-prod-name">{curName}</span>
                      <span class="city-plate-prod-meta num-tabular">
                        {pausedByFestival ? (
                          <span class="city-plate-paused">Festa</span>
                        ) : blockedBySpace ? (
                          <span class="city-plate-paused">Sem espaço</span>
                        ) : (
                          <>
                            {showRecentUpdate && recentUpdate?.kind === 'progress' && recentUpdate.delta ? (
                              <span
                                key={`${city.id}-t${state.turn}`}
                                class="city-plate-delta"
                                title={`Avançou +${recentUpdate.delta} de produção no turno ${state.turn}`}
                              >
                                +{recentUpdate.delta}
                              </span>
                            ) : null}
                            <span class="city-plate-progress-num">
                              {cur.progress}/{cur.totalCost}
                            </span>
                            <span class={`city-plate-eta${turnsLeft === 1 ? ' is-soon' : ''}`}>
                              {turnsLeft}t
                            </span>
                          </>
                        )}
                      </span>
                    </span>
                    <span class="city-plate-bar" aria-hidden="true">
                      <span class="city-plate-bar-fill" style={{ width: `${pct}%` }} />
                    </span>
                  </>
                ) : (
                  <span class="city-plate-idle-row">
                    {showRecentUpdate && recentUpdate?.kind === 'completed' ? (
                      <span key={`${city.id}-done-t${state.turn}`} class="city-plate-done-pill">
                        ✓ {recentUpdate.itemName} pronto!
                      </span>
                    ) : (
                      <span class="city-plate-idle-text">Escolher produção</span>
                    )}
                  </span>
                )}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
