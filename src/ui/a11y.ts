export function handleTabListKeyDown<T extends string>(
  e: KeyboardEvent,
  tabs: readonly T[],
  active: T,
  onSelect: (next: T) => void,
): void {
  const idx = tabs.indexOf(active)
  if (idx < 0 || tabs.length === 0) return

  let nextIdx = idx
  if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length
  else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length
  else if (e.key === 'Home') nextIdx = 0
  else if (e.key === 'End') nextIdx = tabs.length - 1
  else return

  e.preventDefault()
  e.stopPropagation()
  const nextTab = tabs[nextIdx]!
  onSelect(nextTab)

  const listEl = e.currentTarget as HTMLElement | null
  const tabEls = listEl ? Array.from(listEl.querySelectorAll<HTMLElement>('[role="tab"]')) : []
  tabEls[nextIdx]?.focus()
}

export function handleToolbarKeyDown(e: KeyboardEvent): void {
  const toolbar = e.currentTarget as HTMLElement | null
  if (!toolbar) return
  const buttons = Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter(
    btn => btn.offsetParent !== null || btn.getClientRects().length > 0,
  )
  if (buttons.length === 0) return

  const active = document.activeElement as HTMLButtonElement | null
  const idx = active ? buttons.indexOf(active) : -1

  let nextIdx = idx
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    nextIdx = idx < 0 ? 0 : (idx + 1) % buttons.length
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    nextIdx = idx < 0 ? buttons.length - 1 : (idx - 1 + buttons.length) % buttons.length
  } else if (e.key === 'Home') {
    nextIdx = 0
  } else if (e.key === 'End') {
    nextIdx = buttons.length - 1
  } else {
    return
  }

  e.preventDefault()
  e.stopPropagation()
  buttons[nextIdx]?.focus()
}

export function getHpTone(hp: number, maxHp: number): 'hp-high' | 'hp-mid' | 'hp-low' {
  const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0
  if (pct > 60) return 'hp-high'
  if (pct >= 30) return 'hp-mid'
  return 'hp-low'
}

export type EndTurnKeyAction = 'focus_next_unit' | 'end_turn' | 'none'

export interface EndTurnKeyContext {
  key: string
  shiftKey: boolean
  idleUnitsCount: number
  canEndTurn: boolean
  isInteractiveTarget: boolean
}

/**
 * Regra I3 da Spec AAA:
 * - Com unidades aguardando ordens: Enter e Espaço focam a próxima unidade ociosa; Shift+Enter encerra o turno.
 * - Sem unidades aguardando ordens: Enter e Espaço encerram o turno normalmente.
 * - Quando o foco está em elemento interativo (botão, link, input, minimapa) ou não é possível encerrar: nenhuma ação.
 */
export function resolveEndTurnKeyAction(ctx: EndTurnKeyContext): EndTurnKeyAction {
  if (!ctx.canEndTurn || ctx.isInteractiveTarget) return 'none'
  if (ctx.key !== 'Enter' && ctx.key !== ' ') return 'none'
  if (ctx.idleUnitsCount > 0) {
    if (ctx.shiftKey && ctx.key === 'Enter') return 'end_turn'
    return 'focus_next_unit'
  }
  return 'end_turn'
}
