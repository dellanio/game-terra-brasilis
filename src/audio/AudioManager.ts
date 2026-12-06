import type { RegionId } from '../core/types'

export type SfxKind =
  | 'click'
  | 'page'
  | 'stamp'
  | 'move'
  | 'attack'
  | 'city'
  | 'tech'
  | 'turn'
  | 'victory'
  | 'festival'
  | 'enchanted'
  | 'gift'

const REGION_SCALES: Record<RegionId, number[]> = {
  norte: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  nordeste: [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 523.25],
  centro_oeste: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0],
  sudeste: [246.94, 293.66, 329.63, 369.99, 440.0, 493.88],
  sul: [196.0, 246.94, 293.66, 329.63, 392.0, 440.0],
}

export class AudioManager {
  private ctx: AudioContext | null = null
  private musicVolume = 0.25
  private sfxVolume = 0.5
  private muted = false
  private currentRegion: RegionId = 'norte'
  private musicTimer: number | null = null
  private step = 0
  private onSubtitle?: (text: string) => void

  constructor(onSubtitle?: (text: string) => void) {
    this.onSubtitle = onSubtitle
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return null
      try {
        this.ctx = new AudioCtx()
      } catch {
        return null
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  setVolumes(music: number, sfx: number, muted: boolean): void {
    this.musicVolume = Math.max(0, Math.min(1, music))
    this.sfxVolume = Math.max(0, Math.min(1, sfx))
    this.muted = muted
    if (muted) this.stopMusic()
  }

  getSettings(): { music: number; sfx: number; muted: boolean } {
    return { music: this.musicVolume, sfx: this.sfxVolume, muted: this.muted }
  }

  startRegionalMusic(region: RegionId): void {
    this.currentRegion = region
    if (this.muted || this.musicVolume <= 0.01) return
    if (this.musicTimer !== null) return
    if (typeof window === 'undefined') return

    this.musicTimer = window.setInterval(() => {
      if (this.muted || this.musicVolume <= 0.01) return
      const ctx = this.ctx
      if (!ctx || ctx.state !== 'running') return
      const scale = REGION_SCALES[this.currentRegion] ?? REGION_SCALES.norte
      const idx = (this.step * 2 + (this.step % 3)) % scale.length
      const freq = scale[idx]
      this.playTone(ctx, freq, 0.34, 'triangle', this.musicVolume * 0.14)
      if (this.step % 4 === 0) {
        this.playTone(ctx, scale[0] * 0.5, 0.45, 'sine', this.musicVolume * 0.16)
      }
      this.step += 1
    }, 680)
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer)
      this.musicTimer = null
    }
  }

  playSfx(kind: SfxKind): void {
    const ctx = this.ensureContext()
    if (!ctx || this.sfxVolume <= 0.01) return
    const v = this.sfxVolume * 0.25

    switch (kind) {
      case 'click':
        // Clique seco de madeira jacarandá + latão sutil
        this.playTone(ctx, 310, 0.036, 'triangle', v * 0.55)
        this.playTone(ctx, 740, 0.025, 'sine', v * 0.28, 0.008)
        break
      case 'page':
        // Som procedural de virar folha de pergaminho velino
        this.playPageTurn(ctx, v * 0.55)
        break
      case 'stamp':
        // Carimbo de lacre / moeda de latão ao encerrar turno
        this.playTone(ctx, 132, 0.11, 'triangle', v * 0.85)
        this.playTone(ctx, 418, 0.09, 'sine', v * 0.45, 0.03)
        this.playTone(ctx, 628, 0.14, 'triangle', v * 0.32, 0.055)
        break
      case 'move':
        this.playTone(ctx, 210, 0.08, 'sine', v * 0.7)
        this.playTone(ctx, 270, 0.07, 'triangle', v * 0.5, 0.05)
        break
      case 'attack':
        this.playTone(ctx, 160, 0.14, 'sawtooth', v * 0.8)
        this.playTone(ctx, 110, 0.18, 'square', v * 0.6, 0.06)
        break
      case 'city':
        this.playTone(ctx, 330, 0.14, 'triangle', v)
        this.playTone(ctx, 440, 0.16, 'triangle', v, 0.1)
        this.playTone(ctx, 554.37, 0.24, 'triangle', v, 0.2)
        break
      case 'tech':
        this.playTone(ctx, 392, 0.12, 'sine', v)
        this.playTone(ctx, 493.88, 0.12, 'sine', v, 0.1)
        this.playTone(ctx, 587.33, 0.26, 'triangle', v, 0.2)
        break
      case 'turn':
        this.playTone(ctx, 329.63, 0.1, 'triangle', v * 0.75)
        this.playTone(ctx, 392.0, 0.14, 'triangle', v * 0.75, 0.08)
        break
      case 'enchanted':
        this.playTone(ctx, 440, 0.14, 'sine', v * 0.9)
        this.playTone(ctx, 554.37, 0.16, 'sine', v * 0.85, 0.09)
        this.playTone(ctx, 659.25, 0.28, 'triangle', v * 0.8, 0.18)
        break
      case 'gift':
        // Arpejo dourado brilhante de descoberta de presente no mapa
        this.playTone(ctx, 523.25, 0.09, 'triangle', v * 0.85)
        this.playTone(ctx, 659.25, 0.1, 'triangle', v * 0.85, 0.065)
        this.playTone(ctx, 783.99, 0.12, 'sine', v * 0.9, 0.13)
        this.playTone(ctx, 1046.5, 0.24, 'sine', v * 0.78, 0.2)
        break
      case 'festival':
      case 'victory':
        this.playTone(ctx, 261.63, 0.15, 'triangle', v)
        this.playTone(ctx, 329.63, 0.15, 'triangle', v, 0.12)
        this.playTone(ctx, 392.0, 0.18, 'triangle', v, 0.24)
        this.playTone(ctx, 523.25, 0.35, 'triangle', v, 0.38)
        break
    }
  }

  speakTribeLine(text: string): void {
    if (this.onSubtitle) {
      this.onSubtitle(text)
    }
    const ctx = this.ensureContext()
    if (ctx && this.sfxVolume > 0.01) {
      this.playTone(ctx, 340, 0.07, 'sine', this.sfxVolume * 0.12)
      this.playTone(ctx, 410, 0.08, 'triangle', this.sfxVolume * 0.1, 0.06)
    }
  }

  private playTone(
    ctx: AudioContext,
    freq: number,
    duration: number,
    type: OscillatorType,
    gainLevel: number,
    delay = 0,
  ): void {
    const now = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  private playPageTurn(ctx: AudioContext, gainLevel: number): void {
    const dur = 0.14
    const sampleCount = Math.floor(ctx.sampleRate * dur)
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
    const ch = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI)
      ch[i] = (Math.random() * 2 - 1) * env
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    const now = ctx.currentTime
    filter.frequency.setValueAtTime(1650, now)
    filter.frequency.exponentialRampToValueAtTime(580, now + dur)
    filter.Q.setValueAtTime(1.4, now)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start(now)
    src.stop(now + dur + 0.02)
  }
}
