import type { RegionId } from '../../core/types'
import { CITY_MAIN_Z } from '../unitPresentation'
import { ModelBuilder, PAL } from './ModelBuilder'
import { buildWonder } from './WonderModels'

/** Três estágios de arquitetura; dentro do colonial e do moderno a última era ganha porte (`grand`). */
export type CityStage = 'aldeia' | 'colonial' | 'moderna'

export function cityStageForEra(era: number): CityStage {
  if (era <= 1) return 'aldeia'
  return era <= 4 ? 'colonial' : 'moderna'
}

/** Edifícios internos que aparecem no mapa, agrupados pelo que o jogador precisa ler de longe. */
export type CityProp = 'porto' | 'mercado' | 'quartel' | 'escola' | 'fabrica' | 'celeiro' | 'usina'

const PROP_BY_BUILDING: Readonly<Record<string, CityProp>> = {
  // Porto e estaleiros
  trapiche: 'porto', alfandega: 'porto', estaleiro: 'porto', terminal: 'porto', porto_araguaia: 'porto', estaleiro_jangadas: 'porto',
  porto_aracaju: 'porto', arsenal_marinha: 'porto', estaleiro_laguna: 'porto', forte_vitoria: 'quartel',
  // Mercados
  mercado_municipal: 'mercado', mercado_fluvial: 'mercado', ver_o_peso: 'mercado', mercado_modelo: 'mercado', armazem_cafe: 'mercado', casarao_azulejos: 'mercado',
  // Militar
  paco_armas: 'quartel', arsenal: 'quartel', academia_militar: 'quartel', posto_fronteira: 'quartel', forte_macapa_bld: 'quartel', mocambo_palmares: 'quartel', forte_cabedelo: 'quartel',
  // Ensino e ciência
  escola: 'escola', universidade: 'escola', jardim_botanico_bld: 'escola', instituto_pesquisa: 'escola', posto_telegrafico: 'escola',
  // Oficinas e indústria
  ferraria: 'fabrica', fundicao: 'fabrica', fabrica: 'fabrica', casa_fundicao_mg: 'fabrica', estacao_guapore: 'fabrica', engenho_mate: 'fabrica', barracao_seringal: 'fabrica', salina_mossoro: 'fabrica',
  // Mantimentos
  celeiro: 'celeiro', silo: 'celeiro', casa_farinha: 'celeiro', engenho_bld: 'celeiro', engenho_real: 'celeiro', terreiro_cafe: 'celeiro', curral_pedra: 'celeiro', estancia_sul: 'celeiro', fazenda_rio_branco: 'celeiro', casarao_goias: 'celeiro',
  usina_hidreletrica: 'usina',
}

/** Ordem de prioridade quando não cabem todos no hexágono. */
const PROP_PRIORITY: readonly CityProp[] = ['quartel', 'porto', 'mercado', 'usina', 'fabrica', 'escola', 'celeiro']

/** Edifícios que já se leem por outro caminho: a muralha (nível do forte) e a sede (peça central). */
const SHOWN_ELSEWHERE = new Set(['palicada', 'muralha_taipa', 'forte_pedra', 'fortaleza_abaluartada', 'casa_camara', 'prefeitura', 'palacio_alvorada'])

export function cityPropFor(buildingId: string): CityProp | null {
  return PROP_BY_BUILDING[buildingId] ?? null
}

export function isBuildingShownOnMap(buildingId: string): boolean {
  return buildingId in PROP_BY_BUILDING || SHOWN_ELSEWHERE.has(buildingId)
}

export function cityPropsFor(buildings: readonly string[]): CityProp[] {
  const present = new Set(buildings.map(cityPropFor).filter((p): p is CityProp => p !== null))
  return PROP_PRIORITY.filter(p => present.has(p))
}

export interface CityLook {
  readonly era: number
  readonly region: RegionId
  /** Estilo do bioma onde a cidade nasceu (`architectureStyle`): decide a casa da aldeia */
  readonly biomeStyle: string
  readonly population: number
  readonly isCapital: boolean
  readonly fortLevel: number
  readonly primary: string
  readonly secondary: string
  readonly buildings: readonly string[]
  readonly wonders: readonly string[]
}

const clampFort = (n: number): number => Math.max(0, Math.min(4, Math.floor(n)))
const houseCount = (pop: number): number => Math.max(1, Math.min(6, Math.floor(pop)))

export function cityLookKey(l: CityLook): string {
  return [
    l.era, l.region, cityStageForEra(l.era) === 'aldeia' ? l.biomeStyle : '', houseCount(l.population), l.isCapital ? 1 : 0,
    clampFort(l.fortLevel), l.primary, l.secondary, cityPropsFor(l.buildings).join('+'), l.wonders.join('+'),
  ].join('|')
}

