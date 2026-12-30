import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newCoordinates } from '../../src/core/board/coordinates'
import type { GridObject, SceneObject } from '../../src/core/board/scene'
import type { Coordinates } from '../../src/core/board/schema'
import { dispatch, markForeign, runByUser, undoChange } from '../../src/store/actions'
import { hasFinished, locate, watchViews } from '../../src/store/runner'
import { coordinatesShown, useApp } from '../../src/store/state'
import { done, failed, python, setStatus, stopped } from './fakePython'
import { frameNow, frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)

const { getState } = useApp
const runs = python.runPython
const vector: SceneObject = { type: 'vector', start: [0, 0], end: [1, 1], color: '#ff0000' }
const grid: GridObject = { type: 'grid', dimension: 2, points: new Float64Array(4), ends: Uint32Array.of(2), axes: new Uint8Array(1), labels: [] }
const straight = { shift: [0, 0], scale: [1, 1] }
const own = newCoordinates('own', '2d')

const bend = (coordinates: Coordinates | null) => dispatch({ type: 'setCoordinates', id: 'a', coordinates })
const orders = () => runs.mock.calls.map(([order]) => order.coordinates)
const shown = () => coordinatesShown(getState(), frameNow('a')!)
const isDone = () => vi.waitFor(() => expect(getState().runs.a?.status).toBe('done'))
const pause = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms))
async function ranOnce() {
  runs.mockResolvedValueOnce(done([vector]))
  runByUser('a')
  await isDone()
  runs.mockClear()
}

watchViews()
beforeEach(() => {
  runs.mockReset().mockImplementation(async () => done([vector]))
  python.samplePython.mockReset().mockResolvedValue(null)
  setStatus({ state: 'ready' })
  startWith(frameOf('a'))
})

describe('new coordinates', () => {
  it('run the code again, and the grid changes together with the picture', async () => {
    await ranOnce()
    let finish = () => {}
    runs.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(done([])) }))
    bend({ type: 'polar' })
    await vi.waitFor(() => expect(orders()).toEqual([{ type: 'polar' }]))
    expect(shown()).toBeNull()
    expect(getState().scenes.a).toEqual([vector])
    finish()
    await vi.waitFor(() => expect(shown()).toEqual({ type: 'polar' }))
    expect(getState().scenes.a).toEqual([])
    undoChange()
    await vi.waitFor(() => expect(shown()).toBeNull())
  })

  it('take the picture away when the code of a stranger waits for the user', async () => {
    await ranOnce()
    markForeign(['a'])
    bend({ type: 'polar' })
    await pause()
    expect(runs).not.toHaveBeenCalled()
    expect(getState().scenes.a).toBeUndefined()
    expect(shown()).toEqual({ type: 'polar' })
  })

  it('take the picture away when the code does not work in them', async () => {
    await ranOnce()
    runs.mockResolvedValueOnce(failed('draw_circle() has no meaning here'))
    bend({ type: 'polar' })
    await vi.waitFor(() => expect(getState().runs.a.status).toBe('failed'))
    expect(getState().scenes.a).toBeUndefined()
    // Another mistake in the same coordinates leaves the last picture
    runByUser('a')
    await isDone()
    runs.mockResolvedValueOnce(failed('ZeroDivisionError'))
    runByUser('a')
    await vi.waitFor(() => expect(getState().runs.a.status).toBe('failed'))
    expect(getState().scenes.a).toEqual([vector])
  })
})

describe('an own mapping', () => {
  it('needs Python for its grid also without code, and says nothing about an empty frame', async () => {
    startWith(frameOf('a', { code: '' }))
    runs.mockResolvedValue(done([grid]))
    bend(own)
    await vi.waitFor(() => expect(getState().scenes.a).toEqual([grid]))
    expect(getState().runs.a).toMatchObject({ status: 'done', warnings: [] })
    bend(null)
    await vi.waitFor(() => expect(getState().scenes.a).toBeUndefined())
  })

  it('starts with a new frame that the user adds, but code never does', async () => {
    startWith(frameOf('a', { code: '', coordinates: own }))
    await vi.waitFor(() => expect(orders()).toEqual([own]))
    runs.mockClear()
    startWith(frameOf('a', { coordinates: own }))
    await pause()
    expect(runs).not.toHaveBeenCalled()
  })

  it('is code: formulas that never ran do not start by themselves', async () => {
    await ranOnce()
    bend(own)
    await vi.waitFor(() => expect(hasFinished(frameNow('a')!)).toBe(true))
    expect(hasFinished({ ...frameNow('a')!, coordinates: { ...own, x: 'u*v' } as Coordinates })).toBe(false)
    expect(hasFinished({ ...frameNow('a')!, coordinates: { ...own, u: [0, 9] } as Coordinates })).toBe(true)
  })

  it('runs with formulas that the user has just changed, also after a mistake in them', async () => {
    await ranOnce()
    runs.mockResolvedValueOnce(failed('The formula for x'))
    bend({ ...own, x: 'u*(' } as Coordinates)
    await vi.waitFor(() => expect(getState().runs.a.status).toBe('failed'))
    bend(own)
    await isDone()
    expect(shown()).toEqual(own)
  })

  it('gets another grid when the user zooms', async () => {
    runs.mockResolvedValue(done([vector, grid]))
    bend(own)
    runByUser('a')
    await isDone()
    const finer = { ...grid, points: new Float64Array(4).fill(1) }
    python.samplePython.mockResolvedValue({ type: 'sampled', id: 1, objects: [{ index: 1, object: finer }], warnings: [] })
    useApp.setState(({ history }) => ({ history: { ...history, board: { ...history.board, view: { ...history.board.view, zoom: 6 * history.board.view.zoom } } } }))
    await vi.waitFor(() => expect(getState().scenes.a).toEqual([vector, finer]))
  })
})

