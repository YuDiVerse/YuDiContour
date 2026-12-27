import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIMITS } from '../../src/core/board/limits'
import { withRanges } from '../../src/core/board/place'
import type { Frame } from '../../src/core/board/schema'
import { apply } from '../../src/core/math/affine'
import { distance, type Vec2 } from '../../src/core/math/vec'
import { runPython, type RunResult } from '../../src/runtime/python'
import type { SceneObject } from '../../src/core/board/scene'
import { previewCode } from '../../src/store/runner'
import {
  addFramesOf, clearBoard, dispatch, duplicateFrame, goToLine, markForeign, redoChange, runByUser, select, undoChange,
} from '../../src/store/actions'
import { areaSize, setAreaSize } from '../../src/store/area'
import { layoutIn } from '../../src/store/layout'
import { currentZoom, fitAll, lookBy, maximize, minimize, setBoardView, setFrameView, zoomBy } from '../../src/store/looking'
import { currentBoard, useApp } from '../../src/store/state'
import { useUi } from '../../src/store/ui'
import { chosenFrame } from '../../src/features/board/running'
import { done, failed } from './fakePython'
import { frameNow, frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)
const runs = vi.mocked(runPython)
const settled = () => vi.waitFor(() => expect(Object.values(useApp.getState().runs).some(({ status }) => status === 'working')).toBe(false))
const pause = () => new Promise(resolve => setTimeout(resolve, 60))
const { getState } = useApp
const slide = (value: number) => dispatch({ type: 'setParameters', id: 'a', parameters: [{ name: 't1', value, min: -10, max: 10, step: 1 }] })

beforeEach(async () => {
  startWith(frameOf('a'), frameOf('b'))
  await pause()
  runs.mockClear()
})

describe('changes', () => {
  it('tells the user why a change is not possible, until the next change that is', () => {
    expect(dispatch({ type: 'changeFrame', id: 'a', changes: { origin: [1e300, 0, 0] } })).toBe(false)
    expect(getState().notices).toEqual([expect.objectContaining({ key: 'change', kind: 'error', text: expect.stringContaining('origin') })])
    dispatch({ type: 'changeFrame', id: 'a', changes: { origin: [1, 0, 0] } })
    expect(getState().notices).toEqual([])
  })

  it('forgets what belongs to a deleted frame, and undo brings the frame back', async () => {
    runByUser('b')
    await settled()
    dispatch({ type: 'deleteFrames', ids: ['b'] })
    expect(getState()).toMatchObject({ selectedId: null, scenes: {}, runs: {} })
    undoChange()
    expect(frameNow('b')).toBeDefined()
    // Its code has finished before, so its picture comes back too
    await vi.waitFor(() => expect(getState().scenes.b).toBeDefined())
    redoChange()
    expect(frameNow('b')).toBeUndefined()
  })

  it('clears the board in one step', () => {
    clearBoard()
    expect(currentBoard().frames).toEqual([])
    undoChange()
    expect(currentBoard().frames.map(({ id }) => id)).toEqual(['a', 'b'])
  })

  it('keeps the code when the mode changes there and back', () => {
    const code = 'draw([1, 2])  # mine'
    dispatch({ type: 'setCode', id: 'a', code })
    dispatch({ type: 'setMode', id: 'a', mode: '3d' })
    expect(frameNow('a')).toMatchObject({ mode: '3d', code: expect.stringContaining('draw([1, 2])') })
    undoChange()
    expect(frameNow('a')).toMatchObject({ mode: '2d', code })
  })
})

