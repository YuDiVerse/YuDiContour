import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useKeys } from '../../src/features/board/keys'
import { Announcer, RunNews } from '../../src/features/board/Overlays'
import Sliders from '../../src/features/board/Sliders'
import { undoChange } from '../../src/store/actions'
import { useApp } from '../../src/store/state'
import { useUi } from '../../src/store/ui'
import { frameNow, frameOf, startWith } from '../store/helpers'

vi.mock('../../src/runtime/python', async () => (await import('../store/fakePython')).python)

const steps = () => useApp.getState().history.past.length

describe('a slider that plays', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('is one step of undo each time, also when its steps are far apart', () => {
    // Two seconds from one value to the next
    startWith(frameOf('a', { parameters: [{ name: 'k', value: 0, min: 0, max: 3, step: 1 }] }))
    const value = () => frameNow('a')!.parameters[0].value
    const before = steps()
    render(<Sliders />)
    for (const count of [1, 2]) {
      fireEvent.click(screen.getByRole('button', { name: 'Play k' }))
      const seen = new Set<number>()
      for (let second = 0; second < 12; second++) {
        act(() => { vi.advanceTimersByTime(1000) })
        seen.add(value())
      }
      expect([...seen].sort()).toEqual([0, 1, 2, 3])
      fireEvent.click(screen.getByRole('button', { name: 'Stop k' }))
      expect(steps()).toBe(before + count)
    }
    act(undoChange)
    act(undoChange)
    expect(value()).toBe(0)
    expect(steps()).toBe(before)
  })
})

describe('a key that stays down', () => {
  function Board() {
    useKeys({ run: () => {}, canEdit: true })
    return null
  }
  const press = (key: string, options: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { key, ...options })
  const hold = (key: string, options: KeyboardEventInit = {}) => {
    press(key, options)
    for (let count = 0; count < 3; count++) press(key, { ...options, repeat: true })
  }

  beforeEach(() => {
    startWith(frameOf('a'), frameOf('b'), frameOf('c'))
    render(<Board />)
  })

  it('does its work once', () => {
    const { isPanelOpen } = useUi.getState()
    hold('\\')
    expect(useUi.getState().isPanelOpen).toBe(!isPanelOpen)
    hold('n')
    expect(useApp.getState().selectedId).toBe('a')
    const before = steps()
    hold('z', { ctrlKey: true })
    expect(steps()).toBe(before - 1)
  })

  it('goes on moving a frame and zooming', () => {
    useApp.setState({ selectedId: 'a' })
    hold('ArrowRight')
    expect(frameNow('a')!.origin).toEqual([4, 0, 0])
    const { zoom } = useApp.getState().history.board.view
    hold('+')
    expect(useApp.getState().history.board.view.zoom / zoom).toBeCloseTo(1.25 ** 4, 12)
  })

  it('keeps its repetitions from the browser too, when it did something', () => {
    // `fireEvent` gives false when the default was prevented
    expect([press('m'), press('m', { repeat: true })]).toEqual([false, false])
    expect([press('Tab'), press('Tab', { repeat: true })]).toEqual([true, true])
  })
})

describe('a board with several frames and none selected', () => {
  beforeEach(() => {
    startWith(frameOf('a', { name: 'First' }), frameOf('b', { name: 'Second' }))
    useApp.setState({
      selectedId: null,
      runs: { a: { status: 'done', output: '', warnings: [] }, b: { status: 'failed', output: '', error: { message: 'NameError: no x', line: 3, details: '' } } },
    })
  })

  it('shows the mistake of the frame that has one, and Show goes there', () => {
    render(<RunNews />)
    expect(screen.getByTestId('run-news').textContent).toContain('Second. Line 3: NameError: no x')
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(useApp.getState().selectedId).toBe('b')
  })

  it('tells what every frame did', () => {
    render(<Announcer />)
    expect(screen.getByTestId('announcer').textContent).toBe('First: done, 0 objects. Second has a mistake in line 3: NameError: no x')
  })
})
