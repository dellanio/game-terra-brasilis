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
  | 'hit'
  | 'ranged'
  | 'death'
  | 'capture'
  | 'alert'
  | 'cycle'
  | 'proposal'
  | 'pending'

/**
 * Manifesto de áudio real (`public/assets/audio/manifest.json`). Cada entrada é opcional: sem arquivo, o jogo
 * usa o som sintetizado de reserva. Caminhos relativos a `assets/audio/`.
 */
export interface AudioManifest {
  readonly version: number
  /** Efeitos: uma ou mais variações por evento (sorteadas a cada toque). */
  readonly sfx?: Partial<Record<SfxKind, readonly string[]>>
  /** Música em laço por região (várias faixas alternam com crossfade). */
  readonly music?: Partial<Record<RegionId | 'menu', readonly string[]>>
  /** Cama de ambiente em laço por bioma. */
  readonly ambience?: Readonly<Record<string, string>>
}

const AUDIO_BASE = `${import.meta.env.BASE_URL}assets/audio/`
const MUSIC_CROSSFADE_S = 2.5

const REGION_SCALES: Record<RegionId, number[]> = {
  norte: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  nordeste: [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 523.25],
  centro_oeste: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0],
  sudeste: [246.94, 293.66, 329.63, 369.99, 440.0, 493.88],
  sul: [196.0, 246.94, 293.66, 329.63, 392.0, 440.0],
}

/** Ganho das amostras gravadas: deixa os arquivos no mesmo nível dos efeitos sintetizados que ainda restam. */
const SAMPLE_GAIN = 0.45

