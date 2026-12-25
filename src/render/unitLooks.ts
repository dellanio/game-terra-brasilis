import poses from './atlasPoses.json'
import type { UnitDef } from '../core/types'
import type { ModelBuilder } from './kit/ModelBuilder'
import {
  ammoChest, barge, carrier, escort, fieldGun, figure, gunboat, handCart, mortar, mounted, packMule, pikes, raft, ram, sailingShip, SKIN, standard, submarine, supplyTrain, warCanoe,
} from './kit/UnitKit'
import type { FigureLook, KitColors, SailLook } from './kit/UnitKit'

/** Arquivos GLB disponíveis (public/assets/units) */
export type UnitModelId =
  | 'guerreiro' | 'lanceiro' | 'arqueiro' | 'cavaleiro' | 'canhao' | 'canoa' | 'caravela' | 'colono' | 'mosqueteiro' | 'fuzileiro' | 'blindado' | 'couracado'

export type AtlasId = `u-${string}` | `h-${string}` | `e-${string}`

export interface UnitLook {
  readonly atlasId?: AtlasId
  /** Miniatura GLB de base; sem ela a peça é toda procedural */
  readonly base?: UnitModelId
  /** Banho de cor sobre a textura da GLB (multiplica a cor base) */
  readonly tint?: string
  /** Peça procedural: o corpo todo, ou os acessórios por cima da GLB */
  readonly kit?: (b: ModelBuilder, k: KitColors) => void
  /** Estandarte do estado atrás do ombro (toda unidade única) */
  readonly standard?: readonly [x: number, z: number, h: number]
  readonly height: number
  readonly idleYaw: number
  /** Eras em que este visual é verossímil; `tests/unit-looks.test.ts` cobra que a unidade caiba aqui */
  readonly eras: readonly [number, number]
  /** Texto da tabela de docs/assets.md */
  readonly label: string
}

const SHOOT_YAW = 0.8
const RIDE_YAW = 0.85
const SHIP_YAW = 1.0
const BACK: readonly [number, number, number] = [-0.33, -0.2, 1.32]
const HORSE_BACK: readonly [number, number, number] = [-0.24, -0.3, 1.42]
const STERN: readonly [number, number, number] = [0, -0.5, 1.02]

type LookRest = Partial<Pick<UnitLook, 'standard' | 'tint' | 'kit' | 'idleYaw'>>
const glb = (base: UnitModelId, height: number, idleYaw: number, eras: readonly [number, number], label: string, rest: LookRest = {}): UnitLook => ({ base, height, idleYaw, eras, label, ...rest })
const foot = (f: FigureLook, eras: readonly [number, number], label: string, rest: LookRest = {}): UnitLook => ({
  height: 1.06, idleYaw: ['mosquete', 'baioneta', 'fuzil', 'besta', 'arco'].includes(f.tool) ? SHOOT_YAW : 0.12, eras, label, kit: (b, k) => figure(b, f, k), ...rest,
})
const rider = (f: FigureLook, coat: string, mane: string, eras: readonly [number, number], label: string, rest: LookRest = {}): UnitLook => ({
  height: 1.24, idleYaw: RIDE_YAW, eras, label, kit: (b, k) => mounted(b, f, coat, mane, k), ...rest,
})
const ship = (s: SailLook, height: number, eras: readonly [number, number], label: string, rest: LookRest = {}): UnitLook => ({
  height, idleYaw: SHIP_YAW, eras, label, kit: (b, k) => sailingShip(b, s, k), ...rest,
})
const machine = (kit: (b: ModelBuilder, k: KitColors) => void, height: number, idleYaw: number, eras: readonly [number, number], label: string): UnitLook => ({ height, idleYaw, eras, label, kit })

const { indigena, negra, parda, branca } = SKIN

/**
 * Uma linha por unidade do jogo: nada mais cai no modelo "da classe". Para uma unidade nova, acrescente aqui
 * (o teste acusa quem ficar de fora).
 */
