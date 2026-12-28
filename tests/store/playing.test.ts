import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFilm, type Film } from '../../src/core/board/film'
import { layoutOf } from '../../src/core/board/layout'
import type { Scene, SceneObject } from '../../src/core/board/scene'
import { runByUser } from '../../src/store/actions'
import { useMoving } from '../../src/store/moving'
import { usePlaying } from '../../src/store/clock'
import { chosenMoment, goTo, goToMark, hasPlayer, marksOf, play, playAlone, scenesAt, togglePlay } from '../../src/store/playing'
import { prefer, STANDARD_PREFERENCES } from '../../src/store/preferences'
import { keepPreview, previewCode, scenesFor } from '../../src/store/runner'
import { seenInPicture } from '../../src/store/seen'
import { useApp, type AppState } from '../../src/store/state'
import { done, python } from './fakePython'
import { frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)
const still = vi.hoisted(() => ({ wants: false }))
vi.mock('../../src/store/preferences', async load => ({ ...await load<typeof import('../../src/store/preferences')>(), wantsStillness: () => still.wants }))

const vector = (x: number, line = 1): SceneObject => ({ type: 'vector', start: [0, 0], end: [x, 0], color: '#ff0000', line })
/** A vector whose x is the time, in steps of one second. */
const film = (length: number): Film => createFilm({
  scene: Array.from({ length: length + 1 }, (_, x) => vector(x)),
  timeline: {
    length, steps: Array.from({ length }, (_, from) => ({ from, to: from + 1 })),
    tracks: [Array.from({ length: length + 1 }, (_, at) => ({ at, object: at, ...(at > 0 && { way: { from: at - 1, ease: 'linear' as const } }) }))],
  },
})
const animated = (length: number) => done([vector(length)], { film: film(length) })
const { getState } = usePlaying
const show = (films: Record<string, Film>) => useApp.setState({ films, scenes: Object.fromEntries(Object.keys(films).map(id => [id, [vector(films[id].timeline.length)] as Scene])) })
const xNow = (id = 'a') => (scenesAt(useApp.getState(), getState().time, '#000000', [])[id][0] as { end: number[] }).end[0]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  still.wants = false
  prefer(STANDARD_PREFERENCES)
  startWith(frameOf('a'), frameOf('b'))
  usePlaying.setState({ time: null, direction: 0, speed: 1, repeats: false })
  python.runPython.mockReset().mockImplementation(async () => done())
})
afterEach(() => { goTo(null); vi.useRealTimers() })

