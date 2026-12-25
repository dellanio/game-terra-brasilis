import { Component } from 'preact'
import type { ComponentChildren } from 'preact'

interface ErrorBoundaryProps {
  children: ComponentChildren
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error)
    return { hasError: true, message }
  }

  componentDidCatch(error: unknown): void {
    console.error('[Terra Brasilis ErrorBoundary]', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div class="title-overlay" role="alertdialog" aria-modal="true" aria-label="Erro inesperado">
          <div class="panel-paper title-card">
            <h2>O jogo travou</h2>
            <p class="modal-lead">Sua partida foi salva automaticamente. Recarregue para continuar de onde parou.</p>
            {this.state.message && <pre class="modal-note">{this.state.message}</pre>}
            <div class="menu-actions">
              <button
                class="btn btn-primary"
                onClick={() => {
                  this.setState({ hasError: false, message: '' })
                  window.location.reload()
                }}
              >
                Recarregar
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
