import { newFrame, newId } from '../core/board/create'
import { frameAt, isVisibleIn, panned, placedFrame, zoomed, type PlacedFrame } from '../core/board/layout'
import { placeAfterMove } from '../core/board/commands'
import { LIMITS } from '../core/board/limits'
import { isBending } from '../core/board/coordinates'
import { placesText, placeText } from '../core/board/placeText'
import type { Frame, View } from '../core/board/schema'
import { apply, reverse, type Affine } from '../core/math/affine'
import { clipSegment } from '../core/math/clip'
import { niceStep, snapToStep, stepValue, type TickStep } from '../core/math/ticks'
import { distance, length, type Vec2, type Vec3 } from '../core/math/vec'
import type { ScreenSpace } from '../render3d/screen'
import { hasDraftParent, hasSelection, panSpace, turnSpace, zoomSpace } from '../render3d/input'
import { addFrame, dispatch, select } from '../store/actions'
import { drawnParts, finishDraft } from '../store/draft'
import { lookIn, maximize, minimize, setBoardView } from '../store/looking'
import { atMoment } from '../store/shown'
import { usePreferences } from '../store/preferences'
import { locate } from '../store/runner'
import { useApp } from '../store/state'
import { setDrawing, useUi } from '../store/ui'
import { isPagePinched } from './pageZoom'
import type * as Hand from './objectInput'
import { handlesOf } from './paint'
import { takeBack, useBuilding } from '../store/building'
import { forget } from '../store/moving'

/**
 * Mouse, touch and pen on the board, all as pointer events. One finger or the mouse has one gesture at
 * a time, and two fingers pinch.
 */

/** What is shown while a gesture goes on. The board changes once, at its end, so it is one step of undo. */
export type Preview =
  | { kind: 'frame'; id: string; changes: Pick<Frame, 'origin' | 'bounds'> }
  | { kind: 'outline'; border: Vec2[] }

export interface InputHost extends Pick<Hand.ObjectHost, 'layout' | 'boxOf' | 'space'> {
  /** What takes hold of objects, as soon as it has loaded. */
  hand(): typeof Hand | null
  /** The step of the board. */
  gridStep(): number
  preview(preview: Preview | null): void
  /** Text beside a point, or null for none. `away` is the way to what it shall not cover. */
  readout(text: string | null, at: Vec2, away?: Vec2): void
}

type Gesture = Hand.ObjectGesture

const heldBy = ({ altKey, shiftKey }: MouseEvent): Hand.Held => ({ isFree: altKey, isUp: shiftKey })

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
/** The two clicks of a double click are not further apart on any computer that people use. */
const DOUBLE_MS = 900
/** How near the pointer must be to a handle or a border. */
const NEAR = { mouse: 7, touch: 18 }

const CURSORS: Record<string, string> = { '1,1': 'nesw-resize', '-1,-1': 'nesw-resize', '-1,1': 'nwse-resize', '1,-1': 'nwse-resize', '0,1': 'ns-resize', '0,-1': 'ns-resize', '1,0': 'ew-resize', '-1,0': 'ew-resize' }

/** The steps to snap to along both axes of a coordinate system. */
const snapSteps = ({ basis }: Affine<Vec2>, gridStep: number) =>
  basis.map(vector => niceStep(SNAP_PIXELS / length(vector), gridStep)) as [TickStep, TickStep]

const isDrawing = () => useUi.getState().isDrawing
/** The user puts a new object down with clicks. */
const isPlacing = () => Boolean(useBuilding.getState().building?.placing)

