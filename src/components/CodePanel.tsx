import { Suspense } from 'react'
import type { Frame } from '../core/board/schema'
import { usePythonStatus } from '../hooks/usePythonStatus'
import { loadPython } from '../runtime/python'
import { dispatch, runByUser } from '../store/actions'
import { stopRun } from '../store/runner'
import { useApp, type Run } from '../store/state'
import { lazyPart } from './lazyPart'

const CodeEditor = lazyPart('code editor', () => import('./CodeEditor'))

const MESSAGE = 'mt-4 mb-2 p-3 rounded-lg text-sm border'
const TEXT = 'text-xs font-mono p-2 rounded-sm border whitespace-pre-wrap break-words overflow-y-auto'

/** What the last run did, and what the code printed. */
function Result({ run }: { run: Run }) {
  if (run.status === 'working') return <div className={`${MESSAGE} bg-primary/10 border-primary/30 text-primary`}>{run.text ?? 'Running the code...'}</div>
  if (run.status === 'stopped') return <div className={`${MESSAGE} bg-warning/20 border-warning/50 text-warning`}>{run.message}</div>
  return (
    <>
      {run.status === 'done' && (run.warnings.length > 0
        ? <ul className={`${MESSAGE} bg-warning/20 border-warning/50 text-warning max-h-40 overflow-y-auto space-y-1`}>{run.warnings.map(text => <li key={text}>{text}</li>)}</ul>
        : <div className={`${MESSAGE} bg-success/20 border-success/50 text-success`}>Code executed successfully</div>
      )}
      {run.status === 'failed' && (
        <div className={`${MESSAGE} bg-error/20 border-error/50 text-error`}>
          <div className="font-medium mb-2">{run.error.line === null ? 'Error' : `Error in line ${run.error.line}`}</div>
          <div className={`${TEXT} bg-error/10 border-error/20 max-h-32 code-editor-error-message`}>{run.error.message}</div>
          {run.error.details && (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs">Details</summary>
              <pre className={`${TEXT} mt-1 bg-error/10 border-error/20 max-h-40`}>{run.error.details}</pre>
            </details>
          )}
        </div>
      )}
      {run.output && (
        <section aria-label="Printed text" className="mb-2">
          <h4 className="text-xs font-medium text-text-secondary mb-1">Printed text</h4>
          <pre className={`${TEXT} bg-bg-primary border-border text-text-primary max-h-32`}>{run.output}</pre>
        </section>
      )}
    </>
  )
}

export default function CodePanel({ frame: { id, code } }: { frame: Frame }) {
  const python = usePythonStatus()
  const isReady = python.state === 'ready'
  const run = useApp(state => state.runs[id])
  const isForeign = useApp(state => state.foreignIds.has(id))
  const isWorking = run?.status === 'working'

  return (
    <div className="h-full p-4 flex flex-col min-h-0 overflow-hidden">
      {python.state === 'failed' && (
        <div role="alert" className="mb-4 p-2 bg-error/20 border border-error/50 rounded-sm text-sm text-error">
          Python could not start: {python.message}{' '}
          <button onClick={loadPython} className="underline font-medium">Try again</button>
        </div>
      )}
      {python.state === 'loading' && (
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
        {run && <Result run={run} />}
      </div>

      <button
        onClick={() => (isWorking ? stopRun(id) : runByUser(id))}
        disabled={!isReady && !isWorking}
        className={`mt-4 px-4 py-2 rounded-lg transition-colors text-sm font-medium text-white disabled:bg-bg-secondary disabled:text-text-secondary disabled:cursor-not-allowed ${
          isWorking ? 'bg-error hover:bg-red-600' : 'bg-primary hover:bg-blue-600'
        }`}
      >
        {isWorking ? 'Stop' : 'Run'}
      </button>
    </div>
  )
}
