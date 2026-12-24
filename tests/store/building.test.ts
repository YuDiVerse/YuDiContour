import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneObject } from '../../src/core/board/scene'
import { runPython } from '../../src/runtime/python'
import { undoChange } from '../../src/store/actions'
import { addSliders, cancelBuilding, changeForm, chooseTarget, editLine, finishBuilding, startBuilding, targetsOf, useBuilding } from '../../src/store/building'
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

  it('does not open for a line that no form can write', () => {
    startWith(frameOf('a', { code: 'for i in range(3): draw([i, 1])' }))
    expect(editLine(frameNow('a')!, 1)).toBe(false)
    expect(useBuilding.getState().building).toBeNull()
  })
})
