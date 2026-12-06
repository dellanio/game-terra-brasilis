import { CompassRoseSvg } from './ArtIcons'

export interface EndTurnSealProps {
  turn: number
  idleUnitsCount: number
  disabled: boolean
  isMyTurn: boolean
  onEndTurn: () => void
  onFocusNextUnit?: () => void
}

export function EndTurnSeal({
  turn,
  idleUnitsCount,
  disabled,
  isMyTurn,
  onEndTurn,
}: EndTurnSealProps) {
  const hasWaitingUnits = isMyTurn && !disabled && idleUnitsCount > 0

  return (
    <div class="end-turn-dock">
      <button
        type="button"
        class={`end-turn-seal ${hasWaitingUnits ? 'is-waiting' : 'is-ready'}`}
        data-action="end-turn"
        disabled={disabled}
        aria-label={
          !isMyTurn
            ? 'Aguardando turno adversário'
            : hasWaitingUnits
              ? `Encerrar turno ${turn} (${idleUnitsCount} unidades ainda aguardam ordens; atalho N para focar)`
              : `Encerrar turno ${turn}`
        }
        data-hint={
          hasWaitingUnits
            ? `Encerrar Turno (Enter)|Ainda há ${idleUnitsCount} ${idleUnitsCount === 1 ? 'unidade aguardando ordens' : 'unidades aguardando ordens'}. Clique para avançar o turno mesmo assim, ou pressione N para movê-las antes.`
            : 'Encerrar Turno (Enter)|Todas as ordens foram concluídas. Carimbe o selo para encerrar o turno, colher rendimentos e avançar a produção.'
        }
        onClick={onEndTurn}
      >
        {hasWaitingUnits && (
          <span class="hud-icon-pip seal-idle-pip num-tabular" aria-hidden="true">
            {idleUnitsCount}
          </span>
        )}
        <span class="seal-outer-ring" aria-hidden="true" />
        <span class="seal-inner-disc">
          <CompassRoseSvg size={28} className="seal-compass" />
          <span class="seal-label">
            {!isMyTurn ? 'Aguarde' : 'Encerrar'}
          </span>
          <span class="seal-sublabel num-tabular">
            {!isMyTurn ? 'outro turno' : `Turno ${turn}`}
          </span>
        </span>
      </button>
    </div>
  )
}
