import { useState } from 'preact/hooks'
import type { GameData } from '../core'
import { REGIONAL_DOCTRINES } from '../core/regions'
import { DialogModal } from './DialogModal'
import { StateFlag } from './StateFlag'
import { handleTabListKeyDown } from './a11y'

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
  { keys: 'Botão Esquerdo', desc: 'Selecionar unidade, cidade ou inspecionar hexágono' },
  { keys: 'Botão Direito', desc: 'Mover unidade selecionada ou atacar alvo no hexágono destacado' },
  { keys: 'Arrastar Botão Direito', desc: 'Girar a câmera em órbita ao redor do mapa 3D' },
  { keys: 'Q / E', desc: 'Girar a câmera em órbita ao redor do diorama' },
  { keys: '+ / -', desc: 'Aproximar ou afastar o zoom da câmera' },
  { keys: 'Enter ou Espaço', desc: 'Encerrar o turno atual (quando nenhum modal estiver aberto)' },
  { keys: 'Tab ou N', desc: 'Selecionar e focar a próxima unidade com movimento disponível' },
  { keys: 'C', desc: 'Centralizar a câmera na sua capital' },
  { keys: 'T', desc: 'Abrir Árvore de Tecnologias' },
  { keys: 'D', desc: 'Abrir painel de Diplomacia' },
  { keys: 'K', desc: 'Abrir Cultura (Encantados, Cozinha, Festas e Jeitinho)' },
  { keys: 'H ou F1', desc: 'Abrir a Enciclopédia Terra Brasilis' },
  { keys: 'O', desc: 'Abrir Configurações e Acessibilidade' },
  { keys: 'Esc', desc: 'Fechar janela aberta ou limpar seleção atual' },
]

