import type { GraphicsQuality } from '../render/SceneManager'

export type ColorblindMode = 'padrao' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'alto_contraste'
export type AnimationSpeed = 0 | 0.5 | 1 | 2

export interface GameSettings {
  readonly musicVolume: number // 0..1
  readonly sfxVolume: number // 0..1
  readonly muted: boolean
  readonly graphicsQuality: GraphicsQuality
  readonly animationSpeed: AnimationSpeed
  readonly colorblindMode: ColorblindMode
  readonly showTooltips: boolean
}

export function detectDefaultGraphicsQuality(): GraphicsQuality {
  try {
    const isCoarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    const lowCores =
      typeof navigator !== 'undefined' &&
      typeof navigator.hardwareConcurrency === 'number' &&
      navigator.hardwareConcurrency > 0 &&
      navigator.hardwareConcurrency <= 4
    if (isCoarse || lowCores) return 'media'
  } catch {
    // Ambiente Node / SSR
  }
  return 'alta'
}

export const DEFAULT_SETTINGS: GameSettings = {
  musicVolume: 0.28,
  sfxVolume: 0.55,
  muted: false,
  graphicsQuality: detectDefaultGraphicsQuality(),
  animationSpeed: 1,
  colorblindMode: 'padrao',
  showTooltips: true,
}

const SETTINGS_KEY = 'terra_brasilis_settings_v1'
let memSettings: GameSettings | null = null

export function loadGameSettings(): GameSettings {
  const defaultQuality = detectDefaultGraphicsQuality()
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SETTINGS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameSettings>
        const validQuality: GraphicsQuality =
          parsed.graphicsQuality === 'baixa' || parsed.graphicsQuality === 'media' || parsed.graphicsQuality === 'alta'
            ? parsed.graphicsQuality
            : defaultQuality
        const validSpeed: AnimationSpeed =
          parsed.animationSpeed === 0 || parsed.animationSpeed === 0.5 || parsed.animationSpeed === 1 || parsed.animationSpeed === 2
            ? parsed.animationSpeed
            : DEFAULT_SETTINGS.animationSpeed
        const validColorblind: ColorblindMode =
          parsed.colorblindMode === 'padrao' ||
          parsed.colorblindMode === 'protanopia' ||
          parsed.colorblindMode === 'deuteranopia' ||
          parsed.colorblindMode === 'tritanopia' ||
          parsed.colorblindMode === 'alto_contraste'
            ? parsed.colorblindMode
            : DEFAULT_SETTINGS.colorblindMode

        return {
          musicVolume: clamp01(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume),
          sfxVolume: clamp01(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
          muted: Boolean(parsed.muted ?? DEFAULT_SETTINGS.muted),
          graphicsQuality: validQuality,
          animationSpeed: validSpeed,
          colorblindMode: validColorblind,
          showTooltips: parsed.showTooltips !== false,
        }
      }
    }
  } catch {
    // fallback em memória
  }
  if (memSettings) return { ...memSettings }
  return { ...DEFAULT_SETTINGS, graphicsQuality: defaultQuality }
}

export function saveGameSettings(next: GameSettings): GameSettings {
  const sanitized: GameSettings = {
    musicVolume: clamp01(next.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: clamp01(next.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    muted: Boolean(next.muted),
    graphicsQuality: next.graphicsQuality,
    animationSpeed: next.animationSpeed,
    colorblindMode: next.colorblindMode,
    showTooltips: next.showTooltips !== false,
  }
  memSettings = sanitized
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized))
    }
  } catch {
    // ignora quota
  }
  applyColorblindAttribute(sanitized.colorblindMode)
  return sanitized
}

export const loadSettings = loadGameSettings
export const saveSettings = saveGameSettings

export function applyColorblindAttribute(mode: ColorblindMode): void {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-colorblind', mode)
    }
  } catch {
    // ambiente Node
  }
}

function clamp01(v: unknown, fallback: number): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(0, Math.min(1, Math.round(n * 100) / 100))
}