/** Fachada, telhado e detalhe por região: a mesma vila muda de cara do Norte ao Sul sem modelo novo. */
const REGION_LOOK: Readonly<Record<RegionId, { walls: readonly string[]; roof: string; trim: string; modern: readonly string[]; accent: string }>> = {
  norte: { walls: ['#f3e6c4', '#e9d9a8', '#f7efd9'], roof: '#b9532f', trim: '#2f7d55', modern: ['#e6dcc0', '#c5d3b4', '#e9d3a6'], accent: '#3f8f5a' },
  nordeste: { walls: ['#4f97c9', '#f0c04f', '#e58a76', '#f8f0dc'], roof: '#cf5f33', trim: '#ffffff', modern: ['#f5ead0', '#f0c778', '#8fc3d6'], accent: '#e2893b' },
  centro_oeste: { walls: ['#e2b683', '#efd6ac', '#d9a773'], roof: '#b5532c', trim: '#6b4423', modern: ['#f0e8d6', '#e3d3b2', '#f6efdf'], accent: '#d7b44a' },
  sudeste: { walls: ['#fbf4e2', '#f3e3bd', '#fbf4e2'], roof: '#c4552d', trim: '#3d6fa8', modern: ['#d9cdb8', '#a9bac4', '#cfa889'], accent: '#5b8fb0' },
  sul: { walls: ['#f4ead6', '#e6c9a0', '#f4ead6'], roof: '#8f4128', trim: '#6e4526', modern: ['#d99a74', '#e6d9c2', '#c77f5c'], accent: '#a8452f' },
}

// ------------------------------------------------------------------ casas

/** Casa de aldeia conforme o bioma: palafita, oca comprida, choça de taipa ou toldo de couro. */
function villageHut(b: ModelBuilder, style: string, i: number): void {
  if (style === 'palafita') {
    for (const [x, z] of [[-0.13, -0.09], [0.13, -0.09], [-0.13, 0.09], [0.13, 0.09]] as const) b.cyl(0.014, 0.018, 0.13, 5, PAL.woodDark, { x, z })
    b.box(0.36, 0.025, 0.28, PAL.woodLight, { y: 0.12 })
    b.box(0.26, 0.11, 0.17, PAL.wood, { y: 0.145 })
    b.box(0.06, 0.08, 0.01, PAL.window, { y: 0.145, z: 0.088 })
    b.gable(0.36, 0.3, 0.17, i % 2 ? PAL.thatch : PAL.thatchDark, { y: 0.24 })
    b.rod([0.06, 0, 0.24], [0.06, 0.13, 0.13], 0.012, PAL.woodLight)
  } else if (style === 'colonial') {
    b.barrel(0.36, 0.15, i % 2 ? PAL.thatch : PAL.thatchDark, { sy: 1.35, sides: 8 })
    b.box(0.38, 0.02, 0.03, PAL.woodDark, { y: 0.195 })
    b.box(0.07, 0.11, 0.02, PAL.window, { z: 0.146 })
  } else if (style === 'estancia') {
    b.cyl(0.15, 0.16, 0.09, 7, '#c9a27c')
    b.cone(0.2, 0.2, 7, '#a8764c', { y: 0.085 })
    b.box(0.06, 0.08, 0.02, PAL.window, { z: 0.155 })
    b.rod([-0.02, 0.24, 0], [0.05, 0.36, 0.02], 0.009, PAL.woodDark)
    b.rod([0.02, 0.24, 0], [-0.05, 0.36, -0.02], 0.009, PAL.woodDark)
  } else {
    b.cyl(0.15, 0.16, 0.12, 9, PAL.clay)
    b.cone(0.21, 0.2, 9, i % 2 ? PAL.thatch : PAL.thatchDark, { y: 0.11 })
    b.box(0.06, 0.09, 0.02, PAL.window, { z: 0.152 })
  }
}

function colonialHouse(b: ModelBuilder, region: RegionId, i: number, tall: boolean): void {
  const look = REGION_LOOK[region]
  const wall = look.walls[i % look.walls.length]!
  const h = tall ? 0.27 : 0.17
  const lift = region === 'norte' ? 0.05 : 0
  if (lift) {
    for (const [x, z] of [[-0.12, -0.08], [0.12, -0.08], [-0.12, 0.08], [0.12, 0.08]] as const) b.box(0.03, lift, 0.03, PAL.woodDark, { x, z })
  }
  b.box(0.31, h, 0.23, wall, { y: lift })
  // Faixa de barrado na cor regional: é ela que dá o ar de casario brasileiro
  b.box(0.318, 0.035, 0.238, look.trim === '#ffffff' ? '#e8dcc4' : look.trim, { y: lift, shade: 0.2 })
  b.box(0.055, 0.1, 0.012, look.trim === '#ffffff' ? '#2d6b9a' : look.trim, { y: lift, z: 0.118 })
  for (const x of [-0.095, 0.095]) b.box(0.045, 0.05, 0.012, PAL.window, { x, y: lift + 0.075, z: 0.117 })
  if (tall) for (const x of [-0.095, 0, 0.095]) b.box(0.045, 0.055, 0.012, look.trim === '#ffffff' ? '#2d6b9a' : look.trim, { x, y: 0.18, z: 0.117 })
  if (region === 'sul') {
    // Enxaimel e telhado íngreme
    for (const x of [-0.15, 0, 0.15]) b.box(0.016, h, 0.01, PAL.woodDark, { x, z: 0.119 })
    b.gable(0.36, 0.3, 0.23, look.roof, { y: h })
  } else {
    b.hip(0.39, 0.31, 0.12, 0.14, look.roof, { y: lift + h })
  }
}

