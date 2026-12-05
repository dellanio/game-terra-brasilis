import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  coordKey,
  createGameFromScenario,
  executeAiTurn,
  loadGameData,
  runAllPendingAiTurns,
} from '../src/core'
import { deleteSaveSlot, listSaveSlots, loadGameSlot, saveGameSlot } from '../src/storage/saveDb'

const data = loadGameData()

describe('Marco M1 — IA com névoa, partida completa até vitória e salvamento IndexedDB', () => {
  it('IA respeita a névoa de guerra e não reage a inimigos ocultos', () => {
    const scenario = data.scenarios.m1_duelo!
    const state = createGameFromScenario(scenario, { seed: 'm1-fog-check' }, data)
    // Passa turno do humano para ativar o turno da IA (p2)
    const afterHuman = applyCommand(state, { type: 'END_TURN', playerId: state.players[0]!.id }, data)
    expect(afterHuman.error).toBeUndefined()

    const aiState = afterHuman.state
    const aiPlayer = aiState.players[1]!
    const humanUnits = Object.values(aiState.units).filter(u => u.ownerId === aiState.players[0]!.id)
    // Garante que no turno 1 as unidades humanas estão fora da visão da IA
    for (const hu of humanUnits) {
      expect(aiPlayer.fog[coordKey(hu.coord)] ?? 0).toBe(0)
    }

    const aiTurn = executeAiTurn(aiState, aiPlayer.id, data)
    // A IA não deve emitir nenhum comando de ataque nem declarar guerra enquanto não vê o inimigo
    expect(aiTurn.commands.some(c => c.type === 'ATTACK_UNIT' || c.type === 'ATTACK_CITY')).toBe(false)
    expect(aiTurn.commands.some(c => c.type === 'DIPLOMACY_ACTION')).toBe(false)
    // A IA deve sempre encerrar o próprio turno via END_TURN e voltar o turno ao humano
    expect(aiTurn.commands[aiTurn.commands.length - 1]?.type).toBe('END_TURN')
    expect(aiTurn.state.activePlayerIndex).toBe(0)
    expect(aiTurn.state.turn).toBe(2)
  })

  it('executa uma partida completa de 2 tribos Era 1 do início à tela de vitória', () => {
    const scenario = data.scenarios.m1_duelo!
    let state = createGameFromScenario(
      scenario,
      { seed: 'm1-full-match', playerTribeId: 'amazonas', aiTribeIds: ['rio_grande_do_sul'], difficulty: 'normal' },
      data,
    )

    let guard = 0
    while (state.phase === 'playing' && guard < 120) {
      const active = state.players[state.activePlayerIndex]!
      // Ambos os lados jogados pela mesma interface Command
      const res = executeAiTurn(state, active.id, data)
      state = res.state
      guard += 1
    }

    expect(state.phase).toBe('ended')
    expect(state.winnerId).toBeTruthy()
    expect(['dominacao', 'pontuacao']).toContain(state.victoryType)
    expect(state.commandHistory.length).toBeGreaterThan(20)
  }, 15000)

  it('mantém determinismo total em partidas com IA usando a mesma semente', () => {
    const scenario = data.scenarios.m1_duelo!
    let a = createGameFromScenario(scenario, { seed: 'm1-det-seed', difficulty: 'dificil' }, data)
    let b = createGameFromScenario(scenario, { seed: 'm1-det-seed', difficulty: 'dificil' }, data)

    for (let turn = 0; turn < 8; turn += 1) {
      a = applyCommand(a, { type: 'END_TURN', playerId: a.players[0]!.id }, data).state
      a = runAllPendingAiTurns(a, data).state

      b = applyCommand(b, { type: 'END_TURN', playerId: b.players[0]!.id }, data).state
      b = runAllPendingAiTurns(b, data).state
    }

    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('salva e carrega partida em IndexedDB preservando exatamente o mesmo estado', async () => {
    const scenario = data.scenarios.m1_duelo!
    let state = createGameFromScenario(scenario, { seed: 'm1-save-test' }, data)
    state = applyCommand(state, { type: 'END_TURN', playerId: state.players[0]!.id }, data).state
    state = runAllPendingAiTurns(state, data).state

    const meta = await saveGameSlot('test_slot_m1', 'Duelo AM x RS', state, false)
    expect(meta.turn).toBe(state.turn)

    const loaded = await loadGameSlot('test_slot_m1')
    expect(loaded).not.toBeNull()
    expect(loaded).toEqual(state)

    const list = await listSaveSlots()
    expect(list.some(s => s.id === 'test_slot_m1')).toBe(true)

    await deleteSaveSlot('test_slot_m1')
    const afterDelete = await loadGameSlot('test_slot_m1')
    expect(afterDelete).toBeNull()
  })
})
