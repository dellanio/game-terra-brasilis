import { useLayoutEffect, useRef } from 'preact/hooks'
import type { ComponentChildren, JSX } from 'preact'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface DialogModalProps {
  id?: string
  labelledBy: string
  onClose?: () => void
  closeOnBackdrop?: boolean
  closeOnEsc?: boolean
  cardClassName?: string
  cardStyle?: JSX.CSSProperties
  backdropProps?: JSX.HTMLAttributes<HTMLDivElement>
  children: ComponentChildren
}

export function DialogModal({
  id,
  labelledBy,
  onClose,
  closeOnBackdrop = true,
  closeOnEsc = true,
  cardClassName = '',
  cardStyle,
  backdropProps,
  children,
}: DialogModalProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useLayoutEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const card = cardRef.current
    if (card) {
      const firstFocusable = card.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
      if (firstFocusable) firstFocusable.focus()
      else card.focus()
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeOnEsc && onCloseRef.current) {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !card) return
      const focusables = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        el => el.offsetParent !== null || el.getClientRects().length > 0,
      )
      if (focusables.length === 0) {
        e.preventDefault()
        card.focus()
        return
      }
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      const active = document.activeElement
      if (e.shiftKey) {
        if (active === first || !card.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (active === last || !card.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (opener && document.contains(opener)) {
        opener.focus()
      }
    }
  }, [closeOnEsc])

  return (
    <div
      {...backdropProps}
      id={id}
      class={`modal-backdrop${backdropProps?.class ? ` ${String(backdropProps.class)}` : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={() => {
        if (closeOnBackdrop && onClose) onClose()
      }}
    >
      <div
        ref={cardRef}
        class={`panel-paper modal-card${cardClassName ? ` ${cardClassName}` : ''}`}
        style={cardStyle}
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
      >
        <div class="modal-frieze" aria-hidden="true" />
        {children}
      </div>
    </div>
  )
}
