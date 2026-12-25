import { useEffect, useRef, useState } from 'preact/hooks'
import type { UnitClass, UnitDef } from '../core'
import { GLYPHS } from './glyphs'
import type { GlyphName } from './glyphs'

export type { GlyphName } from './glyphs'

/* =========================================================================
   NÚMERO ANIMADO (contagem suave em 200 ms, easing cúbico sem elástico)
   ========================================================================= */
export function AnimatedNumber({
  value,
  prefix = '',
  suffix = '',
  className = '',
}: {
  value: number
  prefix?: string
  suffix?: string
  className?: string
}) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const from = prevRef.current
    const to = value
    if (from === to) return
    prevRef.current = to

    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(to)
      return
    }

    const duration = 210
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(Math.round(from + (to - from) * eased))
      if (t < 1) {
        raf = requestAnimationFrame(tick)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])

  return (
    <span class={`num-tabular ${className}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  )
}

/* =========================================================================
   GLIFOS (uma família só, silhueta cheia no espírito da xilogravura de cordel)
   A cor vem sempre do texto em volta (currentColor).
   ========================================================================= */
export function Glyph({ name, size = 20, className = '' }: { name: GlyphName; size?: number; className?: string }) {
  const [box, d] = GLYPHS[name]
  return (
    <svg
      class={className ? `glyph ${className}` : 'glyph'}
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}

/** Retrato renderizado do próprio modelo 3D da peça; sem arquivo, mostra o glifo da classe. */
export function UnitPortrait({
  kind = 'u',
  id,
  unitClass = 'infantaria',
  className = '',
}: {
  /** u = unidade, m = líder em campo, e = Encantado */
  kind?: 'u' | 'm' | 'e'
  id: string
  unitClass?: UnitClass
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [kind, id])
  return (
    <span class={`unit-portrait ${className}`} aria-hidden="true">
      {failed ? (
        <Glyph name={unitClass} size={24} />
      ) : (
        <img src={`./assets/units/portraits/${kind}-${id}.webp`} alt="" draggable={false} onError={() => setFailed(true)} />
      )}
    </span>
  )
}

/** Miniatura de um item da fila de produção */
export function ProductionItemIcon({
  kind,
  unitDef,
}: {
  kind: 'unit' | 'building' | 'district' | 'wonder'
  unitDef?: UnitDef
}) {
  if (kind === 'unit' && unitDef) {
    return <UnitPortrait id={unitDef.id} unitClass={unitDef.unitClass} className="prod-thumb" />
  }
  return (
    <span class={`prod-thumb is-${kind}`} aria-hidden="true">
      <Glyph name={kind === 'unit' ? 'infantaria' : kind} size={22} />
    </span>
  )
}

export type ChronicleKind = 'start' | 'combat' | 'city' | 'tech' | 'terrain'

const CHRONICLE_GLYPH: Record<ChronicleKind, GlyphName> = {
  start: 'crown',
  combat: 'attack',
  city: 'district',
  tech: 'tech',
  terrain: 'terrain',
}

export function ChronicleEventIcon({ kind }: { kind: ChronicleKind }) {
  return <Glyph name={CHRONICLE_GLYPH[kind]} size={16} className={`gazeta-icon is-${kind}`} />
}