function modernBlock(b: ModelBuilder, region: RegionId, i: number, height: number): void {
  const look = REGION_LOOK[region]
  const wall = look.modern[i % look.modern.length]!
  const w = 0.25
  b.box(w + 0.05, 0.05, w + 0.03, PAL.concrete)
  b.box(w, height, w - 0.03, wall, { y: 0.05 })
  const floors = Math.max(2, Math.round(height / 0.085))
  for (let f = 0; f < floors; f += 1) {
    const y = 0.075 + (f * (height - 0.03)) / floors
    b.box(w + 0.008, 0.036, w - 0.022, i % 2 ? PAL.glass : PAL.glassDark, { y, shade: 0.4 })
  }
  if (i % 3 === 0) b.box(0.08, 0.05, 0.08, look.accent, { x: 0.04, y: height + 0.05 })
  else b.cyl(0.035, 0.035, 0.06, 7, '#9ab0b8', { x: -0.05, y: height + 0.05 })
}

// ------------------------------------------------------------------ peça central

function villageMain(b: ModelBuilder, l: CityLook): void {
  const s = l.isCapital ? 1.06 : 0.8
  b.at(0, 0, CITY_MAIN_Z, 0, s, () => {
    // Maloca grande: esteios à mostra, cobertura em dois lances e cumeeira cruzada
    b.cyl(0.37, 0.4, 0.2, 12, l.biomeStyle === 'taipa' ? PAL.clay : PAL.woodLight)
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + 0.13
      b.cyl(0.016, 0.02, 0.23, 5, PAL.woodDark, { x: Math.cos(a) * 0.42, z: Math.sin(a) * 0.42 })
    }
    b.cyl(0.27, 0.52, 0.36, 12, PAL.thatchDark, { y: 0.17 })
    // Faixa de trançado na cor do estado entre os dois lances de palha
    b.cyl(0.285, 0.3, 0.05, 12, l.primary, { y: 0.51, shade: 0.3 })
    b.cone(0.31, 0.46, 12, PAL.thatch, { y: 0.55 })
    b.rod([-0.12, 1.2, 0.02], [0.04, 0.92, 0], 0.014, PAL.woodDark)
    b.rod([0.12, 1.2, 0.02], [-0.04, 0.92, 0], 0.014, PAL.woodDark)
    b.box(0.16, 0.22, 0.05, PAL.window, { z: 0.385 })
    b.box(0.22, 0.03, 0.08, l.secondary, { y: 0.215, z: 0.4 })
  })
  if (l.isCapital) {
    // Mastros cerimoniais com penacho ladeando a entrada
    for (const x of [-0.27, 0.27]) {
      b.cyl(0.022, 0.03, 0.42, 6, PAL.wood, { x, z: 0.42 })
      b.cyl(0.032, 0.032, 0.05, 6, l.primary, { x, y: 0.26, z: 0.42 })
      b.cone(0.05, 0.13, 6, l.secondary, { x, y: 0.42, z: 0.42 })
    }
  }
}

function churchTower(b: ModelBuilder, x: number, z: number, h: number, wall: string, trim: string, cap: string): void {
  b.box(0.15, h, 0.15, wall, { x, z })
  for (const dx of [-0.075, 0.075]) b.box(0.022, h, 0.022, trim, { x: x + dx, z: z + 0.07 })
  b.box(0.06, 0.09, 0.012, PAL.window, { x, y: h - 0.13, z: z + 0.077 })
  b.box(0.18, 0.028, 0.18, trim, { x, y: h, z })
  b.dome(0.085, cap, { x, y: h + 0.028, z, sy: 1.15, sides: 8 })
  b.cyl(0.006, 0.006, 0.09, 4, PAL.gold, { x, y: h + 0.11, z })
  b.box(0.045, 0.01, 0.01, PAL.gold, { x, y: h + 0.165, z })
}

