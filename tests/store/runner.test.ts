import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layoutOf } from '../../src/core/board/layout'
import type { CurveObject, Scene, SceneObject } from '../../src/core/board/scene'
import type { RunResult } from '../../src/runtime/python'
import { clearBoard, dispatch, runByUser, select } from '../../src/store/actions'
import { setBoardView } from '../../src/store/looking'
import { scenesFor, stopRun, valuesOf, watchViews } from '../../src/store/runner'
import { seenIn, seenInPicture } from '../../src/store/seen'
import { useApp, type Run } from '../../src/store/state'
import { done, failed, python, setStatus, stopped } from './fakePython'
import { frameNow, frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)

const { getState } = useApp
const runs = python.runPython
const status = (id: string) => getState().runs[id]?.status
const vector: SceneObject = { type: 'vector', start: [0, 0], end: [1, 1], color: '#ff0000' }
const curve: CurveObject = { type: 'curve', source: 'plot', dimension: 2, color: '#ff0000', points: Float64Array.of(0, 0, 1, 1), ends: Uint32Array.of(2) }
const isDone = (id = 'a') => vi.waitFor(() => expect(status(id)).toBe('done'))
const move = (value: number) => dispatch({ type: 'setParameters', id: 'a', parameters: [{ name: 't1', value, min: -10, max: 10, step: 1 }] })
const ranOnce = async (id = 'a') => { runByUser(id); await vi.waitFor(() => expect(getState().runs[id]?.status).toBe('done')); useApp.setState({ runs: {} }); runs.mockClear() }

/** The next run waits until the test gives its result. */
function hold() {
  let finish: (result: RunResult) => void = () => {}
  runs.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  return (result: RunResult = done()) => finish(result)
}

watchViews()
beforeEach(async () => {
  runs.mockReset().mockImplementation(async () => done())
  python.samplePython.mockReset().mockResolvedValue(null)
  setStatus({ state: 'ready' })
  startWith(frameOf('a'))
})

describe('a run', () => {
  it('gives Python the code, the sliders and the view, and shows the scene', async () => {
    const scene: Scene = [vector, { type: 'formula', formula: 'x', position: [0, 0], color: '#ffffff' }]
    runs.mockResolvedValue(done(scene, { output: 'hello' }))
    dispatch({ type: 'setCode', id: 'a', code: 'draw([1, 1])' })
    runByUser('a')
    expect(status('a')).toBe('working')
    await isDone()
    expect(runs).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      frame: 'a', code: 'draw([1, 1])', sliders: {}, axes: { origin: [0, 0], basis: [[1, 0], [0, 1]] }, draft: false, view: { mode: '2d', seen: expect.anything() },
    }), expect.any(Function))
    expect(getState().scenes.a).toBe(scene)
    expect(getState().runs.a).toEqual({ status: 'done', warnings: [], output: 'hello' })
  })

  it('shows the error, and keeps the last picture that worked', async () => {
    runs.mockResolvedValueOnce(done([vector]))
    runByUser('a')
    await isDone()
    runs.mockResolvedValueOnce(failed('ZeroDivisionError', 3))
    runByUser('a')
    await vi.waitFor(() => expect(getState().runs.a).toMatchObject({ status: 'failed', error: { message: 'ZeroDivisionError', line: 3 } }))
    expect(getState().scenes.a).toEqual([vector])
  })

  it('waits until Python is ready', async () => {
    setStatus({ state: 'loading', step: 0, of: 3, text: 'Loading Python' })
    runByUser('a')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(runs).not.toHaveBeenCalled()
  })

  it('does not bring back the picture of a frame that was deleted while it ran', async () => {
    const finish = hold()
    runByUser('a')
    await vi.waitFor(() => expect(runs).toHaveBeenCalled())
    dispatch({ type: 'deleteFrames', ids: ['a'] })
    finish(done([vector]))
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(frameNow('a')).toBeUndefined()
    expect(getState()).toMatchObject({ scenes: {}, runs: {} })
  })

  it('keeps the last picture when the user stops it', async () => {
    runs.mockResolvedValueOnce(done([vector]))
    runByUser('a')
    await isDone()
    const finish = hold()
    runByUser('a')
    await vi.waitFor(() => expect(runs).toHaveBeenCalledTimes(2))
    python.stopPython.mockImplementation(() => finish(stopped()))
    stopRun('a')
    await vi.waitFor(() => expect(getState().runs.a).toEqual({ status: 'stopped', message: 'Stopped' }))
    expect(getState().scenes.a).toEqual([vector])
  })

  it('keeps the last picture when the board would draw too much, and says so', async () => {
    startWith(frameOf('a'), frameOf('b'))
    const dots = (count: number): Scene => [{ type: 'points', color: '#000000', dimension: 2, size: 1, points: new Float64Array(2 * count) }]
    const run = async (id: string, count: number) => {
      const scene = dots(count)
      runs.mockResolvedValueOnce(done(scene))
      runByUser(id)
      await vi.waitFor(() => expect(['done', 'failed']).toContain(status(id)))
      return scene
    }
    const first = await run('a', 400_000)
    const kept = await run('b', 500_000)
    await run('b', 600_001)
    expect(getState().runs.b).toMatchObject({ status: 'failed', error: { message: expect.stringMatching(/together can draw 1,000,000 points.*1,000,001/), line: null } })
    expect(getState().scenes.a).toBe(first)
    expect(getState().scenes.b).toBe(kept)
    // Without the other frame there is room
    dispatch({ type: 'deleteFrames', ids: ['a'] })
    const next = await run('b', 600_001)
    expect(getState().scenes.b).toBe(next)
  })

  it('tells which package is loading, and shows a long run that the user did not start', async () => {
    await ranOnce()
    const finish = hold()
    move(1)
    await vi.waitFor(() => expect(runs).toHaveBeenCalled())
    const onProgress = runs.mock.lastCall![1]!
    onProgress(null)
    expect(status('a')).toBeUndefined()
    onProgress('Loading scipy')
    expect(getState().runs.a).toEqual({ status: 'working', text: 'Loading scipy' })
    finish()
    await isDone()
  })
})