const RESERVE_LOOKS: Readonly<Record<string, UnitLook>> = {
  // ---- Era 1
  guerreiro_borduna: glb('guerreiro', 1.05, 0, [1, 1], 'guerreiro com borduna e cocar'),
  arqueiro: glb('arqueiro', 1.05, 0.95, [1, 1], 'arqueiro indígena'),
  batedor: foot({ skin: indigena, shirt: 'P', pants: 'P', boots: null, sash: 'S', hat: 'none', tool: 'lanca', extras: ['aljava', 'rolo'], bareChest: true }, [1, 1], 'batedor de lança leve, sem cocar'),
  colono: glb('colono', 1.02, 0, [1, 6], 'colono de enxada com carrinho de mudança', { kit: handCart }),
  trabalhador: foot({ skin: parda, shirt: '#e8dcc0', pants: '#7a5a3a', boots: null, sash: 'P', hat: 'palha', hatColor: '#dcb765', tool: 'picareta', extras: ['fardo'] }, [1, 6], 'trabalhador de picareta e fardo'),
  canoa: glb('canoa', 0.46, 0.8, [1, 1], 'canoa ubá'),
  // ---- Era 2
  lanceiro: glb('lanceiro', 1.08, 0, [2, 3], 'lanceiro de morrião e rodela'),
  besteiro: foot({ skin: branca, shirt: 'P', pants: '#5b4636', sash: null, hat: 'morriao', hatColor: '#aab3b8', tool: 'besta', extras: ['aljava', 'barba'] }, [2, 3], 'besteiro de morrião'),
  batedor_montado: glb('cavaleiro', 1.2, 0.5, [1, 5], 'cavaleiro de chapéu de couro'),
  ariete: machine(ram, 0.8, 0.8, [2, 3], 'aríete coberto sobre rodas'),
  caravela: glb('caravela', 1.15, SHIP_YAW, [2, 3], 'caravela'),
  tropa_mulas: machine(packMule, 0.98, RIDE_YAW, [2, 5], 'mula com bruacas'),
  // ---- Era 3
  terco_ordenancas: glb('lanceiro', 1.08, 0, [2, 3], 'lanceiro com piques longos do terço', { tint: '#ffdcae', kit: pikes }),
  arcabuzeiro: glb('mosqueteiro', 1.05, SHOOT_YAW, [3, 3], 'mosqueteiro de casaca'),
  dragao: rider({ skin: branca, shirt: 'P', pants: '#efe6d0', sash: 'S', hat: 'tricornio', hatColor: '#2a2420', tool: 'espada', extras: ['bandoleira'] }, '#6b4026', '#23160e', [3, 4], 'dragão de tricórnio e sabre'),
  bombarda: glb('canhao', 0.66, -0.95, [3, 4], 'canhão de bronze'),
  nau: ship({ length: 1.08, beam: 0.36, height: 0.2, masts: 2, castle: 0.17, guns: 4, hull: '#8a5a30', stripe: '#e2b04a', sails: '#fff4da' }, 1.12, [3, 3], 'nau de dois mastros'),
  galeao: ship({ length: 1.28, beam: 0.42, height: 0.24, masts: 3, castle: 0.25, guns: 6, hull: '#5c3a1e', stripe: '#c33b2c', sails: '#fff4da' }, 1.24, [3, 4], 'galeão de três mastros e castelo alto'),
  barcaca: machine(barge, 0.8, SHIP_YAW, [2, 5], 'barcaça de carga'),
  // ---- Era 4
  fuzileiro: glb('fuzileiro', 1.1, 0, [4, 4], 'fuzileiro imperial de barretina'),
  cacador: glb('mosqueteiro', 1.05, SHOOT_YAW, [3, 4], 'atirador de casaca verde-mata com fardo', { tint: '#8fc488', kit: b => void b.box(0.2, 0.18, 0.12, '#5d6b3c', { x: 0, y: 0.38, z: -0.24 }) }),
  lanceiro_cavalo: rider({ skin: branca, shirt: 'P', pants: '#f0ead8', sash: 'S', hat: 'barretina', hatColor: '#26262c', tool: 'lanca_longa' }, '#e4dccb', '#b9ab92', [4, 5], 'lanceiro imperial em cavalo claro'),
  canhao_campanha: glb('canhao', 0.7, -0.95, [4, 5], 'canhão de ferro com cofre de munição', { tint: '#7f8f9c', kit: ammoChest }),
  fragata: ship({ length: 1.3, beam: 0.34, height: 0.2, masts: 3, castle: 0.07, guns: 8, hull: '#2c2f35', stripe: '#f4efe2', sails: '#ffffff' }, 1.22, [4, 4], 'fragata preta de faixa branca'),
  engenheiro: foot({ skin: branca, shirt: '#d9c79a', pants: '#8a7550', sash: 'P', hat: 'pith', hatColor: '#efe4c4', tool: 'teodolito', extras: ['barba'] }, [4, 6], 'engenheiro com teodolito'),
  // ---- Era 5
  voluntario_patria: foot({ skin: negra, shirt: '#2f4672', pants: '#e9e2d0', sash: 'P', hat: 'quepe', hatColor: '#2f4672', tool: 'baioneta', extras: ['mochila', 'cartucheira'] }, [5, 5], 'voluntário de quepe e baioneta'),
  atirador: foot({ skin: parda, shirt: '#a88f5e', pants: '#8c7549', sash: 'P', hat: 'feltro', hatColor: '#8c7549', tool: 'fuzil', extras: ['cartucheira', 'rolo'] }, [5, 5], 'atirador republicano de cáqui'),
  cavalaria_ligeira: rider({ skin: parda, shirt: '#a88f5e', pants: 'P', sash: 'S', hat: 'quepe', hatColor: '#8c7549', tool: 'espada', extras: ['cartucheira'] }, '#3a2a20', '#17100b', [5, 5], 'cavalaria de cáqui em cavalo escuro'),
  artilharia_unit: machine((b, k) => fieldGun(b, k, false), 0.68, 0.95, [5, 5], 'canhão de tiro rápido com escudo'),
  canhoneira_fluvial: machine(gunboat, 0.86, SHIP_YAW, [5, 5], 'monitor fluvial de rodas de pás'),
  couracado: glb('couracado', 0.85, SHIP_YAW, [5, 5], 'couraçado Minas Geraes'),
  submarino: machine(submarine, 0.72, SHIP_YAW, [5, 6], 'submarino'),
  trem_suprimentos: machine(supplyTrain, 0.62, SHIP_YAW, [4, 5], 'locomotiva e vagão de mantimentos'),
  // ---- Era 6
  infantaria_selva: foot({ skin: parda, shirt: '#5f7a42', pants: '#4b6034', boots: '#26201b', sash: 'P', hat: 'boina', hatColor: 'P', tool: 'fuzil', extras: ['mochila'] }, [6, 6], 'guerreiro de selva de boina e fuzil'),
  morteiro: machine(mortar, 0.94, 0.7, [6, 6], 'morteiro e municiador'),
  blindado: glb('blindado', 0.62, -0.95, [6, 6], 'carro de combate'),
  artilharia_pesada: machine((b, k) => fieldGun(b, k, true), 0.88, 0.95, [6, 6], 'obuseiro autopropulsado'),
  corveta: machine((b, k) => escort(b, k, false), 0.86, SHIP_YAW, [6, 6], 'corveta com helicóptero'),
  destroier: machine((b, k) => escort(b, k, true), 0.88, SHIP_YAW, [5, 6], 'contratorpedeiro de duas chaminés'),
  porta_avioes: machine(carrier, 0.76, SHIP_YAW, [6, 6], 'porta-aviões'),
  // ---- Únicas dos estados
  canoa_manao: machine((b, k) => warCanoe(b, k, true), 0.8, 0.8, [1, 2], 'canoa de guerra com remadores e arqueiro'),
  terco_henriques: foot({ skin: negra, shirt: '#f2e7cc', pants: 'P', sash: 'S', hat: 'morriao', hatColor: '#aab3b8', tool: 'espada', extras: ['escudo'] }, [2, 3], 'terço negro de rodela e espada', { standard: BACK }),
  vaqueiro_jenipapo: foot({ skin: parda, shirt: '#a5663a', pants: '#8a5230', sash: 'P', hat: 'couro', hatColor: '#9a5c32', tool: 'facao', extras: ['capa'] }, [2, 4], 'vaqueiro a pé de gibão e facão', { standard: BACK }),
  dragoes_minas: rider({ skin: branca, shirt: 'P', pants: '#f4efe6', sash: 'S', hat: 'barretina', hatColor: '#2a2420', tool: 'espada', extras: ['penacho', 'capa'] }, '#a4703f', '#f0e2c4', [3, 4], 'dragão de gala em cavalo baio', { standard: HORSE_BACK }),
  cavaleiro_guaicuru: rider({ skin: indigena, shirt: 'P', pants: 'P', boots: null, sash: 'S', hat: 'cocar', hatColor: '#f4f1e6', tool: 'lanca_longa', bareChest: true }, '#ece2d0', '#6b3f24', [1, 3], 'Guaicuru de cocar em cavalo malhado', { standard: HORSE_BACK }),
  lanceiro_negro: rider({ skin: negra, shirt: 'S', pants: '#f0ead8', sash: 'P', hat: 'lenco', hatColor: 'S', tool: 'lanca_longa', extras: ['capa'] }, '#2b211c', '#120d0a', [3, 4], 'lanceiro farroupilha de lenço', { standard: HORSE_BACK }),
  seringueiro_armado: foot({ skin: parda, shirt: '#d8c79c', pants: '#6d5a3c', boots: null, sash: 'P', hat: 'palha', hatColor: '#cfa955', tool: 'mosquete', extras: ['tigela', 'rolo'] }, [2, 5], 'seringueiro com tigela e espingarda', { standard: BACK }),
  guarnicao_macapa: glb('lanceiro', 1.08, 0, [2, 3], 'lanceiro da fortaleza com escudo de madeira', { tint: '#bcd3e6', standard: BACK, kit: b => void b.box(0.16, 0.3, 0.03, '#8a5a30', { x: 0.3, y: 0, z: -0.24, rx: -0.12 }) }),
  cabano: foot({ skin: indigena, shirt: 'P', pants: '#efe3c6', boots: null, sash: 'S', hat: 'palha', hatColor: '#e6c878', tool: 'facao', extras: ['escudo_madeira'] }, [2, 4], 'cabano de camisa vermelha e facão', { standard: BACK }),
  guarda_territorial: foot({ skin: parda, shirt: '#c2ab78', pants: '#c2ab78', sash: 'P', hat: 'pith', hatColor: '#e9dcb8', tool: 'baioneta', extras: ['cartucheira'] }, [3, 5], 'guarda de fronteira de capacete de cortiça', { standard: BACK }),
  vaqueiro_lavrado: rider({ skin: parda, shirt: '#e8dcc0', pants: '#8a5a34', sash: 'P', hat: 'palha', hatColor: '#dcb765', tool: 'lanca_longa', extras: ['rolo'] }, '#c98f56', '#f3e6cc', [2, 4], 'vaqueiro do lavrado em cavalo lavradeiro', { standard: HORSE_BACK }),
  canoeiro_araguaia: machine((b, k) => warCanoe(b, k, false), 0.8, 0.8, [1, 2], 'canoa longa com lanceiro na proa'),
  guerreiro_palmares: foot({ skin: negra, shirt: 'P', pants: '#e9dcb8', boots: null, sash: 'S', hat: 'lenco', hatColor: 'S', tool: 'lanca', extras: ['escudo'], bareChest: true }, [2, 3], 'guerreiro quilombola de lança e rodela', { standard: BACK }),
  batalhao_periquitos: foot({ skin: negra, shirt: '#2f9a4c', pants: '#f6f1e2', sash: 'S', hat: 'barretina', hatColor: '#2f9a4c', tool: 'baioneta', extras: ['bandoleira'] }, [3, 4], 'infante de farda verde-periquito', { standard: BACK }),
  jangadeiro: machine(raft, 1.1, SHIP_YAW, [1, 5], 'jangada de vela triangular'),
  balaio: foot({ skin: parda, shirt: '#ead9b2', pants: 'P', boots: null, sash: 'P', hat: 'palha', hatColor: '#c99b48', tool: 'machado', extras: ['fardo', 'barba'] }, [2, 4], 'balaio de cesto e machado', { standard: BACK }),
  terco_insurreicao: foot({ skin: branca, shirt: 'S', pants: 'P', sash: 'P', hat: 'feltro', hatColor: '#2a2420', tool: 'mosquete', extras: ['bandoleira', 'barba'] }, [2, 3], 'terço restaurador de chapéu largo', { standard: BACK }),
  arqueiro_potiguar: glb('arqueiro', 1.05, 0.95, [1, 1], 'arqueiro indígena com estandarte', { tint: '#ffd0a4', standard: BACK }),
  guerreiro_serigy: foot({ skin: indigena, shirt: 'P', pants: 'P', boots: null, sash: 'S', hat: 'cocar', hatColor: '#f4f1e6', tool: 'borduna', extras: ['escudo_madeira'], bareChest: true }, [1, 2], 'cacique de cocar alto, borduna e escudo', { standard: BACK }),
  candango: foot({ skin: parda, shirt: 'S', pants: '#4d6480', sash: 'P', hat: 'obra', hatColor: '#f4f1e6', tool: 'pa', extras: ['rolo'] }, [1, 6], 'candango de capacete de obra e pá', { standard: BACK }),
  tropeiro_goiano: rider({ skin: parda, shirt: '#c98f4a', pants: '#6d4a2c', sash: 'S', hat: 'feltro', hatColor: '#7a5230', tool: 'facao', extras: ['fardo', 'barba'] }, '#7d5636', '#2e1d12', [2, 4], 'tropeiro de poncho ocre com fardos', { standard: HORSE_BACK }),
  comissao_rondon: foot({ skin: parda, shirt: '#c9b98c', pants: '#8f7c52', sash: 'S', hat: 'pith', hatColor: '#f2e8cc', tool: 'teodolito', extras: ['mochila'] }, [2, 6], 'sertanista com teodolito e mochila', { standard: BACK }),
  miliciano_capixaba: foot({ skin: branca, shirt: 'P', pants: '#f4efe6', sash: 'S', hat: 'tricornio', hatColor: '#3a2c22', tool: 'mosquete', extras: ['cartucheira'] }, [2, 4], 'miliciano de tricórnio e mosquete', { standard: BACK }),
  fuzileiro_naval: foot({ skin: negra, shirt: '#f7f5ee', pants: 'P', boots: '#1f1b1a', sash: 'P', hat: 'marinheiro', hatColor: '#f7f5ee', tool: 'baioneta', extras: ['bandoleira'] }, [3, 5], 'fuzileiro naval de farda branca', { standard: BACK }),
  moncao_sp: foot({ skin: parda, shirt: '#b0713c', pants: '#6a4a30', sash: 'S', hat: 'feltro', hatColor: '#5a3c26', tool: 'remo', extras: ['mochila', 'barba'] }, [2, 3], 'monçoeiro de chapelão e remo', { standard: BACK }),
  tropeiro_pr: rider({ skin: branca, shirt: 'P', pants: '#efe6d0', sash: 'S', hat: 'couro', hatColor: '#4a2f1e', tool: 'lanca', extras: ['capa'] }, '#5a3a26', '#1d120b', [2, 4], 'tropeiro de poncho verde', { standard: HORSE_BACK }),
  lanchao_juliano: ship({ length: 1.12, beam: 0.3, height: 0.16, masts: 2, castle: 0, guns: 3, hull: '#6e4526', stripe: '#f4efe6', sails: '#f7e3b8' }, 1.05, [2, 4], 'lanchão corsário de dois mastros', { standard: STERN }),
}

