import { useEffect, useRef, useState } from 'preact/hooks'
import { AlertUiIcon, CloseUiIcon, CompassRoseSvg } from './ArtIcons'

export type SystemToastTone = 'info' | 'success' | 'error'

export interface SystemToast {
  id: string
  tone: SystemToastTone
  title: string
  message?: string
}

export interface ToastStackProps {
  toasts: readonly SystemToast[]
  onDismiss: (id: string) => void
}

function ToastItem({ toast, onDismiss }: { toast: SystemToast; onDismiss: (id: string) => void }) {
  const [paused, setPaused] = useState(false)
  const remainingRef = useRef(4000)
  const startedAtRef = useRef<number>(Date.now())

  useEffect(() => {
    if (toast.tone === 'error') return
    if (paused) {
      const elapsed = Date.now() - startedAtRef.current
      remainingRef.current = Math.max(400, remainingRef.current - elapsed)
      return
    }
    startedAtRef.current = Date.now()
    const timer = window.setTimeout(() => {
      onDismiss(toast.id)
    }, remainingRef.current)
    return () => window.clearTimeout(timer)
  }, [toast.id, toast.tone, paused, onDismiss])

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onDismiss(toast.id)
    }
  }

  const isError = toast.tone === 'error'
  const toneClass = isError ? 'is-error' : toast.tone === 'success' ? 'is-success' : 'is-info'

  return (
    <div
      class={`panel-paper tb-toast ${toneClass}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusIn={() => setPaused(true)}
      onFocusOut={() => setPaused(false)}
      onKeyDown={handleKeyDown}
    >
      <span class="tb-toast-icon" aria-hidden="true">
        {isError ? (
          <AlertUiIcon size={22} />
        ) : toast.tone === 'success' ? (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M8.5 12.2l2.4 2.4 4.8-5.2" />
          </svg>
        ) : (
          <CompassRoseSvg size={22} />
        )}
      </span>
      <div class="tb-toast-copy">
        <strong class="tb-toast-title">{toast.title}</strong>
        {toast.message && <span class="tb-toast-body">{toast.message}</span>}
      </div>
      <button
        type="button"
        class="tb-toast-close"
        aria-label={`Fechar notificação: ${toast.title}`}
        onClick={() => onDismiss(toast.id)}
      >
        <CloseUiIcon size={18} />
      </button>
    </div>
  )
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  const visible = toasts.slice(-2)
  if (visible.length === 0) return null
  return (
    <div class="toast-stack" role="region" aria-label="Notificações do sistema">
      {visible.map(toast => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  )
}
