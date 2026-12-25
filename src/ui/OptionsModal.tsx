import { DialogModal } from './DialogModal'
import { Glyph } from './ArtIcons'
import type { GraphicsQuality } from '../render/SceneManager'
import { DEFAULT_SETTINGS } from '../storage/settings'
import type { AnimationSpeed, ColorblindMode, GameSettings } from '../storage/settings'

export interface OptionsModalProps {
  settings: GameSettings
  onChange: (next: GameSettings) => void
  onClose: () => void
}

export function OptionsModal({ settings, onChange, onClose }: OptionsModalProps) {
  const update = (patch: Partial<GameSettings>) => {
    onChange({ ...settings, ...patch })
  }

  const toggle = (label: string, note: string, checked: boolean, set: (v: boolean) => void) => (
    <label class="setting">
      <span class="setting-copy">{label}<small>{note}</small></span>
      <input type="checkbox" class="switch" role="switch" checked={checked} onChange={e => set((e.target as HTMLInputElement).checked)} />
    </label>
  )
  const volume = (label: string, value: number, set: (v: number) => void) => {
    const pct = Math.round(value * 100)
    return (
      <label class="setting">
        <span class="setting-copy">{label}</span>
        <span class="setting-range">
          <input
            type="range"
            min="0"
            max="100"
            value={pct}
            disabled={settings.muted}
            style={{ '--range': `${pct}%` } as Record<string, string>}
            onInput={e => set(Number((e.target as HTMLInputElement).value) / 100)}
          />
          <output class="num-tabular">{pct}%</output>
        </span>
      </label>
    )
  }

  return (
    <DialogModal id="modal-options" labelledBy="modal-options-title" cardClassName="is-narrow" onClose={onClose}>
      <header class="modal-head">
        <h2 id="modal-options-title">Configurações</h2>
        <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}><Glyph name="close" size={18} /></button>
      </header>

      <div class="modal-body settings">
        <section>
          <h3>Som</h3>
          {toggle('Silenciar tudo', 'Música, efeitos e narração', settings.muted, muted => update({ muted }))}
          {volume('Música', settings.musicVolume, musicVolume => update({ musicVolume }))}
          {volume('Efeitos', settings.sfxVolume, sfxVolume => update({ sfxVolume }))}
        </section>

        <section>
          <h3>Imagem</h3>
          <label class="setting">
            <span class="setting-copy">Qualidade gráfica<small>Baixe se o jogo travar ou esquentar o aparelho</small></span>
            <select value={settings.graphicsQuality} onChange={e => update({ graphicsQuality: (e.target as HTMLSelectElement).value as GraphicsQuality })}>
              <option value="baixa">Baixa</option>
              <option value="media">Média</option>
              <option value="alta">Alta</option>
            </select>
          </label>
          <label class="setting">
            <span class="setting-copy">Animações</span>
            <select value={String(settings.animationSpeed)} onChange={e => update({ animationSpeed: Number((e.target as HTMLSelectElement).value) as AnimationSpeed })}>
              <option value="0">Reduzidas</option>
              <option value="0.5">Lentas</option>
              <option value="1">Normais</option>
              <option value="2">Rápidas</option>
            </select>
          </label>
        </section>

        <section>
          <h3>Acessibilidade</h3>
          <label class="setting">
            <span class="setting-copy">Cores<small>Ajuste para daltonismo ou alto contraste</small></span>
            <select
              data-control="colorblind-select"
              value={settings.colorblindMode}
              onChange={e => update({ colorblindMode: (e.target as HTMLSelectElement).value as ColorblindMode })}
            >
              <option value="padrao">Padrão</option>
              <option value="protanopia">Protanopia</option>
              <option value="deuteranopia">Deuteranopia</option>
              <option value="tritanopia">Tritanopia</option>
              <option value="alto_contraste">Alto contraste</option>
            </select>
          </label>
          {toggle('Dicas no mapa', 'Terreno e combate ao passar o cursor', settings.showTooltips, showTooltips => update({ showTooltips }))}
        </section>
        <p class="credits">
          Ícones: Lorc, Delapouite e colaboradores do game-icons.net (CC BY 3.0) e Phosphor Icons (MIT).
        </p>
      </div>

      <footer class="modal-foot">
        <button type="button" class="btn btn-quiet" onClick={() => onChange({ ...DEFAULT_SETTINGS })}>Restaurar padrões</button>
        <button type="button" class="btn btn-gold" onClick={onClose}>Concluir</button>
      </footer>
    </DialogModal>
  )
}
