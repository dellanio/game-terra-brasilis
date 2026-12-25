import { describe, expect, it } from 'vitest'
import { loadGameData } from '../src/core'
import type { DistrictType, ImprovementType, RegionId } from '../src/core/types'
import { buildCity, cityLookKey, cityPropsFor, cityStageForEra, isBuildingShownOnMap } from '../src/render/kit/CityModels'
import type { CityLook } from '../src/render/kit/CityModels'
import { ModelBuilder } from '../src/render/kit/ModelBuilder'
import { buildDistrict, buildImprovement } from '../src/render/kit/TileModels'
import { buildWonder } from '../src/render/kit/WonderModels'
import { getCityDamageTier } from '../src/render/unitPresentation'

const look = (o: Partial<CityLook> = {}): CityLook => ({
  era: 1, region: 'nordeste', biomeStyle: 'taipa', population: 9, isCapital: true, fortLevel: 0,
  primary: '#123456', secondary: '#abcdef', buildings: [], wonders: [], ...o,
})
const tris = (fn: (b: ModelBuilder) => void): number => {
  const b = new ModelBuilder()
  fn(b)
  return b.triangles
}

const gameData = loadGameData()

describe('maquetes procedurais', () => {
  it('três estágios de arquitetura ao longo das seis eras', () => {
    expect([1, 2, 3, 4, 5, 6].map(cityStageForEra)).toEqual(['aldeia', 'colonial', 'colonial', 'colonial', 'moderna', 'moderna'])
    expect(new Set([1, 2, 4, 5, 6].map(era => cityLookKey(look({ era })))).size).toBe(5)
  })

  it('cidade cheia respeita o orçamento de 4.500 triângulos em toda era, região e muralha', () => {
    const all = Object.keys(gameData.buildings)
    let worst = 0
    for (const era of [1, 2, 4, 5, 6])
      for (const region of ['norte', 'nordeste', 'centro_oeste', 'sudeste', 'sul'] as RegionId[])
        for (const fortLevel of [0, 1, 2, 3, 4])
          for (const buildings of [[], all])
            worst = Math.max(worst, tris(b => buildCity(b, look({ era, region, fortLevel, buildings, wonders: buildings.length ? ['teatro_amazonas'] : [] }))))
    expect(worst).toBeLessThanOrEqual(4500)
    // 250 cidades montadas: ~1,6 s sozinho, mais com a CPU disputada
  }, 20_000)

  it('Maravilhas, distritos e melhorias são únicos e ficam abaixo de 2.500 triângulos', () => {
    const wonders = Object.keys(gameData.wonders).map(id => tris(b => buildWonder(b, id, '#ffffff')))
    expect(wonders).toHaveLength(7)
    expect(new Set(wonders).size).toBe(7)
    const improvements: ImprovementType[] = ['roca', 'fazenda', 'curral', 'engenho', 'mina', 'garimpo', 'seringal', 'serraria', 'salina', 'poco_petroleo', 'forte_isolado']
    const districts: DistrictType[] = ['engenho', 'porto', 'quartel', 'oficina', 'liceu']
    const tiles = [
      ...improvements.map(i => tris(b => buildImprovement(b, i, 'antiga'))),
      ...districts.flatMap(d => [tris(b => buildDistrict(b, d, 'antiga', '#ff0000', '#00ff00')), tris(b => buildDistrict(b, d, 'moderna', '#ff0000', '#00ff00'))]),
    ]
    for (const n of [...wonders, ...tiles]) {
      expect(n).toBeGreaterThan(60)
      expect(n).toBeLessThanOrEqual(2500)
    }
  })

  it('todo edifício do jogo aparece na cidade, sozinho ou pela categoria', () => {
    expect(Object.keys(gameData.buildings).filter(id => !isBuildingShownOnMap(id))).toEqual([])
    expect(cityPropsFor(['mercado_municipal', 'paco_armas', 'trapiche'])).toEqual(['quartel', 'porto', 'mercado'])
  })

  it('a cidade ferida passa por fumaça, fogo e ruína', () => {
    expect([100, 70, 50, 20].map(hp => getCityDamageTier(hp, 100))).toEqual([0, 1, 2, 3])
  })
})
