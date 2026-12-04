/**
 * Gerador determinístico de números pseudoaleatórios (Mulberry32).
 * O estado inteiro (uint32) fica armazenado no GameState serializável em JSON,
 * garantindo que mesma semente + mesmos comandos = mesma partida.
 */
export interface RngStepResult {
  readonly value: number
  readonly nextState: number
}

export function hashSeed(seed: string | number): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0) || 0x9e3779b9
  }
  const str = String(seed)
  let h = 2166136261 >>> 0
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h || 0x9e3779b9
}

export function nextRandom(state: number): RngStepResult {
  let t = (state + 0x6d2b79f5) >>> 0
  const nextState = t
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
  return { value, nextState }
}

export function nextInt(state: number, minInclusive: number, maxInclusive: number): RngStepResult {
  const step = nextRandom(state)
  const span = Math.max(1, maxInclusive - minInclusive + 1)
  return {
    value: minInclusive + Math.floor(step.value * span),
    nextState: step.nextState,
  }
}

export function nextFloat(state: number, min: number, max: number): RngStepResult {
  const step = nextRandom(state)
  return {
    value: min + step.value * (max - min),
    nextState: step.nextState,
  }
}

export function shuffleDeterministic<T>(items: readonly T[], rngState: number): { items: T[]; nextState: number } {
  const out = [...items]
  let state = rngState
  for (let i = out.length - 1; i > 0; i -= 1) {
    const step = nextInt(state, 0, i)
    state = step.nextState
    const j = step.value
    const tmp = out[i]!
    out[i] = out[j]!
    out[j] = tmp
  }
  return { items: out, nextState: state }
}
