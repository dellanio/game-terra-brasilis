import type { LensMode } from '../render/SceneManager'
import { Glyph } from './ArtIcons'
import type { GlyphName } from './ArtIcons'

const LENSES: ReadonlyArray<{ id: Exclude<LensMode, 'none'>; label: string; glyph: GlyphName; key: string; hint: string }> = [
  { id: 'yields', label: 'Rendimentos', glyph: 'food', key: 'Y', hint: 'Mostra comida, produção, ouro e ciência de cada hexágono.' },
  { id: 'resources', label: 'Recursos', glyph: 'resource', key: 'R', hint: 'Destaca os recursos no mapa.' },
  { id: 'political', label: 'Político', glyph: 'found', key: 'P', hint: 'Pinta o território de cada Estado.' },
]

export function LensStrip({ mode, onChange }: { mode: LensMode; onChange: (next: LensMode) => void }) {
  return (
    <div class="lens-strip" role="group" aria-label="Lentes do mapa" data-control="lens-toggle">
      {LENSES.map(l => (
        <button
          key={l.id}
          type="button"
          class={`lens-btn${mode === l.id ? ' is-active' : ''}`}
          data-lens={l.id}
          aria-label={`Lente: ${l.label}`}
          aria-pressed={mode === l.id}
          aria-keyshortcuts={l.key}
          data-hint={`${l.label}|${l.hint}`}
          data-hint-key={l.key}
          onClick={() => onChange(mode === l.id ? 'none' : l.id)}
        >
          <Glyph name={l.glyph} size={18} />
        </button>
      ))}
      {mode === 'yields' && (
        <span class="lens-legend" aria-label="Legenda da lente de rendimentos">
          <span><i class="lens-pip is-food" />Comida</span>
          <span><i class="lens-pip is-production" />Produção</span>
          <span><i class="lens-pip is-gold" />Ouro</span>
          <span><i class="lens-pip is-science" />Ciência</span>
        </span>
      )}
    </div>
  )
}
