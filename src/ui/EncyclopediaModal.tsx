import { useState } from 'preact/hooks'
import type { GameData } from '../core'

export type EncyclopediaTab =
  | 'tribos'
  | 'biomas'
  | 'unidades'
  | 'herois'
  | 'techs'
  | 'maravilhas'
  | 'cultura'
  | 'atalhos'

export interface EncyclopediaModalProps {
  data: GameData
  initialTab?: EncyclopediaTab
  onClose: () => void
}

const KEYBOARD_SHORTCUTS: ReadonlyArray<{ keys: string; desc: string }> = [
  { keys: 'W A S D / Setas', desc: 'Mover a câmera pelo mapa hexagonal' },
  { keys: 'Q / E', desc: 'Girar a câmera em órbita ao redor do diorama' },
  { keys: '+ / -', desc: 'Aproximar ou afastar o zoom da câmera' },
  { keys: 'Enter ou Espaço', desc: 'Encerrar o turno atual (quando nenhum modal estiver aberto)' },
  { keys: 'Tab ou N', desc: 'Selecionar e focar a próxima unidade com movimento disponível' },
  { keys: 'C', desc: 'Centralizar a câmera na sua capital' },
  { keys: 'T', desc: 'Abrir Árvore de Tecnologias' },
  { keys: 'D', desc: 'Abrir painel de Diplomacia' },
  { keys: 'K', desc: 'Abrir Cultura (Encantados, Cozinha, Festas e Jeitinho)' },
  { keys: 'H ou F1', desc: 'Abrir a Enciclopédia (Pindorama-pédia)' },
  { keys: 'O', desc: 'Abrir Opções e Acessibilidade' },
  { keys: 'Esc', desc: 'Fechar janela aberta ou limpar seleção atual' },
]

