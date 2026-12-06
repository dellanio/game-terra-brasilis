import { useEffect, useRef, useState } from 'preact/hooks'
import type { RegionId, UnitClass, UnitDef } from '../core'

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
   CANTONEIRA DE AZULEJO COLONIAL AZUL E BRANCO (identidade brasileira imediata)
   ========================================================================= */
export function AzulejoCorner({
  position,
  size = 22,
}: {
  position: 'tl' | 'tr' | 'bl' | 'br'
  size?: number
}) {
  const rot = position === 'tl' ? 0 : position === 'tr' ? 90 : position === 'br' ? 180 : 270
  return (
    <svg
      class={`azulejo-corner azulejo-${position}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ transform: `rotate(${rot}deg)` }}
    >
      {/* Fundo cerâmico marfim com filete ouro */}
      <path d="M1 1h20v4H5v16H1V1z" fill="#F4E9D2" opacity="0.95" />
      <path d="M1.5 1.5h19v3h-16v16h-3v-19z" fill="none" stroke="#1E5687" stroke-width="1.2" />
      {/* Motivo floral geométrico de azulejo português-brasileiro */}
      <path d="M3 3l5 5M3 8.5c2.2 0 3.5-1.3 3.5-3.5M8.5 3c0 2.2-1.3 3.5-3.5 3.5" stroke="#1E5687" stroke-width="1.35" fill="none" stroke-linecap="round" />
      <circle cx="4.2" cy="4.2" r="1.4" fill="#1E5687" />
      <circle cx="11.5" cy="3" r="1.1" fill="#1E5687" />
      <circle cx="3" cy="11.5" r="1.1" fill="#1E5687" />
      <circle cx="16.5" cy="3" r="0.95" fill="#C99532" />
      <circle cx="3" cy="16.5" r="0.95" fill="#C99532" />
    </svg>
  )
}

/* =========================================================================
   ÍCONES DE RECURSOS (estilo gravura + latão barroco, 22×22)
   ========================================================================= */
export function FoodArtIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class="art-icon">
      <circle cx="12" cy="12" r="10.5" fill="#183D28" stroke="#C99532" stroke-width="1.5" />
      {/* Folha de mandioca / espiga tropical gravada */}
      <path d="M12 18.5V7" stroke="#ECC468" stroke-width="1.4" stroke-linecap="round" />
      <path d="M12 14.5C8.5 14.2 6.8 11.4 7.5 8.5c2.6.5 4.2 2.4 4.5 6z" fill="#5BC486" stroke="#140C07" stroke-width="0.7" />
      <path d="M12 13.5c3.5-.3 5.2-3.1 4.5-6-2.6.5-4.2 2.4-4.5 6z" fill="#46A86E" stroke="#140C07" stroke-width="0.7" />
      <path d="M12 9.5C10.5 7.5 10.6 5.5 12 4.3c1.4 1.2 1.5 3.2 0 5.2z" fill="#82E0A6" stroke="#140C07" stroke-width="0.6" />
    </svg>
  )
}

export function ProdArtIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class="art-icon">
      <circle cx="12" cy="12" r="10.5" fill="#3B2412" stroke="#C99532" stroke-width="1.5" />
      {/* Martelo de forja e bigorna colonial */}
      <path d="M6.5 16.8l5.6-5.6" stroke="#F4E9D2" stroke-width="2" stroke-linecap="round" />
      <path d="M9.6 7.4l4.8-2.2 3.1 3.1-2.2 4.8-1.9-1.9-1.9-1.9-1.9-1.9z" fill="#EAA15A" stroke="#140C07" stroke-width="0.8" />
      <path d="M12.5 16.5h6.2v2h-7.5l1.3-2z" fill="#C87A35" stroke="#140C07" stroke-width="0.7" />
    </svg>
  )
}

export function GoldArtIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class="art-icon">
      {/* Dobrão / moeda colonial brasileira com cruz de malta */}
      <circle cx="12" cy="12" r="10.5" fill="#C99532" stroke="#F6DC92" stroke-width="1.5" />
      <circle cx="12" cy="12" r="7.8" fill="none" stroke="#5B3B0B" stroke-width="1" stroke-dasharray="2 1.4" />
      <path d="M12 6.8l1.6 3.6 3.6 1.6-3.6 1.6-1.6 3.6-1.6-3.6-3.6-1.6 3.6-1.6L12 6.8z" fill="#FFF3C8" stroke="#5B3B0B" stroke-width="0.7" />
    </svg>
  )
}

export function ScienceArtIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class="art-icon">
      <circle cx="12" cy="12" r="10.5" fill="#153A5E" stroke="#C99532" stroke-width="1.5" />
      {/* Esfera armilar portuguesa-brasileira */}
      <circle cx="12" cy="12" r="6.2" fill="none" stroke="#7CC0F0" stroke-width="1.25" />
      <ellipse cx="12" cy="12" rx="6.2" ry="2.5" transform="rotate(-28 12 12)" fill="none" stroke="#F4E9D2" stroke-width="1.2" />
      <ellipse cx="12" cy="12" rx="2.5" ry="6.2" transform="rotate(-28 12 12)" fill="none" stroke="#ECC468" stroke-width="1.05" />
      <circle cx="12" cy="12" r="1.5" fill="#ECC468" />
    </svg>
  )
}

export function CultureArtIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class="art-icon">
      <circle cx="12" cy="12" r="10.5" fill="#4B1918" stroke="#C99532" stroke-width="1.5" />
      {/* Estrela / Rosa dos Ventos Imperial */}
      <path d="M12 4.2l2.1 5.7 5.7 2.1-5.7 2.1-2.1 5.7-2.1-5.7-5.7-2.1 5.7-2.1L12 4.2z" fill="#ECC468" stroke="#140C07" stroke-width="0.7" />
      <circle cx="12" cy="12" r="2" fill="#F4E9D2" />
    </svg>
  )
}

/* =========================================================================
   ÍCONES DO MENU SUPERIOR (medalhões de latão silenciosos, 20×20)
   ========================================================================= */
export function DiplomacyIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9z" fill="none" stroke="currentColor" stroke-width="1.7" />
      <path d="M5 7l7 5.2L19 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
      <circle cx="12" cy="13.8" r="2.2" fill="#C73E36" stroke="#F4E9D2" stroke-width="0.9" />
    </svg>
  )
}

export function TechTreeNavIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6" />
      <ellipse cx="12" cy="12" rx="7.2" ry="2.9" transform="rotate(-28 12 12)" fill="none" stroke="currentColor" stroke-width="1.35" />
      <ellipse cx="12" cy="12" rx="2.9" ry="7.2" transform="rotate(-28 12 12)" fill="none" stroke="#ECC468" stroke-width="1.25" />
      <circle cx="12" cy="12" r="1.7" fill="#5BA4DA" />
    </svg>
  )
}

export function CultureNavIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 17h14M6.5 17L5 9l4.5 3L12 6.5 14.5 12 19 9l-1.5 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx="12" cy="5.2" r="1.2" fill="#ECC468" />
    </svg>
  )
}

export function CodexIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 6.5c2.8-1.2 6-1.2 8.5.8 2.5-2 5.7-2 8.5-.8v12c-2.8-1.2-6-1.2-8.5.8-2.5-2-5.7-2-8.5-.8v-12z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
      <path d="M12 7.3v12" stroke="currentColor" stroke-width="1.5" />
    </svg>
  )
}

export function SaveIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 4h11l3 3v13H5V4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
      <path d="M8 4v5h7V4M8 20v-6h8v6" fill="none" stroke="currentColor" stroke-width="1.5" />
    </svg>
  )
}

export function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 9.5h3.5L13 5.5v13l-4.5-4H5v-5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
      {muted ? (
        <path d="M16.5 9.5l4 5m0-5l-4 5" stroke="#C73E36" stroke-width="1.9" stroke-linecap="round" />
      ) : (
        <path d="M16.2 9.2a4.2 4.2 0 0 1 0 5.6M18.6 7a7.2 7.2 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      )}
    </svg>
  )
}

export function SettingsIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
    </svg>
  )
}

export function CompassRoseSvg({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" class={className}>
      <circle cx="16" cy="16" r="14" fill="none" stroke="#C99532" stroke-width="1.1" stroke-dasharray="2.5 2" opacity="0.7" />
      <path d="M16 2l2.8 11.2L30 16l-11.2 2.8L16 30l-2.8-11.2L2 16l11.2-2.8L16 2z" fill="#ECC468" stroke="#1D130D" stroke-width="0.9" />
      <path d="M16 6.5l1.6 7.9 7.9 1.6-7.9 1.6-1.6 7.9-1.6-7.9-7.9-1.6 7.9-1.6L16 6.5z" fill="#F4E9D2" />
      <circle cx="16" cy="16" r="2.2" fill="#9E2A24" stroke="#F4E9D2" stroke-width="0.7" />
    </svg>
  )
}

/* =========================================================================
   MINIATURAS DE PRODUÇÃO PARA FILA DA CIDADE (28×28)
   ========================================================================= */
export function ProductionItemIcon({
  kind,
  unitDef,
}: {
  kind: 'unit' | 'building' | 'district' | 'wonder'
  unitDef?: UnitDef
}) {
  if (kind === 'wonder') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#3B2312" stroke="#ECC468" stroke-width="1.3" />
        <path d="M6 21h16M8 21v-7l6-7 6 7v7" fill="none" stroke="#ECC468" stroke-width="1.6" stroke-linejoin="round" />
        <circle cx="14" cy="6.2" r="1.6" fill="#F4E9D2" />
        <path d="M12 21v-4.5a2 2 0 0 1 4 0V21" fill="#C99532" />
      </svg>
    )
  }
  if (kind === 'district') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#173857" stroke="#5BA4DA" stroke-width="1.3" />
        <polygon points="14,5 22,9.5 22,18.5 14,23 6,18.5 6,9.5" fill="none" stroke="#F4E9D2" stroke-width="1.4" />
        <circle cx="14" cy="14" r="3" fill="#ECC468" />
      </svg>
    )
  }
  if (kind === 'building') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#2E1D13" stroke="#C99532" stroke-width="1.3" />
        <path d="M6 12.5L14 7l8 5.5H6z" fill="#C99532" />
        <path d="M8 12.5v8.5h12v-8.5M12 21v-4.5a2 2 0 0 1 4 0V21" fill="none" stroke="#F4E9D2" stroke-width="1.5" />
      </svg>
    )
  }

  // Unidades: diferencia por papel tático
  const cls = unitDef?.unitClass ?? 'infantaria'
  const isSettler = Boolean(unitDef?.canFoundCity)
  const isWorker = Boolean(unitDef && (unitDef.buildCharges ?? 0) > 0)
  const isTrade = Boolean(unitDef?.tradeType)
  const isScout = Boolean(unitDef && (unitDef.id.includes('batedor') || unitDef.vision >= 3 && unitDef.strength <= 14))

  if (isSettler) {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#1C3F2B" stroke="#5BC486" stroke-width="1.3" />
        <path d="M9 21V7.5m0 0l9.5 3.2L9 14" fill="#ECC468" stroke="#F4E9D2" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M6 21h16" stroke="#F4E9D2" stroke-width="1.4" stroke-linecap="round" />
      </svg>
    )
  }
  if (isWorker) {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#352414" stroke="#C99532" stroke-width="1.3" />
        <path d="M8 20L19 9" stroke="#F4E9D2" stroke-width="2" stroke-linecap="round" />
        <path d="M13 7c3.2 0 6.2 1.8 7.5 5.2-1.8-.5-4-1.5-5.6-3.1C13.8 8 13.3 7.5 13 7z" fill="#ECC468" />
      </svg>
    )
  }
  if (isTrade) {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#3B2A10" stroke="#ECC468" stroke-width="1.3" />
        <rect x="7" y="11" width="14" height="9" rx="2" fill="#C99532" stroke="#F4E9D2" stroke-width="1.2" />
        <path d="M7 15h14M13 11v9" stroke="#1D130D" stroke-width="1.3" />
      </svg>
    )
  }
  if (unitDef?.naval || cls === 'naval') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#143757" stroke="#5BA4DA" stroke-width="1.3" />
        <path d="M14 6v10M14 6.5l6.5 6.5H14V6.5z" fill="#F4E9D2" stroke="#F4E9D2" stroke-width="1.2" stroke-linejoin="round" />
        <path d="M6.5 16.5h15l-2.2 4H8.7l-2.2-4z" fill="#C99532" />
      </svg>
    )
  }
  if (isScout) {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#1C3D2D" stroke="#C99532" stroke-width="1.3" />
        <circle cx="14" cy="14" r="6.8" fill="none" stroke="#ECC468" stroke-width="1.4" />
        <path d="M14 8.5l2 5.5-2 5.5-2-5.5 2-5.5z" fill="#F4E9D2" />
      </svg>
    )
  }
  if (cls === 'distancia') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#3D1C19" stroke="#C99532" stroke-width="1.3" />
        <path d="M9.5 7c4.5 3.5 4.5 10.5 0 14" fill="none" stroke="#ECC468" stroke-width="1.8" stroke-linecap="round" />
        <path d="M9.5 7v14M7 14h13.5m-2.5-2.5l2.5 2.5-2.5 2.5" fill="none" stroke="#F4E9D2" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    )
  }
  if (cls === 'cavalaria') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#3E1D18" stroke="#ECC468" stroke-width="1.3" />
        <path d="M9 20l2-6-2-2.5 3.5-4.5 2.5 1.2 4.2 1.8-1.2 3-3-.5 2.2 3.5V20H9z" fill="#ECC468" stroke="#140C07" stroke-width="0.9" stroke-linejoin="round" />
      </svg>
    )
  }
  if (cls === 'cerco') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
        <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#3C1917" stroke="#C73E36" stroke-width="1.3" />
        <path d="M7 14l11-4 1.6 3.5-10.6 4.5L7 14z" fill="#ECC468" />
        <circle cx="11.5" cy="18.5" r="3.2" fill="none" stroke="#F4E9D2" stroke-width="1.6" />
      </svg>
    )
  }
  // Infantaria padrão (escudo + borduna/lança)
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" class="prod-thumb">
      <rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="#411C19" stroke="#C99532" stroke-width="1.3" />
      <path d="M14 6.5l6 2.5v5.3c0 3.7-2.6 6.2-6 7.5-3.4-1.3-6-3.8-6-7.5V9l6-2.5z" fill="#9E2A24" stroke="#ECC468" stroke-width="1.4" />
      <path d="M14 9v10M10.5 13h7" stroke="#F4E9D2" stroke-width="1.3" />
    </svg>
  )
}

/* =========================================================================
   ÍCONES DE CATEGORIA DA GAZETA DO TURNO (18×18, tinta gravada sobre pergaminho)
   ========================================================================= */
export type ChronicleKind = 'combat' | 'city' | 'tech' | 'terrain'

export function ChronicleEventIcon({ kind }: { kind: ChronicleKind }) {
  if (kind === 'combat') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" class="gazeta-icon">
        <circle cx="10" cy="10" r="9" fill="#9E2A24" />
        <path d="M6 14l8-8M14 14L6 6M6.5 11.5l2 2M13.5 11.5l-2 2" stroke="#F4E9D2" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    )
  }
  if (kind === 'city') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" class="gazeta-icon">
        <circle cx="10" cy="10" r="9" fill="#9A6B19" />
        <path d="M5.5 14.5h9V9.5L10 6 5.5 9.5v5zM9 14.5v-2.8h2v2.8" fill="none" stroke="#F4E9D2" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
    )
  }
  if (kind === 'tech') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" class="gazeta-icon">
        <circle cx="10" cy="10" r="9" fill="#1E5687" />
        <circle cx="10" cy="10" r="4.8" fill="none" stroke="#F4E9D2" stroke-width="1.2" />
        <ellipse cx="10" cy="10" rx="5" ry="2" transform="rotate(-25 10 10)" fill="none" stroke="#ECC468" stroke-width="1.1" />
        <circle cx="10" cy="10" r="1.2" fill="#ECC468" />
      </svg>
    )
  }
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" class="gazeta-icon">
      <circle cx="10" cy="10" r="9" fill="#2B7A4B" />
      <path d="M10 4.5l1.7 3.8 3.8 1.7-3.8 1.7L10 15.5l-1.7-3.8L4.5 10l3.8-1.7L10 4.5z" fill="#F4E9D2" />
    </svg>
  )
}

/* =========================================================================
   ILUSTRAÇÃO DO CARTÃO DE EVENTO REGIONAL (ex.: Carnaval de Olinda e Recife)
   ========================================================================= */
export function FestivalArtBanner({ region, festivalId }: { region?: RegionId; festivalId: string }) {
  const isFrevo = festivalId.includes('carnaval') || festivalId.includes('olinda') || region === 'nordeste'
  return (
    <svg width="74" height="68" viewBox="0 0 74 68" aria-hidden="true" class="festival-art-svg">
      {/* Moldura de azulejo colonial */}
      <rect x="2" y="2" width="70" height="64" rx="6" fill="#1E5687" stroke="#C99532" stroke-width="1.6" />
      <rect x="5" y="5" width="64" height="58" rx="4" fill="#F4E9D2" stroke="#1E5687" stroke-width="0.9" stroke-dasharray="3 2" />
      {/* Bandeirolas de festa colonial */}
      <path d="M7 13 Q37 22 67 13" fill="none" stroke="#5B4230" stroke-width="1.1" />
      <polygon points="12,15 19,17 14.5,23" fill="#9E2A24" />
      <polygon points="24,17.5 31,18.3 27,24.5" fill="#C99532" />
      <polygon points="36,18.5 43,18.1 39.5,24.8" fill="#1E5687" />
      <polygon points="48,17.6 55,16.4 52.5,23.5" fill="#2B7A4B" />
      <polygon points="58,15.6 64,14 62,21" fill="#9E2A24" />
      {isFrevo ? (
        <>
          {/* Sombrinha de Frevo icônica de Olinda e Recife */}
          <path d="M37 26 L18 43 Q27.5 39 37 43 Q46.5 39 56 43 Z" fill="#9E2A24" stroke="#140C07" stroke-width="1.1" />
          <path d="M37 26 L27.5 41.2 Q32.5 39.8 37 43 Z" fill="#ECC468" />
          <path d="M37 26 L46.5 41.2 Q41.5 39.8 37 43 Z" fill="#1E5687" />
          <path d="M37 26 L56 43 Q51 40.2 46.5 41.2 Z" fill="#2B7A4B" />
          <path d="M37 24v31c0 3-4.5 3-4.5 0.5" fill="none" stroke="#3D281B" stroke-width="2" stroke-linecap="round" />
          <circle cx="37" cy="24.5" r="2" fill="#ECC468" stroke="#140C07" stroke-width="0.8" />
        </>
      ) : (
        <>
          {/* Lamparina barroca e estrela festiva */}
          <path d="M37 23l3.8 9.2 9.2 3.8-9.2 3.8L37 49l-3.8-9.2-9.2-3.8 9.2-3.8L37 23z" fill="#C99532" stroke="#140C07" stroke-width="1" />
          <circle cx="37" cy="36" r="4.5" fill="#9E2A24" stroke="#F4E9D2" stroke-width="1.2" />
          <path d="M22 54h30" stroke="#1E5687" stroke-width="1.5" stroke-linecap="round" />
        </>
      )}
      {/* Estrelinhas decorativas */}
      <circle cx="15" cy="52" r="1.6" fill="#C99532" />
      <circle cx="59" cy="52" r="1.6" fill="#C99532" />
    </svg>
  )
}

/* =========================================================================
   ÍCONES DE COMANDO, CLASSE DE UNIDADE E INTERFACE (Seção 4 · Spec UI AAA)
   Grade 24×24, traço 1.75, pontas e junções arredondadas, currentColor
   ========================================================================= */
export interface StrokeIconProps {
  size?: number
  className?: string
}

function strokeSvgProps(size: number, className: string) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.75',
    'stroke-linecap': 'round' as const,
    'stroke-linejoin': 'round' as const,
    'aria-hidden': 'true' as const,
    class: className ? `tb-stroke-icon ${className}` : 'tb-stroke-icon',
  }
}

/* ---- Comandos de unidade ---- */

export function MoveCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M5 19c2-6 6-9 13-11" />
      <path d="M14 5l4 3-3 4" />
      <circle cx="5" cy="19" r="1.5" />
    </svg>
  )
}

export function AttackCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M5 19L17 7M14 4h6v6" />
      <path d="M8 13l3 3M4 17l3 3" />
    </svg>
  )
}

export function FortifyCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  )
}

export function SkipCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M6 6l7 6-7 6zM16 6v12" />
    </svg>
  )
}

export function FoundCityCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M4 20h16M6 20V10l6-5 6 5v10" />
      <path d="M10 20v-5h4v5" />
    </svg>
  )
}

export function BuildImprovementCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M4 20l7-7M14 4l6 6-3 3-6-6z" />
    </svg>
  )
}

export function RoadCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M8 3L5 21M16 3l3 18M12 5v2M12 11v2M12 17v2" />
    </svg>
  )
}

export function DeforestCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M5 19l9-9" />
      <path d="M12 6l6 6c1.5-2.2 1.2-5.2-1-7-2.2-1.8-5.2-1.5-5 1z" />
      <path d="M15 19h5M17.5 15v4" />
    </svg>
  )
}

export function PromoteCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M6 14l6-6 6 6M6 19l6-6 6 6" />
    </svg>
  )
}

export function UpgradeCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M12 19V5" />
      <path d="M7 10l5-5 5 5" />
      <path d="M6 19h12" />
    </svg>
  )
}

export function HeroAbilityCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z" />
      <circle cx="12" cy="11" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function TradeRouteCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M4 9h14l-3.5-3.5" />
      <path d="M20 15H6l3.5 3.5" />
    </svg>
  )
}

export function InteractCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M4 12l4-4 3 3 5-5 4 4" />
      <path d="M6 14l3 3 3-2 3 2 3-3" />
    </svg>
  )
}

/* ---- Comandos de cidade ---- */

export function BuyGoldCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v10M9 9.5h4.5a2 2 0 0 1 0 4H10a2 2 0 0 0 0 4h5" />
    </svg>
  )
}

export function FestivalCmdIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M3 5l18 2M5 5.3l1.5 5 3-4.4M10.5 6l1.5 5 3-4.6M16 6.6l1.5 5 2.5-4.7" />
      <path d="M12 14v7" />
    </svg>
  )
}

/* ---- 6 classes de unidade (retrato e lista) ---- */

export function UnitClassIcon({
  unitClass,
  size = 24,
  className = '',
}: StrokeIconProps & { unitClass: UnitClass }) {
  if (unitClass === 'distancia') {
    return (
      <svg {...strokeSvgProps(size, className)}>
        <path d="M6 3c8 3 8 15 0 18M6 3v18M4 12h16M17 9l3 3-3 3" />
      </svg>
    )
  }
  if (unitClass === 'cavalaria') {
    return (
      <svg {...strokeSvgProps(size, className)}>
        <path d="M5 19l2-6 5-2 3-5 3 1-1 4 2 3-2 1-2-2-3 3v3M9 19v-4" />
      </svg>
    )
  }
  if (unitClass === 'cerco') {
    return (
      <svg {...strokeSvgProps(size, className)}>
        <circle cx="7" cy="17" r="3" />
        <circle cx="17" cy="17" r="3" />
        <path d="M7 17l11-9M15 5l4 2" />
      </svg>
    )
  }
  if (unitClass === 'naval') {
    return (
      <svg {...strokeSvgProps(size, className)}>
        <path d="M3 16h18l-3 4H6zM12 3v13M12 4l6 9h-6" />
      </svg>
    )
  }
  if (unitClass === 'apoio') {
    return (
      <svg {...strokeSvgProps(size, className)}>
        <path d="M12 4v16M4 12h16" />
        <circle cx="12" cy="12" r="8" />
      </svg>
    )
  }
  if (unitClass === 'heroi') {
    return <HeroAbilityCmdIcon size={size} className={className} />
  }
  // infantaria
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M12 3v14M9 6h6M8 21l4-4 4 4" />
    </svg>
  )
}

/* ---- Interface ---- */

export function CloseUiIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function ChevronUiIcon({
  size = 20,
  className = '',
  direction = 'down',
}: StrokeIconProps & { direction?: 'down' | 'up' | 'left' | 'right' }) {
  const path =
    direction === 'up'
      ? 'M6 15l6-6 6 6'
      : direction === 'left'
        ? 'M15 6l-6 6 6 6'
        : direction === 'right'
          ? 'M9 6l6 6-6 6'
          : 'M6 9l6 6 6-6'
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d={path} />
    </svg>
  )
}

export function NextUnitUiIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <circle cx="9" cy="12" r="4" />
      <path d="M15 8l4 4-4 4" />
    </svg>
  )
}

export function AlertUiIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <path d="M12 4l9 16H3z" />
      <path d="M12 10v4M12 17v.5" />
    </svg>
  )
}

export function LockUiIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}

export function MoreUiIcon({ size = 20, className = '' }: StrokeIconProps) {
  return (
    <svg {...strokeSvgProps(size, className)}>
      <circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}
