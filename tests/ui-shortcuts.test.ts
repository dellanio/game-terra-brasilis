import { describe, expect, it } from 'vitest'
import { getHpTone, resolveEndTurnKeyAction } from '../src/ui/a11y'

describe('UI · Atalhos de Encerrar Turno (I3) e Helpers de Acessibilidade', () => {
  it('com unidades aguardando ordens: Enter e Espaço focam a próxima unidade ociosa', () => {
    expect(
      resolveEndTurnKeyAction({
        key: 'Enter',
        shiftKey: false,
        idleUnitsCount: 2,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('focus_next_unit')

    expect(
      resolveEndTurnKeyAction({
        key: ' ',
        shiftKey: false,
        idleUnitsCount: 1,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('focus_next_unit')

    expect(
      resolveEndTurnKeyAction({
        key: ' ',
        shiftKey: true,
        idleUnitsCount: 3,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('focus_next_unit')
  })

  it('com unidades aguardando ordens: Shift+Enter força o encerramento do turno', () => {
    expect(
      resolveEndTurnKeyAction({
        key: 'Enter',
        shiftKey: true,
        idleUnitsCount: 2,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('end_turn')
  })

  it('sem unidades aguardando ordens: Enter e Espaço encerram o turno normalmente', () => {
    expect(
      resolveEndTurnKeyAction({
        key: 'Enter',
        shiftKey: false,
        idleUnitsCount: 0,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('end_turn')

    expect(
      resolveEndTurnKeyAction({
        key: ' ',
        shiftKey: false,
        idleUnitsCount: 0,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('end_turn')

    expect(
      resolveEndTurnKeyAction({
        key: 'Enter',
        shiftKey: true,
        idleUnitsCount: 0,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('end_turn')
  })

  it('ignora quando não é turno humano, partida encerrada, outra tecla ou foco em controle interativo', () => {
    expect(
      resolveEndTurnKeyAction({
        key: 'Enter',
        shiftKey: false,
        idleUnitsCount: 0,
        canEndTurn: false,
        isInteractiveTarget: false,
      }),
    ).toBe('none')

    expect(
      resolveEndTurnKeyAction({
        key: 'Enter',
        shiftKey: false,
        idleUnitsCount: 0,
        canEndTurn: true,
        isInteractiveTarget: true,
      }),
    ).toBe('none')

    expect(
      resolveEndTurnKeyAction({
        key: 'KeyE',
        shiftKey: false,
        idleUnitsCount: 0,
        canEndTurn: true,
        isInteractiveTarget: false,
      }),
    ).toBe('none')
  })

  it('classifica faixas de barra de vida em >60%, 30%-60% e <30%', () => {
    expect(getHpTone(100, 100)).toBe('hp-high')
    expect(getHpTone(61, 100)).toBe('hp-high')
    expect(getHpTone(60, 100)).toBe('hp-mid')
    expect(getHpTone(30, 100)).toBe('hp-mid')
    expect(getHpTone(29, 100)).toBe('hp-low')
    expect(getHpTone(0, 100)).toBe('hp-low')
  })
})
