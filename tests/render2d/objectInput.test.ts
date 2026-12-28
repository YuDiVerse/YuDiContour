import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Scene, SceneObject } from '../../src/core/board/scene'
import type { Parameter } from '../../src/core/board/schema'
import { listenToPointers } from '../../src/render2d/input'
import * as hand from '../../src/render2d/objectInput'
import { screenSpace } from '../../src/render3d/screen'
import { runPython } from '../../src/runtime/python'
import { runByUser, undoChange } from '../../src/store/actions'
import { cancelBuilding, startBuilding, useBuilding } from '../../src/store/building'
import { deletePicked, pickNext } from '../../src/store/dragging'
import { layoutIn } from '../../src/store/layout'
import { shownScenes, useMoving } from '../../src/store/moving'
import { currentBoard, useApp } from '../../src/store/state'
import { useUi } from '../../src/store/ui'
import { done, setStatus } from '../store/fakePython'
import { frameNow, frameOf, startWith } from '../store/helpers'

vi.mock('../../src/runtime/python', async () => (await import('../store/fakePython')).python)

/** Objects of a frame under a mouse and under a finger. 50 pixels are a unit, and the origin is at [400, 300]. */

const { getState } = useApp
const SIZE = { width: 800, height: 600 }
let canvas: HTMLElement
let stop: () => void
let readout: string | null

const at = (x: number, y: number): [number, number] => [400 + 50 * x, 300 - 50 * y]
const send = (type: string, [x, y]: [number, number], { pointerType = 'mouse', altKey = false } = {}) =>
  canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, altKey, bubbles: true, cancelable: true }), { pointerId: 1, pointerType }))
const TOUCH = { pointerType: 'touch' }
/** So far is the point above the middle of the finger. */
const LIFT = 20
function click(point: [number, number], how = {}) {
  send('pointerdown', point, how)
  send('pointerup', point, how)
}
function pull(from: [number, number], to: [number, number], how = {}) {
  send('pointerdown', from, how)
  send('pointermove', [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], how)
  send('pointermove', to, how)
}
const drag = (from: [number, number], to: [number, number], how = {}) => { pull(from, to, how); send('pointerup', to, how) }
const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
const steps = () => getState().history.past.length
const code = () => frameNow('a')!.code
const shown = () => shownScenes(getState().scenes, useMoving.getState(), null).a

