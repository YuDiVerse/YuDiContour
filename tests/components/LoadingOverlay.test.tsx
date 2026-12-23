import { act, fireEvent, render, screen, waitForElementToBeRemoved } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoadingOverlay from '../../src/components/LoadingOverlay'
import { python, setStatus } from '../store/fakePython'

vi.mock('../../src/runtime/python', async () => (await import('../store/fakePython')).python)

beforeEach(() => setStatus({ state: 'loading', step: 1, of: 3, text: 'Loading NumPy' }))

describe('LoadingOverlay', () => {
  it('shows the real step and goes away when Python is ready', async () => {
    render(<LoadingOverlay />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading NumPy...')
    act(() => setStatus({ state: 'ready' }))
    await waitForElementToBeRemoved(() => screen.queryByTestId('loading'))
    // A new worker after a stopped run does not cover the board again
    act(() => setStatus({ state: 'loading', step: 0, of: 3, text: 'Loading Python' }))
    expect(screen.queryByTestId('loading')).not.toBeInTheDocument()
  })

  it('says why Python did not start, and can try again', () => {
    render(<LoadingOverlay />)
    act(() => setStatus({ state: 'failed', message: 'The Python page does not answer' }))
    expect(screen.getByRole('alert')).toHaveTextContent('The Python page does not answer')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(python.loadPython).toHaveBeenCalledOnce()
  })
})
