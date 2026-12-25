import type { ComponentChildren } from 'preact'
import { Glyph, ProductionItemIcon, UnitPortrait } from './ArtIcons'
import { useState } from 'preact/hooks'
import type { GameData } from '../core'
import { REGIONAL_DOCTRINES } from '../core/regions'
import { DialogModal } from './DialogModal'
import { StateFlag } from './StateFlag'
import { handleTabListKeyDown } from './a11y'
import { TECH_BRANCH_META } from './techTreeLayout'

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

const TAB_LABELS: Record<EncyclopediaTab, string> = {
  tribos: 'Estados',
  biomas: 'Biomas',
  unidades: 'Unidades',
  herois: 'Líderes',
  techs: 'Tecnologias',
  maravilhas: 'Obras',
  cultura: 'Encantados e cozinha',
  atalhos: 'Como jogar',
}

const CLASS_LABELS: Record<string, string> = {
  infantaria: 'Infantaria',
  distancia: 'Distância',
  cavalaria: 'Cavalaria',
  cerco: 'Cerco',
  naval: 'Naval',
  apoio: 'Apoio',
  heroi: 'Líder',
}

const HERO_CLASS_LABELS: Record<string, string> = {
  general: 'General',
  governador: 'Governador',
  desbravador: 'Desbravador',
}

const yieldsText = (y: { food: number; production: number; gold: number; science: number }) =>
  [
    y.food ? `Comida ${y.food}` : '',
    y.production ? `Produção ${y.production}` : '',
    y.gold ? `Ouro ${y.gold}` : '',
    y.science ? `Ciência ${y.science}` : '',
  ]
    .filter(Boolean)
    .join(' · ')

function Entry({ media, title, meta, children }: {
  media?: ComponentChildren
  title: ComponentChildren
  meta?: ComponentChildren
  children: ComponentChildren
}) {
  return (
    <article class={`enc-entry${media ? '' : ' no-media'}`}>
      {media && <div class="enc-media">{media}</div>}
      <div class="enc-copy">
        <h3>{title}</h3>
        {meta && <div class="enc-meta num-tabular">{meta}</div>}
        {children}
      </div>
    </article>
  )
}

function Facts({ rows }: { rows: Array<[string, ComponentChildren] | null | undefined> }) {
  return (
    <dl class="enc-facts">
      {rows.map(row => row && (
        <div key={row[0]}>
          <dt>{row[0]}</dt>
          <dd>{row[1]}</dd>
        </div>
      ))}
    </dl>
  )
}