describe('running', () => {
  it('runs again after a slider moved when the code has finished before, but not while the user types', async () => {
    dispatch({ type: 'setCode', id: 'a', code: 'x = 1' })
    slide(2)
    await pause()
    expect(runs).not.toHaveBeenCalled()
    runByUser('a')
    await settled()
    slide(3)
    await vi.waitFor(() => expect(runs).toHaveBeenCalledTimes(2))
    expect(runs.mock.calls[1][0]).toMatchObject({ code: 'x = 1', sliders: { t1: 3 } })
  })

  it('runs again after an error, because a new parameter can be what was missing', async () => {
    runs.mockResolvedValueOnce(failed('t1 is not defined'))
    runByUser('a')
    await vi.waitFor(() => expect(getState().runs.a.status).toBe('failed'))
    slide(1)
    await vi.waitFor(() => expect(runs).toHaveBeenCalledTimes(2))
  })

  it('runs again after the base vectors changed only when the code uses them', async () => {
    for (const [id, code] of [['a', 'draw([1, 1])'], ['b', 'draw(base_i)']]) {
      dispatch({ type: 'setCode', id, code })
      runByUser(id)
    }
    await settled()
    runs.mockClear()
    for (const id of ['a', 'b']) dispatch({ type: 'changeFrame', id, changes: { basis: [[2, 0, 0], [0, 1, 0], [0, 0, 1]] } })
    await vi.waitFor(() => expect(runs).toHaveBeenCalled())
    await pause()
    expect(runs.mock.calls.map(([{ frame, axes }]) => [frame, axes.basis])).toEqual([['b', [[2, 0], [0, 1]]]])
  })

  it('empties the picture when undo takes the code away', async () => {
    startWith(frameOf('a', { code: '' }))
    dispatch({ type: 'setCode', id: 'a', code: 'draw([1, 1])' })
    runByUser('a')
    await vi.waitFor(() => expect(getState().scenes.a).toBeDefined())
    undoChange()
    expect(getState().scenes).toEqual({})
  })

  it('tries code out without changing the board, and goes back', async () => {
    const vector: SceneObject = { type: 'vector', start: [0, 0], end: [1, 1], color: '#ff0000' }
    const board = currentBoard()
    runs.mockResolvedValueOnce(done([vector]))
    previewCode('a', { code: 'draw([1, 1])\ndraw([2, 2])', sliders: [] })
    await vi.waitFor(() => expect(getState().preview).toEqual({ id: 'a', status: 'done', warnings: [] }))
    // The user types on. What cannot be read yet leaves the last picture
    runs.mockResolvedValueOnce(failed('cannot be read'))
    previewCode('a', { code: 'draw(', sliders: [] })
    await vi.waitFor(() => expect(getState().preview).toEqual({ id: 'a', status: 'failed', message: 'cannot be read' }))
    expect(getState().scenes.a).toEqual([vector])
    expect(getState().runs).toEqual({})
    expect(currentBoard()).toBe(board)
    // This frame never ran, so it has no picture of its own
    previewCode('a', null)
    expect(getState()).toMatchObject({ preview: null, scenes: {} })
  })

  it('brings back what a frame showed before the user tried something, also when its code may not run', async () => {
    const [mine, other]: SceneObject[] = [2, 3].map(end => ({ type: 'vector', start: [0, 0], end: [end, 1], color: '#ff0000' }))
    runs.mockResolvedValueOnce(done([mine], { output: 'hello' }))
    runByUser('a')
    await settled()
    dispatch({ type: 'setCode', id: 'a', code: 'while True: pass' })
    const before = getState()
    runs.mockClear()
    runs.mockResolvedValueOnce(done([other], { output: 'other' }))
    previewCode('a', { code: 'draw([3, 1])', sliders: [] })
    await vi.waitFor(() => expect(getState().scenes.a).toEqual([other]))
    previewCode('a', null)
    const { scenes, runs: results, drawnBy, preview } = getState()
    expect({ scenes, results, drawnBy, preview }).toEqual({ scenes: before.scenes, results: before.runs, drawnBy: before.drawnBy, preview: null })
    expect(scenes.a).toEqual([mine])
    await pause()
    expect(runs.mock.calls.map(([{ code }]) => code)).toEqual(['draw([3, 1])'])
  })

  it('goes back to the error of a run that ended while the user tried something', async () => {
    let finish = (_: RunResult) => {}
    runs.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    runByUser('a')
    previewCode('a', { code: 'draw([3, 1])', sliders: [] })
    finish(failed('mine'))
    await vi.waitFor(() => expect(getState().preview?.status).toBe('done'))
    previewCode('a', null)
    expect(getState().runs.a).toMatchObject({ status: 'failed', error: { message: 'mine' } })
    expect(getState().scenes).toEqual({})
  })

  it('does not run the code of a file before the user does', async () => {
    addFramesOf({ ...currentBoard(), frames: [frameOf('x', { code: 'one' }), frameOf('y', { code: 'two' })] })
    const [x, y] = currentBoard().frames.slice(2)
    expect([x.id, y.id]).not.toContain('x')
    // Neither a slider, nor a copy, nor undo and redo may start it
    dispatch({ type: 'setParameters', id: x.id, parameters: [{ name: 't1', value: 2, min: -100, max: 100, step: 0.1 }] })
    duplicateFrame(x.id)
    undoChange()
    undoChange()
    redoChange()
    redoChange()
    await pause()
    expect(runs).not.toHaveBeenCalled()

    const foreign = getState().notices.find(({ key }) => key === 'foreign')!
    foreign.action!.run()
    await settled()
    expect(runs.mock.calls.map(([{ code }]) => code)).toEqual(expect.arrayContaining(['one', 'two']))
    expect(getState().notices).toEqual([])
    expect(getState().foreignIds.size).toBe(0)
  })

  it('closes the message when the last foreign frame has run', () => {
    markForeign(['a', 'b'])
    runByUser('a')
    expect(getState().notices).toHaveLength(1)
    runByUser('b')
    expect(getState().notices).toEqual([])
  })
})

