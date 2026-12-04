import { useEffect, useMemo, useState } from 'preact/hooks'
import {
  applyCommand,
  canFoundCityAt,
  computeCityYields,
  coordKey,
  createGameFromScenario,
  getAvailableTechsForPlayer,
  getCityAt,
  getMilitaryUnitAt,
  getTechCostForPlayer,
  getUnitReachableMap,
  hexDistance,
  loadGameData,
  previewCityAttack,
  previewUnitCombat,
  t,
} from '../core'
import type { AxialCoord, Command, GameData, GameState, UnitState } from '../core'
import type { SceneManager } from '../render/SceneManager'

export interface AppProps {
  scene: SceneManager
  onExposeDebug?: (api: DebugBridge) => void
}

export interface DebugBridge {
  getState: () => GameState | null
  dispatch: (cmd: Command) => { ok: boolean; error?: string }
  getScreen: () => string
  getFps: () => number
}

export function App({ scene, onExposeDebug }: AppProps) {
  const data: GameData = useMemo(() => loadGameData(), [])
  const [screen, setScreen] = useState<'title' | 'hud'>('title')
  const [state, setState] = useState<GameState | null>(null)
  const [selectedCoord, setSelectedCoord] = useState<AxialCoord | null>(null)
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null)
  const [hoveredCoord, setHoveredCoord] = useState<AxialCoord | null>(null)
  const [toasts, setToasts] = useState<string[]>([])
  const [showTechModal, setShowTechModal] = useState(false)

  const humanPlayer = state ? state.players[0] : null
  const activePlayer = state ? state.players[state.activePlayerIndex] : null

  const pushToast = (msg: string) => {
    setToasts(prev => [...prev.slice(-3), msg])
  }

  const startM0Match = () => {
    const scenario = data.scenarios.m0_nucleo ?? data.scenarioList[0]!
    const fresh = createGameFromScenario(scenario, { seed: scenario.seed }, data)
    setState(fresh)
    setScreen('hud')
    setSelectedCoord(null)
    setSelectedUnitId(null)
    setToasts([`Partida iniciada: ${scenario.name}`])
    const cap = Object.values(fresh.cities).find(c => c.ownerId === fresh.players[0]!.id)
    if (cap) scene.focusOnCoord(cap.coord)
  }

  const dispatchCommand = (cmd: Command): { ok: boolean; error?: string } => {
    if (!state) return { ok: false, error: 'Nenhuma partida ativa.' }
    const res = applyCommand(state, cmd, data)
    if (res.error) {
      pushToast(res.error)
      return { ok: false, error: res.error }
    }
    let next = res.state
    for (const evt of res.events) {
      if (evt.type === 'COMBAT_RESOLVED') {
        const pid = evt.payload?.attackerId as string | undefined
        if (pid) scene.entityRenderer.triggerUnitAnim(pid, 'attack')
      }
      pushToast(evt.message)
    }

    // No M0 (antes da IA do M1), passa automaticamente o turno de jogadores não humanos
    while (next.phase === 'playing' && !next.players[next.activePlayerIndex]!.isHuman) {
      const botId = next.players[next.activePlayerIndex]!.id
      const botRes = applyCommand(next, { type: 'END_TURN', playerId: botId }, data)
      next = botRes.state
    }

    setState(next)
    if (selectedUnitId && !next.units[selectedUnitId]) {
      setSelectedUnitId(null)
    }
    return { ok: true }
  }

  // Calcula destaques de movimento e ataque para a unidade selecionada
  const highlights = useMemo(() => {
    const reachable = new Set<string>()
    const attackable = new Set<string>()
    if (!state || !humanPlayer) return { selected: selectedCoord, reachable, attackable }
    const unit = selectedUnitId ? state.units[selectedUnitId] : undefined
    if (unit && unit.ownerId === humanPlayer.id) {
      const reachMap = getUnitReachableMap(state, unit, data)
      for (const k of reachMap.keys()) reachable.add(k)
      const def = data.units[unit.defId]
      const range = unit.isHero ? 1 : (def?.range ?? 1)
      if (!unit.hasAttacked && (unit.isHero || (def && (def.strength > 0 || def.rangedStrength > 0)))) {
        for (const other of Object.values(state.units)) {
          if (other.ownerId !== humanPlayer.id && hexDistance(unit.coord, other.coord) <= range) {
            if ((humanPlayer.fog[coordKey(other.coord)] ?? 0) === 2) {
              attackable.add(coordKey(other.coord))
            }
          }
        }
        for (const city of Object.values(state.cities)) {
          if (city.ownerId !== humanPlayer.id && hexDistance(unit.coord, city.coord) <= range) {
            if ((humanPlayer.fog[coordKey(city.coord)] ?? 0) >= 1) {
              attackable.add(coordKey(city.coord))
            }
          }
        }
      }
    }
    return { selected: selectedCoord, reachable, attackable }
  }, [state, humanPlayer, selectedCoord, selectedUnitId, data])

  // Sincroniza estado com o Three.js
  useEffect(() => {
    if (!state || !humanPlayer) return
    scene.syncState(state, humanPlayer.id, data, highlights)
  }, [state, humanPlayer, data, scene, highlights])

  // Conecta callbacks de clique/hover no mapa 3D
  useEffect(() => {
    const handleClick = (coord: AxialCoord) => {
      if (!state || !humanPlayer || state.phase !== 'playing') return
      const k = coordKey(coord)
      const selectedUnit = selectedUnitId ? state.units[selectedUnitId] : undefined

      // Se clicou em alvo atacável com unidade selecionada
      if (selectedUnit && selectedUnit.ownerId === humanPlayer.id && highlights.attackable.has(k)) {
        const enemyUnit = Object.values(state.units).find(u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k)
        if (enemyUnit) {
          dispatchCommand({ type: 'ATTACK_UNIT', playerId: humanPlayer.id, attackerId: selectedUnit.id, defenderId: enemyUnit.id })
          return
        }
        const enemyCity = getCityAt(state, coord)
        if (enemyCity && enemyCity.ownerId !== humanPlayer.id) {
          dispatchCommand({ type: 'ATTACK_CITY', playerId: humanPlayer.id, attackerId: selectedUnit.id, cityId: enemyCity.id })
          return
        }
      }

      // Se clicou em casa alcançável com unidade selecionada
      if (selectedUnit && selectedUnit.ownerId === humanPlayer.id && highlights.reachable.has(k)) {
        const res = dispatchCommand({ type: 'MOVE_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id, to: coord })
        if (res.ok) setSelectedCoord(coord)
        return
      }

      // Caso contrário, seleciona unidade própria ou casa/cidade
      setSelectedCoord(coord)
      const ownUnit = Object.values(state.units).find(u => u.ownerId === humanPlayer.id && coordKey(u.coord) === k)
      setSelectedUnitId(ownUnit ? ownUnit.id : null)
    }

    ;(scene as unknown as { callbacks: { onHexClick: (c: AxialCoord) => void; onHexHover: (c: AxialCoord | null) => void } }).callbacks.onHexClick = handleClick
    ;(scene as unknown as { callbacks: { onHexHover: (c: AxialCoord | null) => void } }).callbacks.onHexHover = setHoveredCoord
  })

  // Expõe ponte de depuração para smoke test Playwright
  useEffect(() => {
    if (!onExposeDebug) return
    onExposeDebug({
      getState: () => state,
      dispatch: dispatchCommand,
      getScreen: () => screen,
      getFps: () => scene.getFps(),
    })
  })

  const selectedUnit: UnitState | null = state && selectedUnitId ? state.units[selectedUnitId] ?? null : null
  const selectedCity = state && selectedCoord ? getCityAt(state, selectedCoord) ?? null : null
  const selectedTile = state && selectedCoord ? state.tiles[coordKey(selectedCoord)] ?? null : null

  // Prévia de combate ao passar o mouse sobre inimigo
  const combatPreview = useMemo(() => {
    if (!state || !selectedUnit || !hoveredCoord || !humanPlayer) return null
    const k = coordKey(hoveredCoord)
    const enemy = Object.values(state.units).find(u => u.ownerId !== humanPlayer.id && coordKey(u.coord) === k)
    if (enemy) {
      return { targetName: data.units[enemy.defId]?.name ?? enemy.defId, preview: previewUnitCombat(state, selectedUnit, enemy, data) }
    }
    const enemyCity = getCityAt(state, hoveredCoord)
    if (enemyCity && enemyCity.ownerId !== humanPlayer.id) {
      return { targetName: enemyCity.name, preview: previewCityAttack(state, selectedUnit, enemyCity, data) }
    }
    return null
  }, [state, selectedUnit, hoveredCoord, humanPlayer, data])

  if (screen === 'title' || !state || !humanPlayer) {
    return (
      <div class="title-overlay" data-screen="title" data-active="true">
        <div class="panel-paper title-card">
          <div class="cordel-border">
            <h1 class="logo-text">{t(data, 'app.title')}</h1>
            <div style={{ fontWeight: 700, color: '#6e4526', marginTop: 4 }}>{t(data, 'app.subtitle')}</div>
          </div>
          <p class="tagline">{t(data, 'app.tagline')}</p>
          <div class="menu-actions">
            <button class="btn btn-primary" data-action="play" onClick={startM0Match}>
              {t(data, 'menu.play')}
            </button>
          </div>
          <p style={{ marginTop: 14, fontSize: '0.78rem', color: '#6b533b' }}>
            Marco M0 · Núcleo Determinístico 4X · 3 Biomas (Amazônia, Cerrado, Pampa)
          </p>
        </div>
      </div>
    )
  }

  const humanTribe = data.tribes[humanPlayer.tribeId]!
  const humanCities = Object.values(state.cities).filter(c => c.ownerId === humanPlayer.id)
  const totalYields = humanCities.reduce(
    (acc, c) => {
      const y = computeCityYields(c, state, humanPlayer, data)
      return {
        food: acc.food + y.food,
        production: acc.production + y.production,
        gold: acc.gold + y.gold,
        science: acc.science + y.science,
      }
    },
    { food: 0, production: 0, gold: 0, science: 0 },
  )

  const currentTech = humanPlayer.currentTechId ? data.technologies[humanPlayer.currentTechId] : null
  const currentTechCost = currentTech ? getTechCostForPlayer(state, humanPlayer, currentTech.id, data) : 0
  const availableTechs = getAvailableTechsForPlayer(state, humanPlayer, data)

  return (
    <div data-screen="hud" data-active="true">
      {/* Barra Superior */}
      <div class="hud-top">
        <div class="panel-paper yield-bar">
          <span class="yield-item" style={{ color: humanTribe.primaryColor }}>
            ● {humanTribe.name}
          </span>
          <span class="yield-item" title="Comida por turno">🌾 +{totalYields.food}</span>
          <span class="yield-item" title="Produção por turno">⚒ +{totalYields.production}</span>
          <span class="yield-item" title="Ouro acumulado (+por turno)">🪙 {humanPlayer.gold} (+{totalYields.gold})</span>
          <span class="yield-item" title="Ciência por turno">📜 +{totalYields.science}</span>
          <span class="yield-item" title="Pontuação atual">★ {humanPlayer.score}</span>
        </div>

        <div class="panel-wood hud-turn-box">
          <span>{t(data, 'hud.turn')} {state.turn}/{state.maxTurns}</span>
          <span>· {t(data, 'hud.era')} {humanPlayer.era}</span>
          <button class="btn" style={{ padding: '4px 10px', fontSize: '0.82rem' }} onClick={() => setShowTechModal(true)}>
            {currentTech ? `${currentTech.name} (${humanPlayer.scienceStored}/${currentTechCost})` : t(data, 'hud.tech')}
          </button>
          <button
            class="btn btn-gold"
            data-action="end-turn"
            disabled={!activePlayer?.isHuman || state.phase === 'ended'}
            onClick={() => dispatchCommand({ type: 'END_TURN', playerId: humanPlayer.id })}
          >
            {t(data, 'hud.endTurn')}
          </button>
        </div>
      </div>

      {/* Notificações */}
      <div class="toast-stack">
        {toasts.map((msg, i) => (
          <div key={i} class="panel-paper toast-msg">{msg}</div>
        ))}
      </div>

      {/* Painel Contextual Inferior */}
      <div class="hud-bottom">
        {(selectedUnit || selectedCity || selectedTile) && (
          <div class="panel-paper context-panel">
            {selectedUnit && (
              <div>
                <div class="context-header">
                  <span class="context-title">{data.units[selectedUnit.defId]?.name ?? selectedUnit.defId}</span>
                  <span>HP {selectedUnit.hp}/{selectedUnit.maxHp}</span>
                </div>
                <div class="stat-row">
                  <span>Mov: {selectedUnit.movement}/{selectedUnit.maxMovement}</span>
                  <span>Força: {data.units[selectedUnit.defId]?.strength ?? 0}</span>
                  {selectedUnit.buildCharges > 0 && <span>Cargas: {selectedUnit.buildCharges}</span>}
                </div>
                {selectedUnit.ownerId === humanPlayer.id && (
                  <div class="action-grid">
                    <button
                      class="btn"
                      onClick={() => dispatchCommand({ type: 'FORTIFY_UNIT', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                    >
                      {t(data, 'action.fortify')}
                    </button>
                    {data.units[selectedUnit.defId]?.canFoundCity && (
                      <button
                        class="btn btn-primary"
                        disabled={!canFoundCityAt(state, selectedUnit.coord).ok}
                        onClick={() => dispatchCommand({ type: 'FOUND_CITY', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                      >
                        {t(data, 'action.foundCity')}
                      </button>
                    )}
                    {selectedUnit.buildCharges > 0 && (
                      <>
                        <button
                          class="btn"
                          onClick={() => dispatchCommand({ type: 'BUILD_IMPROVEMENT', playerId: humanPlayer.id, unitId: selectedUnit.id, improvement: 'roca' })}
                        >
                          Construir Roça
                        </button>
                        <button
                          class="btn"
                          onClick={() => dispatchCommand({ type: 'BUILD_ROAD', playerId: humanPlayer.id, unitId: selectedUnit.id })}
                        >
                          {t(data, 'action.road')}
                        </button>
                      </>
                    )}
                  </div>
                )}
                {combatPreview && (
                  <div class="combat-preview-box">
                    <strong>{t(data, 'panel.combatPreview')} vs {combatPreview.targetName}</strong>
                    <div>Força: {combatPreview.preview.attackerStrength} vs {combatPreview.preview.defenderStrength}</div>
                    <div>Dano esperado: {combatPreview.preview.expectedDefenderDamage} · Contra-ataque: {combatPreview.preview.expectedAttackerDamage}</div>
                  </div>
                )}
              </div>
            )}

            {selectedCity && selectedCity.ownerId === humanPlayer.id && (
              <div style={{ marginTop: selectedUnit ? 12 : 0 }}>
                <div class="context-header">
                  <span class="context-title">🏛 {selectedCity.name} (Pop {selectedCity.population})</span>
                  <span>HP {selectedCity.hp}/{selectedCity.maxHp}</span>
                </div>
                <div class="stat-row">
                  <span>Comida: {selectedCity.foodStored}/{selectedCity.foodNeeded}</span>
                  <span>Estabilidade: {selectedCity.stability}</span>
                </div>
                <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                  {t(data, 'panel.production')}:{' '}
                  {selectedCity.currentProduction
                    ? `${selectedCity.currentProduction.id} (${selectedCity.currentProduction.progress}/${selectedCity.currentProduction.totalCost})`
                    : 'Ociosa'}
                </div>
                <div class="prod-list">
                  {data.unitList
                    .filter(u => !u.requiredTech || humanPlayer.completedTechs.includes(u.requiredTech))
                    .map(u => (
                      <div key={u.id} class="prod-item">
                        <span>{u.name} (⚒ {u.cost})</span>
                        <button
                          class="btn"
                          style={{ padding: '3px 8px', fontSize: '0.78rem' }}
                          onClick={() =>
                            dispatchCommand({
                              type: 'SET_PRODUCTION',
                              playerId: humanPlayer.id,
                              cityId: selectedCity.id,
                              kind: 'unit',
                              itemId: u.id,
                            })
                          }
                        >
                          Produzir
                        </button>
                      </div>
                    ))}
                  {data.buildingList
                    .filter(b => !selectedCity.buildings.includes(b.id) && (!b.requiredTech || humanPlayer.completedTechs.includes(b.requiredTech)))
                    .map(b => (
                      <div key={b.id} class="prod-item">
                        <span>{b.name} (⚒ {b.cost})</span>
                        <button
                          class="btn"
                          style={{ padding: '3px 8px', fontSize: '0.78rem' }}
                          onClick={() =>
                            dispatchCommand({
                              type: 'SET_PRODUCTION',
                              playerId: humanPlayer.id,
                              cityId: selectedCity.id,
                              kind: 'building',
                              itemId: b.id,
                            })
                          }
                        >
                          Construir
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {!selectedUnit && !selectedCity && selectedTile && (
              <div>
                <div class="context-header">
                  <span class="context-title">{data.biomes[selectedTile.biome]?.name ?? selectedTile.biome}</span>
                  <span>({selectedTile.q}, {selectedTile.r})</span>
                </div>
                <div class="stat-row">
                  <span>Relevo: {selectedTile.relief}</span>
                  {selectedTile.resource && <span>Recurso: {data.resources[selectedTile.resource]?.name}</span>}
                  {selectedTile.navigableRiver && <span>Rio Navegável</span>}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Atalho rápido para focar capital */}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            class="btn"
            onClick={() => {
              const cap = humanCities[0]
              if (cap) {
                scene.focusOnCoord(cap.coord)
                setSelectedCoord(cap.coord)
                const u = getMilitaryUnitAt(state, cap.coord)
                setSelectedUnitId(u && u.ownerId === humanPlayer.id ? u.id : null)
              }
            }}
          >
            Capital
          </button>
        </div>
      </div>

      {/* Modal de Tecnologias */}
      {showTechModal && (
        <div class="modal-backdrop" onClick={() => setShowTechModal(false)}>
          <div class="panel-paper modal-card" onClick={e => e.stopPropagation()}>
            <div class="context-header">
              <span class="context-title">📜 Árvore de Tecnologias (Era 1)</span>
              <button class="btn" onClick={() => setShowTechModal(false)}>Fechar</button>
            </div>
            <div class="prod-list">
              {data.techList.map(tech => {
                const done = humanPlayer.completedTechs.includes(tech.id)
                const active = humanPlayer.currentTechId === tech.id
                const avail = availableTechs.includes(tech.id)
                const cost = getTechCostForPlayer(state, humanPlayer, tech.id, data)
                return (
                  <div key={tech.id} class="prod-item">
                    <div>
                      <strong>{tech.name}</strong> ({tech.branch}) · Custo: {cost}
                      <div style={{ fontSize: '0.78rem', color: '#5a432d' }}>{tech.effectDescription}</div>
                    </div>
                    {done ? (
                      <span style={{ color: '#245c36', fontWeight: 700 }}>Concluída</span>
                    ) : active ? (
                      <span style={{ color: '#b84227', fontWeight: 700 }}>Em pesquisa</span>
                    ) : (
                      <button
                        class="btn btn-primary"
                        disabled={!avail}
                        onClick={() => {
                          dispatchCommand({ type: 'SELECT_TECH', playerId: humanPlayer.id, techId: tech.id })
                          setShowTechModal(false)
                        }}
                      >
                        Pesquisar
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Fim de Partida */}
      {state.phase === 'ended' && (
        <div class="modal-backdrop" data-screen="results">
          <div class="panel-paper modal-card" style={{ textAlign: 'center' }}>
            <h2 class="logo-text" style={{ fontSize: '1.8rem' }}>{t(data, 'victory.title')}</h2>
            <p style={{ marginTop: 10, fontSize: '1.1rem', fontWeight: 700 }}>
              {state.winnerId === humanPlayer.id ? t(data, 'victory.won') : t(data, 'victory.lost')}
            </p>
            <p style={{ marginTop: 6, color: '#5a432d' }}>
              Vitória por {state.victoryType} no turno {state.turn} · Pontuação: {humanPlayer.score}
            </p>
            <div style={{ marginTop: 18 }}>
              <button class="btn btn-primary" onClick={startM0Match}>{t(data, 'victory.playAgain')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
