import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Scene, SceneObject } from '../../src/core/board/scene'
import type { Frame, Parameter } from '../../src/core/board/schema'
import { listenToPointers } from '../../src/render2d/input'
import * as hand from '../../src/render2d/objectInput'
import { screenSpace } from '../../src/render3d/screen'
import { runPython } from '../../src/runtime/python'
import { dispatch, runByUser, undoChange } from '../../src/store/actions'
import { cancelBuilding, chooseWay, startBuilding, typeNumbers, useBuilding } from '../../src/store/building'
import { deletePicked } from '../../src/store/dragging'
import { layoutIn } from '../../src/store/layout'
import { shownScenes, useMoving } from '../../src/store/moving'
import { pressArrow, pressEnter, putBack, takeNext } from '../../src/store/nudging'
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
const send = (type: string, [x, y]: [number, number], { pointerType = 'mouse', altKey = false, shiftKey = false } = {}) =>
  canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, altKey, shiftKey, bubbles: true, cancelable: true }), { pointerId: 1, pointerType }))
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
    const v = point(/^draw\(\[(.*?)\]/.exec(line)?.[1])
    const s = point(/start=\[(.*?)\]/.exec(line)?.[1] ?? v.map(() => 0).join())
    return [{ type: 'vector', start: s, end: v.map((value, axis) => value + s[axis]) as [number, number], color: '#ff0000', line: index + 1 }]
  })
}

async function show(code: string, parameters: Parameter[] = [], parts: Partial<Frame> = {}) {
  startWith(frameOf('a', { code, parameters, ...parts }))
  if (code) {
    runByUser('a')
    await vi.waitFor(() => expect(getState().drawnBy.a).toBe(code))
  }
  useApp.setState(state => ({ history: { ...state.history, past: [] } }))
}