describe('copies', () => {
  it('copies the frames inside too, and selects the copy', () => {
    dispatch({ type: 'addFrames', frames: [frameOf('inner', { parentId: 'a' })] })
    duplicateFrame('a')
    const [copy, innerCopy] = currentBoard().frames.slice(3)
    expect(getState().selectedId).toBe(copy.id)
    expect(copy.origin).toEqual([1, -1, 0])
    expect(innerCopy.parentId).toBe(copy.id)
  })
})

describe('a frame that fills the board', () => {
  beforeEach(() => {
    dispatch({ type: 'addFrames', frames: [frameOf('inner', { parentId: 'a' })] })
    maximize('a')
  })

  it('stays when the user selects what is inside of it, or nothing', () => {
    for (const id of ['inner', null, 'a']) {
      select(id)
      expect(getState()).toMatchObject({ selectedId: id, maximized: { id: 'a' } })
      expect(chosenFrame(getState())?.id).toBe(id ?? 'a')
    }
  })

  it('is left when the user selects another one', () => {
    select('b')
    expect(getState()).toMatchObject({ selectedId: 'b', maximized: null })
    expect(chosenFrame(getState())?.id).toBe('b')
  })

  it('is left for a line of code of another one', () => {
    goToLine('b', 3)
    expect(getState()).toMatchObject({ selectedId: 'b', maximized: null })
    expect(useUi.getState()).toMatchObject({ isPanelOpen: true, tab: 'code', goTo: { id: 'b', line: 3 } })
  })
})

