import { describe, expect, it } from 'vitest'
import { createGameFromScenario, getAvailableTechsForPlayer, loadGameData } from '../src/core'
import {
  buildTechTreeLayout,
  getEraUnlockProgress,
  getTechLineage,
  getTechNodeStateInfo,
  resolveTechUnlockBadge,
} from '../src/ui/techTreeLayout'

describe('Árvore Tecnológica Horizontal (Timeline)', () => {
  const data = loadGameData()

  it('posiciona todas as 36 tecnologias em timeline horizontal da esquerda para a direita sem sobreposição', () => {
    const layout = buildTechTreeLayout(data, 6)
    expect(layout.nodes).toHaveLength(36)
    expect(layout.eraBands).toHaveLength(6)
    expect(layout.totalCols).toBeGreaterThanOrEqual(7) // Era 3 possui 2 sub-colunas (mineracao -> casa_fundicao)
    expect(layout.canvasWidth).toBeGreaterThan(layout.canvasHeight)

    // Sem sobreposição de cartões
    for (let i = 0; i < layout.nodes.length; i += 1) {
      const a = layout.nodes[i]!
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        const b = layout.nodes[j]!
        const overlapsX = a.x < b.x + b.width && a.x + a.width > b.x
        const overlapsY = a.y < b.y + b.height && a.y + a.height > b.y
        expect(overlapsX && overlapsY, `Sobreposição entre ${a.tech.id} e ${b.tech.id}`).toBe(false)
      }
    }
  })

  it('garante que todas as conexões fluem estritamente da esquerda para a direita sem cortar cartões intermediários', () => {
    const layout = buildTechTreeLayout(data, 6)
    expect(layout.edges.length).toBeGreaterThan(25)

    for (const edge of layout.edges) {
      const from = layout.nodeById[edge.fromId]!
      const to = layout.nodeById[edge.toId]!
      expect(from, `Origem ausente: ${edge.fromId}`).toBeDefined()
      expect(to, `Destino ausente: ${edge.toId}`).toBeDefined()
      expect(from.col, `Aresta ${edge.id} não flui para a direita`).toBeLessThan(to.col)
      expect(edge.startX).toBeLessThan(edge.endX)
      expect(edge.path.startsWith('M ')).toBe(true)

      if (edge.skipsColumns && edge.channelY !== null) {
        const intermediateNodes = layout.nodes.filter(n => n.col > from.col && n.col < to.col)
        for (const mid of intermediateNodes) {
          const hitsCard = edge.channelY >= mid.y && edge.channelY <= mid.y + mid.height
          expect(hitsCard, `Canal da aresta ${edge.id} (y=${edge.channelY}) cruza o cartão ${mid.tech.id}`).toBe(false)
        }
      }
    }

    // Verifica explicitamente dependência intra-era (Era 3: mineracao -> casa_fundicao)
    expect(layout.nodeById.mineracao!.col).toBeLessThan(layout.nodeById.casa_fundicao!.col)
  })

  it('resolve todos os desbloqueios (unlocks) das 36 tecnologias para rótulos legíveis em português', () => {
    for (const tech of data.techList) {
      for (const unlockId of tech.unlocks) {
        const badge = resolveTechUnlockBadge(unlockId, data)
        expect(badge.name.length).toBeGreaterThan(0)
        expect(badge.name.includes('_'), `ID cru exposto em ${tech.id}: ${badge.name}`).toBe(false)
        expect(badge.detail.length).toBeGreaterThan(0)
      }
    }
  })

  it('calcula estados (concluída, pesquisando, disponível, bloqueada), trava de Era e linhagem corretamente', () => {
    const scenario = data.scenarios.m3_epico ?? data.scenarioList[0]!
    const state = createGameFromScenario(scenario, { seed: 'tech-timeline-test', playerTribeId: 'amazonas' }, data)
    const player = state.players[0]!
    player.completedTechs = ['roca_mandioca']
    player.currentTechId = 'arco_borduna'
    player.scienceStored = 11
    player.techImpulses = ['pesca_canoagem']

    const avail = new Set(getAvailableTechsForPlayer(state, player, data))

    const completedInfo = getTechNodeStateInfo(data.technologies.roca_mandioca!, state, player, avail, 6, data)
    expect(completedInfo.status).toBe('completed')
    expect(completedInfo.progressPct).toBe(100)

    const activeInfo = getTechNodeStateInfo(data.technologies.arco_borduna!, state, player, avail, 6, data)
    expect(activeInfo.status).toBe('active')
    expect(activeInfo.progressPct).toBeGreaterThan(0)
    expect(activeInfo.progressPct).toBeLessThan(100)

    const availBoostedInfo = getTechNodeStateInfo(data.technologies.pesca_canoagem!, state, player, avail, 6, data)
    expect(availBoostedInfo.status).toBe('available')
    expect(availBoostedInfo.boosted).toBe(true)
    expect(availBoostedInfo.cost).toBeLessThan(availBoostedInfo.baseCost)

    // Era 2 bloqueada enquanto não completar 4 techs da Era 1
    const era2Locked = getTechNodeStateInfo(data.technologies.extrativismo!, state, player, avail, 6, data)
    expect(era2Locked.status).toBe('locked')
    expect(era2Locked.prevEraShortfall).toBe(3)
    expect(getEraUnlockProgress(2, player, data).isEraUnlocked).toBe(false)

    // Linhagem de mineração inclui ancestrais (roca_mandioca, extrativismo) e descendentes (casa_fundicao, banco, ...)
    const layout = buildTechTreeLayout(data, 6)
    const lineage = getTechLineage('mineracao', layout.edges)
    expect(lineage.ancestors.has('extrativismo')).toBe(true)
    expect(lineage.ancestors.has('roca_mandioca')).toBe(true)
    expect(lineage.descendants.has('casa_fundicao')).toBe(true)
    expect(lineage.descendants.has('banco')).toBe(true)
  })
})
