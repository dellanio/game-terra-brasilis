import type { UnitDef } from '../core/types'

/**
 * Como cada arma luta: gesto do corpo, o que sai dela, o que voa e o que acontece no alvo. Puro dado, sem
 * Three.js, para o teste conferir que cada classe tem golpe próprio e que tudo cabe em ~1,2 s.
 */
export type GestureId =
  | 'pancada' | 'estocada' | 'talho' | 'baioneta' | 'carga' | 'investida' | 'ariete'
  | 'arco' | 'besta' | 'mosquete' | 'fuzil' | 'canhao' | 'obus' | 'morteiro' | 'bordada' | 'torreta' | 'torpedo' | 'convoo' | 'magia'
  | 'comemora'

export type ShotId = 'flecha' | 'virote' | 'bala' | 'rajada' | 'bola' | 'obus' | 'bomba' | 'bordada' | 'salva' | 'torpedo' | 'avioes' | 'magia' | 'chuva'
export type MuzzleId = 'polvora' | 'fuzil' | 'canhao' | 'bordada' | null
export type ImpactId = 'golpe' | 'corte' | 'esmaga' | 'bala' | 'explosao' | 'agua'
export type FallId = 'humano' | 'montado' | 'navio' | 'maquina'

export interface CombatStyle {
  readonly id: string
  readonly gesture: GestureId
  readonly shot: ShotId | null
  readonly muzzle: MuzzleId
  readonly impact: ImpactId
  /** Força do tremor de câmera (1 = padrão) */
  readonly weight: number
}

// ------------------------------------------------------------------ gestos

/** Pose em um instante. `off` = avanço na direção do alvo; giros aplicados só ao modelo, nunca ao disco. */
export interface PoseKey {
  readonly t: number
  readonly off?: number
  readonly y?: number
  /** Inclina para a frente (+) ou para trás (-) */
  readonly rx?: number
  readonly ry?: number
  readonly rz?: number
  /** Esticar/achatar na vertical (1 = normal); a largura compensa */
  readonly sy?: number
  /** Chegada em aceleração (golpe) em vez de desaceleração */
  readonly snap?: boolean
}

export interface Gesture {
  readonly keys: readonly PoseKey[]
  /** Quando o golpe acerta ou o disparo sai */
  readonly impact: number
}

const g = (impact: number, ...keys: PoseKey[]): Gesture => ({ impact, keys: [{ t: 0 }, ...keys] })

