import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  createDailyScenario,
  createGameFromScenario,
  exportReplayPayload,
  loadGameData,
  replayFromPayload,
  runAllPendingAiTurns,
} from '../src/core'
import type { GameMode, GameState } from '../src/core'
import { loadGameSlot, saveGameSlot } from '../src/storage/saveDb'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/storage/settings'

const data = loadGameData()

function simulateFullMatch(initial: GameState): GameState {
  let state = initial
  let guard = 0
  const maxSteps = state.maxTurns * state.players.length + 60
  while (state.phase !== 'ended' && guard < maxSteps) {
    guard++
    const active = state.players[state.activePlayerIndex]
    if (!active) break
    if (active.isHuman) {
      const res = applyCommand(state, { type: 'END_TURN', playerId: active.id }, data)
      expect(res.error, `Falha no turno ${state.turn} (${state.mode}): ${res.error}`).toBeUndefined()
      state = res.state
    } else {
      state = runAllPendingAiTurns(state, data).state
    }
  }
  return state
}

describe('Marco M8 — Acabamento e Critérios de Aceite Finais', () => {
  it('partida completa contra 5 IAs termina sem travar e sem erro em CADA modo de jogo', () => {
    const fiveAis = ['bahia', 'pernambuco', 'sao_paulo', 'rio_de_janeiro', 'rio_grande_do_sul']
    const modeSetups: Array<{ mode: GameMode; build: () => GameState }> = [
      {
        mode: 'padrao',
        build: () =>
          createGameFromScenario(
            { ...data.scenarios.m2_mvp!, maxTurns: 28, mapWidth: 16, mapHeight: 14 },
            { seed: 'm8-padrao', playerTribeId: 'amazonas', aiTribeIds: fiveAis, difficulty: 'normal' },
            data,
          ),
      },
      {
        mode: 'epico',
        build: () =>
          createGameFromScenario(
            { ...data.scenarios.m3_epico!, maxTurns: 36, mapWidth: 18, mapHeight: 16 },
            { seed: 'm8-epico', playerTribeId: 'minas_gerais', aiTribeIds: fiveAis, difficulty: 'normal' },
            data,
          ),
      },
      {
        mode: 'campanha',
        build: () => {
          const sc = data.scenarioList.find(s => s.kind === 'campanha')!
          return createGameFromScenario(
            { ...sc, maxTurns: 25 },
            { seed: 'm8-campanha', playerTribeId: 'minas_gerais', aiTribeIds: fiveAis, difficulty: 'normal' },
            data,
          )
        },
      },
      {
        mode: 'e_se',
        build: () => {
          const sc = data.scenarioList.find(s => s.kind === 'e_se')!
          return createGameFromScenario(
            { ...sc, maxTurns: 25 },
            { seed: 'm8-ese', playerTribeId: 'minas_gerais', aiTribeIds: fiveAis, difficulty: 'normal' },
            data,
          )
        },
      },
      {
        mode: 'desafio_dia',
        build: () => {
          const daily = createDailyScenario('2026-12-04', data)
          const pId = daily.playerTribeId ?? 'amazonas'
          const distinctAis = data.tribeList.map(t => t.id).filter(id => id !== pId).slice(0, 5)
          return createGameFromScenario(
            daily,
            {
              seed: daily.seed ?? 'daily-2026-12-04',
              playerTribeId: pId,
              aiTribeIds: distinctAis,
              difficulty: 'normal',
            },
            data,
          )
        },
      },
      {
        mode: 'link_async',
        build: () =>
          createGameFromScenario(
            { ...data.scenarios.m2_mvp!, kind: 'link_async', maxTurns: 24, mapWidth: 16, mapHeight: 14 },
            { seed: 'm8-link-async', playerTribeId: 'ceara', aiTribeIds: fiveAis, difficulty: 'normal' },
            data,
          ),
      },
    ]

    for (const setup of modeSetups) {
      const start = setup.build()
      expect(start.mode).toBe(setup.mode)
      expect(start.players.filter(p => !p.isHuman).length).toBe(5)

      const finished = simulateFullMatch(start)
      expect(finished.phase).toBe('ended')
      expect(finished.winnerId).toBeTruthy()
      expect(finished.victoryType).toBeTruthy()
      for (const p of finished.players) {
        expect(Number.isFinite(p.score)).toBe(true)
        expect(Number.isFinite(p.gold)).toBe(true)
      }
    }
  }, 60000)

  it('salvar em IndexedDB, recarregar e reproduzir replay gera EXATAMENTE o mesmo estado final', async () => {
    const start = createGameFromScenario(
      data.scenarios.m2_mvp!,
      {
        seed: 'm8-replay-determinism',
        playerTribeId: 'bahia',
        aiTribeIds: ['amazonas', 'pernambuco', 'minas_gerais', 'sao_paulo', 'rio_grande_do_sul'],
        difficulty: 'normal',
      },
      data,
    )

    // Avança 4 turnos e salva no IndexedDB
    let mid = start
    for (let t = 0; t < 4 && mid.phase !== 'ended'; t++) {
      const active = mid.players[mid.activePlayerIndex]!
      mid = applyCommand(mid, { type: 'END_TURN', playerId: active.id }, data).state
      mid = runAllPendingAiTurns(mid, data).state
    }

    await saveGameSlot('m8_test_slot', 'Partida M8', mid, false)
    const reloaded = await loadGameSlot('m8_test_slot')
    expect(reloaded).not.toBeNull()
    expect(JSON.stringify(reloaded)).toBe(JSON.stringify(mid))

    // Avança mais 3 turnos após carregar e exporta replay da partida salva
    let after = reloaded!
    for (let t = 0; t < 3 && after.phase !== 'ended'; t++) {
      const active = after.players[after.activePlayerIndex]!
      after = applyCommand(after, { type: 'END_TURN', playerId: active.id }, data).state
      after = runAllPendingAiTurns(after, data).state
    }

    const payload = exportReplayPayload(after)
    expect(payload.commands.length).toBeGreaterThan(6)
    const replayed = replayFromPayload(payload, data)
    expect(replayed.errors).toEqual([])
    expect(replayed.appliedCount).toBe(payload.commands.length)
    expect(replayed.state.turn).toBe(after.turn)
    expect(replayed.state.rngState).toBe(after.rngState)
    expect(replayed.state.winnerId).toBe(after.winnerId)
    expect(replayed.state.players.map(p => ({ id: p.id, score: p.score, gold: p.gold, era: p.era }))).toEqual(
      after.players.map(p => ({ id: p.id, score: p.score, gold: p.gold, era: p.era })),
    )
    expect(Object.keys(replayed.state.cities).sort()).toEqual(Object.keys(after.cities).sort())
    expect(Object.keys(replayed.state.units).sort()).toEqual(Object.keys(after.units).sort())
  })

  it('opções do jogador (volume, qualidade, velocidade, daltonismo) persistem e restauram com fallback seguro', () => {
    const def = loadSettings()
    expect(def).toEqual(DEFAULT_SETTINGS)

    const mem = new Map<string, string>()
    const prevLS = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => mem.set(k, v),
        removeItem: (k: string) => mem.delete(k),
      },
    })
    try {
      saveSettings({
        musicVolume: 0.7,
        sfxVolume: 0.9,
        muted: true,
        graphicsQuality: 'baixa',
        animationSpeed: 2,
        colorblindMode: 'deuteranopia',
        showTooltips: false,
      })
      const loaded = loadSettings()
      expect(loaded.musicVolume).toBe(0.7)
      expect(loaded.sfxVolume).toBe(0.9)
      expect(loaded.muted).toBe(true)
      expect(loaded.graphicsQuality).toBe('baixa')
      expect(loaded.animationSpeed).toBe(2)
      expect(loaded.colorblindMode).toBe('deuteranopia')
      expect(loaded.showTooltips).toBe(false)
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevLS })
    }
  })

  it('enciclopédia e arquivos de dados atendem contagem completa, pt-BR íntegro e cuidados históricos', () => {
    expect(data.tribeList.length).toBe(27)
    // 6 biomas terrestres brasileiros ativos + 1 água = 7 ativos; 5 expansão América do Sul desativados
    const enabledLandBiomes = data.biomeList.filter(b => b.enabled && b.id !== 'agua')
    expect(enabledLandBiomes.length).toBe(6)
    expect(data.biomeList.filter(b => !b.enabled).length).toBe(5)
    expect(data.heroList.length).toBe(27)
    expect(data.techList.length).toBe(36)
    expect(data.wonderList.length).toBe(7)
    expect(data.enchantedList.length).toBe(8)
    expect(data.festivalList.length).toBe(27)
    expect(data.recipeList.length).toBe(20)
    expect(data.scenarioList.filter(s => s.kind === 'campanha').length).toBe(10)
    expect(data.scenarioList.filter(s => s.kind === 'e_se').length).toBe(10)

    for (const [k, v] of Object.entries(data.strings)) {
      expect(v.trim().length, `String vazia em ${k}`).toBeGreaterThan(0)
    }

    const resourceIds = data.resourceList.map(r => r.id)
    const unitIds = data.unitList.map(u => u.id)
    const buildingIds = data.buildingList.map(b => b.id)
    for (const id of [...resourceIds, ...unitIds, ...buildingIds]) {
      expect(id.toLowerCase()).not.toContain('escrav')
    }
  })

  it('todos os documentos obrigatórios de entrega e README existem e estão preenchidos', () => {
    const docs = import.meta.glob(['../README.md', '../docs/*.md'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const required = [
      '../README.md',
      '../docs/progresso.md',
      '../docs/decisoes.md',
      '../docs/assets.md',
      '../docs/audio.md',
      '../docs/deploy.md',
      '../docs/balanceamento.md',
    ]
    for (const key of required) {
      const content = docs[key]
      expect(content, `Documento ausente: ${key}`).toBeDefined()
      expect((content ?? '').trim().length, `Documento muito curto: ${key}`).toBeGreaterThan(400)
    }
  })
})
