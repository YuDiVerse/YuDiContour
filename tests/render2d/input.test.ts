import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newCoordinates } from '../../src/core/board/coordinates'
import type { Layout } from '../../src/core/board/layout'
import { placesText } from '../../src/core/board/placeText'
import type { Coordinates } from '../../src/core/board/schema'
import type { Vec3 } from '../../src/core/math/vec'
import { listenToPointers, type InputHost, type Preview } from '../../src/render2d/input'
import * as hand from '../../src/render2d/objectInput'
import { screenSpace } from '../../src/render3d/screen'
import { setDraft, useDraft } from '../../src/store/draft'
import { layoutIn } from '../../src/store/layout'
import { maximize } from '../../src/store/looking'
import { usePreferences } from '../../src/store/preferences'
import { currentBoard, useApp } from '../../src/store/state'
import { setDrawing, useUi } from '../../src/store/ui'
import { frameNow, frameOf, startWith } from '../store/helpers'

const SIZE = { width: 800, height: 600 }
const { getState } = useApp

let canvas: HTMLElement
let stop: () => void
let preview: Preview | null
let readout: string | null
let layout: () => Layout

/** jsdom has no pointer events with these fields. */
function send(type: string, x: number, y: number, { pointerId = 1, pointerType = 'mouse', button = 0, shiftKey = false } = {}) {
  canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, button, shiftKey, bubbles: true, cancelable: true }), { pointerId, pointerType }))
}
const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' })
const wheel = (x: number, y: number, deltaY: number, more: WheelEventInit = {}) => {
  const event = new WheelEvent('wheel', { clientX: x, clientY: y, deltaY, cancelable: true, ...more })
  canvas.dispatchEvent(event)
  return event
}
const drag = (...points: [number, number][]) => {
  send('pointerdown', ...points[0])
  points.slice(1).forEach(point => send('pointermove', ...point))
  send('pointerup', ...points[points.length - 1])
}
const isDrawing = () => useUi.getState().isDrawing
const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

beforeEach(() => {
  // 500 pixels around the middle: from 150 to 650 and from 50 to 550. Then a smaller one inside it
  startWith(frameOf('outer'), frameOf('inner', { parentId: 'outer', origin: [2, 2, 0], bounds: { x: 1, y: 1, width: 2, height: 2 } }))
  useApp.setState({ selectedId: null })
  canvas = document.createElement('div')
  canvas.setPointerCapture = vi.fn()
  setDrawing(false)
  ;[preview, readout] = [null, null]
  layout = () => layoutIn(getState(), getState().maximized ? 'maximized' : 'board', SIZE)
  const host: InputHost = {
    layout, boxOf: () => undefined, hand: () => hand, space: placed => screenSpace(placed, currentBoard().frames, 'z', 1), gridStep: () => 1,
    preview: next => { preview = next }, readout: text => { readout = text },
  }
  stop = listenToPointers(canvas, host)
})
afterEach(() => stop())

describe('selecting and looking around', () => {
  it('selects the frame on top, or nothing on the board', () => {
    send('pointerdown', 500, 200)
    expect(getState().selectedId).toBe('inner')
    send('pointerup', 500, 200)
    drag([200, 500])
    expect(getState().selectedId).toBe('outer')
    drag([20, 20])
    expect(getState().selectedId).toBeNull()
  })

  it('moves the content of a frame, or the board, with the pointer', () => {
    drag([200, 500], [250, 500], [300, 475])
    // 50 pixels are a unit, and the content follows the pointer
    expect(frameNow('outer')!.view).toEqual({ x: -2, y: -0.5, zoom: 1 })
    expect(currentBoard().view).toEqual({ x: 0, y: 0, zoom: 50 })
    drag([20, 20], [120, 20])
    expect(currentBoard().view).toEqual({ x: -2, y: 0, zoom: 50 })
    expect(getState().history.past).toHaveLength(2)
  })

  it('zooms at the pointer, in the selected frame only when the pointer is over it', () => {
    const toward = Math.exp(0.18)
    expect(wheel(600, 300, -100).defaultPrevented).toBe(true)
    // The point [4, 0] of the board stays under the pointer
    expect(currentBoard().view.zoom).toBeCloseTo(50 * toward, 10)
    expect(currentBoard().view.x).toBeCloseTo(4 - 4 / toward, 10)
    useApp.setState({ selectedId: 'outer' })
    wheel(20, 20, 100)
    expect(currentBoard().view.zoom).toBeCloseTo(50, 10)
    wheel(400, 300, -100)
    expect(currentBoard().view.zoom).toBeCloseTo(50, 10)
    expect(frameNow('outer')!.view.zoom).toBeCloseTo(toward, 10)
  })

  it('reaches both limits of the zoom, and never goes over them', () => {
    for (let turn = 0; turn < 60; turn++) wheel(400, 300, -300)
    expect(currentBoard().view.zoom).toBe(1e6)
    for (let turn = 0; turn < 80; turn++) wheel(400, 300, 5000)
    expect(currentBoard().view.zoom).toBe(1e-6)
  })

  it('ignores the other buttons of a mouse', () => {
    send('pointerdown', 200, 500, { button: 2 })
    send('pointermove', 300, 500)
    expect(getState().selectedId).toBeNull()
    expect(frameNow('outer')!.view.x).toBe(0)
  })

  it('leaves everything to the browser while the page is pinched', () => {
    vi.stubGlobal('visualViewport', { scale: 2 })
    expect(wheel(400, 300, -100).defaultPrevented).toBe(false)
    drag([20, 20], [120, 20])
    vi.unstubAllGlobals()
    expect(currentBoard().view).toEqual({ x: 0, y: 0, zoom: 50 })
  })
})

