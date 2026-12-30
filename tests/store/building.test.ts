import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneObject } from '../../src/core/board/scene'
import { runPython } from '../../src/runtime/python'
import { LIMITS } from '../../src/core/board/limits'
import { dispatch, redoChange, runByUser, undoChange } from '../../src/store/actions'
import { addSliders, cancelBuilding, changeForm, chooseTarget, editLine, finishBuilding, startBuilding, targetsOf, useBuilding } from '../../src/store/building'
import { maximize } from '../../src/store/looking'
import { resumeRuns } from '../../src/store/runner'
import { currentBoard, useApp } from '../../src/store/state'
import { done, setStatus } from './fakePython'
import { frameNow, frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)

const vector: SceneObject = { type: 'vector', start: [0, 0], end: [1, 1], color: '#ff0000' }
const { getState } = useApp
const building = () => useBuilding.getState().building!
const steps = () => getState().history.past.length
/** Types into a field of the open form. */
const fill = (field: string, text: string) => changeForm({ ...building().form, values: { ...building().form.values, [field]: text } })

beforeEach(() => {
  cancelBuilding()
  vi.mocked(runPython).mockReset().mockImplementation(async () => done([vector]))
  setStatus({ state: 'ready' })
  startWith()
})

describe('a form for something new', () => {
  it('shows a new frame at once, which is no part of the board before the user adds it', async () => {
    startBuilding('function')
    expect(currentBoard().frames).toHaveLength(1)
    expect(building().isNewFrame).toBe(true)
    expect(steps()).toBe(0)
    await vi.waitFor(() => expect(getState().preview?.status).toBe('done'))
    cancelBuilding()
    expect(currentBoard().frames).toEqual([])
    expect(getState()).toMatchObject({ scenes: {}, preview: null })
  })

  it('proposes a size that can be read when the frame is zoomed far out', () => {
    const sizeAt = (zoom: number) => {
      startWith({ ...frameOf('a'), view: { x: 0, y: 0, zoom } })
      useApp.setState({ selectedId: 'a' })
      startBuilding('text')
      return building().form.values.size
    }
    // In the tests the board is at 100%, and 20 is the usual size
    expect([1, 0.1, 4].map(sizeAt)).toEqual(['', '200', '5'])
  })

  it('goes back to the first view after another tool', async () => {
    const wait = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(act => { setTimeout(act); return 1 })
    startWith(frameOf('a'))
    maximize('a')
    const { maximized } = getState()
    startBuilding('surface')
    expect(getState().maximized).toBeNull()
    startBuilding('surface')
    cancelBuilding()
    await vi.waitFor(() => expect(getState().maximized).toEqual(maximized))
    wait.mockRestore()
  })

  it('adds the frame with its code as one step of undo', () => {
    startBuilding('function')
    expect(finishBuilding()).toBe(true)
    expect(currentBoard().frames).toMatchObject([{ mode: '2d', code: expect.stringMatching(/^plot\(/) }])
    expect(steps()).toBe(1)
    undoChange()
    expect(currentBoard().frames).toEqual([])
  })

  it('runs the code later when Python is still loading', async () => {
    setStatus({ state: 'loading', step: 0, of: 3, text: 'Loading Python' })
    startBuilding('vector')
    finishBuilding()
    const [{ id }] = currentBoard().frames
    expect(getState().runs[id]?.status).toBe('working')
    setStatus({ state: 'ready' })
    resumeRuns()
    await vi.waitFor(() => expect(getState().scenes[id]).toEqual([vector]))
  })

  it('writes into the selected frame, below the code that is there', () => {
    startWith(frameOf('a', { code: 'x = 1' }))
    startBuilding('vector')
    expect(building()).toMatchObject({ frameId: 'a', isNewFrame: false })
    finishBuilding()
    expect(frameNow('a')!.code).toMatch(/^x = 1\ndraw\(\[/)
    undoChange()
    expect(frameNow('a')!.code).toBe('x = 1')
  })

  it('takes a new 3D frame for a surface when the selected one is 2D', () => {
    startWith(frameOf('a'))
    startBuilding('surface')
    expect(building().isNewFrame).toBe(true)
    expect(currentBoard().frames.at(-1)!.mode).toBe('3d')
  })

  it('makes a slider for a name in the formula', () => {
    startBuilding('function')
    const field = Object.entries(building().form.values).find(([, text]) => /x/.test(String(text)))![0]
    fill(field, 'k*sin(x)')
    // Nothing is added while a name is not known
    expect(finishBuilding()).toBe(false)
    addSliders(['k'])
    expect(finishBuilding()).toBe(true)
    const [frame] = currentBoard().frames
    expect(frame.parameters).toMatchObject([{ name: 'k' }])
    expect(frame.code).toContain('k*sin(x)')
  })

  it.each([['is', /is cannot be a slider.*already uses/], ['origin', /origin cannot be a slider/]])('stays open for %s, which cannot be a slider', (name, message) => {
    startBuilding('function')
    fill('formula', `${name}*x`)
    addSliders([name])
    expect(getState().notices).toEqual([expect.objectContaining({ kind: 'error', text: expect.stringMatching(message) })])
    expect(finishBuilding()).toBe(false)
    expect(building()).toMatchObject({ sliders: [], form: { values: { formula: `${name}*x` } } })
    fill('formula', '2x')
    expect(getState().notices).toEqual([])
    expect(finishBuilding()).toBe(true)
  })

  it('stays open when the frame has as many sliders as it can', () => {
    const parameters = Array.from({ length: LIMITS.parameters }, (_, index) => ({ name: `k${index}`, value: 1, min: 0, max: 5, step: 1 }))
    startWith(frameOf('a', { parameters }))
    startBuilding('function')
    addSliders(['one'])
    expect(getState().notices).toMatchObject([{ text: 'one cannot be a slider. A frame can have up to 50 sliders.' }])
    expect(building().sliders).toEqual([])
  })

  it.each([['the selected frame', [frameOf('a')]], ['a new frame', []]])('stays open when the board cannot take it into %s', (_, frames) => {
    startWith(...frames)
    startBuilding('function')
    const formula = `x${' + x'.repeat(LIMITS.codeBytes / 4)}`
    fill('formula', formula)
    const { frameId } = building()
    expect(finishBuilding()).toBe(false)
    expect(getState().notices).toMatchObject([{ kind: 'error', text: expect.stringContaining('50 KB') }])
    expect(building()).toMatchObject({ frameId, form: { values: { formula } } })
    expect(frameNow(frameId)).toBeDefined()
    fill('formula', 'x')
    expect(finishBuilding()).toBe(true)
    expect(frameNow(frameId)!.code).toMatch(/plot\('x', /)
  })

  it('shows what the sliders of the frame do while they move', async () => {
    const slider = { name: 'k', value: 1, min: 0, max: 9, step: 1 }
    startWith(frameOf('a', { parameters: [slider] }))
    startBuilding('vector')
    fill('x', 'k + m')
    addSliders(['m'])
    await vi.waitFor(() => expect(getState().preview?.status).toBe('done'))
    dispatch({ type: 'setParameters', id: 'a', parameters: [{ ...slider, value: 7 }] })
    await vi.waitFor(() => expect(vi.mocked(runPython).mock.lastCall![0]).toMatchObject({ code: expect.stringContaining('k + m'), sliders: { k: 7, m: 1 }, draft: false }))
    expect(finishBuilding()).toBe(true)
    expect(frameNow('a')!.parameters).toMatchObject([{ name: 'k', value: 7 }, { name: 'm', value: 1 }])
  })

  it('leaves nothing behind when its frame is deleted', async () => {
    startWith(frameOf('a'))
    startBuilding('vector')
    dispatch({ type: 'deleteFrames', ids: ['a'] })
    expect(useBuilding.getState().building).toBeNull()
    expect(getState().preview).toBeNull()
    undoChange()
    runByUser('a')
    await vi.waitFor(() => expect(getState().runs.a?.status).toBe('done'))
    expect(vi.mocked(runPython).mock.lastCall![0].code).toBe('draw([1, 1])')
  })

  it('opens beside a frame that fills the board and cannot show it', () => {
    startWith(frameOf('a'))
    maximize('a')
    startBuilding('surface')
    expect(getState()).toMatchObject({ maximized: null, selectedId: building().frameId })
  })

  it('goes to another frame, and leaves the first one as it was', () => {
    startWith(frameOf('a', { code: 'a = 1' }), frameOf('b', { code: 'b = 1' }))
    startBuilding('vector')
    expect(building().frameId).toBe('b')
    chooseTarget({ id: 'a' })
    finishBuilding()
    expect(frameNow('b')!.code).toBe('b = 1')
    expect(frameNow('a')!.code).toContain('draw(')
  })

  it('never offers a frame with code from a file that the user has not run', () => {
    startWith(frameOf('a'), frameOf('b'))
    useApp.setState({ foreignIds: new Set(['b']) })
    expect(targetsOf(getState(), { builder: 'vector', way: 'plane' } as never).map(({ id }) => id)).not.toContain('b')
    startBuilding('vector')
    expect(building().isNewFrame).toBe(true)
  })
})

describe('a form for a line of code', () => {
  it('changes only that line', () => {
    startWith(frameOf('a', { code: "# mine\ndraw([1, 2], color='#ff0000')\nprint(1)" }))
    expect(editLine(frameNow('a')!, 2)).toBe(true)
    const field = Object.entries(building().form.values).find(([, text]) => text === '2')![0]
    fill(field, '5')
    finishBuilding()
    expect(frameNow('a')!.code).toBe("# mine\ndraw([1, 5], color='#ff0000')\nprint(1)")
  })

  it('closes with undo, before anything is undone, and redo waits for it', () => {
    startWith(frameOf('a'))
    const code = "draw([1, 2], color='#ff0000')"
    dispatch({ type: 'setCode', id: 'a', code })
    dispatch({ type: 'setCode', id: 'a', code: `${code}\nprint(1)` })
    undoChange()
    expect(frameNow('a')!.code).toBe('draw([1, 1])')
    redoChange()
    const now = frameNow('a')!.code
    expect(editLine(frameNow('a')!, 1)).toBe(true)
    undoChange()
    expect(useBuilding.getState().building).toBeNull()
    expect(frameNow('a')!.code).toBe(now)
    undoChange()
    dispatch({ type: 'setCode', id: 'a', code })
    undoChange()
    expect(frameNow('a')!.code).toBe('draw([1, 1])')
    startBuilding('vector')
    redoChange()
    expect(frameNow('a')!.code).toBe('draw([1, 1])')
    cancelBuilding()
    redoChange()
    expect(frameNow('a')!.code).toBe(code)
  })

  it('does not open for a line that no form can write', () => {
    startWith(frameOf('a', { code: 'for i in range(3): draw([i, 1])' }))
    expect(editLine(frameNow('a')!, 1)).toBe(false)
    expect(useBuilding.getState().building).toBeNull()
  })
})