function colonialMain(b: ModelBuilder, l: CityLook): void {
  const look = REGION_LOOK[l.region]
  const trim = l.region === 'nordeste' ? '#d9a441' : look.trim
  const wall = l.region === 'centro_oeste' ? '#f1dcb6' : PAL.lime
  const grand = l.era >= 4
  const s = l.isCapital ? 1.06 : 0.84
  b.at(0, 0, CITY_MAIN_Z, 0, s, () => {
    b.box(0.74, 0.05, 0.7, PAL.stone)
    b.box(0.3, 0.035, 0.12, PAL.stoneDark, { z: 0.39 })
    if (l.isCapital) {
      // Paço com duas torres sineiras; o corpo cresce na era imperial
      const bodyH = grand ? 0.56 : 0.44
      b.box(0.58, bodyH, 0.46, wall, { y: 0.05, z: -0.05 })
      b.box(0.6, 0.03, 0.48, trim, { y: 0.05 + bodyH, z: -0.05 })
      b.hip(0.68, 0.56, 0.2, 0.26, l.primary, { y: 0.08 + bodyH, z: -0.05 })
      for (let i = 0; i < 4; i += 1) b.box(0.055, 0.09, 0.012, i % 2 ? PAL.window : trim, { x: -0.17 + i * 0.113, y: 0.29, z: 0.184 })
      if (grand) for (let i = 0; i < 4; i += 1) b.box(0.055, 0.08, 0.012, PAL.window, { x: -0.17 + i * 0.113, y: 0.44, z: 0.184 })
      // Frontão curvo
      b.box(0.24, bodyH + 0.14, 0.06, wall, { y: 0.05, z: 0.2 })
      b.gable(0.06, 0.28, 0.12, trim, { y: bodyH + 0.19, z: 0.2, ry: Math.PI / 2 })
      b.box(0.1, 0.17, 0.02, PAL.woodDark, { y: 0.05, z: 0.232 })
      b.cyl(0.05, 0.05, 0.014, 10, PAL.gold, { y: bodyH + 0.09, z: 0.236, rx: Math.PI / 2 })
      const th = grand ? 0.98 : 0.86
      churchTower(b, -0.25, 0.2, th, wall, trim, l.secondary)
      churchTower(b, 0.25, 0.2, th, wall, trim, l.secondary)
      if (grand) {
        b.cyl(0.13, 0.13, 0.14, 10, wall, { y: 0.74, z: -0.08 })
        b.dome(0.15, l.primary, { y: 0.88, z: -0.08, sy: 1.1 })
        b.cone(0.03, 0.16, 6, PAL.gold, { y: 1.03, z: -0.08 })
      }
    } else {
      // Matriz de uma torre
      b.box(0.36, 0.38, 0.56, wall, { x: 0.06, y: 0.05, z: -0.02 })
      b.gable(0.62, 0.44, 0.2, l.primary, { x: 0.06, y: 0.43, z: -0.02, ry: Math.PI / 2 })
      b.box(0.1, 0.17, 0.02, look.trim === '#ffffff' ? '#2d6b9a' : look.trim, { x: 0.06, y: 0.05, z: 0.265 })
      b.cyl(0.045, 0.045, 0.014, 10, PAL.gold, { x: 0.06, y: 0.34, z: 0.265, rx: Math.PI / 2 })
      churchTower(b, -0.2, 0.17, grand ? 0.86 : 0.74, wall, trim, l.secondary)
    }
  })
}