export const GESTURES: Readonly<Record<GestureId, Gesture>> = {
  // Corpo a corpo: antecipação, golpe seco, pausa de impacto, volta
  pancada: g(0.21, { t: 0.13, off: -0.1, y: 0.13, rx: -0.55, sy: 1.1 }, { t: 0.21, off: 0.42, rx: 0.72, sy: 0.86, snap: true }, { t: 0.27, off: 0.42, rx: 0.72, sy: 0.86 }, { t: 0.46 }),
  estocada: g(0.2, { t: 0.13, off: -0.24, rx: -0.08, ry: 0.5, sy: 0.93 }, { t: 0.2, off: 0.54, rx: 0.34, ry: -0.18, snap: true }, { t: 0.26, off: 0.54, rx: 0.34, ry: -0.18 }, { t: 0.45 }),
  baioneta: g(0.24, { t: 0.09, off: -0.1, rx: -0.16 }, { t: 0.17, off: -0.18, rx: 0.12, sy: 0.92 }, { t: 0.24, off: 0.5, rx: 0.2, y: 0.03, snap: true }, { t: 0.3, off: 0.5, rx: 0.2 }, { t: 0.47 }),
  talho: g(0.21, { t: 0.13, off: -0.08, ry: 1.15, rz: 0.12, rx: -0.12 }, { t: 0.21, off: 0.42, ry: -1.0, rz: -0.16, rx: 0.16, snap: true }, { t: 0.27, off: 0.42, ry: -1.1, rz: -0.16, rx: 0.16 }, { t: 0.46 }),
  carga: g(0.28, { t: 0.15, off: -0.34, y: 0.07, rx: -0.5 }, { t: 0.22, off: 0.18, y: 0.17, rx: -0.05 }, { t: 0.28, off: 0.62, y: 0.02, rx: 0.24, snap: true }, { t: 0.34, off: 0.62, rx: 0.24 }, { t: 0.54 }),
  investida: g(0.25, { t: 0.14, off: -0.22, rx: 0.07 }, { t: 0.25, off: 0.36, rx: -0.12, snap: true }, { t: 0.31, off: 0.24, y: 0.03, rx: -0.2 }, { t: 0.5 }),
  ariete: g(0.33, { t: 0.1, off: -0.18 }, { t: 0.17, off: 0.2, rx: 0.04, snap: true }, { t: 0.25, off: -0.26, rx: -0.05 }, { t: 0.33, off: 0.5, rx: 0.1, snap: true }, { t: 0.4, off: 0.46, rx: 0.1 }, { t: 0.56 }),
  // À distância: o quadro de impacto é a saída do tiro
  arco: g(0.17, { t: 0.15, off: -0.09, rx: -0.2, sy: 0.95 }, { t: 0.17, off: 0.03, rx: 0.06, snap: true }, { t: 0.36 }),
  besta: g(0.15, { t: 0.13, off: 0.03, rx: 0.12 }, { t: 0.16, off: -0.07, rx: -0.1, snap: true }, { t: 0.36 }),
  mosquete: g(0.15, { t: 0.13, off: 0.03, rx: 0.08, sy: 0.96 }, { t: 0.18, off: -0.17, rx: -0.4, snap: true }, { t: 0.26, off: -0.14, rx: -0.26 }, { t: 0.44 }),
  fuzil: g(0.1, { t: 0.09, rx: 0.1, sy: 0.92 }, { t: 0.12, off: -0.06, rx: -0.04 }, { t: 0.16, rx: 0.08 }, { t: 0.19, off: -0.06, rx: -0.04 }, { t: 0.23, rx: 0.08 }, { t: 0.26, off: -0.06, rx: -0.04 }, { t: 0.4 }),
  canhao: g(0.14, { t: 0.13, off: 0.02, sy: 0.96 }, { t: 0.19, off: -0.36, y: 0.08, rx: -0.24, snap: true }, { t: 0.27, off: -0.33 }, { t: 0.54 }),
  obus: g(0.14, { t: 0.13, sy: 0.93 }, { t: 0.19, off: -0.2, y: 0.03, rx: -0.2, sy: 1.04, snap: true }, { t: 0.3, off: -0.16, rx: -0.05 }, { t: 0.54 }),
  morteiro: g(0.14, { t: 0.12, y: 0.03, sy: 1.05 }, { t: 0.17, off: -0.03, sy: 0.78, snap: true }, { t: 0.26, sy: 1.05 }, { t: 0.4 }),
  bordada: g(0.2, { t: 0.18, ry: Math.PI / 2, rz: 0.1 }, { t: 0.25, off: -0.13, ry: Math.PI / 2, rz: -0.32, snap: true }, { t: 0.38, off: -0.05, ry: Math.PI / 2, rz: 0.1 }, { t: 0.62 }),
  torreta: g(0.14, { t: 0.12, rx: 0.03 }, { t: 0.18, off: -0.13, rx: -0.12, snap: true }, { t: 0.3, off: -0.04, rx: 0.04 }, { t: 0.46 }),
  torpedo: g(0.16, { t: 0.15, y: -0.1, rx: 0.16 }, { t: 0.2, off: -0.1, y: -0.08, rx: -0.05, snap: true }, { t: 0.46 }),
  convoo: g(0.12, { t: 0.1, sy: 0.97, rx: 0.02 }, { t: 0.3, off: 0.05, rx: -0.03 }, { t: 0.46 }),
  magia: g(0.17, { t: 0.15, y: 0.1, sy: 1.08 }, { t: 0.2, off: 0.1, sy: 0.94, snap: true }, { t: 0.4 }),
  // Vencedor: dois pulos e um giro curto
  comemora: g(0.12, { t: 0.06, sy: 0.88 }, { t: 0.18, y: 0.24, sy: 1.08, ry: 0.25 }, { t: 0.29, sy: 0.9 }, { t: 0.4, y: 0.16, sy: 1.05, ry: -0.25 }, { t: 0.5, sy: 0.95 }, { t: 0.58 }),
}

export function gestureDuration(id: GestureId): number {
  const keys = GESTURES[id].keys
  return keys[keys.length - 1]!.t
}

export interface Pose {
  off: number
  y: number
  rx: number
  ry: number
  rz: number
  sy: number
}

