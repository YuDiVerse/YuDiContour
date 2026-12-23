import { Suspense } from 'react'
import type { Frame } from '../core/board/schema'
import { usePythonReady } from '../hooks/usePythonReady'
import { dispatch, runByUser } from '../store/actions'
import { useApp } from '../store/state'
import { lazyPart } from './lazyPart'

const CodeEditor = lazyPart('code editor', () => import('./CodeEditor'))

const MESSAGE = 'mt-4 mb-2 p-3 rounded-lg text-sm border'

export default function CodePanel({ frame: { id, code } }: { frame: Frame }) {
  const isReady = usePythonReady()
  const run = useApp(state => state.runs[id])
  const isForeign = useApp(state => state.foreignIds.has(id))
  const isWorking = run?.status === 'working'
  const canRun = isReady && !isWorking

  return (
    <div className="h-full p-4 flex flex-col min-h-0 overflow-hidden">
      {!isReady && (
        <div role="status" className="mb-4 p-2 bg-warning/20 border border-warning/50 rounded-sm text-sm text-warning">
          Python is loading. This may take a few seconds.
        </div>
      )}
      {isForeign && (
        <div className="mb-4 p-2 bg-warning/20 border border-warning/50 rounded-sm text-sm text-warning">
          This code comes from a file. It does not run before you press Run.
        </div>
      )}

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <h3 className="text-sm font-medium text-text-secondary mb-2 shrink-0">Python Code</h3>
        <Suspense fallback={<div role="status" className="flex-1 border border-border rounded-sm bg-bg-primary p-2 text-sm text-text-secondary">Loading editor...</div>}>
          <CodeEditor code={code} onCodeChange={next => dispatch({ type: 'setCode', id, code: next })} />
        </Suspense>
      </div>

      <div aria-live="polite">
        {isWorking && <div className={`${MESSAGE} bg-primary/10 border-primary/30 text-primary`}>Running the code...</div>}
        {run?.status === 'done' && (run.warning
          ? <div className={`${MESSAGE} bg-warning/20 border-warning/50 text-warning`}>{run.warning}</div>
          : <div className={`${MESSAGE} bg-success/20 border-success/50 text-success`}>Code executed successfully</div>
        )}
        {run?.status === 'failed' && (
          <div className={`${MESSAGE} bg-error/20 border-error/50 text-error`}>
            <div className="font-medium mb-2">Execution Error</div>
            <div className="text-xs font-mono bg-error/10 p-2 rounded-sm border border-error/20 break-all whitespace-pre-wrap max-h-32 overflow-y-auto code-editor-error-message">
              {run.error}
            </div>
          </div>
        )}
      </div>

      <button
        onClick={() => runByUser(id)}
        disabled={!canRun}
        className={`mt-4 px-4 py-2 rounded-lg transition-colors text-sm font-medium ${
          canRun ? 'bg-primary text-white hover:bg-blue-600' : 'bg-bg-secondary text-text-secondary cursor-not-allowed'
        }`}
      >
        {isWorking ? 'Running...' : 'Run'}
      </button>
    </div>
  )
}