function modernMain(b: ModelBuilder, l: CityLook): void {
  const look = REGION_LOOK[l.region]
  const s = l.isCapital ? 1.06 : 0.84
  const late = l.era >= 6
  b.at(0, 0, CITY_MAIN_Z, 0, s, () => {
    b.box(0.76, 0.05, 0.7, PAL.concrete)
    if (l.isCapital) {
      // Torre-sede com pele de vidro, faixa na cor do estado e palácio de colunas à frente
      const h = late ? 1.28 : 0.92
      b.box(0.3, h, 0.24, look.modern[0]!, { y: 0.05, z: -0.17 })
      const floors = late ? 12 : 8
      for (let f = 0; f < floors; f += 1) b.box(0.309, 0.05, 0.249, f % 2 ? PAL.glass : PAL.glassDark, { y: 0.32 + (f * (h - 0.3)) / floors, z: -0.17, shade: 0.4 })
      b.box(0.05, h + 0.03, 0.262, l.primary, { x: -0.12, y: 0.05, z: -0.17, shade: 0.3 })
      b.box(0.32, 0.045, 0.26, l.secondary, { y: h + 0.05, z: -0.17 })
      b.rod([0.06, h + 0.09, -0.17], [0.06, h + 0.3, -0.17], 0.012, '#d9d9d9')
      b.box(0.66, 0.03, 0.34, '#fbfaf5', { y: 0.27, z: 0.14 })
      b.box(0.52, 0.2, 0.22, PAL.glassDark, { y: 0.05, z: 0.12 })
      for (let i = 0; i < 6; i += 1) b.cone(0.03, 0.22, 4, '#fbfaf5', { x: -0.28 + i * 0.112, y: 0.05, z: 0.28 })
      if (late) {
        b.box(0.18, 0.72, 0.18, look.modern[1]!, { x: 0.26, y: 0.05, z: -0.2 })
        for (let f = 0; f < 7; f += 1) b.box(0.189, 0.04, 0.189, PAL.glass, { x: 0.26, y: 0.1 + f * 0.092, z: -0.2, shade: 0.4 })
      }
    } else {
      // Prefeitura com torre do relógio
      b.box(0.62, 0.34, 0.34, look.modern[0]!, { y: 0.05, z: 0 })
      for (const y of [0.12, 0.24]) b.box(0.628, 0.06, 0.348, PAL.glassDark, { y, shade: 0.4 })
      b.box(0.66, 0.04, 0.38, l.primary, { y: 0.39 })
      b.box(0.17, 0.82, 0.17, look.accent, { y: 0.05, z: 0.1 })
      b.cyl(0.06, 0.06, 0.02, 12, '#fff9e8', { y: 0.7, z: 0.19, rx: Math.PI / 2 })
      b.box(0.2, 0.05, 0.2, l.secondary, { y: 0.87, z: 0.1 })
    }
  })
}

// ------------------------------------------------------------------ edifícios internos