export function EncyclopediaModal({ data, initialTab = 'tribos', onClose }: EncyclopediaModalProps) {
  const [tab, setTab] = useState<EncyclopediaTab>(initialTab)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const matches = (...fields: Array<string | undefined>) => {
    if (!q) return true
    return fields.some(f => f && f.toLowerCase().includes(q))
  }

  const renderTab = (): ComponentChildren => {
    switch (tab) {
      case 'tribos':
        return data.tribeList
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
            const unit = data.units[tr.uniqueUnitId]
            return (
              <Entry
                key={tr.id}
                media={<StateFlag uf={tr.code} width={72} height={50} />}
                title={tr.name}
                meta={`Capital ${tr.capitalName} · ${data.biomes[tr.primaryBiome]?.name ?? tr.primaryBiome}`}
              >
                <p>{tr.bonus.description}</p>
                <Facts
                  rows={[
                    [REGIONAL_DOCTRINES[tr.region].name, REGIONAL_DOCTRINES[tr.region].rule],
                    ['Líder', data.heroes[tr.heroId]?.name ?? tr.heroId],
                    ['Só deste Estado', `${unit?.name ?? tr.uniqueUnitId} e ${data.buildings[tr.uniqueBuildingId]?.name ?? tr.uniqueBuildingId}`],
                    ['Festa', data.festivals[tr.festivalId]?.name ?? tr.festivalId],
                  ]}
                />
                {tr.voiceLines[0] && <p class="enc-quote">“{tr.voiceLines[0]}”</p>}
              </Entry>
            )
          })

      case 'biomas':
        return data.biomeList
          .filter(b => b.enabled && matches(b.name, b.description, b.architectureStyle))
          .map(b => (
            <Entry
              key={b.id}
              media={<span class="enc-swatch" style={{ background: b.palette.primary }} />}
              title={b.name}
              meta={`Custo de movimento ${b.moveCost} · Defesa +${Math.round(b.defenseBonus * 100)}%`}
            >
              <p>{b.description}</p>
              <Facts rows={[['Rende', yieldsText(b.baseYields) || 'Nada sem melhoria'], ['Arquitetura', b.architectureStyle]]} />
            </Entry>
          ))

      case 'unidades':
        return data.unitList
          .filter(u => matches(u.name, CLASS_LABELS[u.unitClass], u.description, u.uniqueToTribe ? data.tribes[u.uniqueToTribe]?.name : undefined, u.navalRole))
          .map(u => (
            <Entry
              key={u.id}
              media={<UnitPortrait id={u.id} unitClass={u.unitClass} />}
              title={u.name}
              meta={`Era ${u.era} · ${CLASS_LABELS[u.unitClass] ?? u.unitClass}${u.uniqueToTribe ? ` · só ${data.tribes[u.uniqueToTribe]?.name ?? u.uniqueToTribe}` : ''}`}
            >
              <p>{u.description}</p>
              <ul class="enc-stats num-tabular">
                {u.strength > 0 && <li><Glyph name="infantaria" size={14} /> Força {u.strength}</li>}
                {u.rangedStrength > 0 && <li><Glyph name="range" size={14} /> Distância {u.rangedStrength}, alcance {u.range}</li>}
                <li><Glyph name="move" size={14} /> Movimento {u.movement}</li>
                <li><Glyph name="prod" size={14} /> Custo {u.cost}</li>
                {u.upkeep > 0 && <li><Glyph name="gold" size={14} /> Manutenção {u.upkeep}</li>}
              </ul>
            </Entry>
          ))

      case 'herois':
        return data.heroList
          .filter(h => matches(h.name, h.heroClass, h.abilityName, h.abilityDescription, h.bio, h.economyTrait?.name, h.strategyTrait?.name))
          .map(h => (
            <Entry
              key={h.id}
              media={<img class="enc-leader" src={h.portraitUrl ?? `/assets/heroes/${h.id}.jpg`} alt="" loading="lazy" />}
              title={h.name}
              meta={`${data.tribes[h.tribeId]?.name ?? h.tribeId} · ${HERO_CLASS_LABELS[h.heroClass] ?? h.heroClass} · Força ${h.strength}`}
            >
              <p>{h.bio}</p>
              <Facts
                rows={[
                  h.economyTrait && [h.economyTrait.name, h.economyTrait.description],
                  h.strategyTrait && [h.strategyTrait.name, h.strategyTrait.description],
                  [h.abilityName, `${h.abilityDescription} Liberada no nível 3, recarrega em ${h.abilityCooldown} turnos.`],
                ]}
              />
            </Entry>
          ))

      case 'techs':
        return data.techList
          .filter(tech => matches(tech.name, TECH_BRANCH_META[tech.branch]?.label, tech.effectDescription, tech.impulseDescription))
          .map(tech => (
            <Entry key={tech.id} title={tech.name} meta={`Era ${tech.era} · ${TECH_BRANCH_META[tech.branch]?.label ?? tech.branch} · ${tech.cost} de ciência`}>
              <p>{tech.effectDescription}</p>
              {tech.impulseDescription && <Facts rows={[['Fica 40% mais barata', tech.impulseDescription]]} />}
            </Entry>
          ))

      case 'maravilhas':
        return (
          <>
            <h3 class="enc-group">Maravilhas nacionais <small>uma de cada por partida</small></h3>
            {data.wonderList
              .filter(w => matches(w.name, w.globalEffect, w.description))
              .map(w => (
                <Entry key={w.id} media={<ProductionItemIcon kind="wonder" />} title={w.name} meta={`Era ${w.era} · Custo ${w.cost}`}>
                  <p><strong>{w.globalEffect}</strong> {w.description}</p>
                </Entry>
              ))}
            <h3 class="enc-group">Edifícios</h3>
            {data.buildingList
              .filter(b => matches(b.name, b.description))
              .map(b => (
                <Entry
                  key={b.id}
                  media={<ProductionItemIcon kind="building" />}
                  title={b.name}
                  meta={[`Era ${b.era}`, `Custo ${b.cost}`, yieldsText(b.yields)].filter(Boolean).join(' · ')}
                >
                  <p>{b.description}</p>
                </Entry>
              ))}
          </>
        )

      case 'cultura':
        return (
          <>
            <h3 class="enc-group">Encantados</h3>
            {data.enchantedList
              .filter(e => matches(e.name, e.mechanicDescription, e.folkloreNote))
              .map(e => (
                <Entry
                  key={e.id}
                  media={<UnitPortrait kind="e" id={e.id} unitClass="heroi" />}
                  title={e.name}
                  meta={e.biomes.map(id => data.biomes[id]?.name ?? id).join(', ')}
                >
                  <p>{e.mechanicDescription}</p>
                  <p class="enc-quote">{e.folkloreNote}</p>
                </Entry>
              ))}
            <h3 class="enc-group">Cozinha regional</h3>
            {data.recipeList
              .filter(r => matches(r.name, r.description, r.ingredients.join(' ')))
              .map(r => (
                <Entry key={r.id} title={r.name} meta={`${r.ingredients.map(i => data.resources[i]?.name ?? i).join(' + ')} · ${r.duration} turnos`}>
                  <p>{r.description}</p>
                </Entry>
              ))}
          </>
        )

      case 'atalhos':
        return (
          <>
            <h3 class="enc-group">Combate</h3>
            <Entry title="Guarnição">
              <p>Uma unidade militar dentro da cidade sempre defende primeiro. Enquanto ela resistir, o ataque não atinge as muralhas.</p>
            </Entry>
            <Entry title="Fortificar">
              <p>+20% de defesa e cura por turno: 20 de vida em cidade própria, 10 em território próprio, 5 fora dele.</p>
            </Entry>
            <Entry title="No mar">
              <p>
                Submarinos levam 35% de vantagem sobre couraçados, galeões e porta-aviões. Navios capitais levam 25% sobre escoltas e fluviais e de 35% a 55%
                contra cidades. Escoltas, destróieres e corvetas levam 35% contra submarinos.
              </p>
            </Entry>
            <Entry title="Rios e portos">
              <p>
                Embarcações fluviais ganham 20% em rio navegável. Tropas embarcadas perdem 25% de defesa contra navios. Navio parado ao lado de cidade costeira
                própria recupera 20 de vida por turno, ou 25 com Porto.
              </p>
            </Entry>
            <h3 class="enc-group">Controles</h3>
            <dl class="enc-keys">
              {KEYBOARD_SHORTCUTS.map(sc => (
                <div key={sc.keys}>
                  <dt>{sc.keys}</dt>
                  <dd>{sc.desc}</dd>
                </div>
              ))}
            </dl>
          </>
        )
    }
  }

  return (
    <DialogModal id="modal-encyclopedia" labelledBy="modal-encyclopedia-title" cardClassName="is-wide enc" onClose={onClose}>
      <header class="modal-head">
        <h2 id="modal-encyclopedia-title">Enciclopédia</h2>
        {tab !== 'atalhos' && (
          <label class="enc-search">
            <Glyph name="search" size={16} />
            <input
              type="search"
              placeholder="Buscar"
              aria-label="Buscar na enciclopédia"
              value={query}
              onInput={e => setQuery((e.target as HTMLInputElement).value)}
            />
          </label>
        )}
        <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}><Glyph name="close" size={18} /></button>
      </header>

      <div class="enc-layout">
        <div
          class="enc-tabs"
          role="tablist"
          aria-label="Seções da Enciclopédia"
          onKeyDown={e => handleTabListKeyDown(e, ENCYCLOPEDIA_TABS, tab, setTab)}
        >
          {ENCYCLOPEDIA_TABS.map(id => (
            <button
              key={id}
              type="button"
              id={`tab-enc-${id}`}
              role="tab"
              aria-selected={tab === id}
              aria-controls={`panel-enc-${id}`}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
            >
              {TAB_LABELS[id]}
            </button>
          ))}
        </div>
        <div key={tab} class="enc-body" role="tabpanel" id={`panel-enc-${tab}`} aria-labelledby={`tab-enc-${tab}`} tabIndex={0}>
          {renderTab()}
          <p class="enc-empty">Nada encontrado para “{query}”.</p>
        </div>
      </div>
    </DialogModal>
  )
}
