import { useEffect, useRef, useState } from 'preact/hooks'
import { CompassRoseSvg, NextUnitUiIcon } from './ArtIcons'

export interface EndTurnSealProps {
  turn: number
  idleUnitsCount: number
  disabled: boolean
  isMyTurn: boolean
  activePlayerName?: string
  isProcessing?: boolean
  onEndTurn: () => void
  onFocusNextUnit?: () => void
  /** Pendência que deve ser resolvida antes de encerrar (ex.: "produção em Recife", "pesquisa"). */
  pendingLabel?: string
  pendingCount?: number
  /** Leva o jogador até a pendência. Shift+clique no selo encerra mesmo assim. */
  onResolvePending?: () => void
}

export function EndTurnSeal({
  turn,
  idleUnitsCount,
  disabled,
  isMyTurn,
  activePlayerName,
  isProcessing = false,
  onEndTurn,
  onFocusNextUnit,
  pendingLabel,
  pendingCount = 0,
  onResolvePending,
}: EndTurnSealProps) {
  const [isStamping, setIsStamping] = useState(false)
  const stampTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (stampTimerRef.current !== null) window.clearTimeout(stampTimerRef.current)
    }
  }, [])

  const isOpponentTurn = !isMyTurn || isProcessing
  const hasPending = isMyTurn && !disabled && !isProcessing && Boolean(pendingLabel && onResolvePending)
  const hasWaitingUnits = isMyTurn && !disabled && !isProcessing && !hasPending && idleUnitsCount > 0
  const pipText = hasPending
    ? (pendingCount > 99 ? '99+' : String(Math.max(1, pendingCount)))
    : idleUnitsCount > 99 ? '99+' : String(idleUnitsCount)
  const pipDescId = 'end-turn-seal-idle-desc'

  const handleSealClick = (e?: MouseEvent) => {
    if (disabled || isOpponentTurn) return
    if (hasPending && !e?.shiftKey) {
      onResolvePending?.()
      return
    }
    setIsStamping(true)
    if (stampTimerRef.current !== null) window.clearTimeout(stampTimerRef.current)
    stampTimerRef.current = window.setTimeout(() => {
      setIsStamping(false)
      stampTimerRef.current = null
    }, 320)
    onEndTurn()
  }

  const stateClass = isProcessing
    ? 'is-processing'
    : isOpponentTurn
      ? 'is-opponent'
      : hasPending
        ? 'is-waiting is-pending'
        : hasWaitingUnits
          ? 'is-waiting'
          : 'is-ready'

  const sealLabel = isProcessing
    ? 'Aguarde'
    : !isMyTurn
      ? 'Aguarde'
      : hasPending
        ? 'Escolher'
        : 'Encerrar'

  const sealSubLabel = isProcessing
    ? (activePlayerName || 'Processando')
    : !isMyTurn
      ? (activePlayerName || 'Outro turno')
      : hasPending
        ? (pendingLabel as string)
      : hasWaitingUnits
        ? `${idleUnitsCount} ${idleUnitsCount === 1 ? 'aguarda' : 'aguardam'}`
        : `Turno ${turn}`

  const ariaLabel = isProcessing
    ? `Processando turno${activePlayerName ? ` de ${activePlayerName}` : ''}`
    : !isMyTurn
      ? `Aguardando turno de ${activePlayerName || 'adversário'}`
      : hasPending
        ? `Pendência antes de encerrar o turno ${turn}: escolher ${pendingLabel}. Shift+Enter encerra mesmo assim.`
      : hasWaitingUnits
        ? `Encerrar turno ${turn} (${idleUnitsCount} ${idleUnitsCount === 1 ? 'unidade ainda aguarda' : 'unidades ainda aguardam'} ordens; Enter ou Espaço foca a próxima, Shift+Enter encerra)`
        : `Encerrar turno ${turn}`

  const dataHint = isProcessing
    ? `Processando Turno|${activePlayerName ? `${activePlayerName} está jogando.` : 'Os demais Estados estão executando suas jogadas.'}`
    : !isMyTurn
      ? `Vez de ${activePlayerName || 'outro Estado'}|Aguarde o encerramento do turno adversário.`
      : hasPending
        ? `Escolher ${pendingLabel} (Enter)|Há ${Math.max(1, pendingCount)} ${pendingCount === 1 ? 'decisão pendente' : 'decisões pendentes'}: sem ela a cidade ou a pesquisa fica parada neste turno. Clique para ir até lá. Shift+Enter ou Shift+clique encerra o turno mesmo assim.`
      : hasWaitingUnits
        ? `Encerrar Turno (Shift+Enter)|Ainda há ${idleUnitsCount} ${idleUnitsCount === 1 ? 'unidade aguardando ordens' : 'unidades aguardando ordens'}. Use Enter ou Espaço para ir à próxima unidade, ou Shift+Enter / clique no selo para encerrar o turno.`
        : 'Encerrar Turno (Enter)|Todas as ordens foram concluídas. Pressione Enter, Espaço ou carimbe o selo para encerrar o turno, colher rendimentos e avançar a produção.'

  return (
    <div class="end-turn-dock">
      {hasWaitingUnits && onFocusNextUnit && (
        <button
          type="button"
          class="btn end-turn-next-btn"
          data-action="focus-next-unit"
          aria-keyshortcuts="N Enter Space"
          aria-label={`Próxima unidade aguardando ordens (${idleUnitsCount})`}
          data-hint={`Próxima Unidade (N / Enter)|Seleciona e centraliza a câmera na próxima unidade com movimento disponível (${idleUnitsCount} restantes).`}
          onClick={onFocusNextUnit}
        >
          <NextUnitUiIcon size={20} />
          <span class="end-turn-next-label">Próx. unidade</span>
          <kbd class="end-turn-next-key">N</kbd>
        </button>
      )}

      <div class="end-turn-seal-wrap">
        {hasWaitingUnits && (
          <span id={pipDescId} class="sr-only">
            {idleUnitsCount} {idleUnitsCount === 1 ? 'unidade aguarda' : 'unidades aguardam'} ordens. Enter ou Espaço foca a próxima; Shift+Enter encerra o turno.
          </span>
        )}
        <button
          type="button"
          class={`end-turn-seal ${stateClass} ${isStamping ? 'is-stamping' : ''}`}
          data-action="end-turn"
          disabled={disabled || isOpponentTurn}
          aria-busy={isProcessing ? 'true' : undefined}
          aria-keyshortcuts={hasWaitingUnits ? 'Shift+Enter' : 'Enter'}
          aria-describedby={hasWaitingUnits ? pipDescId : undefined}
          aria-label={ariaLabel}
          data-hint={dataHint}
          onClick={handleSealClick}
        >
          {(hasWaitingUnits || hasPending) && (
            <span class="hud-icon-pip seal-idle-pip num-tabular" aria-hidden="true">
              {pipText}
            </span>
          )}
          <span class="seal-outer-ring" aria-hidden="true" />
          <span class="seal-inner-disc">
            <CompassRoseSvg size={26} className="seal-compass" />
            <span class="seal-label">{sealLabel}</span>
            <span class="seal-sublabel num-tabular">{sealSubLabel}</span>
          </span>
        </button>
      </div>
    </div>
  )
}