export function listenToPointers(element: HTMLElement, host: InputHost): () => void {
  const pointers = new Map<number, Vec2>()
  let gesture: Gesture | null = null
  let hand: ReturnType<typeof Hand.createObjectInput> | undefined
  const objects = () => (hand ??= host.hand()?.createObjectInput({ layout: host.layout, space: host.space, boxOf: host.boxOf, tell }))

  const positionOf = ({ clientX, clientY }: MouseEvent): Vec2 => {
    const { left, top } = element.getBoundingClientRect()
    return [clientX - left, clientY - top]
  }

  // Looking around

  const lookInto = ({ frame, toScreen, parent }: PlacedFrame, isMaximized: boolean): Looking => ({
    toScreen,
    view: isMaximized && !parent ? atMoment(useApp.getState()).maximized!.view : frame.view,
    limits: isMaximized && !parent ? LIMITS.boardZoom : LIMITS.frameZoom,
    set: view => lookIn(frame.id, view),
  })

  /** `id` is a frame, or null for the board. It is read again for each step, because every step changes it. */
  function lookingAt(id: string | null): Looking | null {
    const layout = host.layout()
    const placed = placedFrame(layout, id)
    if (placed) return lookInto(placed, layout.board === null)
    return layout.board && { view: useApp.getState().history.board.view, toScreen: layout.board, limits: LIMITS.boardZoom, set: setBoardView }
  }

  /** The same for a 3D frame. Null for all others. */
  function spaceAt(id: string | null): ScreenSpace | null {
    const placed = placedFrame(host.layout(), id)
    return placed?.frame.mode === '3d' ? host.space(placed) : null
  }

  const pan = (id: string | null, from: Vec2, to: Vec2) => {
    const space = spaceAt(id)
    if (space) return panSpace(space, from, to)
    const looking = lookingAt(id)
    const view = looking && panned(looking.view, looking.toScreen, from, to)
    if (view) looking.set(view)
  }

  const zoom = (id: string | null, at: Vec2, factor: number) => {
    const space = spaceAt(id)
    if (space) return zoomSpace(space, at, factor)
    const looking = lookingAt(id)
    if (!looking) return
    const view = zoomed(looking.view, looking.toScreen, at, factor, looking.limits)
    if (view.zoom !== looking.view.zoom) looking.set(view)
  }

  /** The selected frame zooms when the pointer is over it, and everything else zooms the board or the maximized frame. */
  function zoomTargetAt(point: Vec2): string | null {
    const layout = host.layout()
    const selected = placedFrame(layout, useApp.getState().selectedId)
    if (selected && isVisibleIn(selected, point)) return selected.frame.id
    // A frame inside a 3D frame is a part of its picture
    const placed = frameAt(layout, point)
    if (placed?.frame.mode === '3d' && hasSelection(host.space(placed))) return placed.frame.id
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

  /** Turns the picture of a 3D frame. When the pointer did not move, `click` is called instead. */
  function startTurn(id: string, from: Vec2, click?: (space: ScreenSpace) => void): Gesture {
    let last = from
    let hasStarted = false
    return {
      move(to) {
        hasStarted ||= distance(from, to) >= START_PIXELS
        const space = hasStarted && spaceAt(id)
        if (!space) return
        turnSpace(space, last, to)
        last = to
      },
      end() {
        const space = !hasStarted && spaceAt(id)
        if (space) click?.(space)
      },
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
          id: newId(), parentId: parent?.frame.id ?? null, ...drawnParts(),
          origin: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, 0],
          bounds: { x: min[0], y: min[1], width, height },
        }))
        setDrawing(false)
      },
      cancel: () => host.preview(null),
    }
  }

  /** The step of the coordinates that a frame lies in. */
  const stepAround = ({ parent }: PlacedFrame) => parent?.frame.gridStep ?? host.gridStep()

  /** What of the selected frame can be moved at a point: a handle, its border, or nothing. */
  function gripAt(point: Vec2, near: number): { placed: PlacedFrame; handle: { x: number; y: number } | null } | null {
    if (useUi.getState().isViewer) return null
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

  /** The 3D frame under the pointer, when the user draws a frame inside it. Otherwise a new frame lies on the board. */
  function drawingSpaceAt(point: Vec2): ScreenSpace | null {
    const placed = isDrawing() ? frameAt(host.layout(), point) : null
    const space = placed?.frame.mode === '3d' ? host.space(placed) : null
    return space && hasDraftParent(space) ? space : null
  }

  function startDraw(point: Vec2): Gesture | null {
    const space = drawingSpaceAt(point)
    if (!space) return startDrawing(point)
    return startTurn(space.placed.frame.id, point, now => { if (host.hand()?.clickDraft(now, point)) setDrawing(false) })
  }

  function startPress(point: Vec2, isTouch: boolean, isPan: boolean, held: Hand.Held): Gesture {
    const near = isTouch ? NEAR.touch : NEAR.mouse
    const placed = frameAt(host.layout(), point)
    const placing = isPan ? null : objects()?.startPlacing(point, isTouch, held)
    if (placing) {
      lastPlacing = performance.now()
      return placing
    }
    const grip = isPan ? null : gripAt(point, near)
    if (grip) return grip.handle ? startResize(grip.placed, grip.handle, point) : startMove(grip.placed, point)
    const object = isPan ? null : objects()?.startObject(point, near, isTouch, id => (placed?.frame.mode === '3d' ? startTurn(placed.frame.id, point) : startPan(id, point)))
    if (object) return object
    forget()
    const id = placed?.frame.id ?? null
    if (placed?.frame.mode === '3d') {
      if (!hasSelection(host.space(placed))) select(id)
      return isPan ? startPan(id, point) : startTurn(placed.frame.id, point, space => {
        const loaded = objects()
        if (loaded) loaded.selectInSpace(space, point)
        else select(id)
      })
    }
    select(id)
    return startPan(id, point)
  }

  // Events

  function showHover(point: Vec2, held: Hand.Held) {
    if (isPlacing() && objects()?.hoverPlacing(point, held)) {
      element.style.cursor = 'crosshair'
      return
    }
    const layout = host.layout()
    const placed = frameAt(layout, point)
    const drawing = drawingSpaceAt(point)
    if (drawing) host.hand()?.hoverDraft(drawing, point)
    const grip = isDrawing() ? null : gripAt(point, NEAR.mouse)
    element.style.cursor = isDrawing() ? 'crosshair' : grip ? grip.handle ? CURSORS[`${grip.handle.x},${grip.handle.y}`] : 'move' : !isDrawing() && objects()?.canMoveAt(point, NEAR.mouse) ? 'move' : 'grab'
    const toScreen = placed ? placed.toScreen : layout.board
    if (!toScreen || placed?.frame.mode === '3d') return tell(null, point)
    const coordinates = placed?.frame.coordinates
    const text = placeText(coordinates, toScreen, point, usePreferences.getState().angles)
    const place = text === null && coordinates && !isBending(coordinates) ? reverse(toScreen)?.point(point) : undefined
    if (!placed || !coordinates || !place) return tell(text, point)
    // Only Python knows the way back of an own mapping. Until it answers, the last text stays where the pointer is
    const mine = ++lastQuestion
    void locate(placed.frame.id, place).then(answers => { if (mine === lastQuestion) host.readout(answers && placesText(coordinates, '2d', answers), point) })
  }

  /** Counts the texts, because the answer of Python can come after the pointer has left. */
  let lastQuestion = 0
  function tell(text: string | null, point: Vec2, away?: Vec2) {
    lastQuestion++
    host.readout(text, point, away)
  }

  const onDown = (event: PointerEvent) => {
    if (isPagePinched()) return
    // Another finger than the first two changes nothing, and neither does another button of the mouse
    if (pointers.size >= 2 || pointers.has(event.pointerId)) return
    const point = positionOf(event)
    const isMouse = event.pointerType === 'mouse'
    const isOther = isMouse && event.button !== 0
    if (isOther && !isIn3D(point)) return
    // Drawing goes on, and the other buttons still pan
    const isPan = isOther || (isMouse && event.shiftKey && isIn3D(point) && !isPlacing() && !objects()?.canMoveAt(point, NEAR.mouse))
    pointers.set(event.pointerId, point)
    element.setPointerCapture(event.pointerId)
    tell(null, point)
    if (pointers.size === 2) {
      gesture?.cancel()
      gesture = startPinch()
      return
    }
    gesture = isDrawing() && !isPan ? startDraw(point) : startPress(point, event.pointerType === 'touch', isPan, heldBy(event))
    if (element.style.cursor === 'grab') element.style.cursor = 'grabbing'
  }

  const isIn3D = (point: Vec2) => frameAt(host.layout(), point)?.frame.mode === '3d'

  /** The right button pans in 3D, so it opens no menu there, and the middle one does not scroll the page. */
  const onOtherButton = (event: MouseEvent) => {
    if ((event.type === 'contextmenu' || event.button === 1) && isIn3D(positionOf(event))) event.preventDefault()
  }

  const onMove = (event: PointerEvent) => {
    const point = positionOf(event)
    if (!pointers.has(event.pointerId)) {
      if (event.pointerType !== 'touch') showHover(point, heldBy(event))
      return
    }
    pointers.set(event.pointerId, point)
    gesture?.move(point, heldBy(event))
  }

  const release = (event: PointerEvent, isDone: boolean) => {
    if (!pointers.delete(event.pointerId)) return
    const wasPinch = pointers.size === 1
    if (isDone) gesture?.end()
    else gesture?.cancel()
    // The finger that is left goes on, as if it was alone from the start
    const [rest] = pointers.values()
    const id = wasPinch ? zoomTargetAt(rest) : null
    gesture = !wasPinch ? null : id !== null && spaceAt(id) ? startTurn(id, rest) : startPan(id, rest)
    if (pointers.size === 0 && event.pointerType !== 'touch') showHover(positionOf(event), heldBy(event))
  }
  const onUp = (event: PointerEvent) => release(event, true)
  // Also comes after every "up", and then the pointer is gone already
  const onLost = (event: PointerEvent) => release(event, false)
  const onLeave = (event: PointerEvent) => {
    tell(null, positionOf(event))
    if (!gesture && isPlacing()) objects()?.leave()
  }

  const onWheel = (event: WheelEvent) => {
    if (isPagePinched()) return
    event.preventDefault()
    const turned = event.deltaY * WHEEL_UNITS[event.deltaMode]
    const amount = event.ctrlKey ? Math.max(-8, Math.min(8, turned)) * PINCH_SPEED : Math.max(-300, Math.min(300, turned)) * WHEEL_SPEED
    const point = positionOf(event)
    zoom(zoomTargetAt(point), point, Math.exp(-amount))
    if (pointers.size === 0) showHover(point, heldBy(event))
  }

  /** When a click put something down. The second one of a double click can come after the object is complete. */
  let lastPlacing = -Infinity
  /** Twice on a frame fills the board area with it, and twice again goes back. */
  const onDouble = (event: MouseEvent) => {
    if (isDrawing() || isPlacing() || performance.now() - lastPlacing < DOUBLE_MS) return
    const layout = host.layout()
    const placed = frameAt(layout, positionOf(event))
    if (!layout.board) minimize()
    else if (placed) maximize(placed.frame.id)
  }

  const onKey = (event: KeyboardEvent) => {
    // Alt alone would open the menu of the browser in the middle of a drag
    if (event.key === 'Alt' && (gesture || isPlacing())) return event.preventDefault()
    const isOnField = event.target instanceof Element && event.target.closest('button, input, textarea, select') !== null
    if (event.key === 'Enter' && isDrawing() && !isOnField && finishDraft()) {
      event.preventDefault()
      return setDrawing(false)
    }
    if (event.key !== 'Escape') return
    if (!gesture && !isDrawing()) {
      // One click back, and only then the form closes
      if (!takeBack()) return
      event.stopImmediatePropagation()
      return
    }
    // Otherwise the same key would also close the maximized frame
    event.stopImmediatePropagation()
    gesture?.cancel()
    gesture = null
    if (isDrawing()) setDrawing(false)
  }

  const listeners: [string, (event: never) => void][] = [
    ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onLost],
    ['lostpointercapture', onLost], ['pointerleave', onLeave],
    ['contextmenu', onOtherButton], ['mousedown', onOtherButton], ['dblclick', onDouble],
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
