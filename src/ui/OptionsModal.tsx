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

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Configurações do jogo"
      onClick={onClose}
    >
      <div
        class="panel-paper modal-card"
        style={{ maxWidth: 560 }}
        onClick={e => e.stopPropagation()}
      >
        <div class="context-header" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: '1.35rem' }}>Configurações e Acessibilidade</h2>
          <button class="btn btn-close-x" onClick={onClose}>
            Fechar (Esc)
          </button>
        </div>

        <div style={{ display: 'grid', gap: 12, fontSize: '0.86rem' }}>
          {/* Áudio */}
          <div class="panel-paper" style={{ padding: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Áudio e Narração</div>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span>Silenciar todo o som</span>
              <input
                type="checkbox"
                checked={settings.muted}
                onChange={e => update({ muted: (e.target as HTMLInputElement).checked })}
              />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
              <span>Volume da Música Regional: {Math.round(settings.musicVolume * 100)}%</span>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(settings.musicVolume * 100)}
                onInput={e => update({ musicVolume: Number((e.target as HTMLInputElement).value) / 100 })}
              />
            </label>
            <label style={{ display: 'grid', gap: 4 }}>
              <span>Volume de Efeitos Sonoros (SFX): {Math.round(settings.sfxVolume * 100)}%</span>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(settings.sfxVolume * 100)}
                onInput={e => update({ sfxVolume: Number((e.target as HTMLInputElement).value) / 100 })}
              />
            </label>
          </div>

          {/* Gráficos e Desempenho */}
          <div class="panel-paper" style={{ padding: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Gráficos e Desempenho</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'grid', gap: 4 }}>
                <span>Qualidade Gráfica</span>
                <select
                  class="input"
                  value={settings.graphicsQuality}
                  onChange={e =>
                    update({ graphicsQuality: (e.target as HTMLSelectElement).value as GraphicsQuality })
                  }
                >
                  <option value="baixa">Baixa (sem sombras · 1× DPR)</option>
                  <option value="media">Média (equilibrada · 1.5× DPR)</option>
                  <option value="alta">Alta (sombras suaves · 2× DPR)</option>
                </select>
              </label>

              <label style={{ display: 'grid', gap: 4 }}>
                <span>Velocidade das Animações</span>
                <select
                  class="input"
                  value={String(settings.animationSpeed)}
                  onChange={e =>
                    update({ animationSpeed: Number((e.target as HTMLSelectElement).value) as AnimationSpeed })
                  }
                >
                  <option value="0">Reduzida (estática)</option>
                  <option value="0.5">Lenta (0,5×)</option>
                  <option value="1">Normal (1×)</option>
                  <option value="2">Rápida (2×)</option>
                </select>
              </label>
            </div>
          </div>

          {/* Acessibilidade e Daltonismo */}
          <div class="panel-paper" style={{ padding: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Acessibilidade Visual e Daltonismo</div>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
              <span>Filtro de Daltonismo / Contraste</span>
              <select
                class="input"
                data-control="colorblind-select"
                value={settings.colorblindMode}
                onChange={e =>
                  update({ colorblindMode: (e.target as HTMLSelectElement).value as ColorblindMode })
                }
              >
                <option value="padrao">Padrão (Paleta Terra Brasilis)</option>
                <option value="protanopia">Protanopia (vermelho-verde)</option>
                <option value="deuteranopia">Deuteranopia (verde-vermelho)</option>
                <option value="tritanopia">Tritanopia (azul-amarelo)</option>
                <option value="alto_contraste">Alto Contraste (bordas reforçadas)</option>
              </select>
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Exibir dicas de terreno e combate ao passar o cursor</span>
              <input
                type="checkbox"
                checked={settings.showTooltips}
                onChange={e => update({ showTooltips: (e.target as HTMLInputElement).checked })}
              />
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <button class="btn" onClick={() => onChange({ ...DEFAULT_SETTINGS })}>
              Restaurar Padrões
            </button>
            <button class="btn btn-primary" onClick={onClose}>
              Salvar e Voltar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
