import { newFrame, newId } from '../core/board/create'
import { frameAt, isVisibleIn, panned, placedFrame, zoomed, type Layout, type PlacedFrame } from '../core/board/layout'
import { placeAfterMove } from '../core/board/commands'
import { LIMITS } from '../core/board/limits'
import type { Frame, View } from '../core/board/schema'
import { apply, reverse, type Affine } from '../core/math/affine'
import { clipSegment } from '../core/math/clip'
import { niceStep, numberLabel, snapToStep, stepValue, type TickStep } from '../core/math/ticks'
import { distance, length, type Vec2, type Vec3 } from '../core/math/vec'
import { addFrame, dispatch, select, setBoardView, setFrameView } from '../store/actions'
import { useApp } from '../store/state'
import { isPagePinched } from '../utils/pageZoom'
import { handlesOf } from './paint'

/**
 * Mouse, touch and pen on the board, all as pointer events. One finger or the mouse has one gesture at
 * a time, and two fingers pinch.
 */

/** What is shown while a gesture goes on. The board changes once, at its end, so it is one step of undo. */
export type Preview =
  | { kind: 'frame'; id: string; changes: Pick<Frame, 'origin' | 'bounds'> }
  | { kind: 'outline'; border: Vec2[] }

export interface InputHost {
  /** What is on the screen now, with the preview. */
  layout(): Layout
  /** The step of the board. */
  gridStep(): number
  /** False for the board while a maximized frame covers it. */
  isInFront(): boolean
  /** The user pressed "Draw Frame". */
  isDrawing(): boolean
  endDrawing(): void
  preview(preview: Preview | null): void
  /** Text beside the pointer, or null for none. */
  readout(text: string | null, at: Vec2): void
}

interface Gesture {
  move(to: Vec2): void
  end(): void
  cancel(): void
}

/** What the user looks around in: the board or a frame. */
interface Looking {
  view: View
  toScreen: Affine<Vec2>
  limits: readonly [number, number]
  set(view: View): void
}

/** For one pixel of the wheel. A usual wheel turns 100 pixels, which is a fifth. */
const WHEEL_SPEED = 0.0018
/** The pinch on a touchpad arrives as a wheel with Ctrl, and small numbers. */
const PINCH_SPEED = 0.01
/** The wheel can count lines or pages. */
const WHEEL_UNITS = [1, 33, 800]
/** Frames snap to steps of at least this many pixels. */
const SNAP_PIXELS = 30
/** The pointer has to move this far before a frame moves. */
const START_PIXELS = 3
/** How near the pointer must be to a handle or a border. */
const NEAR = { mouse: 7, touch: 18 }

const CURSORS: Record<string, string> = { '1,1': 'nesw-resize', '-1,-1': 'nesw-resize', '-1,1': 'nwse-resize', '1,-1': 'nwse-resize', '0,1': 'ns-resize', '0,-1': 'ns-resize', '1,0': 'ew-resize', '-1,0': 'ew-resize' }

/** The steps to snap to along both axes of a coordinate system. */
const snapSteps = ({ basis }: Affine<Vec2>, gridStep: number) =>
  basis.map(vector => niceStep(SNAP_PIXELS / length(vector), gridStep)) as [TickStep, TickStep]

/** The coordinates of a point, with as many digits as a pixel can show. */
export function coordinatesText(toScreen: Affine<Vec2>, point: Vec2): string | null {
  const at = reverse(toScreen)?.point(point)
  if (!at) return null
  const [u, v] = at.map((value, axis) => numberLabel(value, Math.floor(Math.log10(1 / length(toScreen.basis[axis])))))
  return `(${u}, ${v})`.replaceAll('-', '−').replaceAll('e−', 'e-')
}