/** Giro de descanso da miniatura do atlas: parada, ela mostra o mesmo ângulo da arte de referência. */
export function atlasPose(id: AtlasId, fallback = 0): number {
  return (poses as Partial<Record<AtlasId, number>>)[id] ?? fallback
}

export const UNIT_LOOKS: Readonly<Record<string, UnitLook>> = Object.fromEntries(
  Object.entries(RESERVE_LOOKS).map(([id, look]) => [id, { ...look, atlasId: `u-${id}` as const, idleYaw: atlasPose(`u-${id}`, look.idleYaw) }]),
)

/** Heróis: maiores que a tropa, de capa, penacho e estandarte dourado */
const HERO_BACK: readonly [number, number, number] = [-0.38, -0.24, 1.55]
const HERO_LOOKS: Readonly<Record<string, UnitLook>> = {
  general: rider({ skin: parda, shirt: 'P', pants: '#f4efe6', sash: 'S', hat: 'tricornio', hatColor: '#23201f', tool: 'espada', extras: ['capa', 'penacho', 'barba'] }, '#f1e9da', '#d9c9a8', [1, 6], 'herói general a cavalo', { standard: HERO_BACK }),
  governador: foot({ skin: parda, shirt: 'P', pants: '#f4efe6', sash: 'S', hat: 'tricornio', hatColor: '#23201f', tool: 'espada', extras: ['capa', 'penacho'] }, [1, 6], 'herói governador de capa', { standard: HERO_BACK }),
  desbravador: foot({ skin: parda, shirt: '#b0713c', pants: 'P', sash: 'S', hat: 'feltro', hatColor: '#5a3c26', tool: 'facao', extras: ['capa', 'penacho', 'barba'] }, [1, 6], 'herói desbravador de chapelão', { standard: HERO_BACK }),
}

