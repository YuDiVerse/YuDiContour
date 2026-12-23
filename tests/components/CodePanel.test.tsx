import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CodePanel from '../../src/components/CodePanel'
import { usePythonReady } from '../../src/hooks/usePythonReady'
import { runPython, type PythonResult } from '../../src/runtime/python'
import { markForeign } from '../../src/store/actions'
import { findFrame, useApp } from '../../src/store/state'
import { frameNow, frameOf, startWith } from '../store/helpers'

vi.mock('../../src/hooks/usePythonReady', () => ({ usePythonReady: vi.fn() }))
vi.mock('../../src/runtime/python', () => ({ isPythonReady: () => true, runPython: vi.fn() }))

function Panel() {
  const frame = useApp(state => findFrame(state, 'a'))
  return frame ? <CodePanel frame={frame} /> : null
}

let finish: (result: PythonResult) => void
beforeEach(() => {
  vi.mocked(usePythonReady).mockReturnValue(true)
  vi.mocked(runPython).mockReset().mockImplementation(() => new Promise(resolve => { finish = resolve }))
  startWith(frameOf('a', { code: 'print("Hello")' }))
})
const runButton = () => screen.getByRole('button', { name: /^Run/ })

/** Presses Run, and gives the result when Python has the code. */
async function run(result: PythonResult) {
  vi.mocked(runPython).mockClear()
  fireEvent.click(runButton())
  await waitFor(() => expect(runPython).toHaveBeenCalled())
  await act(async () => finish(result))
}

describe('CodePanel', () => {
  it('shows the code and changes it, without running it', async () => {
    render(<Panel />)
    const editor = await screen.findByRole('textbox')
    expect(editor).toHaveValue('print("Hello")')
    fireEvent.change(editor, { target: { value: 'new code' } })
    expect(frameNow('a')!.code).toBe('new code')
    expect(editor).toHaveValue('new code')
    expect(runPython).not.toHaveBeenCalled()
  })

  it('cannot run before Python is ready', () => {
    vi.mocked(usePythonReady).mockReturnValue(false)
    render(<Panel />)
    expect(screen.getByRole('status')).toHaveTextContent('Python is loading')
    expect(runButton()).toBeDisabled()
  })

  it('runs the code and shows that it works, and then the result', async () => {
    render(<Panel />)
    fireEvent.click(runButton())
    expect(runButton()).toBeDisabled()
    expect(runButton()).toHaveTextContent('Running...')
    await waitFor(() => expect(runPython).toHaveBeenCalledWith('print("Hello")', expect.any(Function)))
    await act(async () => finish({ ok: true }))
    expect(screen.getByText('Code executed successfully')).toBeInTheDocument()
    expect(runButton()).toBeEnabled()
  })

  it('shows an error until the next run succeeds', async () => {
    render(<Panel />)
    await run({ ok: false, error: 'SyntaxError: invalid syntax' })
    expect(screen.getByText('Execution Error')).toBeInTheDocument()
    expect(screen.getByText('SyntaxError: invalid syntax')).toBeInTheDocument()
    await run({ ok: true })
    expect(screen.queryByText('Execution Error')).not.toBeInTheDocument()
  })

  it('says that code from a file has not run', async () => {
    markForeign(['a'])
    render(<Panel />)
    expect(screen.getByText(/This code comes from a file/)).toBeInTheDocument()
    await run({ ok: true })
    expect(screen.queryByText(/This code comes from a file/)).not.toBeInTheDocument()
  })
})
