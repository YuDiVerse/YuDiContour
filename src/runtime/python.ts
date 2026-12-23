import { injectFunctionsIntoPyodide, setResolution, startDrawing, stopDrawing, type Emit } from '../utils/pythonFunctions'

/** Python in the page. Phase 4 moves it into a worker on another origin, behind the same functions. */

interface Pyodide {
  loadPackage(names: string[]): Promise<unknown>
  runPythonAsync(code: string): Promise<unknown>
}

const INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.25.1/full/'
const SCRIPT_TIMEOUT_MS = 30_000

let pyodide: Pyodide | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

export const isPythonReady = () => pyodide !== null

/** Calls the listener when Python gets ready. Returns the way to stop that. */
export function onPythonReady(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The script tag in index.html gives the page this function. */
async function findLoader(): Promise<(options: { indexURL: string }) => Promise<Pyodide>> {
  const page = window as { loadPyodide?: (options: { indexURL: string }) => Promise<Pyodide> }
  for (let waited = 0; !page.loadPyodide; waited += 100) {
    if (waited >= SCRIPT_TIMEOUT_MS) throw new Error('The Pyodide script did not load')
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return page.loadPyodide
}

/** Starts to load Python. Later calls do nothing, unless the loading failed. */
export function loadPython(): Promise<void> {
  loading ??= (async () => {
    try {
      const loaded = await (await findLoader())({ indexURL: INDEX_URL })
      await loaded.loadPackage(['numpy', 'scipy'])
      injectFunctionsIntoPyodide(loaded)
      pyodide = loaded
      for (const listener of [...listeners]) listener()
    } catch (error) {
      console.error('[python] Loading failed:', error)
      loading = null
    }
  })()
  return loading
}

export type PythonResult = { ok: true } | { ok: false; error: string }

/** Runs the code and gives everything that it draws to `emit`. Only one run at a time. */
export async function runPython(code: string, emit: Emit): Promise<PythonResult> {
  if (!pyodide) return { ok: false, error: 'Python is not ready yet' }
  setResolution(pyodide, {
    width: window.innerWidth, height: window.innerHeight, pixelsPerUnit: 50 * (window.innerWidth / 1000),
  })
  startDrawing(emit)
  try {
    await pyodide.runPythonAsync(code)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error instanceof Error && error.message) || String(error) || 'Unknown error' }
  } finally {
    stopDrawing()
  }
}

/** For tests: forget the loaded Python. */
export function resetPython(): void {
  pyodide = null
  loading = null
  listeners.clear()
}