describe('touch', () => {
  it('zooms and moves with two fingers, and goes on with the one that is left', () => {
    send('pointerdown', 20, 100, finger(1))
    send('pointerdown', 20, 200, finger(2))
    // Twice as far apart, around the same middle
    send('pointermove', 20, 50, finger(1))
    send('pointermove', 20, 250, finger(2))
    const { x, y, zoom } = currentBoard().view
    expect(zoom).toBeCloseTo(100, 8)
    // By hand: [-7.6, 3] was in the middle of the fingers, at (20, 150), and it still is
    expect([400 + (-7.6 - x) * 100, 300 - (3 - y) * 100]).toEqual([expect.closeTo(20, 6), expect.closeTo(150, 6)])
    send('pointerup', 20, 50, finger(1))
    send('pointermove', 120, 250, finger(2))
    expect(currentBoard().view.x).toBeCloseTo(x - 1, 8)
    expect(currentBoard().view.zoom).toBeCloseTo(100, 8)
  })

  it('ends when the browser takes the finger away', () => {
    send('pointerdown', 20, 100, finger(1))
    send('pointercancel', 20, 100, finger(1))
    send('pointermove', 220, 100, finger(1))
    expect(currentBoard().view.x).toBe(0)
  })
})

describe('moving and resizing a frame', () => {
  beforeEach(() => useApp.setState({ selectedId: 'outer' }))

  it('moves with its border, in steps, as one step of undo', () => {
    const steps = getState().history.past.length
    // The left border is at x = 150, and its handle in the middle at y = 300
    drag([150, 200], [170, 210], [240, 145])
    expect(frameNow('outer')).toMatchObject({ origin: [2, 1, 0], bounds: { x: -3, y: -4, width: 10, height: 10 } })
    expect(getState().history.past).toHaveLength(steps + 1)
    expect(preview).toBeNull()
  })

  it('shows the frame at the new place before the pointer is up, and Escape takes it back', () => {
    send('pointerdown', 150, 200)
    send('pointermove', 151, 200)
    expect(preview).toBeNull()
    send('pointermove', 250, 200)
    expect(preview).toMatchObject({ kind: 'frame', id: 'outer', changes: { origin: [2, 0, 0] } })
    expect(frameNow('outer')!.origin).toEqual([0, 0, 0])
    escape()
    expect(preview).toBeNull()
    send('pointerup', 250, 200)
    expect(frameNow('outer')!.origin).toEqual([0, 0, 0])
  })

  it('gets another size with a handle, and never less than one step', () => {
    drag([650, 50], [702, 148])
    expect(frameNow('outer')!.bounds).toEqual({ x: -5, y: -5, width: 11, height: 8 })
    drag([150, 350], [5000, 350])
    expect(frameNow('outer')!.bounds).toEqual({ x: 5, y: -5, width: 1, height: 8 })
  })

  it('keeps a side that is not on a step until the pointer really pulls it', () => {
    // The step is 1 here. The right side is at 2.5, which is x = 525
    startWith(frameOf('uneven', { bounds: { x: 0, y: 0, width: 2.5, height: 0.5 } }))
    useApp.setState({ selectedId: 'uneven' })
    drag([525, 288], [526, 288], [540, 288])
    expect(frameNow('uneven')!.bounds).toEqual({ x: 0, y: 0, width: 2.5, height: 0.5 })
    drag([525, 288], [570, 288])
    expect(frameNow('uneven')!.bounds).toEqual({ x: 0, y: 0, width: 3, height: 0.5 })
  })

  it('moves along the skewed base vectors of its parent', () => {
    startWith(frameOf('parent', { basis: [[1, 0, 0] as Vec3, [1, 1, 0], [0, 0, 1]] }), frameOf('child', { parentId: 'parent', bounds: { x: 0, y: 0, width: 2, height: 2 } }))
    // The lower border goes from (400, 300) to (500, 300). One j of the parent is 50 pixels to the right and 50 up
    drag([475, 300], [525, 250])
    expect(frameNow('child')!.origin).toEqual([0, 1, 0])
  })
})

