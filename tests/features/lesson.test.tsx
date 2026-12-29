import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import LessonCard from '../../src/features/board/LessonCard'
import Sliders from '../../src/features/board/Sliders'
import { undoChange } from '../../src/store/actions'
import { createFilm } from '../../src/core/board/film'
import type { SceneObject } from '../../src/core/board/scene'
import { goTo, holdStart, playWhenThere } from '../../src/store/playing'
import { usePlaying } from '../../src/store/clock'
import { prefer, STANDARD_PREFERENCES } from '../../src/store/preferences'
import { goToStep } from '../../src/store/lesson'
import { currentBoard, useApp } from '../../src/store/state'
import { done, python } from '../store/fakePython'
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

describe('the animation of a step', () => {
  const vector = (x: number): SceneObject => ({ type: 'vector', start: [0, 0], end: [x, 0], color: '#ff0000', line: 1 })
  /** Two seconds, or a picture that stands still. */
  const answer = (isMoving: boolean) => done([vector(2)], isMoving ? {
    film: createFilm({
      scene: [vector(1), vector(2)],
      timeline: { length: 2, steps: [{ from: 0, to: 2 }], tracks: [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]] },
    }),
  } : {})
  const animated = (...steps: number[]) => python.runPython.mockImplementation(async ({ sliders }) => answer(steps.includes(sliders.step)))
  const { getState } = usePlaying
  beforeEach(() => {
    prefer(STANDARD_PREFERENCES)
    isStill = false
    vi.useFakeTimers()
  })
  afterEach(() => { goTo(null); python.runPython.mockImplementation(async () => done()) })

  it('waits at its start until all pictures are there, plays once, and is over at the end', async () => {
    animated(2)
    goToStep(1)
    await vi.advanceTimersByTimeAsync(600)
    expect(useApp.getState().films).toHaveProperty('x')
    expect(getState()).toMatchObject({ time: 0, direction: 0 })
    await vi.advanceTimersByTimeAsync(1200)
    expect(getState().direction).toBe(1)
    expect(getState().time).toBeGreaterThan(0.5)
    await vi.advanceTimersByTimeAsync(1500)
    expect(getState()).toMatchObject({ time: null, direction: 0 })
  })

  it('leaves the last step at its end until the next one is there, and keeps the player for so long', async () => {
    animated(2, 3)
    goToStep(1)
    await vi.advanceTimersByTimeAsync(4000)
    let answerNow = () => {}
    python.runPython.mockImplementation(() => new Promise(resolve => { answerNow = () => resolve(answer(false)) }))
    goToStep(2)
    await vi.advanceTimersByTimeAsync(300)
    expect(useApp.getState().films.x.at(getState().time!)).toMatchObject([{ end: [2, 0] }])
    expect(getState().isComing).toBe(true)
    for (let run = 0; run < 8; run++) {
      answerNow()
      await vi.advanceTimersByTimeAsync(300)
    }
    expect(getState()).toMatchObject({ time: null, direction: 0, isComing: false })
  })

  it('plays the animation of a frame whose picture was already the right one', async () => {
    animated(1, 2, 3)
    goToStep(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(getState()).toMatchObject({ time: null, direction: 0 })
    const { films } = useApp.getState()
    // Nothing answers, so both frames keep what they have
    python.runPython.mockImplementation(() => new Promise(() => {}))
    holdStart()
    expect(useApp.getState().films.x).not.toBe(films.x)
    // At its end, although the time is that of the start
    expect(useApp.getState().films.x.at(0)).toMatchObject([{ end: [2, 0] }])
    playWhenThere()
    await vi.advanceTimersByTimeAsync(100)
    expect(useApp.getState().films).toEqual(films)
    expect(getState().direction).toBe(1)
    expect(getState().time).toBeGreaterThan(0)
  })

  it('does not take the time from a user who was faster', async () => {
    animated(2)
    goToStep(1)
    await vi.advanceTimersByTimeAsync(400)
    goTo(1.5)
    await vi.advanceTimersByTimeAsync(2000)
    expect(getState()).toMatchObject({ time: 1.5, direction: 0 })
  })

  it.each([['asks for less movement', () => { isStill = true }], ['does not want it', () => prefer({ playsAlone: 'never' })]])('shows its end at once to somebody who %s', async (_, choose) => {
    choose()
    animated(2)
    goToStep(1)
    expect(getState().time).toBeNull()
    await vi.advanceTimersByTimeAsync(3000)
    expect(useApp.getState().films).toHaveProperty('x')
    expect(getState()).toMatchObject({ time: null, direction: 0 })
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
