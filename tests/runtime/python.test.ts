import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isPythonReady, loadPython, onPythonReady, resetPython, runPython } from '../../src/runtime/python'

const pyodide = {
  loadPackage: vi.fn(async () => {}),
  runPythonAsync: vi.fn(async (_code: string): Promise<unknown> => undefined),
  runPython: vi.fn(),
  registerJsModule: vi.fn(),
  globals: { set: vi.fn() },
}
const page = window as { loadPyodide?: unknown }

beforeEach(() => {
  resetPython()
  page.loadPyodide = vi.fn(async () => pyodide)
})
afterEach(() => {
  delete page.loadPyodide
  vi.restoreAllMocks()
})

describe('python', () => {
  it('loads once, with the packages, and tells the listeners', async () => {
    const listener = vi.fn()
    onPythonReady(listener)
    expect(isPythonReady()).toBe(false)
    expect(await runPython('x', () => {})).toEqual({ ok: false, error: 'Python is not ready yet' })
    await Promise.all([loadPython(), loadPython()])
    expect(isPythonReady()).toBe(true)
    expect(listener).toHaveBeenCalledOnce()
    expect(page.loadPyodide).toHaveBeenCalledOnce()
    expect(pyodide.loadPackage).toHaveBeenCalledWith(['numpy', 'scipy'])
  })

  it('can try again after a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    page.loadPyodide = vi.fn(async () => { throw new Error('offline') })
    await loadPython()
    expect(isPythonReady()).toBe(false)
    page.loadPyodide = vi.fn(async () => pyodide)
    await loadPython()
    expect(isPythonReady()).toBe(true)
  })

  it('gives what the code draws to the run, and only while it runs', async () => {
    await loadPython()
    const { draw } = pyodide.registerJsModule.mock.lastCall![1] as { draw: (vector: number[]) => void }
    pyodide.runPythonAsync.mockImplementation(async () => draw([1, 2]))
    const emit = vi.fn()
    expect(await runPython('draw([1, 2])', emit)).toEqual({ ok: true })
    expect(emit).toHaveBeenCalledExactlyOnceWith({ type: 'vector', start: [0, 0], end: [1, 2], color: '#3b82f6' })
    expect(() => draw([1, 2])).toThrow('outside of execution context')
  })

  it('gives the message of an error', async () => {
    await loadPython()
    pyodide.runPythonAsync.mockRejectedValue(new Error('ZeroDivisionError: division by zero'))
    expect(await runPython('1/0', () => {})).toEqual({ ok: false, error: 'ZeroDivisionError: division by zero' })
  })
})