/** Only what these tests draw: lines such as `draw([2, 1], start=[0, 1])`, with sliders. */
function drawn({ code, sliders }: { code: string; sliders: Readonly<Record<string, number>> }): Scene {
  const point = (text: string | undefined) => (text ?? '0, 0').split(',').map(one => sliders[one.trim()] ?? Number(one)) as [number, number]
  return code.split('\n').flatMap((line, index): SceneObject[] => {
    if (!line.startsWith('draw(')) return []
    const [v, s] = [point(/^draw\(\[(.*?)\]/.exec(line)?.[1]), point(/start=\[(.*?)\]/.exec(line)?.[1])]
    return [{ type: 'vector', start: s, end: [s[0] + v[0], s[1] + v[1]], color: '#ff0000', line: index + 1 }]
  })
}

async function show(code: string, parameters: Parameter[] = []) {
  startWith(frameOf('a', { code, parameters }))
  if (code) {
    runByUser('a')
    await vi.waitFor(() => expect(getState().drawnBy.a).toBe(code))
  }
  useApp.setState(state => ({ history: { ...state.history, past: [] } }))
}

beforeEach(() => {
  cancelBuilding()
  setStatus({ state: 'ready' })
  useMoving.setState({ picked: null, held: null, note: null, isMoving: false, sliders: null })
  useUi.setState({ isViewer: false })
  vi.mocked(runPython).mockReset().mockImplementation(async order => done(drawn(order)))
  canvas = document.createElement('div')
  canvas.setPointerCapture = vi.fn()
  readout = null
  const layout = () => layoutIn(getState(), 'board', SIZE)
  stop = listenToPointers(canvas, {
    layout, boxOf: () => undefined, hand: () => hand, space: placed => screenSpace(placed, currentBoard().frames, 'z', 1), gridStep: () => 1,
    preview: () => {}, readout: text => { readout = text },
  })
})
afterEach(() => stop())

describe('moving', () => {
  it('changes the number of the tip, once and at the end', async () => {
    await show("draw([2, 1], color='#ff0000')  # mine")
    const runs = vi.mocked(runPython).mock.calls.length
    pull(at(2, 1), at(-1.1, 2.05))
    expect(code()).toBe("draw([2, 1], color='#ff0000')  # mine")
    expect(shown()).toMatchObject([{ end: [-1, 2] }])
    expect(readout).toBe('(−1, 2)')
    // Nothing but the arrow changes, so nobody has to ask Python
    expect(vi.mocked(runPython).mock.calls.length).toBe(runs)
    send('pointerup', at(-1.1, 2.05))
    expect(code()).toBe("draw([-1, 2], color='#ff0000')  # mine")
    expect(steps()).toBe(1)
    // The picture never goes back to the old arrow
    expect(shown()).toMatchObject([{ end: [-1, 2] }])
    await vi.waitFor(() => expect(useMoving.getState().held).toBeNull())
    expect(shown()).toMatchObject([{ end: [-1, 2] }])
    undoChange()
    expect(code()).toBe("draw([2, 1], color='#ff0000')  # mine")
  })

  it('moves the whole arrow by its line', async () => {
    await show('draw([2, 2])')
    drag(at(1, 1), at(1, 0))
    expect(code()).toBe('draw([2, 2], start=[0, -1])')
  })

  it('has every digit with Alt', async () => {
    await show('draw([2, 1])')
    drag(at(2, 1), at(1.24, 1.38), { altKey: true })
    expect(code()).toBe('draw([1.24, 1.38])')
  })

  it('puts everything back with Escape, and a click alone changes nothing', async () => {
    await show('draw([2, 1])')
    pull(at(2, 1), at(0, 3))
    escape()
    expect(shown()).toMatchObject([{ end: [2, 1] }])
    send('pointerup', at(0, 3))
    click(at(2, 1))
    expect(code()).toBe('draw([2, 1])')
    expect(steps()).toBe(0)
    expect(useMoving.getState().picked).toMatchObject({ frameId: 'a', line: 1, handle: { part: 'tip' } })
  })

  it('moves a slider, and what else uses it follows on the way', async () => {
    await show('draw([a, 1])\ndraw([0, a])', [{ name: 'a', value: 2, min: -3, max: 3, step: 0.5 }])
    pull(at(2, 1), at(-1.1, 1))
    expect(useMoving.getState().sliders?.values).toEqual({ a: -1 })
    await vi.waitFor(() => expect(getState().scenes.a[1]).toMatchObject({ end: [0, -1] }))
    expect(frameNow('a')!.parameters[0].value).toBe(2)
    send('pointerup', at(-1.1, 1))
    expect(frameNow('a')!.parameters[0].value).toBe(-1)
    expect(code()).toBe('draw([a, 1])\ndraw([0, a])')
    expect(steps()).toBe(1)
    await vi.waitFor(() => expect(useMoving.getState().held).toBeNull())
    expect(shown()).toMatchObject([{ end: [-1, 1] }, { end: [0, -1] }])
  })

  it('says why something does not move, and pans instead', async () => {
    vi.mocked(runPython).mockImplementation(async () => done([{ type: 'vector', start: [0, 0], end: [2, 1], color: '#ff0000', line: 1 }]))
    await show('for i in range(3): draw([2, 1])')
    drag(at(2, 1), at(3, 1))
    expect(useMoving.getState().note).toMatchObject({ frameId: 'a', line: 1, text: expect.stringContaining('loop') })
    expect(frameNow('a')!.view.x).toBe(-1)
    expect(code()).toBe('for i in range(3): draw([2, 1])')
  })

  it('leaves the board alone when somebody only looks', async () => {
    await show('draw([2, 1])')
    useUi.setState({ isViewer: true })
    drag(at(2, 1), at(3, 1))
    expect(code()).toBe('draw([2, 1])')
  })
})

describe('with a finger', () => {
  it('has the tip above the finger, so that one sees it', async () => {
    await show('draw([2, 1])')
    // The finger ends below the point
    drag(at(2, 1), [at(-1, 2)[0], at(-1, 2)[1] + LIFT], TOUCH)
    expect(code()).toBe('draw([-1, 2])')
  })

  it('pans over the line of an arrow, until the arrow is in hand', async () => {
    await show('draw([2, 2])')
    drag(at(1, 1), at(1, 0), TOUCH)
    expect(code()).toBe('draw([2, 2])')
    expect(frameNow('a')!.view.y).toBe(1)
    // The content is one unit lower now, and the arrow is in hand
    drag(at(1, 0), [at(2, 0)[0], at(2, 0)[1] + LIFT], TOUCH)
    expect(code()).toBe('draw([2, 2], start=[1, 0])')
  })
})

describe('the object in hand', () => {
  it('is deleted with its line, and never with its frame', async () => {
    await show('draw([2, 1])  # one\ndraw([-2, 2])')
    click(at(1, 0.5))
    deletePicked()
    expect(code()).toBe('draw([-2, 2])')
    expect(steps()).toBe(1)
    // The other arrow is in the first line now, and nobody chose that
    expect(useMoving.getState().picked).toBeNull()

    await show('draw([2, 1]); draw([-2, 2])')
    click(at(1, 0.5))
    deletePicked()
    expect(code()).toBe('draw([2, 1]); draw([-2, 2])')
    expect(useMoving.getState().note?.text).toBe('Line 1 does more than draw this, so only the code can delete it.')
  })

  it('can be taken from the list: first the whole, and then each of its points', async () => {
    await show('draw([2, 1])')
    const scene = getState().scenes.a
    const seen = [0, 1, 2].map(() => {
      pickNext('a', scene, scene[0])
      return useMoving.getState().picked!.handle?.part ?? null
    })
    expect(seen).toEqual([null, 'tip', null])
  })
})

describe('a new vector', () => {
  it('needs two clicks and nothing else', async () => {
    await show('')
    startBuilding('vector')
    send('pointermove', at(1.1, 0.9))
    expect(readout).toBe('(1, 1)')
    expect(useBuilding.getState().building!.form.values).toMatchObject({ startX: '1', startY: '1' })
    click(at(1.1, 0.9))
    send('pointermove', at(3, 2))
    expect(useBuilding.getState().building!.form.values).toMatchObject({ x: '2', y: '1' })
    expect(steps()).toBe(0)
    click(at(3, 2))
    expect(useBuilding.getState().building).toBeNull()
    expect(code()).toMatch(/^draw\(\[2, 1\], color='#[0-9a-f]{6}', start=\[1, 1\]\)$/)
    expect(steps()).toBe(1)
    // It is there before Python has drawn it
    expect(shown()).toMatchObject([{ type: 'vector', start: [1, 1], end: [3, 2] }])
    await vi.waitFor(() => expect(useMoving.getState().held).toBeNull())
    expect(shown()).toHaveLength(1)
  })

  it('needs one pull, and an arrow from the origin has no start', async () => {
    for (const how of [{}, TOUCH]) {
      await show('')
      startBuilding('vector')
      drag(at(0.1, 0), how === TOUCH ? [at(3, 2)[0], at(3, 2)[1] + LIFT] : at(3, 2), how)
      expect(code()).toMatch(/^draw\(\[3, 2\], color='#[0-9a-f]{6}'\)$/)
    }
  })

  it('takes one click back with Escape, and closes with the next one', async () => {
    await show('')
    startBuilding('vector')
    click(at(1, 1))
    expect(useBuilding.getState().building!.placing!.set).toEqual([[1, 1]])
    // The same place again would be an arrow without a length
    click(at(1, 1))
    expect(useBuilding.getState().building!.placing!.set).toEqual([[1, 1]])
    escape()
    expect(useBuilding.getState().building!.placing!.set).toEqual([])
    cancelBuilding()
    expect(steps()).toBe(0)
  })
})
