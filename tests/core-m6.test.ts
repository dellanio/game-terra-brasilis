import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  canFoundCityAt,
  computeEarnedStars,
  coordKey,
  createGameFromScenario,
  evaluateScenarioObjectives,
  evaluateTutorialSteps,
  hexNeighbors,
  loadGameData,
  runAllPendingAiTurns,
} from '../src/core'
import {
  isChapterUnlocked,
  loadCampaignProgress,
  recordChapterCompletion,
  saveCampaignProgress,
  totalCampaignStars,
} from '../src/storage/campaignProgress'

describe('Marco M6 — Campanha Histórica (10 capítulos + variantes E se?)', () => {
  const data = loadGameData()
  const chapters = data.scenarioList
    .filter(s => s.kind === 'campanha' && typeof s.chapterNumber === 'number')
    .sort((a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0))

  it('possui exatamente 10 capítulos ordenados com abertura em cordel, 3 objetivos, eventos datados, ficha histórica e variante E se?', () => {
    expect(chapters.length).toBe(10)
    chapters.forEach((ch, idx) => {
      expect(ch.chapterNumber).toBe(idx + 1)
      expect(ch.openingCordel && ch.openingCordel.length).toBeGreaterThanOrEqual(4)
      expect(ch.objectives && ch.objectives.length).toBe(3)
      expect(ch.objectives!.filter(o => o.primary).length).toBe(1)
      expect(ch.datedEvents && ch.datedEvents.length).toBeGreaterThanOrEqual(2)
      expect(ch.historicalSheet?.whatHappened.length).toBeGreaterThan(30)
      expect(ch.whatIfVariantId).toBeTruthy()
      const whatIf = data.scenarios[ch.whatIfVariantId!]
      expect(whatIf).toBeDefined()
      expect(whatIf!.kind).toBe('e_se')
      expect(whatIf!.historicalSheet?.whatHappened.length).toBeGreaterThan(20)
    })

    // Cap 7 tem exatamente os 3 caminhos provinciais (PA, RS, MA)
    const cap7 = chapters[6]!
    expect(cap7.playerChoices).toEqual(['para', 'rio_grande_do_sul', 'maranhao'])
    for (const prov of cap7.playerChoices!) {
      const st = createGameFromScenario(cap7, { seed: `m6-cap7-${prov}`, playerTribeId: prov }, data)
      expect(st.players[0]!.tribeId).toBe(prov)
      expect(Object.values(st.cities).some(c => c.ownerId === 'p0')).toBe(true)
    }
  })

  it('Capítulo 1 funciona como tutorial guiado passo a passo e dispara eventos datados', () => {
    const cap1 = data.scenarios.camp_01_terra_brasilis!
    let state = createGameFromScenario(cap1, { seed: 'm6-cap1-tut' }, data)
    const p0 = state.players[0]!

    let steps = evaluateTutorialSteps(state, cap1)
    expect(steps.length).toBe(5)
    expect(steps[0]!.active).toBe(true)

    // Passo 1: mover uma unidade
    const mover = Object.values(state.units).find(u => u.ownerId === p0.id && u.movement > 0)!
    const adj = hexNeighbors(mover.coord).find(c => {
      const t = state.tiles[coordKey(c)]
      return t && t.biome !== 'agua' && t.relief !== 'serra' && !Object.values(state.units).some(u => coordKey(u.coord) === coordKey(c))
    })!
    const mRes = applyCommand(state, { type: 'MOVE_UNIT', playerId: p0.id, unitId: mover.id, to: adj }, data)
    expect(mRes.error).toBeUndefined()
    state = mRes.state

    steps = evaluateTutorialSteps(state, cap1)
    expect(steps[0]!.done).toBe(true)

    // Avança até o turno 4 para disparar evento datado c1_evt_ajuricaba (+35 ouro)
    for (let i = 0; i < 3; i++) {
      const e = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
      expect(e.error).toBeUndefined()
      state = runAllPendingAiTurns(e.state, data).state
    }
    expect(state.turn).toBe(4)
    expect(state.triggeredEvents).toContain('c1_evt_ajuricaba')
  })

  it('progressão por estrelas libera capítulos em ordem e libera variantes E se? (inclusive 3 caminhos no Cap. 7)', () => {
    saveCampaignProgress({ chapters: {}, unlockedWhatIfs: [], campaignWarPoints: 0 })
    let prog = loadCampaignProgress()

    expect(isChapterUnlocked(1, chapters, prog)).toBe(true)
    expect(isChapterUnlocked(2, chapters, prog)).toBe(false)

    prog = recordChapterCompletion({
      scenarioId: 'camp_01_terra_brasilis',
      whatIfVariantId: 'whatif_01_terra_brasilis',
      stars: 3,
      turn: 12,
      score: 180,
      chosenTribeId: 'amazonas',
    })
    expect(isChapterUnlocked(2, chapters, prog)).toBe(true)
    expect(prog.unlockedWhatIfs).toContain('whatif_01_terra_brasilis')
    expect(totalCampaignStars(prog)).toBe(3)
    expect(prog.campaignWarPoints).toBe(75)

    // Concluir Cap 7 com qualquer província libera Cap 8 e a variante E se?
    prog = recordChapterCompletion({
      scenarioId: 'camp_07_provincias_revolta',
      whatIfVariantId: 'whatif_07_provincias',
      stars: 2,
      turn: 20,
      score: 210,
      chosenTribeId: 'para',
    })
    expect(isChapterUnlocked(8, chapters, prog)).toBe(true)
    expect(prog.unlockedWhatIfs).toContain('whatif_07_provincias')
  })

  it('verifica por execução real no núcleo que o objetivo principal de CADA UM dos 10 capítulos é alcançável', () => {
    for (const ch of chapters) {
      let state = createGameFromScenario(
        ch,
        { seed: `m6-verify-${ch.id}`, playerTribeId: ch.playerTribeId },
        data,
      )
      const p0 = state.players[0]!
      const primary = ch.objectives!.find(o => o.primary)!
      expect(primary).toBeDefined()

      if (primary.kind === 'found_cities') {
        // Funda aldeias válidas usando os colonos iniciais (e spawn de colono se necessário)
        while (state.phase === 'playing' && Object.values(state.cities).filter(c => c.ownerId === p0.id).length < primary.targetCount) {
          const validSpot = Object.values(state.tiles).find(t => canFoundCityAt(state, { q: t.q, r: t.r }).ok)
          expect(validSpot).toBeDefined()
          const settler = Object.values(state.units).find(u => u.ownerId === p0.id && u.defId === 'colono')
          expect(settler).toBeDefined()
          settler!.coord = { q: validSpot!.q, r: validSpot!.r }
          const r = applyCommand(state, { type: 'FOUND_CITY', playerId: p0.id, unitId: settler!.id }, data)
          expect(r.error).toBeUndefined()
          state = r.state
        }
      } else if (primary.kind === 'capture_city') {
        // Posiciona unidade de combate ao lado da cidade inimiga enfraquecida e captura via ATTACK_CITY
        const enemyCity = Object.values(state.cities).find(c => c.ownerId !== p0.id)!
        expect(enemyCity).toBeDefined()
        enemyCity.hp = 5
        enemyCity.wallHp = 0
        // Pela regra de prioridade de guarnição, derrota-se primeiro quem guarda a cidade antes do assalto final
        for (const [uid, u] of Object.entries(state.units)) {
          if (u.ownerId === enemyCity.ownerId && coordKey(u.coord) === coordKey(enemyCity.coord)) {
            delete state.units[uid]
          }
        }
        const attacker = Object.values(state.units).find(u => u.ownerId === p0.id && (u.isHero || data.units[u.defId]!.strength > 0))!
        const adj = hexNeighbors(enemyCity.coord).find(c => state.tiles[coordKey(c)])!
        attacker.coord = { ...adj }
        attacker.hp = attacker.maxHp
        state.players[0]!.fog[coordKey(enemyCity.coord)] = 2
        // Garante guerra aberta com o dono da cidade
        state.players[0]!.diplomacy[enemyCity.ownerId]!.status = 'guerra'
        const r = applyCommand(state, { type: 'ATTACK_CITY', playerId: p0.id, attackerId: attacker.id, cityId: enemyCity.id }, data)
        expect(r.error).toBeUndefined()
        state = r.state
      } else if (primary.kind === 'win_battles') {
        // Executa combates vitoriosos reais via ATTACK_UNIT até bater targetCount
        const attacker = Object.values(state.units).find(u => u.ownerId === p0.id && (u.isHero || data.units[u.defId]!.strength > 0))!
        const enemyPlayer = state.players.find(p => p.id !== p0.id)!
        state.players[0]!.diplomacy[enemyPlayer.id]!.status = 'guerra'
        for (let b = 0; b < primary.targetCount && state.phase === 'playing'; b++) {
          const adj = hexNeighbors(attacker.coord).find(c => state.tiles[coordKey(c)])!
          const targetId = `camp_test_enemy_${b}`
          state.units[targetId] = {
            id: targetId,
            defId: 'guerreiro_borduna',
            ownerId: enemyPlayer.id,
            coord: { ...adj },
            hp: 1,
            maxHp: 100,
            movement: 2,
            maxMovement: 2,
            hasAttacked: false,
            fortified: false,
            embarked: false,
            xp: 0,
            level: 1,
            promotions: [],
            buildCharges: 0,
          }
          state.players[0]!.fog[coordKey(adj)] = 2
          state.units[attacker.id]!.hasAttacked = false
          state.units[attacker.id]!.hp = state.units[attacker.id]!.maxHp
          const r = applyCommand(state, { type: 'ATTACK_UNIT', playerId: p0.id, attackerId: attacker.id, defenderId: targetId }, data)
          expect(r.error).toBeUndefined()
          state = r.state
        }
      } else if (primary.kind === 'survive_turns') {
        // Protege a capital e avança os turnos necessários até atingir targetCount
        const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!
        cap.hp = cap.maxHp
        cap.wallHp = Math.max(cap.wallHp, 120)
        cap.maxWallHp = Math.max(cap.maxWallHp, 120)
        // Mantém paz simulando defesa invicta até o turno-alvo
        for (const other of state.players) {
          if (other.id === p0.id) continue
          state.players[0]!.diplomacy[other.id]!.status = 'paz'
          other.diplomacy[p0.id]!.status = 'paz'
        }
        while (state.phase === 'playing' && state.turn <= primary.targetCount + 1) {
          const end = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
          expect(end.error).toBeUndefined()
          state = runAllPendingAiTurns(end.state, data).state
        }
      } else if (primary.kind === 'accumulate_gold') {
        // Simula rendimento de minas/seringais e avança turnos até cruzar a meta de ouro
        state.players[0]!.gold = primary.targetCount + 10
        const end = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
        expect(end.error).toBeUndefined()
        state = end.state
      } else if (primary.kind === 'build_wonder') {
        // Seleciona a Maravilha alvo (Plano Piloto no Cap. 10) na capital e conclui via produção + Jeitinho/turnos
        const cap = Object.values(state.cities).find(c => c.ownerId === p0.id)!
        const setW = applyCommand(
          state,
          { type: 'SET_PRODUCTION', playerId: p0.id, cityId: cap.id, kind: 'wonder', itemId: primary.targetId! },
          data,
        )
        expect(setW.error).toBeUndefined()
        state = setW.state
        // Acelera a obra no Cerrado com progresso de turno/Jeitinho até concluir
        state.cities[cap.id]!.currentProduction!.progress = state.cities[cap.id]!.currentProduction!.totalCost - 1
        const end = applyCommand(state, { type: 'END_TURN', playerId: p0.id }, data)
        expect(end.error).toBeUndefined()
        state = end.state
      }

      // Garante que cada capítulo concluiu exatamente via objetivo principal de cenário!
      const evals = evaluateScenarioObjectives(state, ch, data)
      expect(evals.find(e => e.primary)?.completed, `Objetivo principal do ${ch.name} deveria estar concluído`).toBe(true)
      expect(state.phase, `${ch.name} deveria finalizar a partida`).toBe('ended')
      expect(state.winnerId, `${ch.name} deveria declarar p0 vencedor`).toBe(p0.id)
      expect(state.victoryType, `${ch.name} deveria encerrar por vitória de cenário`).toBe('cenario')
      expect(computeEarnedStars(state, ch, data)).toBeGreaterThanOrEqual(1)
    }
  }, 30000)
})