export function buildCityProp(b: ModelBuilder, prop: CityProp, stage: CityStage, primary: string, secondary: string): void {
  const modern = stage === 'moderna'
  const wall = stage === 'aldeia' ? PAL.woodLight : modern ? PAL.concrete : PAL.lime
  const roof = stage === 'aldeia' ? PAL.thatch : modern ? '#8f9aa0' : PAL.tile
  switch (prop) {
    case 'porto': {
      // Trapiche com espelho d'água, guindaste e barco atracado
      b.cyl(0.25, 0.25, 0.018, 12, PAL.water, { shade: 0 })
      b.box(0.14, 0.03, 0.4, PAL.wood, { x: -0.08, y: 0.05 })
      for (const z of [-0.15, 0.02, 0.17]) for (const x of [-0.14, -0.02]) b.cyl(0.013, 0.013, 0.09, 5, PAL.woodDark, { x, z })
      b.at(0.11, 0.015, 0.03, 0.15, 1, () => {
        b.hull(0.26, 0.1, 0.06, modern ? '#d8dcdc' : PAL.woodDark, { deck: PAL.woodLight })
        if (!modern) {
          b.cyl(0.007, 0.007, 0.2, 5, PAL.wood, { y: 0.05 })
          b.raw([[0, 0.23, 0], [0, 0.08, 0], [0, 0.08, 0.11]], primary, { shade: 0 })
        } else b.box(0.05, 0.05, 0.07, primary, { y: 0.06, z: -0.05 })
      })
      const post = modern ? '#e3a32e' : PAL.wood
      b.box(0.035, 0.3, 0.035, post, { x: -0.1, y: 0.05, z: -0.13 })
      b.rod([-0.1, 0.33, -0.13], [0.1, 0.38, -0.04], 0.015, post)
      b.rod([0.09, 0.375, -0.045], [0.09, 0.22, -0.045], 0.005, PAL.ironDark)
      b.box(0.055, 0.045, 0.055, secondary, { x: 0.09, y: 0.18, z: -0.045 })
      break
    }
    case 'mercado': {
      // Barracas de toldo listrado na cor do estado
      b.box(0.42, 0.02, 0.32, '#d8c39a')
      for (const [x, z, c] of [[-0.1, -0.06, primary], [0.11, 0.07, secondary]] as const) {
        for (const dx of [-0.08, 0.08]) for (const dz of [-0.06, 0.06]) b.cyl(0.009, 0.009, 0.16, 4, PAL.woodDark, { x: x + dx, z: z + dz })
        b.box(0.17, 0.05, 0.1, PAL.woodLight, { x, y: 0.02, z })
        for (let i = 0; i < 4; i += 1) b.gable(0.05, 0.19, 0.07, i % 2 ? '#fff6e0' : c, { x: x - 0.075 + i * 0.05, y: 0.16, z })
        b.ball(0.018, '#e8772e', { x: x - 0.04, y: 0.065, z, detail: 4 })
        b.ball(0.018, '#e9c03a', { x: x + 0.01, y: 0.065, z: z + 0.02, detail: 4 })
        b.ball(0.018, '#6aa83c', { x: x + 0.05, y: 0.065, z, detail: 4 })
      }
      b.box(0.06, 0.06, 0.06, PAL.wood, { x: -0.15, y: 0.02, z: 0.1, ry: 0.4 })
      b.cyl(0.03, 0.034, 0.07, 7, PAL.woodDark, { x: 0.16, y: 0.02, z: -0.09 })
      break
    }
    case 'quartel': {
      b.box(0.36, 0.17, 0.2, stage === 'aldeia' ? PAL.wood : modern ? '#7d8a5c' : '#e7d3ab', { z: -0.05 })
      if (modern) b.barrel(0.38, 0.12, '#65744a', { y: 0.16, z: -0.05, sides: 7, sy: 0.8 })
      else b.hip(0.42, 0.27, 0.11, 0.2, stage === 'aldeia' ? PAL.thatchDark : primary, { y: 0.17, z: -0.05 })
      b.box(0.07, 0.11, 0.015, PAL.window, { z: 0.055 })
      // Guarita e cabide de lanças
      b.box(0.09, 0.27, 0.09, stage === 'aldeia' ? PAL.woodDark : PAL.stone, { x: 0.19, z: 0.09 })
      b.cone(0.085, 0.08, 4, primary, { x: 0.19, y: 0.27, z: 0.09, ry: Math.PI / 4 })
      b.rod([-0.2, 0.08, 0.13], [-0.04, 0.08, 0.13], 0.008, PAL.woodDark)
      for (const x of [-0.17, -0.12, -0.07]) b.rod([x, 0, 0.16], [x, 0.19, 0.11], 0.007, PAL.ironDark)
      break
    }
    case 'escola': {
      b.box(0.38, 0.035, 0.28, PAL.stone)
      b.box(0.32, 0.18, 0.19, wall, { y: 0.035, z: -0.02 })
      for (let i = 0; i < 5; i += 1) b.cyl(0.014, 0.016, 0.18, 6, '#fffaf0', { x: -0.14 + i * 0.07, y: 0.035, z: 0.105 })
      b.gable(0.36, 0.3, 0.1, modern ? '#4f7fa8' : roof, { y: 0.215 })
      if (modern) b.dome(0.09, '#dfe6e8', { x: 0.06, y: 0.27, z: -0.03 })
      else b.box(0.05, 0.12, 0.05, secondary, { y: 0.27 })
      break
    }
    case 'fabrica': {
      b.box(0.36, 0.15, 0.25, modern ? PAL.brick : stage === 'aldeia' ? PAL.clay : '#cfae84', { z: -0.02 })
      if (modern) {
        for (let i = 0; i < 3; i += 1) b.prism([[-0.12, 0], [0.12, 0], [-0.12, 0.09]], 0.115, i % 2 ? '#7c868c' : '#939da2', { x: -0.12 + i * 0.12, y: 0.15, z: -0.02 })
        b.cyl(0.026, 0.036, 0.42, 8, PAL.brick, { x: 0.15, z: 0.08 })
        b.cyl(0.03, 0.03, 0.035, 8, '#f3ead8', { x: 0.15, y: 0.35, z: 0.08 })
        b.cyl(0.024, 0.034, 0.34, 8, PAL.brick, { x: 0.07, z: 0.1 })
      } else {
        b.gable(0.42, 0.33, 0.12, roof, { y: 0.15, z: -0.02 })
        b.box(0.07, 0.36, 0.07, PAL.stoneDark, { x: 0.13, z: -0.06 })
        b.box(0.09, 0.09, 0.02, '#ff9a3c', { x: -0.06, z: 0.11, shade: 0 })
        b.box(0.06, 0.05, 0.04, PAL.ironDark, { x: 0.09, z: 0.17 })
      }
      break
    }
    case 'celeiro': {
      if (modern) {
        for (const [x, z, h] of [[-0.1, 0, 0.36], [0.05, -0.06, 0.4], [0.06, 0.1, 0.3]] as const) {
          b.cyl(0.075, 0.075, h, 10, '#dfe3e0', { x, z })
          b.cone(0.082, 0.06, 10, primary, { x, y: h, z })
        }
      } else {
        for (const [x, z] of [[-0.1, -0.07], [0.1, -0.07], [-0.1, 0.07], [0.1, 0.07]] as const) b.cyl(0.018, 0.026, 0.06, 5, PAL.stone, { x, z })
        b.box(0.28, 0.16, 0.21, PAL.wood, { y: 0.06 })
        b.box(0.08, 0.12, 0.012, PAL.woodDark, { y: 0.06, z: 0.107 })
        b.gable(0.34, 0.3, 0.14, roof, { y: 0.22 })
        b.ball(0.05, '#d9b45a', { x: 0.19, z: 0.11, detail: 5 })
        b.ball(0.042, '#cda24a', { x: 0.13, z: 0.16, detail: 5 })
      }
      break
    }
    case 'usina': {
      b.prism([[-0.03, 0.26], [0.03, 0.26], [0.15, 0], [-0.05, 0]], 0.4, '#d9d8d0', { z: -0.05 })
      for (const x of [-0.12, 0, 0.12]) b.prism([[0.03, 0.2], [0.05, 0.2], [0.17, 0], [0.14, 0]], 0.055, '#e9f6fa', { x, z: -0.04, shade: 0 })
      b.box(0.42, 0.012, 0.16, PAL.water, { z: 0.16, shade: 0 })
      b.box(0.4, 0.025, 0.05, PAL.concrete, { y: 0.26, z: -0.05 })
      break
    }
  }
}