export function listenToPointers(element: HTMLElement, host: InputHost): () => void {
  const pointers = new Map<number, Vec2>()
  let gesture: Gesture | null = null

  const positionOf = ({ clientX, clientY }: MouseEvent): Vec2 => {
    const { left, top } = element.getBoundingClientRect()
    return [clientX - left, clientY - top]
  }

  // Looking around

  const lookInto = ({ frame, toScreen, parent }: PlacedFrame, isMaximized: boolean): Looking => ({
    toScreen,
    view: isMaximized && !parent ? useApp.getState().maximized!.view : frame.view,
    limits: isMaximized && !parent ? LIMITS.boardZoom : LIMITS.frameZoom,
    set: view => setFrameView(frame.id, view),
  })

  /** `id` is a frame, or null for the board. It is read again for each step, because every step changes it. */
  function lookingAt(id: string | null): Looking | null {
    const layout = host.layout()
    const placed = placedFrame(layout, id)
    if (placed) return lookInto(placed, layout.board === null)
    return layout.board && { view: useApp.getState().history.board.view, toScreen: layout.board, limits: LIMITS.boardZoom, set: setBoardView }
  }

  const pan = (id: string | null, from: Vec2, to: Vec2) => {
    const looking = lookingAt(id)
    const view = looking && panned(looking.view, looking.toScreen, from, to)
    if (view) looking.set(view)
  }

  const zoom = (id: string | null, at: Vec2, factor: number) => {
    const looking = lookingAt(id)
    if (!looking) return
    const view = zoomed(looking.view, looking.toScreen, at, factor, looking.limits)
    if (view.zoom !== looking.view.zoom) looking.set(view)
  }

  /** The selected frame zooms when the pointer is over it, and everything else zooms the board or the maximized frame. */
  function zoomTargetAt(point: Vec2): string | null {
    const layout = host.layout()
    const selected = placedFrame(layout, useApp.getState().selectedId)
    if (selected?.frame.mode === '2d' && isVisibleIn(selected, point)) return selected.frame.id
    return layout.board ? null : layout.frames[0]?.frame.id ?? null
  }

  // Gestures

  function startPan(id: string | null, from: Vec2): Gesture {
    let last = from
    return {
      move(to) {
        pan(id, last, to)
        last = to
      },
      end() {},
      cancel() {},
    }
  }

  function startPinch(): Gesture {
    const both = () => [...pointers.values()] as [Vec2, Vec2]
    const middleOf = ([a, b]: [Vec2, Vec2]): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    let [middle, apart] = [middleOf(both()), distance(...both())]
    const id = zoomTargetAt(middle)
    return {
      move() {
        const [nextMiddle, nextApart] = [middleOf(both()), distance(...both())]
        // Fingers on the same place have no distance to compare with
        if (apart > 1 && nextApart > 1) zoom(id, middle, nextApart / apart)
        pan(id, middle, nextMiddle)
        middle = nextMiddle
        apart = nextApart
      },
      end() {},
      cancel() {},
    }
  }

  function startMove(placed: PlacedFrame, from: Vec2): Gesture {
    const { frame, outer } = placed
    const back = reverse(outer)
    const steps = snapSteps(outer, stepAround(placed))
    let by: Vec3 = [0, 0, 0]
    let hasStarted = false
    return {
      move(to) {
        hasStarted ||= distance(from, to) >= START_PIXELS
        if (!back || !hasStarted) return
        const way = back.direction([to[0] - from[0], to[1] - from[1]])
        by = [snapToStep(way[0], steps[0]), snapToStep(way[1], steps[1]), 0]
        host.preview({ kind: 'frame', id: frame.id, changes: placeAfterMove(frame, by) })
      },
      end() {
        host.preview(null)
        dispatch({ type: 'moveFrame', id: frame.id, by })
      },
      cancel: () => host.preview(null),
    }
  }

  function startResize(placed: PlacedFrame, side: { x: number; y: number }, from: Vec2): Gesture {
    const { frame, outer } = placed
    const back = reverse(outer)
    const steps = snapSteps(outer, stepAround(placed))
    const { x, y, width, height } = frame.bounds
    let bounds = frame.bounds
    /** The new two ends along one axis, when one of them moves. */
    const stretched = (low: number, high: number, which: number, way: number, step: TickStep): [number, number] => {
      // A side that is not on a step stays there until the pointer really pulls it
      if (snapToStep(way, step) === 0) return [low, high]
      const least = stepValue(step)
      if (which > 0) return [low, Math.max(low + least, snapToStep(high + way, step))]
      return which < 0 ? [Math.min(high - least, snapToStep(low + way, step)), high] : [low, high]
    }
    return {
      move(to) {
        if (!back) return
        const way = back.direction([to[0] - from[0], to[1] - from[1]])
        const [left, right] = stretched(x, x + width, side.x, way[0], steps[0])
        const [bottom, top] = stretched(y, y + height, side.y, way[1], steps[1])
        bounds = { x: left, y: bottom, width: right - left, height: top - bottom }
        host.preview({ kind: 'frame', id: frame.id, changes: { origin: frame.origin, bounds } })
      },
      end() {
        host.preview(null)
        dispatch({ type: 'changeFrame', id: frame.id, changes: { bounds } })
      },
      cancel: () => host.preview(null),
    }
  }

  function startDrawing(from: Vec2): Gesture | null {
    const layout = host.layout()
    let parent = frameAt(layout, from)
    // Base vectors on one line give no coordinates to draw with, so the frame around it is used
    while (parent && (parent.frame.mode === '3d' || !reverse(parent.toScreen))) parent = parent.parent
    const toScreen = parent?.toScreen ?? layout.board
    const back = toScreen && reverse(toScreen)
    if (!toScreen || !back) return null
    const steps = snapSteps(toScreen, parent?.frame.gridStep ?? host.gridStep())
    const snapped = (point: Vec2) => back.point(point).map((value, axis) => snapToStep(value, steps[axis])) as Vec2
    const start = snapped(from)
    let [min, max] = [start, start]
    return {
      move(to) {
        const end = snapped(to)
        min = [Math.min(start[0], end[0]), Math.min(start[1], end[1])]
        max = [Math.max(start[0], end[0]), Math.max(start[1], end[1])]
        const corners: Vec2[] = [[min[0], max[1]], max, [max[0], min[1]], min]
        host.preview({ kind: 'outline', border: corners.map(corner => apply(toScreen, corner)) })
      },
      end() {
        host.preview(null)
        const [width, height] = [max[0] - min[0], max[1] - min[1]]
        // Only a click, so the user can try again
        if (!(width > 0 && height > 0)) return
        addFrame(newFrame({
          id: newId(), parentId: parent?.frame.id ?? null, mode: '2d',
          origin: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, 0],
          bounds: { x: min[0], y: min[1], width, height },
        }))
        host.endDrawing()
      },
      cancel: () => host.preview(null),
    }
  }

  /** The step of the coordinates that a frame lies in. */
  const stepAround = ({ parent }: PlacedFrame) => parent?.frame.gridStep ?? host.gridStep()

  /** What of the selected frame can be moved at a point: a handle, its border, or nothing. */
  function gripAt(point: Vec2, near: number): { placed: PlacedFrame; handle: { x: number; y: number } | null } | null {
    const layout = host.layout()
    const placed = placedFrame(layout, useApp.getState().selectedId)
    if (!placed?.clip || (layout.board === null && !placed.parent)) return null
    if (placed.parent && !isVisibleIn(placed.parent, point)) return null
    const handles = handlesOf(placed).map(handle => ({ ...handle, away: distance(handle.at, point) })).sort((a, b) => a.away - b.away)
    if (handles[0].away <= near) return { placed, handle: handles[0] }
    const around = { min: [point[0] - near, point[1] - near] as Vec2, max: [point[0] + near, point[1] + near] as Vec2 }
    const isOnBorder = placed.border.some((corner, index) => clipSegment(corner, placed.border[(index + 1) % 4], around))
    return isOnBorder ? { placed, handle: null } : null
  }

  function startPress(point: Vec2, near: number): Gesture {
    const grip = gripAt(point, near)
    if (grip) return grip.handle ? startResize(grip.placed, grip.handle, point) : startMove(grip.placed, point)
    const layout = host.layout()
    const id = frameAt(layout, point)?.frame.id ?? null
    select(id)
    return startPan(id, point)
  }

  // Events

  function showHover(point: Vec2) {
    const layout = host.layout()
    const placed = frameAt(layout, point)
    const grip = host.isDrawing() ? null : gripAt(point, NEAR.mouse)
    element.style.cursor = host.isDrawing() ? 'crosshair' : grip ? grip.handle ? CURSORS[`${grip.handle.x},${grip.handle.y}`] : 'move' : 'grab'
    const toScreen = placed ? placed.toScreen : layout.board
    host.readout(toScreen && placed?.frame.mode !== '3d' ? coordinatesText(toScreen, point) : null, point)
  }

  const onDown = (event: PointerEvent) => {
    if ((event.pointerType === 'mouse' && event.button !== 0) || isPagePinched()) return
    // Another finger than the first two changes nothing
    if (pointers.size >= 2) return
    const point = positionOf(event)
    pointers.set(event.pointerId, point)
    element.setPointerCapture(event.pointerId)
    host.readout(null, point)
    if (pointers.size === 2) {
      gesture?.cancel()
      gesture = startPinch()
      return
    }
    gesture = host.isDrawing() ? startDrawing(point) : startPress(point, event.pointerType === 'mouse' ? NEAR.mouse : NEAR.touch)
    if (element.style.cursor === 'grab') element.style.cursor = 'grabbing'
  }

  const onMove = (event: PointerEvent) => {
    const point = positionOf(event)
    if (!pointers.has(event.pointerId)) {
      if (event.pointerType !== 'touch') showHover(point)
      return
    }
    pointers.set(event.pointerId, point)
    gesture?.move(point)
  }

  const release = (event: PointerEvent, isDone: boolean) => {
    if (!pointers.delete(event.pointerId)) return
    const wasPinch = pointers.size === 1
    if (isDone) gesture?.end()
    else gesture?.cancel()
    // The finger that is left goes on with a pan
    const [rest] = pointers.values()
    gesture = wasPinch ? startPan(zoomTargetAt(rest), rest) : null
    if (pointers.size === 0 && event.pointerType !== 'touch') showHover(positionOf(event))
  }
  const onUp = (event: PointerEvent) => release(event, true)
  // Also comes after every "up", and then the pointer is gone already
  const onLost = (event: PointerEvent) => release(event, false)
  const onLeave = (event: PointerEvent) => host.readout(null, positionOf(event))

  const onWheel = (event: WheelEvent) => {
    if (isPagePinched()) return
    event.preventDefault()
    const turned = event.deltaY * WHEEL_UNITS[event.deltaMode]
    const amount = event.ctrlKey ? Math.max(-8, Math.min(8, turned)) * PINCH_SPEED : Math.max(-300, Math.min(300, turned)) * WHEEL_SPEED
    const point = positionOf(event)
    zoom(zoomTargetAt(point), point, Math.exp(-amount))
    if (pointers.size === 0) showHover(point)
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !host.isInFront() || (!gesture && !host.isDrawing())) return
    // Otherwise the same key would also close the maximized frame
    event.stopImmediatePropagation()
    gesture?.cancel()
    gesture = null
    if (host.isDrawing()) host.endDrawing()
  }

  const listeners: [string, (event: never) => void][] = [
    ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onLost],
    ['lostpointercapture', onLost], ['pointerleave', onLeave],
  ]
  for (const [name, listener] of listeners) element.addEventListener(name, listener as EventListener)
  element.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('keydown', onKey, { capture: true })
  return () => {
    for (const [name, listener] of listeners) element.removeEventListener(name, listener as EventListener)
    element.removeEventListener('wheel', onWheel)
    window.removeEventListener('keydown', onKey, { capture: true })
  }
}
