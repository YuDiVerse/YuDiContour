import { Component, type ErrorInfo, type ReactNode } from 'react'

/** A mistake of ours in one part must not leave an empty window. The board is saved, so a reload brings it back. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[app]', error, info)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <main className="h-full flex items-center justify-center p-6">
        <div role="alert" className="max-w-md p-6 space-y-4 rounded-xl border border-edge bg-panel">
          <h1 className="text-2xl">Something went wrong</h1>
          <p className="text-text-secondary">This is a mistake in YuDiMath, and not in your board. Your board is saved in this browser.</p>
          <p className="message tone-error font-mono text-xs break-words">{String(error)}</p>
          <div className="flex gap-3">
            <button className="key key-main" onClick={() => location.reload()}>Reload page</button>
            <button className="key" onClick={() => this.setState({ error: null })}>Try again</button>
          </div>
        </div>
      </main>
    )
  }
}