// ------------------------------------------------------------------ muralha

/** Trecho das duas arestas da frente, junto ao vértice +Z, aberto para a guarnição */
const FRONT_OPENING = 0.46

function cityWalls(b: ModelBuilder, fort: number, primary: string): void {
  if (fort <= 0) return
  const apothem = 0.8
  const side = apothem * 1.1547
  for (let e = 0; e < 6; e += 1) {
    const phi = (e * Math.PI) / 3
    const open = e === 1 || e === 2 ? FRONT_OPENING : 0
    const shift = e === 1 ? -open / 2 : e === 2 ? open / 2 : 0
    const len = side - open
    const cx = Math.cos(phi) * apothem - Math.sin(phi) * shift
    const cz = Math.sin(phi) * apothem + Math.cos(phi) * shift
    b.at(cx, 0, cz, Math.PI / 2 - phi, 1, () => {
      if (fort === 1) {
        // Paliçada de troncos apontados
        const n = Math.round(len / 0.085)
        for (let i = 0; i < n; i += 1) {
          const x = -len / 2 + (i + 0.5) * (len / n)
          const h = 0.19 + (i % 3) * 0.016
          b.cyl(0.034, 0.036, h, 4, i % 2 ? PAL.wood : PAL.woodDark, { x })
          b.cone(0.034, 0.05, 4, PAL.woodLight, { x, y: h })
        }
        b.box(len, 0.024, 0.02, PAL.woodLight, { y: 0.12, z: 0.036 })
      } else if (fort === 2) {
        // Muro de taipa caiado com capa de telha
        b.box(len + 0.04, 0.21, 0.085, PAL.adobe)
        b.box(len + 0.04, 0.05, 0.095, PAL.stoneDark)
        b.gable(len + 0.06, 0.14, 0.05, PAL.tile, { y: 0.21 })
      } else {
        const h = fort === 4 ? 0.33 : 0.27
        b.prism([[-0.075, 0], [0.095, 0], [0.055, h], [-0.055, h]], len + 0.06, fort === 4 ? '#cfc3aa' : PAL.stone)
        const m = Math.round(len / 0.13)
        for (let i = 0; i < m; i += 1) b.box(0.07, 0.055, 0.1, fort === 4 ? '#e4d9c0' : PAL.stoneDark, { x: -len / 2 + (i + 0.5) * (len / m), y: h })
        if (fort === 4) b.box(len + 0.06, 0.035, 0.125, primary, { y: h - 0.075, shade: 0.2 })
      }
    })
  }
  if (fort >= 3) {
    for (let i = 0; i < 6; i += 1) {
      const a = Math.PI / 6 + (i * Math.PI) / 3
      if (i === 1) continue // vértice da frente: portão
      const x = Math.cos(a) * 0.87
      const z = Math.sin(a) * 0.87
      if (fort === 3) {
        b.cyl(0.095, 0.115, 0.36, 8, PAL.stone, { x, z })
        b.cone(0.125, 0.13, 8, primary, { x, y: 0.36, z })
      } else {
        // Baluarte com guarita e canhão
        b.cyl(0.125, 0.155, 0.37, 5, '#cfc3aa', { x, z, ry: -a })
        b.cyl(0.036, 0.042, 0.11, 6, PAL.lime, { x, y: 0.37, z })
        b.dome(0.045, primary, { x, y: 0.48, z, sides: 6 })
        b.at(x, 0.4, z, Math.PI / 2 - a, 1, () => void b.cyl(0.016, 0.022, 0.13, 6, PAL.ironDark, { x: 0.07, y: -0.05, z: 0.06, rx: Math.PI / 2 }))
      }
    }
    for (const x of [-0.38, 0.38]) {
      b.box(0.12, 0.38, 0.12, fort === 4 ? '#cfc3aa' : PAL.stone, { x, z: 0.71 })
      b.box(0.145, 0.045, 0.145, primary, { x, y: 0.38, z: 0.71 })
    }
  }
}

// ------------------------------------------------------------------ cidade inteira