beforeEach(() => {
  cancelBuilding()
  setStatus({ state: 'ready' })
  useMoving.setState({ picked: null, held: null, note: null, isMoving: false, isUp: false, says: null, sliders: null })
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
    expect(useMoving.getState().note?.text).toBe('Line 1 does more than draw this, or something else needs it, so only the code can delete it.')
  })

  it('can be taken from the list: first the whole, and then each of its points', async () => {
    await show('draw([2, 1])')
    const scene = getState().scenes.a
    const seen = [0, 1, 2].map(() => {
      takeNext('a', scene[0])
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

describe('in space', () => {
  const SPACE = { mode: '3d', camera: { position: [12, 7, 8], target: [0, 0, 0] } } satisfies Partial<Frame>
  /** Where a place of the 3D frame is on the screen. */
  function seen(place: [number, number, number]): [number, number] {
    const { camera, corner } = screenSpace(layoutIn(getState(), 'board', SIZE).frames[0], currentBoard().frames, 'z', 1)
    const { x, y } = camera.project(place)!
    return [x + corner[0], y + corner[1]]
  }

  it('moves the tip in the plane of the floor, with a line down to it', async () => {
    await show('draw([2, 1, 1])', [], SPACE)
    pull(seen([2, 1, 1]), seen([-1, 2, 1]))
    expect(shown()).toMatchObject([{ end: [-1, 2, 1] }, { type: 'curve' }, { type: 'points', points: Float64Array.of(-1, 2, 0) }])
    send('pointerup', seen([-1, 2, 1]))
    expect(code()).toBe('draw([-1, 2, 1])')
    expect(steps()).toBe(1)
    expect(shown()).toHaveLength(1)
  })

  it('goes up and down with Shift, and on from there without it', async () => {
    await show('draw([2, 1, 1])', [], SPACE)
    send('pointerdown', seen([2, 1, 1]))
    send('pointermove', seen([2, 1, 2]), { shiftKey: true })
    send('pointermove', seen([2, 1, 3]), { shiftKey: true })
    expect(shown()).toMatchObject([{ end: [2, 1, 3] }, {}, {}])
    send('pointermove', seen([1, 1, 3]))
    send('pointerup', seen([1, 1, 3]))
    expect(code()).toBe('draw([1, 1, 3])')
  })

  it('turns the picture beside an object, and a new vector needs two clicks', async () => {
    await show('draw([2, 1, 1])', [], SPACE)
    const before = frameNow('a')!.camera.position
    drag(seen([-2, 2, 0]), [100, 100])
    expect(code()).toBe('draw([2, 1, 1])')
    expect(frameNow('a')!.camera.position).not.toEqual(before)

    await show('', [], SPACE)
    useApp.setState({ selectedId: 'a' })
    startBuilding('vector')
    click(seen([1, 1, 0]))
    click(seen([3, 2, 0]))
    expect(code()).toMatch(/^draw\(\[2, 1, 0\], color='#[0-9a-f]{6}', start=\[1, 1, 0\]\)$/)
  })
})

describe('with the keys', () => {
  it('moves the object in hand, and all presses are one step', async () => {
    await show('draw([2, 1])')
    click(at(2, 1))
    pressArrow([1, 0], false)
    pressArrow([1, 0], false)
    pressArrow([0, -1], false)
    expect(shown()).toMatchObject([{ end: [4, 0] }])
    expect(useMoving.getState().says?.text).toBe('The tip is at (4, 0). Enter puts it there, and Esc puts it back.')
    expect(code()).toBe('draw([2, 1])')
    pressEnter()
    expect(code()).toBe('draw([4, 0])')
    expect(steps()).toBe(1)
    pressArrow([0, 1], false)
    putBack()
    expect(code()).toBe('draw([4, 0])')
    expect(shown()).toMatchObject([{ end: [4, 0] }])
  })

  it('keeps what they moved when the user does something else', async () => {
    await show('draw([2, 1])')
    click(at(2, 1))
    pressArrow([1, 0], false)
    click(at(-3, -2))
    expect(code()).toBe('draw([3, 1])')
  })

  it('moves a slider with larger steps than the grid', async () => {
    await show('draw([a, 1])', [{ name: 'a', value: 2, min: -4, max: 6, step: 2 }])
    click(at(2, 1))
    pressArrow([1, 0], false)
    pressEnter()
    expect(frameNow('a')!.parameters[0].value).toBe(4)
  })

  it('puts a new vector down', async () => {
    await show('')
    startBuilding('vector')
    pressArrow([1, 0], false)
    pressEnter()
    pressArrow([1, 0], false)
    pressArrow([0, 1], false)
    pressEnter()
    expect(code()).toMatch(/^draw\(\[1, 1\], color='#[0-9a-f]{6}', start=\[1, 0\]\)$/)
  })
})

describe('when several things happen at once', () => {
  it('keeps what another slider got during a move', async () => {
    await show('draw([2, 1])', [{ name: 'b', value: 1, min: 0, max: 5, step: 1 }])
    pull(at(2, 1), at(3, 1))
    dispatch({ type: 'setParameters', id: 'a', parameters: [{ name: 'b', value: 4, min: 0, max: 5, step: 1 }] })
    send('pointerup', at(3, 1))
    expect(code()).toBe('draw([3, 1])')
    expect(frameNow('a')!.parameters[0].value).toBe(4)
  })

  it('shows the picture of the first value again when a slider comes back', async () => {
    await show('draw([a, 1])\ndraw([0, a])', [{ name: 'a', value: 2, min: -3, max: 3, step: 1 }])
    pull(at(2, 1), at(-1, 1))
    await vi.waitFor(() => expect(getState().scenes.a[1]).toMatchObject({ end: [0, -1] }))
    send('pointermove', at(2, 1))
    await vi.waitFor(() => expect(getState().scenes.a[1]).toMatchObject({ end: [0, 2] }))
  })

  it('deletes the object that the keys have moved, and no other one', async () => {
    await show('draw([2, 1])\ndraw([-2, 2])')
    click(at(2, 1))
    pressArrow([1, 0], false)
    expect(shown()).toMatchObject([{ end: [3, 1] }, { end: [-2, 2] }])
    putBack()
    deletePicked()
    await vi.waitFor(() => expect(shown()).toMatchObject([{ end: [-2, 2] }]))
    expect(code()).toBe('draw([-2, 2])')
    expect(useMoving.getState()).toMatchObject({ picked: null, held: null, isMoving: false })
  })

  it('ends a move of the keys when its line goes in another way', async () => {
    await show('draw([2, 1])\ndraw([-2, 2])')
    click(at(2, 1))
    pressArrow([1, 0], false)
    dispatch({ type: 'setCode', id: 'a', code: 'draw([-2, 2])' })
    expect(useMoving.getState()).toMatchObject({ picked: null, held: null, isMoving: false })
    expect(code()).toBe('draw([-2, 2])')
  })

  it('takes hold of an object with the mouse while its last move is on the way', async () => {
    await show('draw([2, 1])')
    click(at(2, 1))
    pressArrow([1, 0], false)
    drag(at(3, 1), at(3, 3))
    expect(useMoving.getState().note).toBeNull()
    expect(code()).toBe('draw([3, 3])')
    drag(at(3, 3), at(-1, 3))
    expect(code()).toBe('draw([-1, 3])')
    await vi.waitFor(() => expect(getState().scenes.a).toMatchObject([{ end: [-1, 3] }]))
  })

  it('chooses the other object of the list after a move', async () => {
    await show('draw([2, 1])\ndraw([-2, 2])')
    takeNext('a', getState().scenes.a[0])
    pressArrow([1, 0], false)
    takeNext('a', getState().scenes.a[1])
    expect(code()).toMatch(/^draw\(\[2, 1\], start=\[1, 0\]\)/)
    expect(useMoving.getState().picked).toMatchObject({ line: 2 })
  })

  it('follows the pointer after a zoom in the middle of a drag', async () => {
    await show('draw([2, 1])')
    pull(at(2, 1), at(3, 1))
    useApp.setState(({ history }) => ({ history: { ...history, board: { ...history.board, view: { ...history.board.view, zoom: 100 } } } }))
    // A unit has 100 pixels now, and the point keeps its distance to the pointer
    send('pointermove', [400 + 100 * 2, 300 - 100 * 2])
    send('pointerup', [400 + 100 * 2, 300 - 100 * 2])
    expect(code()).toBe('draw([2, 2])')
  })
})

describe('a new object', () => {
  const form = () => useBuilding.getState().building!.form.values

  it('has its first numbers again when the pointer leaves', async () => {
    await show('')
    startBuilding('vector')
    const before = form()
    send('pointermove', at(3, -2))
    expect(form()).not.toEqual(before)
    send('pointerleave', at(3, -2))
    expect(form()).toEqual(before)
  })

  it('does not fill the board with a double click', async () => {
    await show('')
    startBuilding('vector')
    click(at(1, 1))
    click(at(1, 1))
    send('dblclick', at(1, 1))
    expect(getState().maximized).toBeNull()
    click(at(2, 2))
    send('dblclick', at(2, 2))
    expect(getState().maximized).toBeNull()
  })

  it('takes nothing else in hand, and what the keys said ends with it', async () => {
    await show('draw([2, 1])')
    click(at(2, 1))
    useMoving.setState({ isUp: true })
    startBuilding('vector')
    expect(useMoving.getState()).toMatchObject({ picked: null, isUp: false })
    pressArrow([1, 0], false)
    expect(useMoving.getState().says).not.toBeNull()
    cancelBuilding()
    expect(useMoving.getState().says).toBeNull()
  })

  it('draws no example while another way of the form waits for a click', async () => {
    await show('')
    startBuilding('text')
    typeNumbers()
    const { form } = useBuilding.getState().building!
    chooseWay({ ...form, way: 'formula' })
    await new Promise(resolve => { setTimeout(resolve, 300) })
    expect(useBuilding.getState().building!.placing).not.toBeNull()
    expect(getState().drawnBy.a ?? '').toBe('')
  })
})

describe('for who only looks', () => {
  it('has the arrow keys for the view when an object cannot move', async () => {
    await show('draw([1, -2])')
    useUi.setState({ isViewer: true })
    click(at(1, -2))
    const before = currentBoard().view.x + frameNow('a')!.view.x
    pressArrow([1, 0], false)
    expect(useMoving.getState().note).toBeNull()
    expect(currentBoard().view.x + frameNow('a')!.view.x).not.toBe(before)
  })

  it('moves a point whose place is a slider, and nothing else', async () => {
    await show('draw([a, 1])\ndraw([1, -2])', [{ name: 'a', value: 2, min: -4, max: 4, step: 1 }])
    useUi.setState({ isViewer: true })
    drag(at(2, 1), at(-1, 3))
    expect(frameNow('a')!.parameters[0].value).toBe(-1)
    drag(at(1, -2), at(3, -2))
    expect(code()).toBe('draw([a, 1])\ndraw([1, -2])')
  })
})

describe('the other tools', () => {
  it('put a matrix down with one click for each column', async () => {
    await show('')
    startBuilding('matrix')
    click(at(3, 1))
    click(at(-1, 2))
    expect(code()).toMatch(/^fill_determinant\(\[\[3, -1\], \[1, 2\]\], color='#[0-9a-f]{6}'\)$/)
  })

  it('put a text at its place, and wait for its words', async () => {
    await show('')
    startBuilding('text')
    click(at(2, 3))
    const { building } = useBuilding.getState()
    expect(building).toMatchObject({ placing: null, form: { values: { x: '2', y: '3' } } })
    expect(steps()).toBe(0)
  })

  it('ask for no place when they have none', async () => {
    await show('')
    startBuilding('function')
    expect(useBuilding.getState().building!.placing).toBeNull()
  })
})