describe('looking around', () => {
  it('is not a step of undo', () => {
    const steps = getState().history.past.length
    setBoardView({ x: 3, y: 4, zoom: 1e9 })
    setFrameView('a', { x: 1, y: 2, zoom: 2 })
    expect(currentBoard().view).toEqual({ x: 3, y: 4, zoom: 1e6 })
    expect(frameNow('a')!.view).toEqual({ x: 1, y: 2, zoom: 2 })
    expect(getState().history.past).toHaveLength(steps)
  })

  it('zooms the board and stops at the limits', () => {
    zoomBy(1.2)
    expect(currentZoom(getState())).toEqual({ zoom: 60, limits: [1e-6, 1e6] })
    zoomBy(1e-9)
    expect(currentZoom(getState()).zoom).toBe(1e-6)
  })

  it('shows all frames, and small ones as large as a new one', () => {
    setAreaSize({ width: 1000, height: 1000 })
    startWith(frameOf('a', { bounds: { x: 100, y: 100, width: 2, height: 2 } }))
    fitAll(false)
    expect(currentBoard().view).toEqual({ x: 101, y: 101, zoom: 220 })
    startWith(frameOf('a', { bounds: { x: 100, y: 100, width: 6, height: 5 } }))
    fitAll(false)
    expect(currentBoard().view.zoom).toBe(100)
    startWith(frameOf('a', { bounds: { x: 100, y: 100, width: 2, height: 2 } }))
    dispatch({ type: 'addFrames', frames: [frameOf('b', { bounds: { x: 0, y: 0, width: 2, height: 2 } })] })
    fitAll(false)
    // 102 units on 1000 pixels, of which 60 are free on each side
    expect(currentBoard().view).toEqual({ x: 51, y: 51, zoom: 880 / 102 })
  })

  it('zooms a maximized frame, and its zoom on the board by the same factor', () => {
    maximize('a')
    const { zoom } = currentZoom(getState())
    zoomBy(0.5)
    expect(currentZoom(getState()).zoom).toBeCloseTo(zoom / 2, 10)
    expect(frameNow('a')!.view.zoom).toBeCloseTo(0.5, 10)
    expect(currentBoard().view.zoom).toBe(50)
    minimize()
    expect(getState().maximized).toBeNull()
  })

  it('shows a frame as large as the window lets it', () => {
    // The frame has 10 units, which are 500 pixels
    setAreaSize({ width: 1500, height: 1000 })
    maximize('a')
    expect(getState().maximized!.view.zoom).toBeCloseTo(100, 10)
  })

  /** Where a point of the frame `a` is on the screen, when it fills the window. */
  const onScreen = (point: Vec2) => apply(layoutIn(getState(), 'maximized', areaSize()).frames[0].toScreen, point)
  const arrow = (start: Vec2, end: Vec2): SceneObject => ({ type: 'vector', start, end, color: '#ff0000' })
  const show = (...scene: SceneObject[]) => useApp.setState({ scenes: { a: scene } })

  it('shows everything in a frame that fills the window, whatever its base vectors are', () => {
    setAreaSize({ width: 1200, height: 800 })
    for (const basis of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0.01, 0, 0], [0, 50, 0], [0, 0, 1]], [[0, 2, 0], [-1, 1, 0], [0, 0, 1]]] as Frame['basis'][]) {
      startWith(frameOf('a', { basis }))
      maximize('a')
      show(arrow([1000, 20], [1400, 30]), { type: 'curve', source: 'drawn', endless: true, dimension: 2, color: '#ff0000', points: Float64Array.of(-1e5, 0, 1e5, 0), ends: Uint32Array.of(2) })
      fitAll()
      const corners = ([[1000, 20], [1400, 20], [1400, 30], [1000, 30]] as Vec2[]).map(onScreen)
      const [left, right, top, bottom] = [Math.min(...corners.map(([x]) => x)), Math.max(...corners.map(([x]) => x)), Math.min(...corners.map(([, y]) => y)), Math.max(...corners.map(([, y]) => y))]
      expect([left, 1200 - right].every(free => free >= 0) && [top, 800 - bottom].every(free => free >= 0)).toBe(true)
      expect([(left + right) / 2, (top + bottom) / 2]).toEqual([expect.closeTo(600, 6), expect.closeTo(400, 6)])
    }
  })

  it('shows 12 units of a graph alone, and the ranges of a frame with a scale for each axis', () => {
    setAreaSize({ width: 1200, height: 800 })
    startWith(frameOf('a', { view: { x: 7, y: 7, zoom: 3 } }))
    maximize('a')
    show({ type: 'curve', source: 'plot', dimension: 2, color: '#ff0000', points: Float64Array.of(-1e5, 0, 1e5, 9), ends: Uint32Array.of(2) })
    fitAll()
    expect(getState().maximized!.view).toEqual({ x: 0, y: 0, zoom: 100 })
    startWith(withRanges(frameOf('a'), [1900, 2000], [0, 1e6]))
    maximize('a')
    show()
    fitAll()
    expect([...onScreen([1900, 0]), ...onScreen([2000, 1e6])]).toEqual([200, 800, 1000, 0].map(value => expect.closeTo(value, 6) as number))
  })

  it('looks to the right and up in a frame, whatever its base vectors are', () => {
    startWith(frameOf('a', { basis: [[0, 2, 0], [-1, 0, 0], [0, 0, 1]] }))
    maximize('a')
    const [x, y] = onScreen([1, 1])
    lookBy(30, 20)
    expect(onScreen([1, 1])).toEqual([expect.closeTo(x - 30, 8), expect.closeTo(y + 20, 8)])
  })

  it('moves the camera of a maximized 3D frame towards its target', () => {
    dispatch({ type: 'setMode', id: 'a', mode: '3d' })
    maximize('a')
    expect(currentZoom(getState()).zoom).toBeCloseTo(1, 12)
    zoomBy(2)
    expect(frameNow('a')!.camera).toEqual({ target: [0, 0, 0], position: [6, 3.5, 4] })
    expect(currentZoom(getState()).zoom).toBeCloseTo(2, 12)
    zoomBy(1e12)
    const { position, target } = frameNow('a')!.camera
    expect(distance(position, target)).toBeCloseTo(LIMITS.cameraDistance[0], 12)
    fitAll()
    expect(currentZoom(getState()).zoom).toBeLessThan(10)
  })
})
