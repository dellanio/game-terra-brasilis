import { useEffect, useMemo, useRef } from 'preact/hooks'
import { Vector3 } from 'three'
import type { CityState, GameData, GameState, PlayerState, UnitState } from '../core'
import { computeCityYields, coordKey, getProductionName } from '../core'
import type { SceneManager } from '../render/SceneManager'
import { getCityPlateAnchor } from '../render/unitPresentation'
import { getHpTone } from './a11y'
import { StateFlag } from './StateFlag'

/** Quanto tempo a placa abre espaço para o número de dano (ms) */
const DAMAGE_CLEAR_MS = 1100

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
  selectedUnitId?: string | null
  turnUpdates: Record<string, CityTurnProductionUpdate>
  onSelectCity: (city: CityState) => void
  onSelectUnit?: (unit: UnitState) => void
  onHoverEnemyCity?: (city: CityState | null, pointer?: { x: number; y: number }) => void
}

function getUnitDisplayName(unit: UnitState, data: GameData): string {
  if (unit.isHero) return data.heroes[unit.heroId ?? '']?.name ?? 'Herói'
  return data.units[unit.defId]?.name ?? unit.defId
}

export function CityWorldPlates({
  scene,
  state,
  humanPlayer,
  data,
  selectedCityId,
  selectedUnitId = null,
  turnUpdates,
  onSelectCity,
  onSelectUnit,
  onHoverEnemyCity,
}: CityWorldPlatesProps) {
  const plateRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const fog = humanPlayer.fog

  const visibleCities = useMemo(
    () => Object.values(state.cities).filter(city => (fog[coordKey(city.coord)] ?? 0) > 0),
    [state.cities, fog],
  )

  const unitsByCityCoord = useMemo(() => {
    const map = new Map<string, UnitState[]>()
    for (const unit of Object.values(state.units)) {
      const k = coordKey(unit.coord)
      const vis = fog[k] ?? 0
      if (vis < 2 && unit.ownerId !== humanPlayer.id) continue
      const list = map.get(k)
      if (list) list.push(unit)
      else map.set(k, [unit])
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.isHero !== b.isHero) return a.isHero ? 1 : -1
        return a.id.localeCompare(b.id)
      })
    }
    return map
  }, [state.units, fog, humanPlayer.id])

  useEffect(() => {
    // Números de dano no ar: a placa que estiver por cima fica translúcida até eles sumirem
    let marks: { x: number; y: number; z: number; until: number }[] = []
    const probe = new Vector3()
    const vfx = scene.vfxSystem
    vfx.onDamageNumber = pos => marks.push({ x: pos.x, y: pos.y, z: pos.z, until: performance.now() + DAMAGE_CLEAR_MS })
    let dimmed = false
    const makeRoom = () => {
      if (marks.length === 0 && !dimmed) return
      const now = performance.now()
      marks = marks.filter(m => m.until > now)
      const spots = marks.map(m => {
        // Do pé da peça até onde o número sobe
        const low = scene.projectWorldToScreen(probe.set(m.x, m.y, m.z))
        const high = scene.projectWorldToScreen(probe.set(m.x, m.y + 2.2, m.z))
        return { x: low.x, top: high.y, bottom: low.y }
      })
      dimmed = false
      for (const el of plateRefs.current.values()) {
        const r = el.getBoundingClientRect()
        const covers = spots.some(p => p.x > r.left - 34 && p.x < r.right + 34 && p.bottom > r.top && p.top < r.bottom)
        el.classList.toggle('is-making-room', covers)
        dimmed ||= covers
      }
    }
    const updatePositions = () => {
      for (const city of visibleCities) {
        const el = plateRefs.current.get(city.id)
        if (!el) continue
        const hasGarrison = (unitsByCityCoord.get(coordKey(city.coord))?.length ?? 0) > 0
        // Âncora logo acima do topo do edifício principal: a placa não cobre o castelo
        const anchor = getCityPlateAnchor({
          isCapital: city.isCapital,
          fortLevel: city.fortificationLevel,
          hasGarrison,
        })
        const proj = scene.projectCoordToScreen(state, city.coord, anchor.yOffset, anchor.zOffset)
        if (!proj.visible) {
          el.style.visibility = 'hidden'
          continue
        }
        el.style.visibility = 'visible'
        el.style.transform = `translate3d(${Math.round(proj.x)}px, ${Math.round(proj.y)}px, 0) translate(-50%, -100%)`
      }
      makeRoom()
    }

    updatePositions()
    const unsubscribe = scene.subscribeFrame(updatePositions)
    return () => {
      unsubscribe()
      vfx.onDamageNumber = null
      for (const el of plateRefs.current.values()) el.classList.remove('is-making-room')
    }
  }, [scene, state, visibleCities, unitsByCityCoord])

  return (
    <div class="city-world-layer" aria-label="Placas das cidades no mapa">
      {visibleCities.map(city => {
        const owner = state.players.find(p => p.id === city.ownerId)
        const tribe = owner ? data.tribes[owner.tribeId] : undefined
        const isOwnedByHuman = city.ownerId === humanPlayer.id
        const isSelected = selectedCityId === city.id
        const unitsHere = unitsByCityCoord.get(coordKey(city.coord)) ?? []
        const primaryUnit = unitsHere[0] ?? null
        const primaryUnitName = primaryUnit ? getUnitDisplayName(primaryUnit, data) : null
        const primaryUnitHpPct = primaryUnit
          ? Math.max(0, Math.min(100, Math.round((primaryUnit.hp / Math.max(1, primaryUnit.maxHp)) * 100)))
          : 0
        const primaryUnitHpTone = primaryUnit ? getHpTone(primaryUnit.hp, primaryUnit.maxHp) : 'hp-high'
        const hasSelectedUnitHere = Boolean(selectedUnitId && unitsHere.some(u => u.id === selectedUnitId))
        const hasReadyUnitHere = unitsHere.some(
          u => u.ownerId === humanPlayer.id && u.movement > 0 && !u.fortified,
        )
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
          <div
            key={city.id}
            ref={el => {
              if (el) plateRefs.current.set(city.id, el)
              else plateRefs.current.delete(city.id)
            }}
            class={`city-world-plate${isSelected ? ' is-selected' : ''}${hasSelectedUnitHere ? ' has-selected-unit' : ''}${isOwnedByHuman && !cur ? ' is-idle' : ''}${showRecentUpdate ? ' is-turn-updated' : ''}`}
            data-city-plate={city.id}
            data-city-owner={isOwnedByHuman ? 'human' : 'other'}
            data-city-garrison-count={unitsHere.length}
            data-turn={state.turn}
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
            <button
              type="button"
              class="city-plate-main"
              data-hint={isOwnedByHuman ? `${hintTitle}|${hintBody}` : undefined}
              aria-label={ariaLabel}
              onClick={() => onSelectCity(city)}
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

            {primaryUnit && primaryUnitName && (
              isOwnedByHuman && onSelectUnit ? (
                <button
                  type="button"
                  class={`city-plate-garrison-btn${hasSelectedUnitHere ? ' is-selected' : ''}${hasReadyUnitHere ? ' is-ready' : ''}`}
                  data-city-garrison={city.id}
                  data-hint={`Unidade em ${city.name}|${unitsHere.map(u => `${getUnitDisplayName(u, data)} (${u.hp}/${u.maxHp} Vida)`).join(' · ')}. Clique para selecionar.`}
                  aria-label={`Selecionar unidade em ${city.name}: ${primaryUnitName}${unitsHere.length > 1 ? ` e mais ${unitsHere.length - 1}` : ''}`}
                  onClick={() => {
                    const ownUnits = unitsHere.filter(u => u.ownerId === humanPlayer.id)
                    if (ownUnits.length === 0) return
                    const curIdx = selectedUnitId ? ownUnits.findIndex(u => u.id === selectedUnitId) : -1
                    const nextUnit = ownUnits[(curIdx + 1) % ownUnits.length] ?? ownUnits[0]!
                    onSelectUnit(nextUnit)
                  }}
                >
                  <span class="city-plate-garrison-top">
                    <span class="city-plate-garrison-name">
                      {primaryUnit.isHero ? '★ ' : ''}{primaryUnitName}
                      {unitsHere.length > 1 ? ` +${unitsHere.length - 1}` : ''}
                    </span>
                    <span class="city-plate-garrison-hp num-tabular">
                      {primaryUnit.hp}/{primaryUnit.maxHp}
                    </span>
                  </span>
                  <span class={`tb-bar city-plate-garrison-bar ${primaryUnitHpTone}`} aria-hidden="true">
                    <span class="tb-bar-fill" style={{ width: `${primaryUnitHpPct}%` }} />
                  </span>
                </button>
              ) : (
                <div
                  class="city-plate-garrison-badge"
                  data-city-garrison={city.id}
                  aria-label={`Guarnição inimiga em ${city.name}: ${primaryUnitName}`}
                >
                  <span class="city-plate-garrison-top">
                    <span class="city-plate-garrison-name">
                      {primaryUnit.isHero ? '★ ' : ''}{primaryUnitName}
                      {unitsHere.length > 1 ? ` +${unitsHere.length - 1}` : ''}
                    </span>
                    <span class="city-plate-garrison-hp num-tabular">
                      {primaryUnit.hp}/{primaryUnit.maxHp}
                    </span>
                  </span>
                  <span class={`tb-bar city-plate-garrison-bar ${primaryUnitHpTone}`} aria-hidden="true">
                    <span class="tb-bar-fill" style={{ width: `${primaryUnitHpPct}%` }} />
                  </span>
                </div>
              )
            )}
          </div>
        )
      })}
    </div>
  )
}
