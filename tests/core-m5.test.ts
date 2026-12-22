import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  computeGuardianMetrics,
  coordKey,
  createGameFromScenario,
  exportReplayPayload,
  generateEndgameChronicle,
  getAvailableTechsForPlayer,
  getPlayerAvailableResources,
  hexNeighbors,
  loadGameData,
  previewUnitCombat,
  replayFromPayload,
  runAllPendingAiTurns,
} from '../src/core'

describe('Marco M5 — Inovações culturais offline (Seção 13)', () => {
  const data = loadGameData()

  it('carrega os 8 Encantados e as 20 receitas da Cozinha Regional com referências válidas', () => {
    expect(data.enchantedList.length).toBe(8)
    const ids = new Set(data.enchantedList.map(e => e.id))
    for (const req of ['curupira', 'saci', 'iara', 'boitata', 'mapinguari', 'boto', 'cuca', 'caipora']) {
      expect(ids.has(req)).toBe(true)
    }

    expect(data.recipeList.length).toBe(20)
    for (const r of data.recipeList) {
      expect(data.resources[r.ingredients[0]]).toBeDefined()
      expect(data.resources[r.ingredients[1]]).toBeDefined()
      expect(r.ingredients[0]).not.toBe(r.ingredients[1])
    }

    const state = createGameFromScenario(
      data.scenarios.m4_brasil_historico!,
      { seed: 'm5-spawn-test', playerTribeId: 'amazonas', aiTribeIds: ['bahia', 'minas_gerais'] },
      data,
    )
    const spawnedDefIds = new Set(Object.values(state.enchanted).map(e => e.defId))
    // 7 Encantados de mapa + Cuca como evento global
    expect(spawnedDefIds.size).toBe(7)
    expect(spawnedDefIds.has('cuca')).toBe(false)
    for (const mapEnc of ['curupira', 'saci', 'iara', 'boitata', 'mapinguari', 'boto', 'caipora']) {
      expect(spawnedDefIds.has(mapEnc)).toBe(true)
    }
  })

  it('interage com Encantados: pacto Curupira, captura Saci, tributo Caipora, combate Mapinguari e ronda da Cuca', () => {
    let state = createGameFromScenario(
      data.scenarios.m4_brasil_historico!,
      { seed: 'm5-enchanted', playerTribeId: 'amazonas', aiTribeIds: ['bahia'] },
      data,
    )
    const p0 = state.players[0]!
    p0.gold = 200
    const unit = Object.values(state.units).find(u => u.ownerId === p0.id && !u.isHero)!

    // 1. Pacto com Curupira
    const curupira = Object.values(state.enchanted).find(e => e.defId === 'curupira')!
    unit.coord = { ...curupira.coord }
    let res = applyCommand(
      state,
      { type: 'INTERACT_ENCHANTED', playerId: p0.id, enchantedId: curupira.id, action: 'pacto', unitId: unit.id },
      data,
    )
    expect(res.error).toBeUndefined()
    expect(res.state.enchanted[curupira.id]!.pactOwnerId).toBe(p0.id)
    expect(res.events.some(e => e.type === 'ENCHANTED_TRIGGERED' && Boolean(e.narratorText))).toBe(true)
    state = res.state

    // 2. Captura do Saci na peneira
    const saci = Object.values(state.enchanted).find(e => e.defId === 'saci')!
    state.units[unit.id]!.coord = { ...saci.coord }
    res = applyCommand(
      state,
      { type: 'INTERACT_ENCHANTED', playerId: p0.id, enchantedId: saci.id, action: 'capturar', unitId: unit.id },
      data,
    )
    expect(res.error).toBeUndefined()
    expect(res.state.enchanted[saci.id]!.capturedBy).toBe(p0.id)
    state = res.state

    // 3. Tributo à Caipora
    const caipora = Object.values(state.enchanted).find(e => e.defId === 'caipora')!
    state.units[unit.id]!.coord = { ...caipora.coord }
    res = applyCommand(
      state,
      { type: 'INTERACT_ENCHANTED', playerId: p0.id, enchantedId: caipora.id, action: 'tributo', unitId: unit.id },
      data,
    )
    expect(res.error).toBeUndefined()
    expect(res.state.enchanted[caipora.id]!.pactOwnerId).toBe(p0.id)
    state = res.state

    // 4. Enfrentar e derrotar o Mapinguari (chefe lendário)
    const mapinguari = Object.values(state.enchanted).find(e => e.defId === 'mapinguari')!
    state.enchanted[mapinguari.id]!.hp = 10
    state.units[unit.id]!.coord = { ...mapinguari.coord }
    state.units[unit.id]!.hp = 100
    const goldBeforeBoss = state.players[0]!.gold
    res = applyCommand(
      state,
      { type: 'INTERACT_ENCHANTED', playerId: p0.id, enchantedId: mapinguari.id, action: 'atacar', unitId: unit.id },
      data,
    )
    expect(res.error).toBeUndefined()
    expect(res.state.enchanted[mapinguari.id]!.active).toBe(false)
    expect(res.state.players[0]!.gold).toBeGreaterThan(goldBeforeBoss)
    state = res.state

    // 5. Ronda noturna da Cuca ataca cidade desguarnecida com pop >= 2
    const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!
    cap.population = 3
    // Sem estoque e com o custo no teto, a cidade não cresce de volta no mesmo turno (a comida do Norte e da Caipora cobria o custo antigo)
    cap.foodStored = 0
    cap.foodNeeded = 9999
    // Retira qualquer unidade da capital para ficar desguarnecida
    for (const u of Object.values(state.units)) {
      if (u.ownerId === p0.id && coordKey(u.coord) === coordKey(cap.coord)) {
        const nb = hexNeighbors(cap.coord).find(c => state.tiles[coordKey(c)])
        if (nb) u.coord = nb
      }
    }
    state.cucaActiveTurns = 2
    const afterTurn = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
    expect(afterTurn.error).toBeUndefined()
    expect(afterTurn.state.cities[cap.id]!.population).toBe(2)
  })

  it('Vitória Guardião (Floresta em Pé) e comando DEFOREST funcionam conforme regras', () => {
    let state = createGameFromScenario(
      data.scenarios.m4_brasil_historico!,
      { seed: 'm5-guardian', playerTribeId: 'amazonas', aiTribeIds: ['rio_grande_do_sul'] },
      data,
    )
    const p0 = state.players[0]!

    // Garante pelo menos 6 hexágonos de floresta nativa sob controle de p0 e nenhum de p1
    const allTiles = Object.values(state.tiles)
    for (const tile of allTiles) {
      if (tile.ownerId === state.players[1]!.id) {
        tile.nativeForest = false
      }
    }
    const ownedTiles = allTiles.filter(t => t.ownerId === p0.id)
    for (let i = 0; i < Math.min(6, ownedTiles.length); i++) {
      ownedTiles[i]!.nativeForest = true
      ownedTiles[i]!.biome = 'amazonia'
    }

    // Testa DEFOREST em um tile com trabalhador
    const workerCoord = { q: ownedTiles[0]!.q, r: ownedTiles[0]!.r }
    const workerId = 'test_worker_m5'
    state.units[workerId] = {
      id: workerId,
      defId: 'trabalhador',
      ownerId: p0.id,
      coord: { ...workerCoord },
      hp: 50,
      maxHp: 50,
      movement: 2,
      maxMovement: 2,
      xp: 0,
      level: 1,
      promotions: [],
      hasAttacked: false,
      fortified: false,
      buildCharges: 3,
      isHero: false,
      embarked: false,
    }
    const beforeForest = computeGuardianMetrics(state, p0.id).preservedNativeTiles
    const defRes = applyCommand(state, { type: 'DEFOREST', playerId: p0.id, unitId: workerId }, data)
    expect(defRes.error).toBeUndefined()
    expect(computeGuardianMetrics(defRes.state, p0.id).preservedNativeTiles).toBe(beforeForest - 1)
    state = defRes.state

    // Restaura a floresta para testar vitória Guardião (3 turnos consecutivos qualificado)
    state.tiles[coordKey(workerCoord)]!.nativeForest = true
    state.tiles[coordKey(workerCoord)]!.deforested = false
    state.players[0]!.era = 3
    state.players[0]!.gold = computeGuardianMetrics(state, p0.id).goldGoal + 100
    state.players[0]!.guardianTurns = 2

    const winTurn = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
    expect(winTurn.error).toBeUndefined()
    const afterRound = runAllPendingAiTurns(winTurn.state, data)
    expect(afterRound.state.phase).toBe('ended')
    expect(afterRound.state.winnerId).toBe(p0.id)
    expect(afterRound.state.victoryType).toBe('guardiao')
  })

  it('Festas Regionais, Cozinha Regional e os 4 modos do Jeitinho Brasileiro (incluindo desfazer)', () => {
    let state = createGameFromScenario(
      data.scenarios.m4_brasil_historico!,
      { seed: 'm5-culture-jeitinho', playerTribeId: 'bahia', aiTribeIds: ['sao_paulo'] },
      data,
    )
    const p0 = state.players[0]!
    const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!

    // 1. Festa Regional
    const festRes = applyCommand(state, { type: 'START_FESTIVAL', playerId: p0.id, cityId: cap.id }, data)
    expect(festRes.error).toBeUndefined()
    expect(festRes.state.cities[cap.id]!.festivalTurnsRemaining).toBeGreaterThan(0)
    expect(festRes.events.some(e => e.type === 'FESTIVAL_STARTED' && Boolean(e.narratorText))).toBe(true)
    // Não pode repetir na mesma Era
    const repeatFest = applyCommand(festRes.state, { type: 'START_FESTIVAL', playerId: p0.id, cityId: cap.id }, data)
    expect(repeatFest.error).toBeDefined()
    state = festRes.state

    // 2. Cozinha Regional: coloca mandioca e peixe no território da Bahia -> Moqueca Baiana
    const owned = Object.values(state.tiles).filter(t => t.ownerId === p0.id)
    owned[0]!.resource = 'peixe'
    owned[1]!.resource = 'mandioca'
    expect(getPlayerAvailableResources(state, p0.id)).toContain('peixe')
    expect(getPlayerAvailableResources(state, p0.id)).toContain('mandioca')

    const cookRes = applyCommand(
      state,
      { type: 'COOK_RECIPE', playerId: p0.id, ingredients: ['peixe', 'mandioca'] },
      data,
    )
    expect(cookRes.error).toBeUndefined()
    expect(cookRes.state.players[0]!.discoveredRecipes).toContain('tacaca')
    expect(cookRes.state.players[0]!.activeDishes.some(d => d.recipeId === 'tacaca')).toBe(true)
    state = cookRes.state

    // 3. Jeitinho Brasileiro: concluir_producao, mover_apos_ataque, atravessar_fronteira e desfazer
    state.players[0]!.jeitinhoCharges = 4
    const basicUnitId = data.unitList.find(u => !u.requiredTech && !u.uniqueToTribe && !u.naval)!.id
    const setProd = applyCommand(
      state,
      { type: 'SET_PRODUCTION', playerId: p0.id, cityId: cap.id, kind: 'unit', itemId: basicUnitId },
      data,
    )
    expect(setProd.error).toBeUndefined()
    state = setProd.state

    const unitsBeforeRush = Object.values(state.units).filter(u => u.ownerId === p0.id).length
    const rushRes = applyCommand(
      state,
      { type: 'USE_JEITINHO', playerId: p0.id, kind: 'concluir_producao', targetId: cap.id },
      data,
    )
    expect(rushRes.error).toBeUndefined()
    expect(Object.values(rushRes.state.units).filter(u => u.ownerId === p0.id).length).toBe(unitsBeforeRush + 1)
    state = rushRes.state

    const borderRes = applyCommand(
      state,
      { type: 'USE_JEITINHO', playerId: p0.id, kind: 'atravessar_fronteira' },
      data,
    )
    expect(borderRes.error).toBeUndefined()
    expect(Object.values(borderRes.state.units).filter(u => u.ownerId === p0.id).every(u => u.ignoreClosedBorders)).toBe(true)
    state = borderRes.state

    const unit = Object.values(state.units).find(u => u.ownerId === p0.id)!
    const moveAfterRes = applyCommand(
      state,
      { type: 'USE_JEITINHO', playerId: p0.id, kind: 'mover_apos_ataque', targetId: unit.id },
      data,
    )
    expect(moveAfterRes.error).toBeUndefined()
    expect(moveAfterRes.state.units[unit.id]!.moveAfterAttack).toBe(true)
    state = moveAfterRes.state

    // Teste exato de DESFAZER: executa movimento e desfaz voltando à coordenada anterior
    const startCoord = { ...state.units[unit.id]!.coord }
    const stepTarget = hexNeighbors(startCoord).find(c => {
      const t = state.tiles[coordKey(c)]
      return t && t.biome !== 'agua' && t.relief !== 'serra' && !Object.values(state.units).some(u => coordKey(u.coord) === coordKey(c))
    })
    if (stepTarget) {
      const moved = applyCommand(state, { type: 'MOVE_UNIT', playerId: p0.id, unitId: unit.id, to: stepTarget }, data)
      expect(moved.error).toBeUndefined()
      expect(coordKey(moved.state.units[unit.id]!.coord)).toBe(coordKey(stepTarget))

      const undone = applyCommand(moved.state, { type: 'USE_JEITINHO', playerId: p0.id, kind: 'desfazer' }, data)
      expect(undone.error).toBeUndefined()
      expect(coordKey(undone.state.units[unit.id]!.coord)).toBe(coordKey(startCoord))
    }
  })

  it('Rivalidade Histórica concede 2x XP simétrico e gera narração de clássico esportivo', () => {
    let state = createGameFromScenario(
      data.scenarios.m2_mvp!,
      { seed: 'm5-rivalry', playerTribeId: 'rio_de_janeiro', aiTribeIds: ['sao_paulo'] },
      data,
    )
    const p0 = state.players[0]!
    const p1 = state.players[1]!
    // Garante guerra aberta
    p0.diplomacy[p1.id]!.status = 'guerra'
    p1.diplomacy[p0.id]!.status = 'guerra'

    const u0 = Object.values(state.units).find(u => u.ownerId === p0.id && data.units[u.defId]!.strength > 0)!
    const u1 = Object.values(state.units).find(u => u.ownerId === p1.id && data.units[u.defId]!.strength > 0)!
    const adj = hexNeighbors(u0.coord).find(c => state.tiles[coordKey(c)])!
    u1.coord = { ...adj }
    p0.fog[coordKey(adj)] = 2

    const preview = previewUnitCombat(state, u0, u1, data)
    expect(preview.attackerStrength).toBeGreaterThan(0)

    const combatRes = applyCommand(
      state,
      { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: u0.id, defenderId: u1.id },
      data,
    )
    expect(combatRes.error).toBeUndefined()
    const combatEvt = combatRes.events.find(e => e.type === 'COMBAT_RESOLVED')
    expect(combatEvt).toBeDefined()
    expect(combatEvt?.payload?.isRivalBattle).toBe(true)
    expect(combatEvt?.narratorText).toBeTruthy()
    // XP de rivalidade dobrado (>= 12 para atacante em vez de 6)
    expect(combatRes.state.units[u0.id]!.xp).toBeGreaterThanOrEqual(12)
  })

  it('gera Gazeta da Terra Brasilis + Cordel de 4 estrofes e reproduz exatamente a partida no Replay determinístico', () => {
    let state = createGameFromScenario(
      data.scenarios.m2_mvp!,
      { seed: 'm5-replay-seed', playerTribeId: 'pernambuco', aiTribeIds: ['bahia', 'minas_gerais'] },
      data,
    )
    const p0 = state.players[0]!
    const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!

    // Sequência de comandos reais: Festa + Tech + 4 turnos completos com IAs
    let r = applyCommand(state, { type: 'START_FESTIVAL', playerId: p0.id, cityId: cap.id }, data)
    expect(r.error).toBeUndefined()
    state = r.state

    const firstTech = getAvailableTechsForPlayer(state, state.players[0]!, data)[0]!
    r = applyCommand(state, { type: 'SELECT_TECH', playerId: p0.id, techId: firstTech }, data)
    expect(r.error).toBeUndefined()
    state = r.state

    for (let t = 0; t < 4 && state.phase === 'playing'; t++) {
      r = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
      expect(r.error).toBeUndefined()
      state = runAllPendingAiTurns(r.state, data).state
    }

    // Testa geração de Jornal + Cordel de 4 estrofes
    const chronicle = generateEndgameChronicle(state, data)
    expect(chronicle.paperName).toBe('GAZETA DA TERRA BRASILIS')
    expect(chronicle.headline.length).toBeGreaterThan(10)
    expect(chronicle.cordelStanzas.length).toBe(4)
    for (const stanza of chronicle.cordelStanzas) {
      expect(stanza.length).toBe(4)
    }

    // Exporta payload determinístico e reexecuta do zero: estado final deve ser idêntico
    const payload = exportReplayPayload(state)
    expect(payload.commands.length).toBeGreaterThan(4)
    const replayed = replayFromPayload(payload, data)
    expect(replayed.errors).toEqual([])
    expect(replayed.appliedCount).toBe(payload.commands.length)
    expect(replayed.state.turn).toBe(state.turn)
    expect(replayed.state.rngState).toBe(state.rngState)
    expect(replayed.state.players.map(p => ({ id: p.id, score: p.score, gold: p.gold }))).toEqual(
      state.players.map(p => ({ id: p.id, score: p.score, gold: p.gold })),
    )
    expect(Object.keys(replayed.state.cities).sort()).toEqual(Object.keys(state.cities).sort())
    expect(Object.keys(replayed.state.units).sort()).toEqual(Object.keys(state.units).sort())
  })
})
    // (replaced below)
    // (replaced below)