export function resolveHeroLook(heroClass: string | undefined, id?: string): UnitLook {
  const look = HERO_LOOKS[heroClass ?? 'general'] ?? HERO_LOOKS.general!
  return id ? { ...look, atlasId: `h-${id}`, idleYaw: atlasPose(`h-${id}`, look.idleYaw) } : look
}

/** Visual de quem ainda não chegou da rede (ou falhou): a peça procedural da mesma família. */
const RESERVE: Readonly<Record<UnitModelId, (b: ModelBuilder, k: KitColors) => void>> = {
  guerreiro: UNIT_LOOKS.guerreiro_serigy!.kit!,
  lanceiro: UNIT_LOOKS.terco_henriques!.kit!,
  arqueiro: (b, k) => figure(b, { skin: indigena, shirt: 'P', pants: 'P', boots: null, sash: 'S', hat: 'none', tool: 'arco', extras: ['aljava'], bareChest: true }, k),
  cavaleiro: UNIT_LOOKS.tropeiro_pr!.kit!,
  canhao: UNIT_LOOKS.artilharia_unit!.kit!,
  canoa: UNIT_LOOKS.canoeiro_araguaia!.kit!,
  caravela: UNIT_LOOKS.lanchao_juliano!.kit!,
  colono: UNIT_LOOKS.trabalhador!.kit!,
  mosqueteiro: UNIT_LOOKS.miliciano_capixaba!.kit!,
  fuzileiro: UNIT_LOOKS.batalhao_periquitos!.kit!,
  blindado: UNIT_LOOKS.artilharia_pesada!.kit!,
  couracado: UNIT_LOOKS.destroier!.kit!,
}

