import { DEFAULT_BOARD_VIEW } from '../core/board/create'
import { allowedView, lookAtBoard, lookIntoFrame } from '../core/board/history'
import { layoutOfMaximized, panned, placedFrame } from '../core/board/layout'
import { LIMITS } from '../core/board/limits'
import { contentOf } from '../core/board/bounds'
import { boxOf, mostZoomFor, viewOfBoxes, viewOfContent, viewWithBox } from '../core/board/place'
import type { Frame, View } from '../core/board/schema'
import type { Size } from '../core/math/camera'
import { boxAround } from '../core/math/clip'
import { areaSize, freeSize, fromFree, toFree } from './area'
import { CAMERA_ZOOM, cameraFrameOf, fitCamera, panCamera, turnCamera, zoomCamera, zoomOfCamera } from './cameras'
import { layoutIn } from './layout'
import { wantsStillness } from './preferences'
import { atMoment, viewBehind } from './shown'
import { currentBoard, findFrame, useApp, type AppState } from './state'

/** Looking around on the board and in its frames. It is saved with the board, but it is no step of undo. */

const { getState, setState } = useApp

export const setBoardView = (view: View) => setState(({ history }) => ({ history: lookAtBoard(history, view) }))

/** The view is the one on the screen, so for a maximized frame it is the maximized view. */
export function setFrameView(id: string, view: View): void {
  const { history, maximized } = getState()
  if (maximized?.id !== id) {
    setState({ history: lookIntoFrame(history, id, { view }) })
    return
  }
  const allowed = allowedView(view, LIMITS.boardZoom)
  if (!allowed) return
  setState({
    history: lookIntoFrame(history, id, { view: { ...allowed, zoom: allowed.zoom * maximized.zoomRatio } }),
    maximized: { ...maximized, view: allowed },
  })
}

/** The same for the view that one sees at the moment of an animation. */
export function lookIn(id: string, view: View): void {
  setFrameView(id, viewBehind(getState(), id, view))
}

/** How many times larger a frame can be on the whole of an area, so that all of it still fits. */
function roomFor(state: AppState, id: string, { width, height }: Size): number | null {
  // A frame inside a 3D frame has no place of its own
  const box = placedFrame(layoutIn(state, 'board', { width, height }), id)?.box
  if (!box) return null
  const size = (axis: 0 | 1) => Math.max(box.max[axis] - box.min[axis], 1)
  return Math.min(width / size(0), height / size(1))
}

/** A frame that fills the area stays whole when a panel takes a part of it. `from` is the view that it had in the whole area. */
export function keepWhole(id: string, from: View, before: Size, now: Size): void {
  const [old, room] = [roomFor(getState(), id, before), roomFor(getState(), id, now)]
  if (old && room) setFrameView(id, { ...from, zoom: from.zoom * room / old })
}

/** Shows one frame on the whole board area, so much larger that all of it still fits. */
export function maximize(id: string): void {
  const state = getState()
  const frame = findFrame(state, id)
  if (!frame) return
  const room = roomFor(state, id, areaSize())
  if (!room) return
  let zoom = state.history.board.view.zoom
  for (let next: Frame | undefined = frame; next; next = findFrame(state, next.parentId)) zoom *= next.view.zoom
  zoom *= room
  const maximizedView = allowedView({ ...frame.view, zoom }, LIMITS.boardZoom) ?? { ...frame.view, zoom: LIMITS.boardZoom[0] }
  setState({
    selectedId: id,
    maximized: { id, view: maximizedView, zoomRatio: frame.view.zoom / maximizedView.zoom },
  })
}

/** The zoom of what fills the window: the board or the maximized frame. */
export function currentZoom(given: AppState): { zoom: number; limits: readonly [number, number] } {
  const state = atMoment(given)
  const { maximized, history: { board } } = state
  const frame = findFrame(state, maximized?.id ?? null)
  if (maximized && frame?.mode === '3d') return { zoom: zoomOfCamera(frame.camera), limits: CAMERA_ZOOM }
  return { zoom: maximized?.view.zoom ?? board.view.zoom, limits: LIMITS.boardZoom }
}

function zoomTo(zoom: number) {
  const state = atMoment(getState())
  const { maximized, history: { board } } = state
  const frame = findFrame(state, maximized?.id ?? null)
  if (!maximized || !frame) {
    setBoardView({ ...board.view, zoom })
  } else if (frame.mode === '3d') {
    zoomCamera(frame, zoom)
  } else {
    lookIn(frame.id, { ...maximized.view, zoom })
  }
}

export const zoomBy = (factor: number) => zoomTo(currentZoom(getState()).zoom * factor)

export const minimize = () => setState({ maximized: null })

const FLY_MS = 260