const ENCYCLOPEDIA_TABS: readonly EncyclopediaTab[] = [
  'tribos',
  'biomas',
  'unidades',
  'herois',
  'techs',
  'maravilhas',
  'cultura',
  'atalhos',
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
    <DialogModal
      id="modal-encyclopedia"
      labelledBy="modal-encyclopedia-title"
      onClose={onClose}
      cardStyle={{ width: 'min(960px, 96vw)', maxHeight: '88vh', display: 'flex', flexDirection: 'column', gap: 10 }}
    >
        <div class="context-header">
          <div>
            <h2 id="modal-encyclopedia-title" style={{ margin: 0, fontSize: '1.5rem' }}>Enciclopédia Terra Brasilis</h2>
            <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
              Gerada automaticamente das tabelas de dados JSON: {data.tribeList.length} tribos ·{' '}
              {data.biomeList.length} biomas · {data.unitList.length} unidades · {data.techList.length} tecnologias ·{' '}
              {data.enchantedList.length} encantados · {data.recipeList.length} receitas
            </div>
          </div>
          <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}>
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <div
            class="folio-switch-bar is-modal-tabs"
            role="tablist"
            aria-label="Seções da Enciclopédia"
            style={{ flex: '1 1 100%', marginBottom: 4 }}
            onKeyDown={e => handleTabListKeyDown(e, ENCYCLOPEDIA_TABS, tab, setTab)}
          >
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
                type="button"
                id={`tab-enc-${id}`}
                role="tab"
                aria-selected={tab === id}
                aria-controls={`panel-enc-${id}`}
                tabIndex={tab === id ? 0 : -1}
                class={`folio-tab-btn ${tab === id ? 'is-active' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {tab !== 'atalhos' && (
            <input
              class="input"
              style={{ marginLeft: 'auto', minWidth: 190, fontSize: '0.875rem', padding: '5px 8px' }}
              placeholder="Buscar por nome, bioma, efeito..."
              aria-label="Buscar na enciclopédia"
              value={query}
              onInput={e => setQuery((e.target as HTMLInputElement).value)}
            />
          )}
        </div>

        <div
          role="tabpanel"
          id={`panel-enc-${tab}`}
          aria-labelledby={`tab-enc-${tab}`}
          style={{ overflowY: 'auto', flex: 1, paddingRight: 4, display: 'grid', gap: 8 }}
        >
          {/* TRIBOS */}
          {tab === 'tribos' &&
            data.tribeList
              .filter(tr =>
                matches(
                  tr.name,
                  tr.code,
                  tr.capitalName,
                  tr.bonus.description,
                  REGIONAL_DOCTRINES[tr.region].name,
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <StateFlag uf={tr.code} width={28} height={19} />
                        <strong style={{ color: '#ffffff' }}>
                          {tr.name} — Capital: {tr.capitalName}
                        </strong>
                      </div>
                      <span style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                        Bioma: {biome?.name ?? tr.primaryBiome} · Região: {tr.region.replace('_', '-')}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.875rem' }}>
                      <b>Bônus:</b> {tr.bonus.description}
                    </div>
                    <div style={{ fontSize: '0.875rem' }}>
                      <b>Doutrina {REGIONAL_DOCTRINES[tr.region].name}:</b> {REGIONAL_DOCTRINES[tr.region].rule}
                    </div>
                    <div style={{ fontSize: '0.875rem', color: '#cfe0fa' }}>
                      <b>Unidade única:</b> {unit?.name ?? tr.uniqueUnitId} · <b>Construção única:</b>{' '}
                      {bld?.name ?? tr.uniqueBuildingId} · <b>Festa:</b> {fest?.name ?? tr.festivalId} ·{' '}
                      <b>Líder / Herói:</b> {hero?.name ?? tr.heroId}
                    </div>
                    {hero?.economyTrait && hero?.strategyTrait && (
                      <div style={{ fontSize: '0.875rem', color: '#9bd8ff' }}>
                        <b style={{ color: '#5efca8' }}>Economia ({hero.economyTrait.name}):</b> {hero.economyTrait.description} ·{' '}
                        <b style={{ color: '#7dd3fc' }}>Estratégia ({hero.strategyTrait.name}):</b> {hero.strategyTrait.description}
                      </div>
                    )}
                    {tr.voiceLines.length > 0 && (
                      <div style={{ fontSize: '0.875rem', fontStyle: 'italic', color: 'var(--gold-bright)' }}>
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
                    <span style={{ fontSize: '0.875rem' }}>
                      Mov: {b.moveCost} · Defesa: +{Math.round(b.defenseBonus * 100)}%
                    </span>
                  </div>
                  <div style={{ fontSize: '0.875rem', color: '#cfe0fa' }}>
                    Rendimentos base: Comida {b.baseYields.food} · Produção {b.baseYields.production} · Ouro{' '}
                    {b.baseYields.gold} · Ciência {b.baseYields.science} · Arquitetura: {b.architectureStyle}
                  </div>
                  <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>{b.description}</div>
                </div>
              ))}

          {/* UNIDADES */}
          {tab === 'unidades' &&
            <>
              <div class="prod-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4, background: 'rgba(18, 42, 68, 0.85)', borderColor: 'rgba(56, 189, 248, 0.55)' }}>
                <strong style={{ color: '#7dd3fc' }}>Sistema de Batalha, Guarnição & Balanceamento Naval</strong>
                <div style={{ fontSize: '0.875rem', color: '#d8eafd', lineHeight: 1.45 }}>
                  <b>Guarnição da Cidade:</b> Uma unidade militar posicionada sobre uma cidade sempre defende primeiro (com cobertura da cidade) antes que qualquer ataque reduza o HP da cidade.
                  <br />
                  <b>Triângulo Tático:</b> Submarinos (+35% vs Couraçados, Galeões e Porta-Aviões) &gt; Navios Capitais (+25% vs Escoltas e Fluviais; +35% a +55% contra cidades e derrubam Muralhas Nv. 4) &gt; Escoltas/Destróieres/Corvetas (+35% guerra antissubmarino).
                  <br />
                  <b>Rios, Alto-Mar e Reparo:</b> Fluviais ganham +20% em rios navegáveis; tropas terrestres embarcadas sofrem -25% defesa contra navios; navios descansando ao lado de cidade costeira própria reparam +20 HP/turno (+25 HP com Porto).
                </div>
              </div>
            {data.unitList
              .filter(u => matches(u.name, u.unitClass, u.description, u.uniqueToTribe, u.navalRole))
              .map(u => (
                <div key={u.id} class="prod-item">
                  <div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {u.uniqueToTribe && data.tribes[u.uniqueToTribe] && (
                        <StateFlag uf={data.tribes[u.uniqueToTribe]!.code} width={20} height={14} />
                      )}
                      <strong>{u.name}</strong>
                    </div>{' '}
                    <span style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                      Era {u.era} · {u.unitClass}{u.navalRole ? ` (${u.navalRole})` : ''} · Custo {u.cost} · Manutenção {u.upkeep}o/t
                    </span>
                    <div style={{ fontSize: '0.875rem', color: '#cfe0fa' }}>{u.description}</div>
                  </div>
                  <div style={{ fontSize: '0.875rem', fontWeight: 700, whiteSpace: 'nowrap', color: '#ffe066' }}>
                    Força {u.strength}
                    {u.rangedStrength > 0 ? ` / Dist ${u.rangedStrength} (alc ${u.range})` : ''} · Mov {u.movement}
                  </div>
                </div>
              ))}
            </>
          }

          {/* HERÓIS */}
          {tab === 'herois' &&
            data.heroList
              .filter(h => matches(h.name, h.heroClass, h.abilityName, h.abilityDescription, h.bio, h.economyTrait?.name, h.strategyTrait?.name))
              .map(h => {
                const tribe = data.tribes[h.tribeId]
                return (
                  <div key={h.id} class="prod-item" style={{ alignItems: 'flex-start', gap: 12 }}>
                    <img
                      src={h.portraitUrl ?? `/assets/heroes/${h.id}.jpg`}
                      alt={h.name}
                      style={{
                        width: 62,
                        height: 82,
                        objectFit: 'cover',
                        objectPosition: 'center top',
                        borderRadius: 6,
                        border: '1.5px solid rgba(255, 190, 36, 0.65)',
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div class="context-header" style={{ marginBottom: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          {tribe && <StateFlag uf={tribe.code} width={22} height={15} />}
                          <strong style={{ color: '#ffe066' }}>
                            {h.name} — {tribe?.name ?? h.tribeId}
                          </strong>
                        </div>
                        <span style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                          {h.heroClass.toUpperCase()} · Força {h.strength} · Recarga {h.abilityCooldown}t
                        </span>
                      </div>
                      {h.economyTrait && h.strategyTrait && (
                        <div style={{ fontSize: '0.875rem', color: '#dbe8fd' }}>
                          <b style={{ color: '#5efca8' }}>Economia ({h.economyTrait.name}):</b> {h.economyTrait.description} ·{' '}
                          <b style={{ color: '#7dd3fc' }}>Estratégia ({h.strategyTrait.name}):</b> {h.strategyTrait.description}
                        </div>
                      )}
                      <div style={{ fontSize: '0.875rem' }}>
                        <b>Habilidade Nv. 3 ({h.abilityName}):</b> {h.abilityDescription}
                      </div>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', fontStyle: 'italic' }}>{h.bio}</div>
                    </div>
                  </div>
                )
              })}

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
                    <span style={{ fontSize: '0.875rem', color: '#7dd3fc' }}>Custo: {tech.cost} Ciência</span>
                  </div>
                  <div style={{ fontSize: '0.875rem' }}>{tech.effectDescription}</div>
                  {tech.impulseDescription && (
                    <div style={{ fontSize: '0.875rem', color: '#5efca8' }}>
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
                      <span style={{ fontSize: '0.875rem' }}>Custo {w.cost} Produção</span>
                    </div>
                    <div style={{ fontSize: '0.875rem' }}>{w.globalEffect}</div>
                    <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>{w.description}</div>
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
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>{b.description}</div>
                    </div>
                    <span style={{ fontSize: '0.875rem', whiteSpace: 'nowrap', color: '#ffe066' }}>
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
                      <span style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                        Biomas: {e.biomes.map(id => data.biomes[id]?.name ?? id).join(', ')}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.875rem' }}>{e.mechanicDescription}</div>
                    <div style={{ fontSize: '0.875rem', fontStyle: 'italic', color: 'var(--ink-muted)' }}>{e.folkloreNote}</div>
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
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-muted)' }}>{r.description}</div>
                    </div>
                    <span style={{ fontSize: '0.875rem', fontWeight: 700, whiteSpace: 'nowrap', color: '#ffe066' }}>
                      {r.duration} turnos
                    </span>
                  </div>
                ))}
            </>
          )}

          {/* ATALHOS DE TECLADO */}
          {tab === 'atalhos' && (
            <div style={{ display: 'grid', gap: 6 }}>
              <p style={{ fontSize: '0.875rem', color: 'var(--ink-muted)', marginBottom: 4 }}>
                Terra Brasilis suporta comandos pelo mouse (esquerdo seleciona, direito move/ataca) e navegação completa pelo teclado, com foco visível em Tab/Shift+Tab.
                {' '}Unidades fortificadas recebem +20% defesa e se curam a cada turno (+20 HP em cidade própria, +10 HP em território próprio, +5 HP fora).
              </p>
              {KEYBOARD_SHORTCUTS.map(sc => (
                <div key={sc.keys} class="prod-item">
                  <kbd
                    style={{
                      padding: '3px 8px',
                      borderRadius: 4,
                      border: '1px solid rgba(255, 190, 36, 0.55)',
                      background: '#0b1426',
                      color: '#ffe066',
                      fontWeight: 700,
                      fontSize: '0.875rem',
                    }}
                  >
                    {sc.keys}
                  </kbd>
                  <span style={{ fontSize: '0.875rem' }}>{sc.desc}</span>
                </div>
              ))}
            </div>
          )}
        </div>
    </DialogModal>
  )
}