/** Interpola a pose do gesto no instante `t` (segundos). Começa e termina sempre em repouso. */
export function samplePose(gesture: Gesture, t: number, out: Pose): Pose {
  const { keys } = gesture
  let i = 1
  while (i < keys.length - 1 && keys[i]!.t < t) i += 1
  const a = keys[i - 1]!
  const b = keys[i]!
  const p = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t)))
  const e = b.snap ? p * p * p : 1 - (1 - p) * (1 - p)
  const mix = (k: 'off' | 'y' | 'rx' | 'ry' | 'rz'): number => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * e
  out.off = mix('off')
  out.y = mix('y')
  out.rx = mix('rx')
  out.ry = mix('ry')
  out.rz = mix('rz')
  out.sy = (a.sy ?? 1) + ((b.sy ?? 1) - (a.sy ?? 1)) * e
  return out
}

// ------------------------------------------------------------------ tempos

export const HIT_S = 0.18
export const DEATH_S = 0.5
/** Voo mais longo permitido por tipo de projétil (s) */
const FLIGHT_MAX: Readonly<Record<ShotId, number>> = {
  flecha: 0.34, virote: 0.24, bala: 0.1, rajada: 0.1, bola: 0.32, obus: 0.36, bomba: 0.38, bordada: 0.3, salva: 0.34, torpedo: 0.36, avioes: 0.38, magia: 0.34, chuva: 0.36,
}

export function shotFlight(shot: ShotId, distance: number): number {
  const max = FLIGHT_MAX[shot]
  return Math.max(max * 0.6, Math.min(max, max * 0.6 + (distance - 1.7) * 0.06))
}

/** Duração máxima de um golpe com morte, do início do gesto até o corpo sumir. */
export function maxCombatDuration(style: CombatStyle): number {
  const gesture = GESTURES[style.gesture]
  const flight = style.shot ? FLIGHT_MAX[style.shot] : 0
  return Math.max(gestureDuration(style.gesture), gesture.impact + flight + HIT_S + DEATH_S)
}

// ------------------------------------------------------------------ estilos

const s = (id: string, gesture: GestureId, impact: ImpactId, weight = 1, shot: ShotId | null = null, muzzle: MuzzleId = null): CombatStyle => ({ id, gesture, impact, weight, shot, muzzle })

export const STYLES = {
  borduna: s('borduna', 'pancada', 'esmaga', 1.15),
  lanca: s('lanca', 'estocada', 'corte'),
  lamina: s('lamina', 'talho', 'corte'),
  baioneta: s('baioneta', 'baioneta', 'corte', 1),
  carga: s('carga', 'carga', 'esmaga', 1.4),
  blindado: s('blindado', 'investida', 'explosao', 1.7, null, 'canhao'),
  ariete: s('ariete', 'ariete', 'esmaga', 1.5),
  abordagem: s('abordagem', 'investida', 'agua', 1),
  flecha: s('flecha', 'arco', 'golpe', 0.6, 'flecha'),
  besta: s('besta', 'besta', 'golpe', 0.7, 'virote'),
  mosquete: s('mosquete', 'mosquete', 'bala', 0.9, 'bala', 'polvora'),
  fuzil: s('fuzil', 'fuzil', 'bala', 0.8, 'rajada', 'fuzil'),
  canhao: s('canhao', 'canhao', 'explosao', 1.5, 'bola', 'canhao'),
  obus: s('obus', 'obus', 'explosao', 1.8, 'obus', 'canhao'),
  morteiro: s('morteiro', 'morteiro', 'explosao', 1.5, 'bomba', 'fuzil'),
  bordada: s('bordada', 'bordada', 'explosao', 1.4, 'bordada', 'bordada'),
  torreta: s('torreta', 'torreta', 'explosao', 1.6, 'salva', 'canhao'),
  torpedo: s('torpedo', 'torpedo', 'agua', 1.6, 'torpedo'),
  avioes: s('avioes', 'convoo', 'explosao', 1.9, 'avioes'),
  magia: s('magia', 'magia', 'golpe', 1, 'magia'),
  muralha_flechas: s('muralha_flechas', 'arco', 'golpe', 0.8, 'chuva'),
  muralha_canhao: s('muralha_canhao', 'canhao', 'explosao', 1.4, 'bola', 'canhao'),
} as const satisfies Record<string, CombatStyle>

