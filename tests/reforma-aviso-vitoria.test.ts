import { describe, expect, it } from 'vitest'
import { applyCommand, computeGuardianMetrics, createGameFromScenario, loadGameData, runAllPendingAiTurns } from '../src/core'

describe('Reforma 4X — aviso público de vitória iminente', () => {
  const data = loadGameData()

  it('avisa todos quando alguém entra na contagem da Vitória Guardião, sem encerrar a partida', () => {
    const state = createGameFromScenario(
      data.scenarios.m4_brasil_historico!,
      { seed: 'aviso-guardiao', playerTribeId: 'amazonas', aiTribeIds: ['rio_grande_do_sul'] },
      data,
    )
    const p0 = state.players[0]!
    const allTiles = Object.values(state.tiles)
    for (const tile of allTiles) if (tile.ownerId === state.players[1]!.id) tile.nativeForest = false
    const owned = allTiles.filter(t => t.ownerId === p0.id)
    for (let i = 0; i < Math.min(6, owned.length); i++) {
      owned[i]!.nativeForest = true
      owned[i]!.biome = 'amazonia'
    }
    p0.era = 3
    p0.gold = computeGuardianMetrics(state, p0.id).goldGoal + 500
    expect(computeGuardianMetrics(state, p0.id).qualifies).toBe(true)

    const end = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
    expect(end.error).toBeUndefined()
    const round = runAllPendingAiTurns(end.state, data)
    const events = [...end.events, ...round.events]
    const warning = events.find(e => e.type === 'VICTORY_WARNING')

    expect(round.state.phase).toBe('playing')
    expect(round.state.players[0]!.guardianTurns).toBe(1)
    expect(warning?.message).toContain('Guardião à vista')
    expect(warning?.message).toContain('(1/3)')
    expect(warning?.message).toContain('vence em 2 turnos')
    expect(round.state.log.some(l => l.text.includes('Guardião à vista'))).toBe(true)
  })
})
