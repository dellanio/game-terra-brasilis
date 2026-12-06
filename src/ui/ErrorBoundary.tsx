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
          <div class="panel-paper title-card" style={{ maxWidth: 500 }}>
            <div class="cordel-border">
              <h2 style={{ margin: 0 }}>Ops! Algo saiu do rumo</h2>
            </div>
            <p style={{ fontSize: '0.88rem', color: '#4c2f19', margin: '10px 0' }}>
              Ocorreu um erro inesperado na interface do jogo. Seu progresso salvo automaticamente no navegador foi preservado.
            </p>
            {this.state.message && (
              <pre
                style={{
                  textAlign: 'left',
                  fontSize: '0.875rem',
                  background: '#efe3c8',
                  padding: 8,
                  borderRadius: 4,
                  overflowX: 'auto',
                  marginBottom: 12,
                }}
              >
                {this.state.message}
              </pre>
            )}
            <div class="menu-actions">
              <button
                class="btn btn-primary"
                onClick={() => {
                  this.setState({ hasError: false, message: '' })
                  window.location.reload()
                }}
              >
                Recarregar Terra Brasilis
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
