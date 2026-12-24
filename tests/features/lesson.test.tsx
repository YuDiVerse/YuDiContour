import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import LessonCard from '../../src/features/board/LessonCard'
import Sliders from '../../src/features/board/Sliders'
import { undoChange } from '../../src/store/actions'
import { goToStep } from '../../src/store/lesson'
import { currentBoard, useApp } from '../../src/store/state'
import { python } from '../store/fakePython'
import { frameNow, frameOf, startWith } from '../store/helpers'

vi.mock('../../src/runtime/python', async () => (await import('../store/fakePython')).python)
let isStill = true
vi.mock('../../src/store/preferences', async original => ({ ...await original<object>(), wantsStillness: () => isStill }))

const slider = (name: string, value: number, max = 10) => ({ name, value, min: 0, max, step: 0.5 })
const valueOf = (id: string, name = 'a') => frameNow(id)!.parameters.find(one => one.name === name)!.value

/** Two frames with the same slider, and three steps. */
beforeEach(async () => {
  isStill = true
  const parameters = [{ name: 'step', value: 1, min: 1, max: 3, step: 1 }, slider('a', 2)]
  startWith(frameOf('x', { parameters }), frameOf('y', { parameters }))
  useApp.setState(state => ({
    history: {
      ...state.history, past: [],
      board: { ...state.history.board, lesson: { at: 0, steps: [{ title: 'First', text: 'One\nTwo' }, { title: 'Second', text: '<b>No tag</b>', sliders: { a: 8 } }, { title: 'Last', text: 'End', hidden: ['a'] }] } },
    },
  }))
  // The code of a lesson runs without a question, like the one of an example
  const { rememberFinished } = await import('../../src/store/runner')
  for (const id of ['x', 'y']) rememberFinished(frameNow(id)!)
  python.runPython.mockClear()
})
afterEach(() => { vi.useRealTimers() })

const ran = () => python.runPython.mock.calls.map(([{ frame, sliders }]) => [frame, sliders])

describe('going to a step', () => {
  it('runs the code of every frame with the new values', async () => {
    goToStep(1)
    await vi.waitFor(() => expect(ran()).toEqual(expect.arrayContaining([['x', { step: 2, a: 8 }], ['y', { step: 2, a: 8 }]])))
  })

  it('is no step of undo, and undo goes back to the step of the change', () => {
    goToStep(1)
    expect(useApp.getState().history.past).toHaveLength(0)
    render(<Sliders />)
    fireEvent.change(screen.getByRole('slider', { name: 'a' }), { target: { value: '3' } })
    act(() => goToStep(2))
    act(undoChange)
    expect(currentBoard().lesson!.at).toBe(1)
    expect([valueOf('x', 'step'), valueOf('x')]).toEqual([2, 8])
  })

  it('moves there, and arrives also when the user does something on the way', () => {
    vi.useFakeTimers()
    isStill = false
    goToStep(1)
    expect(valueOf('x')).toBe(2)
    vi.advanceTimersByTime(350)
    expect(valueOf('x')).toBeGreaterThan(2)
    expect(valueOf('x')).toBeLessThan(8)
    useApp.setState(({ history }) => ({ history: { ...history, board: { ...history.board, view: { x: 5, y: 5, zoom: 50 } } } }))
    vi.advanceTimersByTime(50)
    expect(valueOf('x')).toBe(8)
    expect(currentBoard().view.x).toBe(5)
  })
})

describe('the lesson beside the board', () => {
  it('goes through the steps, and shows text as text', () => {
    render(<LessonCard />)
    expect(screen.getByRole('heading').textContent).toBe('First')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Back' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Step 2 of 3')).toBeTruthy()
    expect(screen.getByText('<b>No tag</b>')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    expect(screen.getByRole('link', { name: 'More lessons' }).getAttribute('href')).toBe('/lessons')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading').textContent).toBe('Second')
  })

  it('has one slider for both frames, which is one step of undo', () => {
    render(<Sliders />)
    expect(screen.getAllByRole('slider')).toHaveLength(1)
    fireEvent.change(screen.getByRole('slider', { name: 'a' }), { target: { value: '4' } })
    fireEvent.change(screen.getByRole('slider', { name: 'a' }), { target: { value: '5' } })
    expect([valueOf('x'), valueOf('y')]).toEqual([5, 5])
    expect(useApp.getState().history.past).toHaveLength(1)
  })
})