type LookDef = Pick<UnitDef, 'id' | 'unitClass' | 'era' | 'naval'>

/** Unidade sem linha na tabela (mod, dado novo): cai no visual da classe e era mais próximo. */
function classLook(def: LookDef): UnitLook {
  const by = (id: string): UnitLook => UNIT_LOOKS[id]!
  if (def.naval) return by(def.era >= 6 ? 'corveta' : def.era >= 5 ? 'couracado' : def.era >= 4 ? 'fragata' : def.era >= 2 ? 'caravela' : 'canoa')
  switch (def.unitClass) {
    case 'distancia': return by(def.era >= 6 ? 'morteiro' : def.era >= 5 ? 'atirador' : def.era >= 3 ? 'arcabuzeiro' : def.era >= 2 ? 'besteiro' : 'arqueiro')
    case 'cavalaria': return by(def.era >= 6 ? 'blindado' : def.era >= 5 ? 'cavalaria_ligeira' : def.era >= 4 ? 'lanceiro_cavalo' : 'batedor_montado')
    case 'cerco': return by(def.era >= 6 ? 'artilharia_pesada' : def.era >= 5 ? 'artilharia_unit' : def.era >= 3 ? 'bombarda' : 'ariete')
    case 'apoio': return by('trabalhador')
    default: return by(def.era >= 6 ? 'infantaria_selva' : def.era >= 5 ? 'voluntario_patria' : def.era >= 4 ? 'fuzileiro' : def.era >= 2 ? 'lanceiro' : 'guerreiro_borduna')
  }
}

export function resolveUnitLook(def: LookDef | null | undefined): UnitLook | null {
  if (!def || def.unitClass === 'heroi') return null
  return UNIT_LOOKS[def.id] ?? classLook(def)
}

/** Desenha a parte procedural do visual: corpo, acessórios e estandarte (ou a reserva inteira da GLB). */
export function buildUnitLook(b: ModelBuilder, look: UnitLook, k: KitColors, reserve: boolean): void {
  if (reserve && look.base) RESERVE[look.base](b, k)
  look.kit?.(b, k)
  if (look.standard) standard(b, k, ...look.standard)
}