describe('drawing a frame', () => {
  beforeEach(() => { setDrawing(true) })

  it('puts it into the frame under the pointer, on whole steps', () => {
    send('pointerdown', 201, 499)
    send('pointermove', 303, 402)
    expect(preview).toEqual({ kind: 'outline', border: [[200, 400], [300, 400], [300, 500], [200, 500]] })
    send('pointerup', 303, 402)
    const { selectedId } = getState()
    expect(frameNow(selectedId!)).toMatchObject({ parentId: 'outer', origin: [-3, -3, 0], bounds: { x: -4, y: -4, width: 2, height: 2 } })
    expect(isDrawing()).toBe(false)
  })

  it('makes no frame without a size, and waits for the next try', () => {
    drag([201, 499], [203, 300])
    expect(currentBoard().frames).toHaveLength(2)
    expect(isDrawing()).toBe(true)
    escape()
    expect(isDrawing()).toBe(false)
  })

  it('uses the frame around a frame whose base vectors are on one line', () => {
    startWith(frameOf('outer'), frameOf('flat', { parentId: 'outer', basis: [[1, 1, 0], [2, 2, 0], [0, 0, 1]] }))
    drag([400, 300], [500, 200])
    expect(frameNow(getState().selectedId!)!.parentId).toBe('outer')
  })
})

it('shows the coordinates in the system under the pointer', () => {
  send('pointermove', 20, 300)
  expect(readout).toBe('(−7.60, 0)')
  // The inner frame has its origin at [2, 2] of the outer one
  send('pointermove', 525, 200)
  expect(readout).toBe('(0.50, 0)')
  send('pointerleave', 525, 200)
  expect(readout).toBeNull()
  send('pointermove', 525, 200, finger(1))
  expect(readout).toBeNull()
})

it('shows bent coordinates by their names, and asks Python about an own mapping', async () => {
  // The middle of the frame is at [2, 2] of the board, and a unit is 50 pixels
  const over = (coordinates: Coordinates) => {
    startWith(frameOf('inner', { origin: [2, 2, 0], bounds: { x: 1, y: 1, width: 2, height: 2 }, coordinates }))
    send('pointermove', 525, 175)
  }
  over({ type: 'polar' })
  expect(readout).toBe('r = 0.71, θ = 0.79')
  usePreferences.setState({ angles: 'degrees' })
  over({ type: 'polar' })
  expect(readout).toBe('r = 0.71, θ = 45°')
  usePreferences.setState({ angles: 'numbers' })
  over({ type: 'logarithmic', x: false, y: true, base: 10 })
  expect(readout).toBe('x = 0.50, y = 3.2')
  over({ type: 'polar', straight: { shift: [0, 0], scale: [0.5, 0.25] } })
  expect(readout).toBe('r = 1.00, θ = 2.00')
  over(newCoordinates('own', '2d'))
  await vi.waitFor(() => expect(readout).toBeNull())
  expect([placesText(newCoordinates('own', '2d'), '2d', []), placesText(newCoordinates('own', '2d'), '2d', [[1, 2]]), placesText(newCoordinates('own', '2d'), '2d', [[1, 2], [-1, -2]])])
    .toEqual(['No coordinates here', 'u = 1.00, v = 2.00', '2 answers: u = 1.00, v = 2.00 or u = −1.00, v = −2.00'])
})