describe('what a run leaves in its variables', () => {
  const names = [{ name: 'a', about: 'array, 3 × 2' }]
  const again = async (result: RunResult) => {
    runs.mockResolvedValueOnce(result)
    runByUser('a')
    expect(status('a')).toBe('working')
    await vi.waitFor(() => expect(status('a')).not.toBe('working'))
  }

  it('stays after a mistake and while a slider moves, and goes with its code or its frame', async () => {
    await again(done([], { names }))
    expect(valuesOf('a')).toBe(names)
    await again(failed('NameError'))
    move(3)
    await vi.waitFor(() => expect(runs).toHaveBeenCalledWith(expect.objectContaining({ draft: true }), expect.any(Function)))
    expect(valuesOf('a')).toBe(names)
    dispatch({ type: 'setCode', id: 'a', code: '' })
    runByUser('a')
    expect(valuesOf('a')).toEqual([])

    dispatch({ type: 'setCode', id: 'a', code: 'a = 1' })
    await again(done([], { names: [] }))
    expect(valuesOf('a')).toEqual([])
    await again(done([], { names }))
    startWith(frameOf('a'))
    expect(valuesOf('a')).toEqual([])
  })
})

describe('warnings', () => {
  it.each([
    ['a 2D frame', frameOf('b'), [vector], [], []],
    ['a frame that draws nothing', frameOf('b'), [], [], [/did not draw anything/]],
    ['a plot that shows nothing', frameOf('b'), [], ['Line 1: why'], [/Line 1/]],
    ['a 3D frame inside another', frameOf('b', { mode: '3d', parentId: 'outer' }), [vector], [], []],
    ['a 3D frame on the board', frameOf('b', { mode: '3d' }), [vector], ['Line 1: why'], [/Line 1/]],
  ])('are right for %s', async (_, frame, scene, warnings, expected) => {
    startWith(frameOf('outer', { mode: '3d' }), frame)
    runs.mockResolvedValue(done(scene, { warnings }))
    runByUser('b')
    await isDone('b')
    expect(getState().runs.b).toMatchObject({ warnings: expected.map(text => expect.stringMatching(text)) })
  })
})

describe('a slider', () => {
  const values = () => runs.mock.calls.map(([{ sliders, draft }]) => [sliders.t1, draft])

  it('runs only the newest position that came while Python was busy, and draws it well at the end', async () => {
    await ranOnce()
    const finish = hold()
    move(1)
    await vi.waitFor(() => expect(values()).toEqual([[1, true]]))
    for (let value = 2; value <= 9; value++) move(value)
    finish()
    await vi.waitFor(() => expect(values()).toEqual([[1, true], [9, true]]))
    await vi.waitFor(() => expect(values()).toEqual([[1, true], [9, true], [9, false]]))
  })

  it('draws the other frames once', async () => {
    startWith(frameOf('a'), frameOf('b'))
    await ranOnce()
    move(1)
    await vi.waitFor(() => expect(values()).toHaveLength(2))
    expect(runs.mock.calls.every(([{ frame }]) => frame === 'a')).toBe(true)
  })
})