describe('the question for the coordinates of a place', () => {
  it('does not stop the runs when Python starts again meanwhile', async () => {
    bend(own)
    await ranOnce()
    let finish = () => {}
    runs.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(done([vector])) }))
    runByUser('a')
    await vi.waitFor(() => expect(runs).toHaveBeenCalledTimes(1))
    const first = locate('a', [1, 1])
    setStatus({ state: 'loading' } as Parameters<typeof setStatus>[0])
    expect(await locate('a', [1, 2])).toBeNull()
    expect(await first).toBeNull()
    finish()
    await pause()
    setStatus({ state: 'ready' })
    python.locateInPython.mockResolvedValueOnce([[3, 4]])
    expect(await locate('a', [1, 3])).toEqual([[3, 4]])
    expect(python.locateInPython).toHaveBeenCalledTimes(1)
    runs.mockClear()
    runByUser('a')
    await vi.waitFor(() => expect(runs).toHaveBeenCalledTimes(1))
  })
})

describe('the way to straight axes and back', () => {
  it('has many pictures between, and ends with the right one', async () => {
    bend({ type: 'polar' })
    await ranOnce()
    bend({ type: 'polar', straight })
    await vi.waitFor(() => expect(shown()).toEqual({ type: 'polar', straight }), 3000)
    const bends = orders().slice(0, -1).map(order => order!.bend!)
    expect(bends.length).toBeGreaterThan(5)
    expect(bends).toEqual([...bends].sort((a, b) => b - a))
    expect(bends.every(value => value >= 0 && value <= 1)).toBe(true)
    expect(orders().at(-1)).toEqual({ type: 'polar', straight })
    runs.mockClear()
    bend({ type: 'polar' })
    await vi.waitFor(() => expect(shown()).toEqual({ type: 'polar' }), 3000)
    const back = orders().slice(0, -1).map(order => order!.bend!)
    expect(back).toEqual([...back].sort((a, b) => a - b))
    expect(orders()[0]).toMatchObject({ straight })
  })

  it('goes to the end at once when the code does not work on the way', async () => {
    bend({ type: 'polar' })
    await ranOnce()
    runs.mockImplementation(async ({ coordinates }) => (coordinates?.bend === undefined ? done([vector]) : failed('draw_circle() has no meaning here')))
    bend({ type: 'polar', straight })
    await isDone()
    await vi.waitFor(() => expect(shown()).toEqual({ type: 'polar', straight }))
    expect(runs).toHaveBeenCalledTimes(2)
  })

  it('does not start again after a stop', async () => {
    bend({ type: 'polar' })
    await ranOnce()
    runs.mockImplementation(async () => stopped())
    bend({ type: 'polar', straight })
    await vi.waitFor(() => expect(getState().runs.a.status).toBe('stopped'))
    await pause()
    expect(runs).toHaveBeenCalledTimes(1)
    expect(shown()).toEqual({ type: 'polar', straight })
  })

  it('moves the grid of a frame without code alone', async () => {
    startWith(frameOf('a', { code: '', coordinates: { type: 'polar' } }))
    const seen = new Set<number | undefined>()
    const stop = useApp.subscribe(() => seen.add(shown()?.bend))
    bend({ type: 'polar', straight })
    await vi.waitFor(() => expect(seen.size).toBeGreaterThan(5), 3000)
    await vi.waitFor(() => expect(getState().drawnIn).toEqual({}), 3000)
    stop()
    expect(shown()).toEqual({ type: 'polar', straight })
    expect(runs).not.toHaveBeenCalled()
  })
})