type StyleDef = Pick<UnitDef, 'id' | 'unitClass' | 'era' | 'naval' | 'range'>

/** Exceções à regra por classe e era, para a arma que está na mão da miniatura. */
const BY_ID: Readonly<Record<string, CombatStyle>> = {
  batedor: STYLES.lanca,
  besteiro: STYLES.besta,
  cacador: STYLES.mosquete,
  canoa_manao: STYLES.flecha,
  // Azagaia arremessada da proa
  canoeiro_araguaia: { ...STYLES.flecha, id: 'azagaia', gesture: 'pancada' },
  jangadeiro: { ...STYLES.flecha, id: 'azagaia', gesture: 'pancada' },
  seringueiro_armado: STYLES.mosquete,
  miliciano_capixaba: STYLES.mosquete,
  trem_suprimentos: { ...STYLES.abordagem, id: 'atropelo', impact: 'esmaga' },
  tropa_mulas: STYLES.carga,
  submarino: STYLES.torpedo,
  porta_avioes: STYLES.avioes,
  morteiro: STYLES.morteiro,
  blindado: STYLES.blindado,
  ariete: STYLES.ariete,
  guerreiro_serigy: STYLES.borduna,
  infantaria_selva: { ...STYLES.baioneta, id: 'assalto', muzzle: 'fuzil', impact: 'bala' },
  terco_insurreicao: { ...STYLES.baioneta, id: 'coronhada', gesture: 'pancada', impact: 'esmaga' },
  moncao_sp: { ...STYLES.borduna, id: 'remo' },
  dragao: { ...STYLES.carga, id: 'carga_sabre', impact: 'corte' },
  dragoes_minas: { ...STYLES.carga, id: 'carga_sabre', impact: 'corte' },
  cavalaria_ligeira: { ...STYLES.carga, id: 'carga_sabre', impact: 'corte' },
}
const BLADES = new Set(['terco_henriques', 'vaqueiro_jenipapo', 'cabano', 'balaio', 'comissao_rondon', 'engenheiro', 'candango', 'trabalhador', 'colono'])

export function resolveCombatStyle(def: StyleDef | null | undefined, opts: { ranged: boolean; hero?: boolean; cityEra?: number; projectile?: 'arrow' | 'cannon' | 'magic' }): CombatStyle {
  if (!def) {
    if (!opts.ranged) return STYLES.lamina
    if (opts.cityEra !== undefined) return opts.cityEra >= 3 ? STYLES.muralha_canhao : STYLES.muralha_flechas
    return opts.projectile === 'magic' ? STYLES.magia : opts.projectile === 'cannon' ? STYLES.canhao : opts.hero ? STYLES.mosquete : STYLES.flecha
  }
  const own = BY_ID[def.id]
  if (own && (own.shot !== null) === opts.ranged) return own
  if (opts.ranged) {
    if (def.naval) return def.era >= 5 ? STYLES.torreta : def.era >= 2 ? STYLES.bordada : STYLES.flecha
    if (def.unitClass === 'cerco') return def.era >= 5 ? STYLES.obus : STYLES.canhao
    return def.era >= 5 ? STYLES.fuzil : def.era >= 3 ? STYLES.mosquete : STYLES.flecha
  }
  if (def.naval) return STYLES.abordagem
  if (BLADES.has(def.id)) return STYLES.lamina
  if (def.unitClass === 'cavalaria') return def.era >= 6 ? STYLES.blindado : STYLES.carga
  if (def.unitClass === 'cerco') return STYLES.ariete
  if (def.unitClass === 'distancia') return STYLES.lamina
  return def.era >= 4 || def.id === 'fuzileiro_naval' || def.id === 'batalhao_periquitos' || def.id === 'guarda_territorial' ? STYLES.baioneta : def.era >= 2 || def.unitClass === 'apoio' ? STYLES.lanca : STYLES.borduna
}

const MACHINES = new Set(['ariete', 'blindado', 'bombarda', 'canhao_campanha', 'artilharia_unit', 'artilharia_pesada', 'trem_suprimentos'])

export function resolveFall(def: StyleDef | null | undefined, hero = false): FallId {
  if (!def) return hero ? 'montado' : 'humano'
  if (def.naval) return 'navio'
  if (MACHINES.has(def.id)) return 'maquina'
  return def.unitClass === 'cavalaria' || def.id === 'tropa_mulas' ? 'montado' : 'humano'
}
