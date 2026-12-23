import { useEffect, useState } from 'react'
import { usePythonStatus } from '../hooks/usePythonStatus'
import { loadPython } from '../runtime/python'

const FADE_MS = 300

/** Covers the app until Python can run. It shows the real steps, and what went wrong. */
export default function LoadingOverlay() {
  const status = usePythonStatus()
  // Later, when a new worker loads, only the Run button waits
  const [wasReady, setWasReady] = useState(false)
  const [isGone, setIsGone] = useState(false)
  if (status.state === 'ready' && !wasReady) setWasReady(true)

  useEffect(() => {
    if (!wasReady) return
    const timer = setTimeout(() => setIsGone(true), FADE_MS)
    return () => clearTimeout(timer)
  }, [wasReady])

  if (isGone) return null
  const part = status.state === 'loading' ? (status.step + 0.5) / status.of : 1
  return (
    <div
      data-testid="loading"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-bg-primary/95 backdrop-blur-md transition-opacity duration-300 ${wasReady ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      <div className="text-center px-8 w-full max-w-md">
        <h2 className="text-4xl font-bold mb-6 text-primary">YuDiMath</h2>
        {status.state === 'failed' ? (
          <div role="alert">
            <p className="text-lg font-medium text-text-primary mb-2">Python could not start</p>
            <p className="text-sm text-text-secondary mb-6">{status.message}</p>
            <button onClick={loadPython} className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-white hover:bg-blue-600">
              Try again
            </button>
          </div>
        ) : (
          <div role="status">
            <div className="h-2 bg-bg-secondary rounded-full overflow-hidden mb-4">
              <div className="h-full bg-primary rounded-full transition-[width] duration-500" style={{ width: `${Math.round(100 * part)}%` }} />
            </div>
            <p className="text-base text-text-primary">{status.state === 'loading' ? `${status.text}...` : 'Ready'}</p>
          </div>
        )}
      </div>
    </div>
  )
}
