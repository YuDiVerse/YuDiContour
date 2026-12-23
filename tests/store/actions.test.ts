import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runPython } from '../../src/runtime/python'
import {
  addFramesOf, clearBoard, currentZoom, dispatch, duplicateFrame, markForeign, maximize, minimize, redoChange, resetZoom,
  runByUser, select, setBoardView, setFrameView, undoChange, zoomBy,
} from '../../src/store/actions'
import { coordinateFrames } from '../../src/store/coordinateFrames'
import { currentBoard, useApp } from '../../src/store/state'
import { frameNow, frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', () => ({ isPythonReady: () => true, runPython: vi.fn(async () => ({ ok: true })) }))
const runs = vi.mocked(runPython)
const settled = () => vi.waitFor(() => expect(Object.values(useApp.getState().runs).some(({ status }) => status === 'working')).toBe(false))
const pause = () => new Promise(resolve => setTimeout(resolve, 60))
const { getState } = useApp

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
    const code = `${frameNow('a')!.code}\ndraw([1, 2])`
    dispatch({ type: 'setCode', id: 'a', code })
    dispatch({ type: 'setMode', id: 'a', mode: '3d' })
    expect(frameNow('a')).toMatchObject({ mode: '3d', code: expect.stringContaining('draw([1, 2])') })
    undoChange()
    expect(frameNow('a')).toMatchObject({ mode: '2d', code })
  })
})

describe('running', () => {
  it('runs after a slider moved, but not while the user types', async () => {
    dispatch({ type: 'setCode', id: 'a', code: `${frameNow('a')!.code}\nx = 1` })
    await pause()
    expect(runs).not.toHaveBeenCalled()
    dispatch({ type: 'setParameters', id: 'a', parameters: [{ name: 't1', value: 2 }] })
    await vi.waitFor(() => expect(runs).toHaveBeenCalledOnce())
    expect(runs.mock.calls[0][0]).toContain('t1 = 2')
  })

  it('does not run the code of a file before the user does', async () => {
    addFramesOf({ ...currentBoard(), frames: [frameOf('x', { code: 'one' }), frameOf('y', { code: 'two' })] })
    const [x, y] = currentBoard().frames.slice(2)
    expect([x.id, y.id]).not.toContain('x')
    // Neither a slider, nor a copy, nor undo and redo may start it
    dispatch({ type: 'setParameters', id: x.id, parameters: [{ name: 't1', value: 2 }] })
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
    expect(runs.mock.calls.map(([code]) => code)).toEqual(expect.arrayContaining([expect.stringContaining('one'), 'two']))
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

describe('looking around', () => {
  it('is not a step of undo', () => {
    const steps = getState().history.past.length
    setBoardView({ x: 3, y: 4, zoom: 9999 })
    setFrameView('a', { x: 1, y: 2, zoom: 2 })
    expect(currentBoard().view).toEqual({ x: 3, y: 4, zoom: 500 })
    expect(frameNow('a')!.view).toEqual({ x: 1, y: 2, zoom: 2 })
    expect(getState().history.past).toHaveLength(steps)
  })

  it('zooms the board and stops at the limits', () => {
    zoomBy(1.2)
    expect(currentZoom(getState())).toEqual({ zoom: 60, limits: [5, 500] })
    zoomBy(1e-9)
    expect(currentZoom(getState()).zoom).toBe(5)
    resetZoom()
    expect(currentZoom(getState()).zoom).toBe(50)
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
    window.innerWidth = 1500
    window.innerHeight = 1000
    maximize('a')
    expect(getState().maximized!.view.zoom).toBeCloseTo(100, 10)
  })

  it('moves the camera of a maximized 3D frame towards its target', () => {
    dispatch({ type: 'setMode', id: 'a', mode: '3d' })
    maximize('a')
    expect(currentZoom(getState()).zoom).toBeCloseTo(1, 12)
    zoomBy(2)
    expect(frameNow('a')!.camera).toEqual({ target: [0, 0, 0], position: [2.5, 2.5, 2.5] })
    expect(currentZoom(getState()).zoom).toBeCloseTo(2, 12)
    zoomBy(1e9)
    expect(currentZoom(getState()).zoom).toBeCloseTo(50, 9)
    resetZoom()
    expect(frameNow('a')!.camera.position).toEqual([5, 5, 5])
  })
})

describe('frames for the old drawing code', () => {
  it('stay the same objects when they do not change', () => {
    const before = coordinateFrames(getState())
    select('a')
    expect(coordinateFrames(getState())).toBe(before)
    dispatch({ type: 'changeFrame', id: 'a', changes: { gridStep: 2 } })
    const after = coordinateFrames(getState())
    expect(after[0]).not.toBe(before[0])
    expect(after[0].viewport.gridStep).toBe(2)
    expect(after[1]).toBe(before[1])
  })

  it('knows a 3D view on the board from a 3D frame inside it', () => {
    dispatch({ type: 'setMode', id: 'a', mode: '3d' })
    dispatch({ type: 'addFrames', frames: [frameOf('inner', { parentId: 'a', mode: '3d', origin: [1, 2, 3] })] })
    const [outer, , inner] = coordinateFrames(getState())
    expect(outer.frameType).toBe('3d-viewport')
    expect(outer.viewport.camera3D).toMatchObject({ position: [5, 5, 5], up: [0, 1, 0] })
    expect(inner).toMatchObject({ frameType: '3d', parentFrameId: 'a', origin3D: [1, 2, 3] })
  })
})