describe('a 3D frame', () => {
  const inner = () => frameNow('inner')!
  const cameraNow = () => frameNow('outer')!.camera
  // From above, with x to the right: 500 pixels show 40·tan(22.5°)·2 = 33.1 units
  const PIXELS = 500 / (80 * Math.tan(Math.PI / 8))
  const at = (x: number, y: number): [number, number] => [400 + PIXELS * x, 300 - PIXELS * y]
  beforeEach(() => {
    startWith(
      frameOf('outer', { mode: '3d', camera: { position: [0, -0.004, 40], target: [0, 0, 0] } }),
      frameOf('inner', { mode: '3d', parentId: 'outer', basis: [[3, 2, 0], [1, 1, 0], [0, 0, 1]] }))
    useApp.setState({ selectedId: null })
  })

  it('selects what is under a click, and not a frame whose box is there', () => {
    drag(at(8.5, 6))
    expect(getState().selectedId).toBe('inner')
    drag(at(-9, 6))
    expect(getState().selectedId).toBe('outer')
  })

  it('turns with the left button, pans with the others and with Shift', () => {
    drag(at(-9, 6), at(-9, 3))
    expect(getState().selectedId).toBe('outer')
    expect(cameraNow().target).toEqual([0, 0, 0])
    expect(cameraNow().position[1]).toBeCloseTo(-0.004, 1)
    drag(at(-9, 3), at(-9, 6))
    expect(cameraNow().position[1]).toBeLessThan(-5)

    startWith(frameOf('outer', { mode: '3d', camera: { position: [0, -0.004, 40], target: [0, 0, 0] } }))
    for (const [index, options] of [{ button: 2 }, { button: 1 }, { shiftKey: true }].entries()) {
      send('pointerdown', ...at(0, 0), options)
      send('pointermove', ...at(3, 2))
      send('pointerup', ...at(3, 2))
      expect(cameraNow().target).toEqual([expect.closeTo(-3 * (index + 1), 2), expect.closeTo(-2 * (index + 1), 2), expect.closeTo(0, 2)])
    }
    expect(frameNow('outer')!.origin).toEqual([0, 0, 0])
  })

  it('zooms when it or a frame inside is selected, and otherwise the board does', () => {
    wheel(...at(0, 0), -100)
    expect(currentBoard().view.zoom).toBeGreaterThan(51)
    expect(cameraNow().position[2]).toBe(40)
    useApp.setState({ selectedId: 'inner' })
    wheel(400, 300, -100)
    expect(cameraNow().position[2]).toBeCloseTo(40 / Math.exp(0.18), 3)
  })

  it('opens no menu, but the board does', () => {
    const menu = (x: number, y: number) => {
      const event = new MouseEvent('contextmenu', { clientX: x, clientY: y, cancelable: true })
      canvas.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(menu(...at(0, 0))).toBe(true)
    expect(menu(20, 20)).toBe(false)
  })

  it('gets a frame inside the selected one with four clicks', () => {
    useApp.setState({ selectedId: 'outer' })
    setDrawing(true)
    send('pointermove', ...at(5, -4.8))
    expect(useDraft.getState().draft).toMatchObject({ parentId: 'outer', points: [], next: [4, -4, 0] })
    drag(at(5, -5))
    drag(at(5, -5))
    expect(useDraft.getState().problem).toMatch(/needs a length/)
    drag(at(9, -5))
    drag(at(5, -1))
    expect(isDrawing()).toBe(true)
    expect(currentBoard().frames).toHaveLength(2)
    // Turning the view in between sets no point
    drag(at(0, 0), at(0, 5))
    expect(useDraft.getState().draft!.points).toHaveLength(3)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(isDrawing()).toBe(false)
    expect(frameNow(getState().selectedId!)).toMatchObject({ parentId: 'outer', mode: '3d' })
    expect(useDraft.getState().draft).toBeNull()
    expect(inner()).toBeDefined()
  })

  it('gets a frame inside it without a selection when it fills the window', () => {
    maximize('outer')
    useApp.setState({ selectedId: null })
    setDrawing(true)
    drag([400, 300])
    expect(useDraft.getState().draft).toMatchObject({ parentId: 'outer', points: [[0, 0, 0]] })
    setDraft(null)
  })

  it('gets a 2D frame above it when nothing in it is selected', () => {
    setDrawing(true)
    drag([200, 500], [300, 400])
    expect(frameNow(getState().selectedId!)).toMatchObject({ parentId: null, mode: '2d' })
  })
})