export function EncyclopediaModal({ data, initialTab = 'tribos', onClose }: EncyclopediaModalProps) {
  const [tab, setTab] = useState<EncyclopediaTab>(initialTab)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const matches = (...fields: Array<string | undefined>) => {
    if (!q) return true
    return fields.some(f => f && f.toLowerCase().includes(q))
  }

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Enciclopédia Pindorama-pédia"
      onClick={onClose}
    >
      <div
        class="panel-paper modal-card"
        style={{ width: 'min(920px, 96vw)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', gap: 10 }}
        onClick={e => e.stopPropagation()}
      >
        <div class="context-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem' }}>Pindorama-pédia — Enciclopédia do Jogo</h2>
            <div style={{ fontSize: '0.76rem', color: '#5a432d' }}>
              Gerada automaticamente das tabelas de dados JSON: {data.tribeList.length} tribos ·{' '}
              {data.biomeList.length} biomas · {data.unitList.length} unidades · {data.techList.length} tecnologias ·{' '}
              {data.enchantedList.length} encantados · {data.recipeList.length} receitas
            </div>
          </div>
          <button class="btn" onClick={onClose}>
            Fechar (Esc)
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {(
            [
              ['tribos', `Tribos (${data.tribeList.length})`],
              ['biomas', `Biomas (${data.biomeList.length})`],
              ['unidades', `Unidades (${data.unitList.length})`],
              ['herois', `Heróis (${data.heroList.length})`],
              ['techs', `Techs (${data.techList.length})`],
              ['maravilhas', `Maravilhas & Obras`],
              ['cultura', `Encantados & Cozinha`],
              ['atalhos', `Teclado`],
            ] as Array<[EncyclopediaTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              class={`btn ${tab === id ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.78rem', padding: '5px 9px' }}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
          {tab !== 'atalhos' && (
            <input
              class="input"
              style={{ marginLeft: 'auto', minWidth: 190, fontSize: '0.8rem', padding: '5px 8px' }}
              placeholder="Buscar por nome, bioma, efeito..."
              aria-label="Buscar na enciclopédia"
              value={query}
              onInput={e => setQuery((e.target as HTMLInputElement).value)}
            />
          )}
        </div>

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: 4, display: 'grid', gap: 8 }}>
          {/* TRIBOS */}
          {tab === 'tribos' &&
            data.tribeList
              .filter(tr =>
                matches(
                  tr.name,
                  tr.code,
                  tr.capitalName,
                  tr.bonus.description,
                  data.heroes[tr.heroId]?.name,
                  data.units[tr.uniqueUnitId]?.name,
                ),
              )
              .map(tr => {
                const hero = data.heroes[tr.heroId]
                const unit = data.units[tr.uniqueUnitId]
                const bld = data.buildings[tr.uniqueBuildingId]
                const fest = data.festivals[tr.festivalId]
                const biome = data.biomes[tr.primaryBiome]
                return (
                  <div key={tr.id} class="prod-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                    <div class="context-header" style={{ marginBottom: 0 }}>
                      <strong style={{ color: tr.primaryColor }}>
                        ● {tr.name} ({tr.code}) — Capital: {tr.capitalName}
                      </strong>
                      <span style={{ fontSize: '0.75rem', color: '#5a432d' }}>
                        Bioma: {biome?.name ?? tr.primaryBiome} · Região: {tr.region.replace('_', '-')}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem' }}>
                      <b>Bônus:</b> {tr.bonus.description}
                    </div>
                    <div style={{ fontSize: '0.77rem', color: '#4c2f19' }}>
                      <b>Unidade única:</b> {unit?.name ?? tr.uniqueUnitId} · <b>Construção única:</b>{' '}
                      {bld?.name ?? tr.uniqueBuildingId} · <b>Festa:</b> {fest?.name ?? tr.festivalId} ·{' '}
                      <b>Herói:</b> {hero?.name ?? tr.heroId}
                    </div>
                    {tr.voiceLines.length > 0 && (
                      <div style={{ fontSize: '0.75rem', fontStyle: 'italic', color: '#6b4e2e' }}>
                        Fala regional: “{tr.voiceLines[0]}”
                      </div>
                    )}
                  </div>
                )
              })}

          {/* BIOMAS */}
          {tab === 'biomas' &&
            data.biomeList
              .filter(b => matches(b.name, b.description, b.architectureStyle))
              .map(b => (
                <div key={b.id} class="prod-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 3 }}>
                  <div class="context-header" style={{ marginBottom: 0 }}>
                    <strong>
                      <span
                        style={{
                          display: 'inline-block',
                          width: 10,
                          height: 10,
                          borderRadius: 2,
                          background: b.palette.primary,
                          marginRight: 6,
                          border: '1px solid #3a2713',
                        }}
                      />
                      {b.name} {!b.enabled && '(Expansão América do Sul — desativado no jogo base)'}
                    </strong>
                    <span style={{ fontSize: '0.76rem' }}>
                      Mov: {b.moveCost} · Defesa: +{Math.round(b.defenseBonus * 100)}%
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#4c2f19' }}>
                    Rendimentos base: Comida {b.baseYields.food} · Produção {b.baseYields.production} · Ouro{' '}
                    {b.baseYields.gold} · Ciência {b.baseYields.science} · Arquitetura: {b.architectureStyle}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#5a432d' }}>{b.description}</div>
                </div>
              ))}

          {/* UNIDADES */}
          {tab === 'unidades' &&
            data.unitList
              .filter(u => matches(u.name, u.unitClass, u.description, u.uniqueToTribe))
              .map(u => (
                <div key={u.id} class="prod-item">
                  <div>
                    <strong>
                      {u.name} {u.uniqueToTribe ? `(${data.tribes[u.uniqueToTribe]?.code ?? u.uniqueToTribe})` : ''}
                    </strong>{' '}
                    <span style={{ fontSize: '0.75rem', color: '#5a432d' }}>
                      Era {u.era} · {u.unitClass} · Custo {u.cost} · Manutenção {u.upkeep}o/t
                    </span>
                    <div style={{ fontSize: '0.76rem', color: '#4c2f19' }}>{u.description}</div>
                  </div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    Força {u.strength}
                    {u.rangedStrength > 0 ? ` / Dist ${u.rangedStrength} (alc ${u.range})` : ''} · Mov {u.movement}
                  </div>
                </div>
              ))}

          {/* HERÓIS */}
          {tab === 'herois' &&
            data.heroList
              .filter(h => matches(h.name, h.heroClass, h.abilityName, h.abilityDescription, h.bio))
              .map(h => (
                <div key={h.id} class="prod-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 3 }}>
                  <div class="context-header" style={{ marginBottom: 0 }}>
                    <strong>
                      {h.name} ({data.tribes[h.tribeId]?.name ?? h.tribeId})
                    </strong>
                    <span style={{ fontSize: '0.76rem', color: '#5a432d' }}>
                      Classe: {h.heroClass} · Força base {h.strength} · Recarga {h.abilityCooldown}t
                    </span>
                  </div>
                  <div style={{ fontSize: '0.79rem' }}>
                    <b>Habilidade Nv. 3 ({h.abilityName}):</b> {h.abilityDescription}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#5a432d' }}>{h.bio}</div>
                </div>
              ))}

          {/* TECNOLOGIAS */}
          {tab === 'techs' &&
            data.techList
              .filter(tech => matches(tech.name, tech.branch, tech.effectDescription, tech.impulseDescription))
              .map(tech => (
                <div key={tech.id} class="prod-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 2 }}>
                  <div class="context-header" style={{ marginBottom: 0 }}>
                    <strong>
                      Era {tech.era} · {tech.name} ({tech.branch})
                    </strong>
                    <span style={{ fontSize: '0.76rem' }}>Custo: {tech.cost} Ciência</span>
                  </div>
                  <div style={{ fontSize: '0.79rem' }}>{tech.effectDescription}</div>
                  {tech.impulseDescription && (
                    <div style={{ fontSize: '0.74rem', color: '#245c36' }}>
                      Impulso (-40%): {tech.impulseDescription}
                    </div>
                  )}
                </div>
              ))}

          {/* MARAVILHAS E CONSTRUÇÕES */}
          {tab === 'maravilhas' && (
            <>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>7 Maravilhas Nacionais (únicas por partida)</div>
              {data.wonderList
                .filter(w => matches(w.name, w.globalEffect, w.description))
                .map(w => (
                  <div key={w.id} class="prod-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 2 }}>
                    <div class="context-header" style={{ marginBottom: 0 }}>
                      <strong>
                        ★ {w.name} (Era {w.era})
                      </strong>
                      <span style={{ fontSize: '0.76rem' }}>Custo {w.cost} Produção</span>
                    </div>
                    <div style={{ fontSize: '0.79rem' }}>{w.globalEffect}</div>
                    <div style={{ fontSize: '0.75rem', color: '#5a432d' }}>{w.description}</div>
                  </div>
                ))}
              <div style={{ fontWeight: 700, fontSize: '0.9rem', marginTop: 8 }}>
                Construções e Fortificações ({data.buildingList.length})
              </div>
              {data.buildingList
                .filter(b => matches(b.name, b.description))
                .map(b => (
                  <div key={b.id} class="prod-item">
                    <div>
                      <strong>{b.name}</strong> (Era {b.era} · Custo {b.cost})
                      <div style={{ fontSize: '0.76rem', color: '#5a432d' }}>{b.description}</div>
                    </div>
                    <span style={{ fontSize: '0.74rem', whiteSpace: 'nowrap' }}>
                      +{b.yields.food}C +{b.yields.production}P +{b.yields.gold}O +{b.yields.science}Ci
                    </span>
                  </div>
                ))}
            </>
          )}

          {/* ENCANTADOS & COZINHA REGIONAL */}
          {tab === 'cultura' && (
            <>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                Os 8 Encantados do Folclore Brasileiro
              </div>
              {data.enchantedList
                .filter(e => matches(e.name, e.mechanicDescription, e.folkloreNote))
                .map(e => (
                  <div key={e.id} class="prod-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 3 }}>
                    <div class="context-header" style={{ marginBottom: 0 }}>
                      <strong>{e.name}</strong>
                      <span style={{ fontSize: '0.75rem', color: '#5a432d' }}>
                        Biomas: {e.biomes.map(id => data.biomes[id]?.name ?? id).join(', ')}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.79rem' }}>{e.mechanicDescription}</div>
                    <div style={{ fontSize: '0.74rem', fontStyle: 'italic', color: '#5a432d' }}>{e.folkloreNote}</div>
                  </div>
                ))}

              <div style={{ fontWeight: 700, fontSize: '0.9rem', marginTop: 8 }}>
                Cozinha Regional ({data.recipeList.length} Receitas)
              </div>
              {data.recipeList
                .filter(r => matches(r.name, r.description, r.ingredients.join(' ')))
                .map(r => (
                  <div key={r.id} class="prod-item">
                    <div>
                      <strong>{r.name}</strong> ({r.ingredients.map(i => data.resources[i]?.name ?? i).join(' + ')})
                      <div style={{ fontSize: '0.76rem', color: '#5a432d' }}>{r.description}</div>
                    </div>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {r.duration} turnos
                    </span>
                  </div>
                ))}
            </>
          )}

          {/* ATALHOS DE TECLADO */}
          {tab === 'atalhos' && (
            <div style={{ display: 'grid', gap: 6 }}>
              <p style={{ fontSize: '0.82rem', color: '#4c2f19', marginBottom: 4 }}>
                Pindorama suporta navegação e comandos completos pelo teclado, além de foco visível com Tab/Shift+Tab.
              </p>
              {KEYBOARD_SHORTCUTS.map(sc => (
                <div key={sc.keys} class="prod-item">
                  <kbd
                    style={{
                      padding: '3px 8px',
                      borderRadius: 4,
                      border: '1.5px solid #4c2f19',
                      background: '#fff8e8',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                    }}
                  >
                    {sc.keys}
                  </kbd>
                  <span style={{ fontSize: '0.82rem' }}>{sc.desc}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
