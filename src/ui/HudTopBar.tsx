import { useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { REGIONAL_DOCTRINES, t } from '../core'
import type { GameData, GameState, PlayerState, TechDef, TribeDef } from '../core'
import { AnimatedNumber, Glyph } from './ArtIcons'
import type { GlyphName } from './ArtIcons'
import { StateFlag } from './StateFlag'

export interface HudTopBarProps {
  state: GameState
  data: GameData
  player: PlayerState
  tribe: TribeDef
  yields: { food: number; production: number; gold: number; science: number }
  foodStored: number
  prodStored: number
  cityCount: number
  tradeRouteCount: number
  supply: { used: number; limit: number; overLimit: boolean; upkeep: number }
  monopolyCount: number
  hegemonyNeeded: number
  proposalCount: number
  eraRoman: string
  eraName: string
  currentTech: TechDef | null | undefined
  currentTechCost: number
  canChooseTech: boolean
  muted: boolean
  open: { tech: boolean; diplomacy: boolean; culture: boolean; encyclopedia: boolean }
  onCapital: () => void
  onTech: () => void
  onDiplomacy: () => void
  onCulture: () => void
  onEncyclopedia: () => void
  onSaves: () => void
  onToggleMute: () => void
  onOptions: () => void
  onQuit: () => void
  room?: {
    label: string
    mode: string
    turnOf: string
    onCopyLink: () => void
    onPassRound: () => void
  } | null
}

const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`)

/** Barra única do topo: recursos, turno e menus. Abaixo dela, à esquerda, a pesquisa e a economia. */
export function HudTopBar(p: HudTopBarProps) {
  const { state, data, player, tribe, yields, supply, currentTech, currentTechCost } = p
  const hero = data.heroes[tribe.heroId]
  const doctrine = REGIONAL_DOCTRINES[tribe.region]
  const cycle = state.economicCycle
  const resourceNames = (ids: readonly string[]) => ids.map(id => data.resources[id]?.name ?? id).join(', ')
  const hangover =
    (cycle.hangoverResources?.length ?? 0) > 0 && state.turn < (cycle.hangoverUntilTurn ?? 0)
      ? cycle.hangoverResources!
      : null

  const techPct =
    currentTech && currentTechCost > 0 ? Math.min(100, Math.round((player.scienceStored / currentTechCost) * 100)) : 0
  const techTurns = currentTech
    ? Math.max(1, Math.ceil(Math.max(0, currentTechCost - player.scienceStored) / Math.max(1, yields.science)))
    : 0

  const resources: Array<{
    id: string
    glyph: GlyphName
    label: string
    /** Estoque; sem ele a célula mostra só o ganho por turno */
    stock?: number
    delta?: number
    alert?: boolean
    hint: string
    details: string
    hintKey?: string
  }> = [
    {
      id: 'food',
      glyph: 'food',
      label: t(data, 'hud.food'),
      delta: yields.food,
      alert: yields.food < 0,
      hint: 'Comida|Alimenta as cidades: população maior trabalha mais hexágonos do território.',
      details: `Por turno:${signed(yields.food)};Estocada nas cidades:${p.foodStored};Cidades:${p.cityCount}`,
    },
    {
      id: 'prod',
      glyph: 'prod',
      label: t(data, 'hud.production'),
      delta: yields.production,
      alert: yields.production < 0,
      hint: 'Produção|Ritmo com que as cidades treinam unidades e erguem edifícios, distritos e maravilhas.',
      details: `Por turno:${signed(yields.production)};Já aplicada nas obras:${p.prodStored};Cidades:${p.cityCount}`,
    },
    {
      id: 'gold',
      glyph: 'gold',
      label: t(data, 'hud.gold'),
      stock: player.gold,
      delta: yields.gold,
      alert: player.gold < 0 || yields.gold < 0,
      hint: 'Ouro|Compra obras na hora, moderniza tropas, financia acordos e mantém o exército.',
      details: `No tesouro:${player.gold};Cidades por turno:${signed(yields.gold)};Rotas comerciais:${p.tradeRouteCount};Manutenção por turno:−${supply.upkeep}`,
    },
    {
      id: 'science',
      glyph: 'science',
      label: t(data, 'hud.science'),
      delta: yields.science,
      hint: 'Ciência|Avança a pesquisa atual. Clique para abrir a árvore tecnológica.',
      details: `Por turno:${signed(yields.science)};Acumulada:${player.scienceStored};Pesquisa:${currentTech ? currentTech.name : 'nenhuma'}`,
      hintKey: 'T',
    },
    {
      id: 'score',
      glyph: 'score',
      label: t(data, 'hud.score'),
      stock: player.score,
      hint: 'Prestígio|Soma maravilhas, território, população, tecnologias e feitos do seu Estado.',
      details: `Pontos:${player.score};Cargas de Jeitinho:${player.jeitinhoCharges}`,
    },
  ]

  return (
    <>
      <header class="hud-bar">
        <div class="hud-bar-side is-left">
          <button
            type="button"
            class="hud-state-btn"
            data-action="capital"
            aria-label={`${tribe.name}: ir para a capital`}
            data-hint={`${tribe.name}|Clique para ir à capital. ${hero ? `Líder: ${hero.name}. ` : ''}${tribe.bonus.description} Doutrina ${doctrine.name}: ${doctrine.rule}`}
            data-hint-key="C"
            onClick={p.onCapital}
          >
            <StateFlag uf={tribe.code} width={30} height={21} />
            <span class="hud-state-name">{tribe.name}</span>
          </button>

          <div class="hud-res-group" role="group" aria-label="Recursos do Estado">
            {resources.map(r => {
              const body = (
                <>
                  <Glyph name={r.glyph} size={20} />
                  {r.stock !== undefined && <AnimatedNumber value={r.stock} className="hud-res-value" />}
                  {r.delta !== undefined && (
                    <span class={`num-tabular ${r.stock === undefined ? 'hud-res-value' : 'hud-res-delta'}${r.delta < 0 ? ' is-neg' : ''}`}>
                      {signed(r.delta)}
                    </span>
                  )}
                </>
              )
              const common = {
                class: `hud-res is-${r.id}${r.alert ? ' is-alert' : ''}`,
                'data-hint': r.hint,
                'data-hint-details': r.details,
                'data-hint-key': r.hintKey,
                'aria-label': `${r.label}: ${r.stock !== undefined ? `${r.stock}${r.delta !== undefined ? ', ' : ''}` : ''}${r.delta !== undefined ? `${signed(r.delta)} por turno` : ''}`,
              }
              return r.id === 'science' ? (
                <button key={r.id} type="button" {...common} data-action="open-tech-res" aria-expanded={p.open.tech} aria-controls="modal-tech" onClick={p.onTech}>
                  {body}
                </button>
              ) : (
                <div key={r.id} role="img" tabIndex={0} {...common}>
                  {body}
                </div>
              )
            })}
            <div
              class={`hud-res is-supply${supply.overLimit ? ' is-alert' : ''}`}
              role="img"
              tabIndex={0}
              aria-label={`Suprimento militar: ${supply.used} de ${supply.limit}`}
              data-hint="Suprimento militar|Quantas tropas o Estado sustenta sem penalidade. Acima do limite a produção cai: cresça as cidades ou erga Quartéis."
            >
              <Glyph name="supply" size={20} />
              <span class="hud-res-value num-tabular">
                {supply.used}
                <small>/{supply.limit}</small>
              </span>
            </div>
          </div>
        </div>

        <div
          class="hud-turn"
          role="status"
          aria-live="polite"
          aria-label={`Era ${player.era}, ${p.eraName}, turno ${state.turn} de ${state.maxTurns}`}
          data-hint={`Era ${p.eraRoman}: ${p.eraName}|A partida vai até o turno ${state.maxTurns}. Avance na árvore tecnológica para inaugurar a próxima Era.`}
        >
          <strong class="num-tabular">
            {t(data, 'hud.turn')} {state.turn}
            <small> / {state.maxTurns}</small>
          </strong>
          <span>
            Era {p.eraRoman}
            <i> · {p.eraName}</i>
          </span>
        </div>

        <nav class="hud-bar-side is-right" aria-label="Menus da partida">
          <NavButton label="Árvore Tecnológica" glyph="tech" hotkey="T" action="nav-tech" controls="modal-tech" open={p.open.tech} onClick={p.onTech}
            pip={!currentTech && p.canChooseTech ? '!' : undefined}
            hint="Eras, pré-requisitos, desbloqueios e impulsos." />
          <NavButton label="Diplomacia" glyph="diplomacy" hotkey="D" controls="modal-diplomacy" open={p.open.diplomacy} onClick={p.onDiplomacy}
            pip={p.proposalCount > 0 ? String(p.proposalCount) : undefined}
            hint={p.proposalCount > 0 ? `${p.proposalCount} ${p.proposalCount === 1 ? 'proposta aguarda' : 'propostas aguardam'} sua resposta.` : 'Guerra, paz, fronteiras, comércio e alianças.'} />
          <NavButton label="Cultura e Jeitinho" glyph="culture" hotkey="K" controls="modal-culture" open={p.open.culture} onClick={p.onCulture}
            hint={`Encantados, festas e vitória cultural. Cargas de Jeitinho: ${player.jeitinhoCharges}.`} />
          <NavButton label="Enciclopédia" glyph="codex" hotkey="H" action="hud-encyclopedia" controls="modal-encyclopedia" open={p.open.encyclopedia} onClick={p.onEncyclopedia}
            hint="Regras, Estados, biomas, unidades e Encantados." />
          <span class="hud-bar-rule" aria-hidden="true" />
          <GameMenu {...p} />
        </nav>
      </header>

      <aside class="hud-tracker" aria-label="Pesquisa e economia">
        <button
          type="button"
          class={`hud-research${!currentTech ? ' is-idle' : ''}`}
          data-action="open-tech"
          aria-expanded={p.open.tech}
          aria-controls="modal-tech"
          aria-label={
            currentTech
              ? `Pesquisa: ${currentTech.name}, ${player.scienceStored} de ${currentTechCost}, ${techTurns} turnos`
              : 'Escolher pesquisa'
          }
          data-hint={currentTech ? `${currentTech.name}|${currentTech.effectDescription}` : 'Escolher pesquisa|A ciência do turno se perde enquanto nada estiver em estudo.'}
          data-hint-key="T"
          onClick={p.onTech}
        >
          <Glyph name="tech" size={22} />
          <span class="hud-research-name">{currentTech ? currentTech.name : 'Escolher pesquisa'}</span>
          {currentTech && <span class="hud-research-eta num-tabular">{techTurns} {techTurns === 1 ? 'turno' : 'turnos'}</span>}
          <span
            class="hud-research-bar"
            role="progressbar"
            aria-label="Progresso da pesquisa"
            aria-valuenow={currentTech ? player.scienceStored : 0}
            aria-valuemin={0}
            aria-valuemax={currentTech ? currentTechCost : 100}
          >
            <span style={{ width: `${techPct}%` }} />
          </span>
        </button>

        <ul class="hud-notes">
          {cycle.activeResources.length > 0 && (
            <li data-hint="Ciclos do Brasil|O recurso em alta rende o triplo de ouro. Quando o ciclo vira, ele passa 8 turnos em ressaca: rende metade e tira 2 de estabilidade das cidades que trabalham 2 ou mais hexágonos dele. Diversifique antes da virada.">
              <b>Em alta</b> {resourceNames(cycle.activeResources)}
              {cycle.announced && <em> vira em {Math.max(1, cycle.nextShiftTurn - state.turn)}t</em>}
            </li>
          )}
          {hangover && (
            <li class="is-bad" data-hint="Ressaca do ciclo|Rende metade do ouro e tira estabilidade das cidades que dependem dele.">
              <b>Ressaca</b> {resourceNames(hangover)} <em>{(cycle.hangoverUntilTurn ?? 0) - state.turn}t</em>
            </li>
          )}
          {p.tradeRouteCount > 0 && <li><b>Rotas</b> {p.tradeRouteCount}</li>}
          {p.monopolyCount > 0 && <li><b>Monopólios</b> {p.monopolyCount}</li>}
          {player.hegemonyTurns > 0 && <li><b>Hegemonia</b> {player.hegemonyTurns}/{p.hegemonyNeeded}</li>}
        </ul>

        {p.room && (
          <div class="hud-room">
            <span><b>{p.room.label}</b> {p.room.mode} · vez de {p.room.turnOf}</span>
            <button type="button" class="btn btn-compact" onClick={p.room.onCopyLink}>Copiar link</button>
            <button type="button" class="btn btn-compact" onClick={p.room.onPassRound}>Passar rodada</button>
          </div>
        )}
      </aside>
    </>
  )
}

function NavButton({ label, glyph, hotkey, hint, pip, action, controls, open, onClick }: {
  label: string
  glyph: GlyphName
  hotkey: string
  hint: string
  pip?: string
  action?: string
  controls: string
  open: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      class={`hud-icon-btn${open ? ' is-open' : ''}`}
      data-action={action}
      aria-label={label}
      aria-expanded={open}
      aria-controls={controls}
      aria-keyshortcuts={hotkey}
      data-hint={`${label}|${hint}`}
      data-hint-key={hotkey}
      onClick={onClick}
    >
      <Glyph name={glyph} size={22} />
      {pip && <span class="hud-icon-pip num-tabular" aria-hidden="true">{pip}</span>}
    </button>
  )
}

/** O que não é decisão de jogo fica recolhido aqui: enciclopédia (no celular), salvar, som, opções e sair. */
function GameMenu(p: HudTopBarProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []).filter(el => el.offsetParent)
        const i = items.indexOf(document.activeElement as HTMLElement)
        e.preventDefault()
        e.stopPropagation()
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const item = (glyph: GlyphName, label: ComponentChildren, run: () => void, extra: Record<string, string> = {}) => (
    <button
      type="button"
      role="menuitem"
      {...extra}
      onClick={() => {
        setOpen(false)
        triggerRef.current?.focus()
        run()
      }}
    >
      <Glyph name={glyph} size={18} />
      <span>{label}</span>
      {extra['data-key'] && <kbd>{extra['data-key']}</kbd>}
    </button>
  )

  return (
    <div class="hud-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        class={`hud-icon-btn${open ? ' is-open' : ''}`}
        data-action="hud-menu"
        aria-label="Menu do jogo"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
      >
        <Glyph name="menu" size={22} />
      </button>
      {open && (
        <div class="hud-menu-pop" role="menu" aria-label="Menu do jogo">
          {item('codex', 'Enciclopédia', p.onEncyclopedia, { class: 'is-mobile-only' })}
          {item('save', 'Salvar e carregar', p.onSaves)}
          {item(p.muted ? 'muted' : 'sound', p.muted ? 'Ligar o som' : 'Silenciar', p.onToggleMute)}
          {item('settings', 'Configurações', p.onOptions, { 'data-action': 'hud-options', 'data-key': 'O' })}
          <hr />
          {item('exit', 'Menu principal', p.onQuit)}
        </div>
      )}
    </div>
  )
}