/** Moves the view of the board there. The user can take over at any time. */
export function flyTo(target: View): void {
  const start = currentBoard().view
  if (wantsStillness() || typeof requestAnimationFrame !== 'function') return setBoardView(target)
  const { id } = currentBoard()
  const from = performance.now()
  let last = start
  const step = (now: number) => {
    if (currentBoard().id !== id || currentBoard().view !== last) return
    const part = Math.min(1, Math.max(0, (now - from) / FLY_MS))
    const eased = 1 - (1 - part) ** 3
    // The zoom grows by the same factor in each moment, and the middle follows it
    const zoom = start.zoom * (target.zoom / start.zoom) ** eased
    const way = target.zoom === start.zoom ? eased : (1 / zoom - 1 / start.zoom) / (1 / target.zoom - 1 / start.zoom)
    setBoardView(part === 1 ? target : { x: start.x + (target.x - start.x) * way, y: start.y + (target.y - start.y) * way, zoom })
    last = currentBoard().view
    if (part < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** The outermost frame around this one, whose place is on the board itself. */
export function outermost(state: AppState, id: string): Frame | undefined {
  let frame = findFrame(state, id)
  while (frame?.parentId) frame = findFrame(state, frame.parentId)
  return frame
}

/** Brings a frame into the visible part of the board, when it is not there. */
export function showFrame(id: string): void {
  const state = getState()
  const frame = outermost(state, id)
  if (!frame || state.maximized) return
  const { view } = state.history.board
  const next = fromFree(viewWithBox(toFree(view), boxOf(frame), freeSize()))
  if (next.x !== view.x || next.y !== view.y || next.zoom !== view.zoom) flyTo(next)
}

/** Shows all of what fills the board area: every frame, or everything in the maximized one. */
export function fitAll(isSmooth = true): void {
  const state = atMoment(getState())
  const frame = findFrame(state, state.maximized?.id ?? null)
  if (frame?.mode === '3d') return fitCamera(frame.id)
  if (frame) {
    const { frames } = state.history.board
    const [area, free] = [areaSize(), freeSize()]
    const placeFor = (view: View) => layoutOfMaximized(frames, frame.id, view, area).frames[0].toScreen
    const { box, hasMore } = contentOf(state.scenes[frame.id] ?? [])
    const boxes = [...box ? [box] : [], ...frames.filter(({ parentId }) => parentId === frame.id).map(boxOf)]
    const view = viewOfContent(frame, { box: boxes.length > 0 ? boxAround(boxes.flatMap(({ min, max }) => [min, max])) : null, hasMore }, placeFor({ x: 0, y: 0, zoom: 1 }), free)
    // From the middle of the area to the middle of what nothing covers
    const moved = view && panned(view, placeFor(view), [area.width / 2, area.height / 2], [area.width - free.width / 2, free.height / 2])
    return moved ? lookIn(frame.id, moved) : undefined
  }
  fitBoard(isSmooth)
}

/** Shows all frames on the board, also while one of them fills it. */
export function fitBoard(isSmooth: boolean): void {
  const boxes = currentBoard().frames.filter(({ parentId }) => parentId === null).map(boxOf)
  const fitting = viewOfBoxes(boxes, freeSize(), mostZoomFor(boxes, 2 * DEFAULT_BOARD_VIEW.zoom))
  const view = fitting ? fromFree(fitting) : DEFAULT_BOARD_VIEW
  if (isSmooth) flyTo(view)
  else setBoardView(view)
}

/** The 3D frame that the keys turn: the maximized or the selected one. */
export function spaceInHand(state: AppState): Frame | null {
  const id = state.maximized?.id ?? state.selectedId
  return id === null ? null : cameraFrameOf(state, id)
}

/** Looks further to the right and up by these pixels. In 3D the camera goes around its target, or moves with `isPan`. */
export function lookBy(right: number, up: number, isPan = false): void {
  const state = atMoment(getState())
  const space = spaceInHand(state)
  if (space) return isPan ? panCamera(space, right, up) : turnCamera(space, right, up)
  const { maximized, history: { board: { view } } } = state
  const { width, height } = areaSize()
  const { board, frames: [first] } = layoutIn(state, 'maximized', { width, height })
  // The base vectors of a frame say where right and up are
  const next = panned(maximized?.view ?? view, board ?? first.toScreen, [width / 2, height / 2], [width / 2 - right, height / 2 + up])
  if (!next) return
  if (maximized) lookIn(maximized.id, next)
  else setBoardView(next)
}

/** The same for the zoom. The buttons use `zoomBy`, which never means a selected frame. */
export function zoomInHand(factor: number): void {
  const space = spaceInHand(getState())
  if (space) zoomCamera(space, zoomOfCamera(space.camera) * factor)
  else zoomBy(factor)
}