export class AudioManager {
  private ctx: AudioContext | null = null
  private musicVolume = 0.25
  private sfxVolume = 0.5
  private muted = false
  private currentRegion: RegionId = 'norte'
  private musicTimer: number | null = null
  private step = 0
  private onSubtitle?: (text: string) => void
  private manifest: AudioManifest | null = null
  private manifestRequested = false
  private buffers = new Map<string, AudioBuffer | 'loading' | 'failed'>()
  private lastSfxAt = new Map<SfxKind, number>()
  private musicGain: GainNode | null = null
  private musicSource: AudioBufferSourceNode | null = null
  private musicTrackIndex = 0
  private musicRegionPlaying: RegionId | 'menu' | null = null
  private ambienceGain: GainNode | null = null
  private ambienceSource: AudioBufferSourceNode | null = null
  private ambienceKey: string | null = null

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
    this.requestManifest()
    return this.ctx
  }

  /** Lê o manifesto uma vez e pré-carrega os efeitos (a música e o ambiente carregam quando forem tocar). */
  private requestManifest(): void {
    if (this.manifestRequested || typeof fetch === 'undefined') return
    this.manifestRequested = true
    void fetch(`${AUDIO_BASE}manifest.json`)
      .then(r => (r.ok ? (r.json() as Promise<AudioManifest>) : null))
      .then(m => {
        if (!m) return
        this.manifest = m
        for (const files of Object.values(m.sfx ?? {})) for (const f of files ?? []) void this.loadBuffer(f)
        // A música pedida antes de o manifesto chegar começa agora, se houver arquivo
        if (this.musicTimer !== null || this.musicRegionPlaying) this.startRegionalMusic(this.currentRegion)
        if (this.ambienceKey) {
          const key = this.ambienceKey
          this.ambienceKey = null
          this.setAmbience(key)
        }
      })
      .catch(() => {})
  }

  private async loadBuffer(file: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(file)
    if (cached && cached !== 'loading' && cached !== 'failed') return cached
    if (cached === 'failed' || cached === 'loading') return null
    const ctx = this.ctx
    if (!ctx) return null
    this.buffers.set(file, 'loading')
    try {
      const res = await fetch(`${AUDIO_BASE}${file}`)
      if (!res.ok) throw new Error(String(res.status))
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer())
      this.buffers.set(file, buffer)
      return buffer
    } catch {
      this.buffers.set(file, 'failed')
      return null
    }
  }

  private readyBuffer(file: string): AudioBuffer | null {
    const b = this.buffers.get(file)
    return b && b !== 'loading' && b !== 'failed' ? b : null
  }

  /** Toca uma variação gravada do efeito; devolve falso quando não há arquivo pronto (cai no sintetizado). */
  private playSample(ctx: AudioContext, kind: SfxKind): boolean {
    const files = this.manifest?.sfx?.[kind]
    if (!files?.length) return false
    const ready = files.map(f => this.readyBuffer(f)).filter((b): b is AudioBuffer => b !== null)
    if (ready.length === 0) return false
    const src = ctx.createBufferSource()
    src.buffer = ready[Math.floor(Math.random() * ready.length)]!
    // Pequena variação de altura para o mesmo golpe não soar idêntico duas vezes
    src.playbackRate.value = 0.94 + Math.random() * 0.12
    const gain = ctx.createGain()
    gain.gain.value = this.sfxVolume * SAMPLE_GAIN
    src.connect(gain)
    gain.connect(ctx.destination)
    src.start()
    return true
  }

  private stopLoop(source: AudioBufferSourceNode | null, gain: GainNode | null, fade = 0.4): void {
    const ctx = this.ctx
    if (!ctx || !source || !gain) return
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(0.0001, now + fade)
    try {
      source.stop(now + fade + 0.05)
    } catch {
      // já parado
    }
  }

  private startLoop(buffer: AudioBuffer, level: number, loop: boolean): { source: AudioBufferSourceNode; gain: GainNode } | null {
    const ctx = this.ctx
    if (!ctx) return null
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    const gain = ctx.createGain()
    const now = ctx.currentTime
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, level), now + MUSIC_CROSSFADE_S)
    source.connect(gain)
    gain.connect(ctx.destination)
    source.start()
    return { source, gain }
  }

  /** Toca a próxima faixa gravada da região; devolve falso quando a região não tem arquivo. */
  private playMusicTrack(region: RegionId | 'menu'): boolean {
    const files = this.manifest?.music?.[region]
    if (!files?.length) return false
    const file = files[this.musicTrackIndex % files.length]!
    void this.loadBuffer(file).then(buffer => {
      const still = this.musicRegionPlaying === region && !this.muted && this.musicVolume > 0.01
      if (!buffer || !still) return
      this.stopLoop(this.musicSource, this.musicGain, MUSIC_CROSSFADE_S)
      const single = files.length === 1
      const started = this.startLoop(buffer, this.musicVolume * 0.6, single)
      if (!started) return
      this.musicSource = started.source
      this.musicGain = started.gain
      if (!single) {
        // Várias faixas: ao terminar uma, a próxima entra com crossfade
        const source = started.source
        source.onended = () => {
          if (this.musicSource !== source || this.musicRegionPlaying !== region) return
          this.musicTrackIndex += 1
          this.playMusicTrack(region)
        }
      }
    })
    return true
  }

  /** Cama de ambiente do bioma (floresta, sertão, mar...). Sem arquivo para o bioma, fica em silêncio. */
  setAmbience(biomeId: string | null): void {
    if (biomeId === this.ambienceKey) return
    this.ambienceKey = biomeId
    this.stopLoop(this.ambienceSource, this.ambienceGain, 1.2)
    this.ambienceSource = null
    this.ambienceGain = null
    if (!biomeId || this.muted || this.sfxVolume <= 0.01) return
    const file = this.manifest?.ambience?.[biomeId]
    if (!file || !this.ensureContext()) return
    void this.loadBuffer(file).then(buffer => {
      if (!buffer || this.ambienceKey !== biomeId || this.muted) return
      const started = this.startLoop(buffer, this.sfxVolume * 0.35, true)
      if (!started) return
      this.ambienceSource = started.source
      this.ambienceGain = started.gain
    })
  }

  setVolumes(music: number, sfx: number, muted: boolean): void {
    this.musicVolume = Math.max(0, Math.min(1, music))
    this.sfxVolume = Math.max(0, Math.min(1, sfx))
    this.muted = muted
    if (muted) {
      this.stopMusic()
      this.stopLoop(this.ambienceSource, this.ambienceGain)
      this.ambienceSource = null
      this.ambienceGain = null
      return
    }
    const ctx = this.ctx
    if (ctx && this.musicGain) this.musicGain.gain.setTargetAtTime(Math.max(0.0001, this.musicVolume * 0.6), ctx.currentTime, 0.2)
    if (ctx && this.ambienceGain) this.ambienceGain.gain.setTargetAtTime(Math.max(0.0001, this.sfxVolume * 0.35), ctx.currentTime, 0.2)
  }

  getSettings(): { music: number; sfx: number; muted: boolean } {
    return { music: this.musicVolume, sfx: this.sfxVolume, muted: this.muted }
  }

  startRegionalMusic(region: RegionId): void {
    this.currentRegion = region
    if (this.muted || this.musicVolume <= 0.01) return
    if (typeof window === 'undefined') return
    // Música gravada da região tem prioridade; a sequência sintetizada é só reserva
    if (this.manifest?.music?.[region]?.length && this.ensureContext()) {
      if (this.musicRegionPlaying === region && this.musicSource) return
      if (this.musicTimer !== null) {
        clearInterval(this.musicTimer)
        this.musicTimer = null
      }
      this.musicRegionPlaying = region
      this.musicTrackIndex = 0
      this.playMusicTrack(region)
      return
    }
    if (this.musicTimer !== null) return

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
    this.stopLoop(this.musicSource, this.musicGain)
    this.musicSource = null
    this.musicGain = null
    this.musicRegionPlaying = null
  }

  playSfx(kind: SfxKind): void {
    const ctx = this.ensureContext()
    if (!ctx || this.sfxVolume <= 0.01) return
    // Vários eventos iguais no mesmo instante (turno da IA) viram um som só
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (nowMs - (this.lastSfxAt.get(kind) ?? -1000) < 60) return
    this.lastSfxAt.set(kind, nowMs)
    if (this.playSample(ctx, kind)) return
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
      case 'hit':
        // Pancada seca: ruído grave curto + corpo
        this.playNoiseBurst(ctx, v * 1.5, 0.09, 900, 180)
        this.playTone(ctx, 96, 0.12, 'sine', v * 1.1)
        break
      case 'ranged':
        // Silvo de flecha ou tiro: ruído agudo descendo
        this.playNoiseBurst(ctx, v * 0.9, 0.16, 4200, 900)
        break
      case 'death':
        this.playTone(ctx, 196, 0.16, 'triangle', v * 0.8)
        this.playTone(ctx, 146.83, 0.2, 'triangle', v * 0.75, 0.12)
        this.playTone(ctx, 98, 0.34, 'sine', v * 0.8, 0.26)
        break
      case 'capture':
        this.playTone(ctx, 196, 0.16, 'sawtooth', v * 0.5)
        this.playTone(ctx, 293.66, 0.16, 'triangle', v * 0.8, 0.12)
        this.playTone(ctx, 392, 0.2, 'triangle', v * 0.85, 0.24)
        this.playTone(ctx, 587.33, 0.36, 'triangle', v * 0.8, 0.38)
        break
      case 'alert':
        // Toque de alarme: duas quintas graves repetidas
        this.playTone(ctx, 146.83, 0.22, 'sawtooth', v * 0.55)
        this.playTone(ctx, 220, 0.22, 'sawtooth', v * 0.5, 0.02)
        this.playTone(ctx, 146.83, 0.3, 'sawtooth', v * 0.55, 0.3)
        this.playTone(ctx, 220, 0.3, 'sawtooth', v * 0.5, 0.32)
        break
      case 'cycle':
        // Sino de pregão: o mercado virou
        this.playTone(ctx, 880, 0.5, 'sine', v * 0.7)
        this.playTone(ctx, 1318.5, 0.42, 'sine', v * 0.35, 0.01)
        this.playTone(ctx, 659.25, 0.6, 'sine', v * 0.5, 0.22)
        break
      case 'proposal':
        this.playPageTurn(ctx, v * 0.5)
        this.playTone(ctx, 523.25, 0.12, 'triangle', v * 0.6, 0.12)
        this.playTone(ctx, 659.25, 0.18, 'triangle', v * 0.6, 0.22)
        break
      case 'pending':
        this.playTone(ctx, 392, 0.07, 'triangle', v * 0.6)
        this.playTone(ctx, 392, 0.09, 'triangle', v * 0.6, 0.11)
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

  /** Rajada de ruído filtrado (pancada, silvo): o filtro passa-baixa desce de `fromHz` a `toHz`. */
  private playNoiseBurst(ctx: AudioContext, gainLevel: number, dur: number, fromHz: number, toHz: number): void {
    const sampleCount = Math.floor(ctx.sampleRate * dur)
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
    const ch = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i++) ch[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    const now = ctx.currentTime
    filter.frequency.setValueAtTime(fromHz, now)
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), now + dur)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(gainLevel, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start(now)
    src.stop(now + dur + 0.02)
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