/** Vagas em volta da peça central. A frente (+Z) fica livre para a guarnição. */
const SLOTS = {
  frontLeft: [-0.55, 0.36, 0.45],
  frontRight: [0.55, 0.36, -0.45],
  left: [-0.63, -0.08, 0.5],
  right: [0.63, -0.08, -0.5],
  backLeft: [-0.47, -0.5, 0.35],
  backRight: [0.47, -0.5, -0.35],
  back: [0, -0.68, 0],
} as const
type SlotId = keyof typeof SLOTS

const NOTABLE_ORDER: readonly SlotId[] = ['frontRight', 'left', 'right', 'frontLeft', 'backLeft', 'backRight', 'back']
const WONDER_ORDER: readonly SlotId[] = ['frontLeft', 'frontRight', 'left', 'right', 'backLeft', 'backRight', 'back']
const HOUSE_ORDER: readonly SlotId[] = ['frontLeft', 'right', 'backLeft', 'left', 'frontRight', 'backRight', 'back']

export function buildCity(b: ModelBuilder, l: CityLook): void {
  const stage = cityStageForEra(l.era)
  const fort = clampFort(l.fortLevel)
  // Chão: terra batida, calçamento ou asfalto claro, com aro na cor exata do estado
  const ground = stage === 'aldeia' ? '#c49a66' : stage === 'colonial' ? '#cdbb97' : '#b3aa98'
  b.cyl(0.915, 0.945, 0.03, 6, l.primary, { shade: 0.2 })
  b.cyl(0.865, 0.875, 0.045, 6, ground, { shade: 0.2 })
  b.at(0, 0.04, 0, 0, 1, () => {
    const k = fort >= 1 ? 0.93 : 1
    b.at(0, 0, 0, 0, k, () => {
      if (stage === 'aldeia') villageMain(b, l)
      else if (stage === 'colonial') colonialMain(b, l)
      else modernMain(b, l)

      const free = new Set(Object.keys(SLOTS) as SlotId[])
      const take = (order: readonly SlotId[], draw: (i: number) => void, scale: number): boolean => {
        const id = order.find(s => free.has(s))
        if (!id) return false
        free.delete(id)
        const [x, z, rot] = SLOTS[id]
        b.at(x, 0, z, id === 'back' ? 0 : rot, scale, () => draw(0))
        return true
      }
      for (const w of l.wonders) take(WONDER_ORDER, () => buildWonder(b, w, l.secondary), 0.74)
      for (const p of cityPropsFor(l.buildings)) {
        if (free.size <= 1) break
        take(NOTABLE_ORDER, () => buildCityProp(b, p, stage, l.primary, l.secondary), 0.96)
      }
      const houses = houseCount(l.population)
      for (let i = 0; i < houses; i += 1) {
        const ok = take(
          HOUSE_ORDER,
          () => {
            if (stage === 'aldeia') villageHut(b, l.biomeStyle, i)
            else if (stage === 'colonial') colonialHouse(b, l.region, i, l.era >= 4 && i % 2 === 0)
            else modernBlock(b, l.region, i, (l.era >= 6 ? 0.4 : 0.26) + ((i * 7) % 4) * 0.06)
          },
          stage === 'aldeia' ? 1.2 : stage === 'colonial' ? 1.16 : 1.08,
        )
        if (!ok) break
      }
    })
    cityWalls(b, fort, l.primary)
    if (stage === 'aldeia') {
      // Fogueira da praça
      b.cyl(0.055, 0.065, 0.02, 7, PAL.stoneDark, { x: -0.16, z: 0.62 })
      b.cone(0.03, 0.08, 5, '#ff9b38', { x: -0.16, y: 0.015, z: 0.62, shade: 0 })
    } else {
      // Canteiros da praça: verde quebra o chão claro e dá escala
      for (const [x, z] of [[-0.3, 0.6], [0.2, 0.64], [-0.14, 0.44]] as const) {
        if (stage === 'colonial') {
          b.cyl(0.01, 0.016, 0.2, 5, PAL.wood, { x, z })
          for (let i = 0; i < 5; i += 1) {
            const a = (i / 5) * Math.PI * 2
            b.rod([x, 0.2, z], [x + Math.cos(a) * 0.09, 0.165, z + Math.sin(a) * 0.09], 0.017, i % 2 ? PAL.leaf : PAL.leafDark, 3, 0.004)
          }
        } else {
          b.cyl(0.065, 0.07, 0.016, 8, '#7fae4a', { x, z })
          b.ball(0.05, PAL.leaf, { x, y: 0.05, z, detail: 5, smooth: false })
        }
      }
    }
    if (stage === 'moderna') {
      for (const x of [-0.24, 0.24]) {
        b.cyl(0.008, 0.01, 0.17, 5, PAL.ironDark, { x, z: 0.5 })
        b.ball(0.02, '#fff0b8', { x, y: 0.16, z: 0.5, detail: 4, shade: 0 })
      }
    }
  })
}
