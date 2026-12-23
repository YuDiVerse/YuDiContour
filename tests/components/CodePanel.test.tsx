import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CodePanel from '../../src/components/CodePanel'
import type { SceneObject } from '../../src/core/board/scene'
import type { RunResult } from '../../src/runtime/python'
import { markForeign } from '../../src/store/actions'
import { findFrame, useApp } from '../../src/store/state'
import { done, failed, python, setStatus, stopped } from '../store/fakePython'
import { frameNow, frameOf, startWith } from '../store/helpers'

vi.mock('../../src/runtime/python', async () => (await import('../store/fakePython')).python)
const { runPython } = python

const vector: SceneObject = { type: 'vector', start: [0, 0], end: [1, 1], color: '#ff0000' }

function Panel() {
  const frame = useApp(state => findFrame(state, 'a'))
  return frame ? <CodePanel frame={frame} /> : null
}

let finish: (result: RunResult) => void
beforeEach(() => {
  setStatus({ state: 'ready' })
  runPython.mockReset().mockImplementation(() => new Promise(resolve => { finish = resolve }))
  startWith(frameOf('a', { code: 'print("Hello")' }))
})
const runButton = () => screen.getByRole('button', { name: 'Run' })

/** Presses Run, and gives the result when Python has the code. */
async function run(result: RunResult) {
  runPython.mockClear()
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
    setStatus({ state: 'loading', step: 0, of: 3, text: 'Loading Python' })
    render(<Panel />)
    expect(screen.getByRole('status')).toHaveTextContent('Python is loading')
    expect(runButton()).toBeDisabled()
  })

  it('says when Python could not load again, and offers to try', () => {
    setStatus({ state: 'failed', message: 'no connection' })
    render(<Panel />)
    expect(screen.getByRole('alert')).toHaveTextContent('Python could not start: no connection')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(python.loadPython).toHaveBeenCalledOnce()
  })

  it('runs the code, with a way to stop it, and then shows the result', async () => {
    render(<Panel />)
    fireEvent.click(runButton())
    expect(screen.getByText('Running the code...')).toBeInTheDocument()
    await waitFor(() => expect(runPython).toHaveBeenCalledWith(expect.objectContaining({ code: 'print("Hello")' }), expect.any(Function)))
    python.stopPython.mockImplementation(() => finish(stopped()))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByText('Stopped')).toBeInTheDocument()
    await run(done([vector]))
    expect(screen.getByText('Code executed successfully')).toBeInTheDocument()
  })

  it('shows what the code printed, also when it failed later', async () => {
    render(<Panel />)
    await run(done([vector], { output: 'x = 5\n' }))
    expect(screen.getByRole('region', { name: 'Printed text' })).toHaveTextContent('x = 5')
    await run({ ...failed('KeyError: 1'), output: 'before' } as RunResult)
    expect(screen.getByRole('region', { name: 'Printed text' })).toHaveTextContent('before')
  })

  it('shows an error with its line and the details, until the next run succeeds', async () => {
    render(<Panel />)
    await run(failed('SyntaxError: invalid syntax', 12))
    expect(screen.getByText('Error in line 12')).toBeInTheDocument()
    expect(screen.getByText('SyntaxError: invalid syntax')).toBeInTheDocument()
    expect(screen.getByText(/^Traceback/).closest('details')).not.toHaveAttribute('open')
    await run(done([vector]))
    expect(screen.queryByText('Error in line 12')).not.toBeInTheDocument()
  })

  it('shows every warning', async () => {
    render(<Panel />)
    await run(done([vector], { warnings: ['Line 1: a', 'Line 2: b'] }))
    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Line 1: a', 'Line 2: b'])
  })

  it('says that code from a file has not run', async () => {
    markForeign(['a'])
    render(<Panel />)
    expect(screen.getByText(/This code comes from a file/)).toBeInTheDocument()
    await run(done())
    expect(screen.queryByText(/This code comes from a file/)).not.toBeInTheDocument()
  })
})