describe('the player', () => {
  it('plays from the start to the end, and stands still there', () => {
    show({ a: film(2) })
    play()
    expect(getState()).toMatchObject({ time: 0, direction: 1 })
    vi.advanceTimersByTime(1000)
    expect(xNow()).toBeCloseTo(1, 1)
    vi.advanceTimersByTime(1100)
    expect(getState()).toMatchObject({ time: null, direction: 0 })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('plays backwards from the end, and stops at the start', () => {
    show({ a: film(2) })
    play(-1)
    vi.advanceTimersByTime(500)
    expect(xNow()).toBeCloseTo(1.5, 1)
    vi.advanceTimersByTime(1600)
    expect(getState()).toMatchObject({ time: 0, direction: 0 })
  })

  it('goes on from where it was stopped, at another speed', () => {
    show({ a: film(4) })
    play()
    vi.advanceTimersByTime(1000)
    togglePlay()
    const { time } = getState()
    vi.advanceTimersByTime(1000)
    expect(getState().time).toBe(time)
    usePlaying.setState({ speed: 2 })
    togglePlay()
    vi.advanceTimersByTime(1000)
    expect(getState().time! - time!).toBeCloseTo(2, 1)
  })

  it('begins again when it repeats', () => {
    show({ a: film(2) })
    usePlaying.setState({ repeats: true })
    play()
    vi.advanceTimersByTime(2500)
    expect(getState()).toMatchObject({ direction: 1 })
    expect(getState().time).toBeCloseTo(0.5, 1)
  })

  it('stops at the marks of all frames, and a shorter one waits at its end', () => {
    show({ a: film(1), b: createFilm({ scene: film(3).scene, timeline: { ...film(3).timeline, steps: [{ from: 0, to: 2.5 }] } }) })
    expect(marksOf(useApp.getState().films)).toEqual([0, 1, 2.5])
    goTo(0)
    expect(goToMark(-1)).toBe(false)
    expect(goToMark(1)).toBe(true)
    expect(getState().time).toBe(1)
    goTo(2)
    expect([xNow('a'), xNow('b')]).toEqual([1, 2])
    // After the last mark nothing changes any more
    expect(goToMark(1)).toBe(true)
    expect(getState().time).toBeNull()
    expect(goToMark(1)).toBe(false)
    goToMark(-1)
    expect(getState().time).toBe(1)
  })

  it('stops where something is drawn after a wait, but not where something waits for its fade_in', () => {
    const tracks = [[{ at: 0.5, object: 1 }], [{ at: 0.7, object: 2, opacity: 0 }, { at: 2, object: 2, way: { from: 1, ease: 'linear' as const } }]]
    show({ a: createFilm({ scene: film(2).scene, timeline: { length: 2, steps: [{ from: 1, to: 2 }], tracks } }) })
    expect(marksOf(useApp.getState().films)).toEqual([0, 0.5, 2])
  })

  it('is not there for a frame that fills the board and has no animation', () => {
    show({ a: film(1) })
    const has = (id: string | null) => hasPlayer({ ...useApp.getState(), maximized: id === null ? null : { id } as AppState['maximized'] })
    expect([null, 'a', 'b'].map(has)).toEqual([true, true, false])
  })

  it('jumps from mark to mark when the system asks for less movement', () => {
    still.wants = true
    show({ a: film(3) })
    playAlone('run')
    expect(getState().direction).toBe(0)
    play()
    const seen = new Set<number | null>()
    for (let step = 0; step < 40; step++) { vi.advanceTimersByTime(100); seen.add(getState().time) }
    expect([...seen]).toEqual([0, 1, 2, null])
  })
})

describe('a run with an animation', () => {
  const run = async (length: number) => {
    python.runPython.mockResolvedValueOnce(animated(length))
    runByUser('a')
    await vi.waitFor(() => expect(useApp.getState().runs.a?.status).toBe('done'))
  }

  it('shows its last picture, and plays once from the start when the user pressed Run', async () => {
    await run(2)
    expect(useApp.getState().scenes.a).toHaveLength(1)
    expect(useApp.getState().films.a.scene).toHaveLength(3)
    expect(getState().direction).toBe(1)
    expect(getState().time).toBeLessThan(0.3)
    vi.advanceTimersByTime(3000)
    expect(getState()).toMatchObject({ time: null, direction: 0 })
  })

  it('says nothing about a moment after a run without an animation', async () => {
    runByUser('a')
    await vi.waitFor(() => expect(useApp.getState().runs.a?.status).toBe('done'))
    expect([getState().time, chosenMoment()]).toEqual([null, null])
  })

  it('plays also when another frame of the same Run has a mistake, and not when it was stopped', async () => {
    for (const [other, direction] of [
      [done([], { error: { message: 'SyntaxError: no', line: 1, details: '' } }), 1],
      [{ type: 'stopped', reason: 'user', message: 'You stopped it' }, 0],
    ] as const) {
      goTo(null)
      python.runPython.mockResolvedValueOnce(animated(2)).mockResolvedValueOnce(other as never)
      runByUser('a')
      runByUser('b')
      await vi.waitFor(() => expect(useApp.getState().runs.b?.status).toBe(direction ? 'failed' : 'stopped'))
      expect(getState().direction).toBe(direction)
    }
  })

  it('does not complain about an empty picture when everything has disappeared', async () => {
    const { scene, timeline } = film(2)
    const gone = { ...timeline, tracks: [[{ at: 0, object: 0 }, { at: 2, object: 0, opacity: 0, way: { from: 0, ease: 'linear' as const } }]] }
    python.runPython.mockResolvedValueOnce(done([], { film: createFilm({ scene: [scene[0]], timeline: gone }) }))
    runByUser('a')
    await vi.waitFor(() => expect(useApp.getState().runs.a).toMatchObject({ status: 'done', warnings: [] }))
  })

  it('does not play when nobody pressed Run, or when the user does not want it', async () => {
    python.runPython.mockResolvedValue(animated(2))
    previewCode('a', { code: 'play()', sliders: [] })
    await vi.waitFor(() => expect(useApp.getState().films.a).toBeDefined())
    keepPreview('a')
    await vi.waitFor(() => expect(python.runPython).toHaveBeenCalledTimes(2))
    expect(getState().direction).toBe(0)
    prefer({ playsAlone: 'never' })
    await run(2)
    expect(getState()).toMatchObject({ time: null, direction: 0 })
    playAlone('shared')
    expect(getState().direction).toBe(0)
    prefer({ playsAlone: 'shared' })
    playAlone('shared')
    expect(getState().direction).toBe(1)
  })

  it('stays where it is when a slider runs the code again, also when that is after the new end', async () => {
    prefer({ playsAlone: 'never' })
    await run(4)
    goTo(3)
    await run(5)
    expect([getState().time, xNow()]).toEqual([3, 3])
    await run(2)
    expect([getState().time, xNow()]).toEqual([3, 2])
    await run(4)
    expect(xNow()).toBe(3)
    // Without an animation there is no time
    python.runPython.mockResolvedValueOnce(done([vector(1)]))
    runByUser('a')
    await vi.waitFor(() => expect(useApp.getState().films).toEqual({}))
    expect(getState().time).toBeNull()
  })

  it('gives its finer curves their places in all that it has', async () => {
    const curve = (y: number): SceneObject => ({ type: 'curve', source: 'plot', dimension: 2, color: '#ff0000', points: Float64Array.of(0, y, 1, y), ends: Uint32Array.of(2) })
    const scene = [curve(0), curve(1)]
    const timeline = { length: 1, steps: [{ from: 0, to: 1 }], tracks: [[{ at: 0, object: 0 }, { at: 1, object: 1, way: { from: 0, ease: 'linear' as const } }]] }
    prefer({ playsAlone: 'never' })
    python.runPython.mockResolvedValueOnce(done([scene[1]], { film: createFilm({ scene, timeline }) }))
    runByUser('a')
    await vi.waitFor(() => expect(useApp.getState().runs.a?.status).toBe('done'))
    python.samplePython.mockResolvedValueOnce({ type: 'sampled', id: 1, objects: [{ index: 1, object: curve(2) }], warnings: [] })
    const { frames } = useApp.getState().history.board
    const drawn = await scenesFor(seenInPicture(layoutOf(frames, { x: 0, y: 0, zoom: 500 }, { width: 5000, height: 5000 }), frames))
    expect(drawn.films.a.scene).toEqual([curve(0), curve(2)])
    expect(drawn.scenes.a).toEqual([{ ...curve(2), isPlayed: true }])
  })
})

it('gives pictures the moment at which it stands still, and otherwise the end', () => {
  show({ a: film(2) })
  expect(chosenMoment()).toBeNull()
  goTo(1.5)
  expect(chosenMoment()).toBe(1.5)
  play()
  expect(chosenMoment()).toBeNull()
})

it('shows the end to whoever takes something in hand', () => {
  show({ a: film(2) })
  goTo(1)
  useMoving.setState({ picked: { frameId: 'a', line: 1, type: 'vector', which: 0, handle: null } })
  expect(getState().time).toBeNull()
  // And nobody has it in hand while it plays
  play()
  expect(useMoving.getState().picked).toBeNull()
})