describe('another view', () => {
  const zoom = (factor: number) => setBoardView({ ...getState().history.board.view, zoom: 50 * factor })
  const pause = () => new Promise(resolve => setTimeout(resolve, 150))
  const start = async (scene: Scene) => {
    runs.mockResolvedValue(done(scene))
    runByUser('a')
    await isDone()
    await pause()
    runs.mockClear()
  }

  it('samples the curves again after a zoom, without running the code', async () => {
    await start([vector, curve])
    const finer = { ...curve, points: Float64Array.of(0, 0, 0.5, 0.5, 1, 1), ends: Uint32Array.of(3) }
    python.samplePython.mockResolvedValue({ type: 'sampled', id: 1, objects: [{ index: 1, object: finer }], warnings: ['new'] })
    zoom(1.1)
    await pause()
    expect(python.samplePython).not.toHaveBeenCalled()
    zoom(3)
    await vi.waitFor(() => expect(getState().scenes.a).toEqual([vector, finer]))
    expect(getState().runs.a).toMatchObject({ status: 'done', warnings: ['new'] })
    expect(runs).not.toHaveBeenCalled()
  })

  it('keeps curves that would be too much for the board, and tries the finer ones again', async () => {
    startWith(frameOf('a'), frameOf('b'))
    runs.mockResolvedValue(done([{ type: 'points', color: '#000000', dimension: 2, size: 1, points: new Float64Array(2 * 999_997) }]))
    runByUser('b')
    await isDone('b')
    await start([curve])
    const finer = { ...curve, points: new Float64Array(8), ends: Uint32Array.of(4) }
    python.samplePython.mockResolvedValue({ type: 'sampled', id: 1, objects: [{ index: 0, object: finer }], warnings: [] })
    const warnings = () => (getState().runs.a as Extract<Run, { status: 'done' }>).warnings
    zoom(3)
    await vi.waitFor(() => expect(warnings()).toEqual([expect.stringMatching(/as they were before you moved.*1,000,001/)]))
    expect(getState().scenes.a).toEqual([curve])
    // It waits for a change, and does not ask Python all the time
    await pause()
    expect(python.samplePython).toHaveBeenCalledOnce()
    dispatch({ type: 'deleteFrames', ids: ['b'] })
    await vi.waitFor(() => expect(getState().scenes.a).toEqual([finer]))
    expect(warnings()).toEqual([])
    await pause()
    expect(python.samplePython).toHaveBeenCalledTimes(2)
    expect(runs).not.toHaveBeenCalled()
  })

  it('takes the warning about such curves away when the view is back', async () => {
    startWith(frameOf('a'), frameOf('b'))
    runs.mockResolvedValue(done([{ type: 'points', color: '#000000', dimension: 2, size: 1, points: new Float64Array(2 * 999_997) }]))
    runByUser('b')
    await isDone('b')
    await start([curve])
    python.samplePython.mockResolvedValueOnce({ type: 'sampled', id: 1, objects: [{ index: 0, object: { ...curve, points: new Float64Array(8), ends: Uint32Array.of(4) } }], warnings: [] })
    python.samplePython.mockResolvedValueOnce({ type: 'sampled', id: 2, objects: [{ index: 0, object: curve }], warnings: [] })
    zoom(3)
    await vi.waitFor(() => expect(getState().runs.a).toMatchObject({ warnings: [expect.any(String)] }))
    zoom(1)
    await vi.waitFor(() => expect(getState().runs.a).toMatchObject({ warnings: [] }))
  })

  it('runs the code when the functions are gone', async () => {
    await start([curve])
    zoom(3)
    await vi.waitFor(() => expect(runs).toHaveBeenCalledOnce())
  })

  it('never starts code again that was stopped, or that was changed since its run', async () => {
    await start([curve])
    dispatch({ type: 'setCode', id: 'a', code: 'plot(' })
    zoom(3)
    await pause()
    expect(python.samplePython).toHaveBeenCalledOnce()
    expect(runs).not.toHaveBeenCalled()

    runs.mockResolvedValue(stopped())
    runByUser('a')
    await vi.waitFor(() => expect(status('a')).toBe('stopped'))
    runs.mockClear()
    zoom(9)
    await pause()
    expect(python.samplePython).toHaveBeenCalledOnce()
    expect(runs).not.toHaveBeenCalled()
  })

  it('knows the view of a 3D frame inside a 2D frame', async () => {
    dispatch({ type: 'addFrames', frames: [frameOf('b', { mode: '3d', parentId: 'a' })] })
    runByUser('b')
    await isDone('b')
    expect(runs.mock.calls[0][0].view.mode).toBe('3d')
  })

  it('samples the curves of the selected frame first, and those that nobody sees when they get visible', async () => {
    startWith(...['a', 'b', 'c'].map((id, index) => frameOf(id, { bounds: { x: index === 1 ? 1e4 : index, y: 0, width: 1, height: 2 } })))
    for (const id of ['a', 'b', 'c']) {
      runs.mockResolvedValue(done([curve]))
      runByUser(id)
      await isDone(id)
    }
    await pause()
    python.samplePython.mockReset().mockResolvedValue({ type: 'sampled', id: 1, objects: [], warnings: [] })
    select('c')
    zoom(3)
    await pause()
    const order = () => python.samplePython.mock.calls.map(([{ frame }]) => frame)
    expect(order()).toEqual(['c', 'a'])
    setBoardView({ x: 1e4, y: 0, zoom: 150 })
    await vi.waitFor(() => expect(order()).toEqual(['c', 'a', 'b']))
  })

  it('does nothing for pictures that do not depend on the view', async () => {
    await start([vector])
    zoom(3)
    await pause()
    expect(python.samplePython).not.toHaveBeenCalled()
  })

  it('samples the curves for a picture that shows more than the window, and leaves the ones on the screen', async () => {
    startWith(frameOf('a', { bounds: { x: -100, y: -5, width: 200, height: 10 } }))
    await start([vector, curve])
    const { scenes, history: { board: { frames } } } = getState()
    const whole = seenInPicture(layoutOf(frames, { x: 0, y: 0, zoom: 5 }, { width: 1000, height: 50 }), frames)
    // The window shows less than the 200 units, and the picture shows them all in 1000 pixels
    expect(whole.get('a')).toMatchObject({ mode: '2d', seen: { visible: { min: [0, 0], max: [1000, 50] }, toScreen: { origin: [500, 25] } } })
    const longer = { ...curve, points: Float64Array.of(-100, 0, 100, 1) }
    python.samplePython.mockResolvedValue({ type: 'sampled', id: 1, objects: [{ index: 1, object: longer }], warnings: ['new'] })
    expect((await scenesFor(whole)).scenes).toEqual({ a: [vector, longer] })
    expect(python.samplePython).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ frame: 'a', view: whole.get('a'), isExport: true }))
    expect(getState().scenes).toBe(scenes)
    expect(getState().runs.a).toMatchObject({ warnings: [] })
  })

  it('runs the code for a picture when the functions are gone, and leaves the screen alone', async () => {
    await start([curve])
    const { frames } = getState().history.board
    const large = seenInPicture(layoutOf(frames, { x: 0, y: 0, zoom: 500 }, { width: 5000, height: 5000 }), frames)
    const longer = { ...curve, points: Float64Array.of(-100, 0, 100, 1) }
    runs.mockResolvedValue(done([longer]))
    const { scenes } = getState()
    expect((await scenesFor(large)).scenes).toEqual({ a: [longer] })
    expect(runs.mock.calls.map(([{ view }]) => view)).toEqual([large.get('a')])
    // Another scene would be saved, and that makes the next picture
    expect(getState().scenes).toBe(scenes)
    await new Promise(resolve => setTimeout(resolve, 250))
    expect(runs).toHaveBeenCalledOnce()
  })

  it('stops a run that waits behind the one for a picture', async () => {
    await start([curve])
    const { frames } = getState().history.board
    const finish = hold()
    const making = scenesFor(seenInPicture(layoutOf(frames, { x: 0, y: 0, zoom: 500 }, { width: 5000, height: 5000 }), frames))
    await vi.waitFor(() => expect(runs).toHaveBeenCalledOnce())
    runByUser('a')
    stopRun('a')
    expect(status('a')).toBe('stopped')
    finish(stopped())
    await making
    expect(status('a')).toBe('stopped')
    expect(runs).toHaveBeenCalledOnce()
  })

  it('gives the scenes at once when their curves are good enough, or without Python', async () => {
    await start([curve])
    setStatus({ state: 'failed', message: 'No connection' })
    const { frames } = getState().history.board
    const large = seenInPicture(layoutOf(frames, { x: 0, y: 0, zoom: 500 }, { width: 5000, height: 5000 }), frames)
    expect((await scenesFor(large)).scenes).toBe(getState().scenes)
    setStatus({ state: 'ready' })
    expect((await scenesFor(new Map([['a', seenIn(getState(), frameNow('a')!)]]))).scenes).toBe(getState().scenes)
    expect(python.samplePython).not.toHaveBeenCalled()
  })

  it('frees the functions of deleted frames', async () => {
    await start([curve])
    clearBoard()
    expect(python.forgetFrame).toHaveBeenCalledWith('a')
  })
})
