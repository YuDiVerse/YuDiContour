import { copyFrame, withDescendants, type Command } from '../core/board/commands'
import { DEFAULT_BOARD_VIEW, DEFAULT_CAMERA, newId } from '../core/board/create'
import { renewFrames } from '../core/board/file'
import { allowedView, execute, lookAtBoard, lookIntoFrame, redo, undo, type History } from '../core/board/history'
import { LIMITS } from '../core/board/limits'
import type { Board, Camera, Frame, View } from '../core/board/schema'
import { add, distance, scale, subtract } from '../core/math/vec'
import { frameCorners } from '../utils/frameSpace'
import { coordinateFrames } from './coordinateFrames'
import { hasFinished, hasFinishedOnce, requestRun } from './runner'
import { currentBoard, findFrame, useApp, type AppState, type Notice } from './state'

/** Every way to change the state. The interface calls these, and so will the assistant in phase 13. */

const { getState, setState } = useApp

// Messages

export const notify = (notice: Notice) =>
  setState(({ notices }) => ({ notices: [...notices.filter(({ key }) => key !== notice.key), notice] }))

export function dismiss(key: Notice['key']): void {
  if (getState().notices.some(notice => notice.key === key)) {
    setState(({ notices }) => ({ notices: notices.filter(notice => notice.key !== key) }))
  }
}

// The board

/** Shows another state of the board, and runs the frames that `mayRun` accepts when their code is new. */
function show(history: History, mayRun: (frame: Frame, before: Frame | undefined) => boolean, isDraft = false) {
  const before = new Map(currentBoard().frames.map(frame => [frame.id, frame]))
  const { frames } = history.board
  const ids = new Set(frames.map(({ id }) => id))
  const keep = <T>(record: Readonly<Record<string, T>>) =>
    Object.keys(record).every(id => ids.has(id)) ? record : Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)))
  setState(({ scenes, runs, selectedId, maximized }) => ({
    history,
    scenes: keep(scenes),
    runs: keep(runs),
    selectedId: selectedId !== null && ids.has(selectedId) ? selectedId : null,
    maximized: maximized && ids.has(maximized.id) ? maximized : null,
  }))
  dismiss('change')
  const { foreignIds } = getState()
  for (const frame of frames) {
    const old = before.get(frame.id)
    if (old?.code !== frame.code && !foreignIds.has(frame.id) && mayRun(frame, old)) requestRun(frame.id, { isDraft })
  }
}

/** Changes the board, or tells the user why that is not possible. */
export function dispatch(command: Command): boolean {
  const { history } = getState()
  const result = execute(history, command, performance.now())
  if (!result.ok) {
    notify({ key: 'change', kind: 'error', text: result.message })
    return false
  }
  // Code runs when the user asks for it. Everything else the app writes into the code, and shows at once
  if (result.history !== history) show(result.history, (_, before) => command.type !== 'setCode' && before !== undefined, command.type === 'setParameters')
  return true
}

export const undoChange = () => show(undo(getState().history), hasFinishedOnce)
export const redoChange = () => show(redo(getState().history), hasFinishedOnce)

export function runByUser(id: string): void {
  const { foreignIds } = getState()
  if (foreignIds.has(id)) {
    const rest = new Set([...foreignIds].filter(one => one !== id))
    setState({ foreignIds: rest })
    if (!currentBoard().frames.some(frame => rest.has(frame.id))) dismiss('foreign')
  }
  requestRun(id, { isByUser: true })
}

const runAll = (frames: readonly Frame[]) => {
  const { foreignIds } = getState()
  for (const { id } of frames) if (foreignIds.has(id)) runByUser(id)
}

/** Frames from a file or from another person do not run by themselves. This tells the user, with a way to do it. */
export function markForeign(ids: readonly string[]): void {
  setState(({ foreignIds }) => ({ foreignIds: new Set([...foreignIds, ...ids]) }))
  const { foreignIds } = getState()
  if (!currentBoard().frames.some(({ id }) => foreignIds.has(id))) return
  notify({
    key: 'foreign', kind: 'info',
    text: 'Code from a file does not run by itself. Look at it first, or run it if you trust where it comes from.',
    action: { label: 'Run all frames', run: () => runAll(currentBoard().frames) },
  })
}

// Frames

export function addFrame(frame: Frame): void {
  if (dispatch({ type: 'addFrames', frames: [frame] })) select(frame.id)
}

export function duplicateFrame(id: string): void {
  const board = currentBoard()
  const ids = withDescendants(board.frames, [id])
  const originals = board.frames.filter(frame => ids.has(frame.id))
  const copies = copyFrame(board, id, newId)
  const { foreignIds } = getState()
  const foreign = copies.filter((_, index) => foreignIds.has(originals[index].id)).map(copy => copy.id)
  if (!dispatch({ type: 'addFrames', frames: copies })) return
  if (foreign.length > 0) markForeign(foreign)
  copies.forEach((copy, index) => {
    if (!foreign.includes(copy.id) && hasFinished(originals[index])) requestRun(copy.id)
  })
  select(copies[originals.findIndex(frame => frame.id === id)].id)
}

/** Puts the frames of another board into this one. One undo takes them all away. */
export function addFramesOf(board: Board): void {
  const frames = renewFrames(board.frames, newId)
  if (dispatch({ type: 'addFrames', frames })) markForeign(frames.map(({ id }) => id))
}

export const select = (id: string | null) => {
  if (getState().selectedId !== id) setState({ selectedId: id })
}

/** One undo brings them back. */
export const clearBoard = () => dispatch({ type: 'deleteFrames', ids: currentBoard().frames.map(({ id }) => id) })

// Looking around

export const setBoardView = (view: View) => setState(({ history }) => ({ history: lookAtBoard(history, view) }))

/** The view is the one on the screen, so for a maximized frame it is the maximized view. */
export function setFrameView(id: string, view: View, camera?: Camera): void {
  const { history, maximized } = getState()
  if (maximized?.id !== id) {
    setState({ history: lookIntoFrame(history, id, { view, camera }) })
    return
  }
  const allowed = allowedView(view, LIMITS.boardZoom)
  if (!allowed) return
  setState({
    history: lookIntoFrame(history, id, { view: { ...allowed, zoom: allowed.zoom * maximized.zoomRatio }, camera }),
    maximized: { ...maximized, view: allowed },
  })
}

/** Shows one frame in the whole window, so much larger that all of it still fits. */
export function maximize(id: string): void {
  const state = getState()
  const frame = findFrame(state, id)
  if (!frame) return
  const frames = coordinateFrames({ ...state, maximized: null })
  const { view, settings } = state.history.board
  const [width, height] = [window.innerWidth, window.innerHeight]
  const border = frameCorners(frames.find(one => one.id === id)!, frames, { ...view, ...settings }, width, height)
  const size = (axis: 0 | 1) => {
    const values = border.map(corner => corner[axis])
    return Math.max(...values) - Math.min(...values)
  }
  let zoom = view.zoom
  for (let next: Frame | undefined = frame; next; next = findFrame(state, next.parentId)) zoom *= next.view.zoom
  zoom *= Math.min(width / Math.max(size(0), 1), height / Math.max(size(1), 1))
  const maximizedView = allowedView({ ...frame.view, zoom }, LIMITS.boardZoom) ?? { ...frame.view, zoom: LIMITS.boardZoom[0] }
  setState({
    selectedId: id,
    maximized: { id, view: maximizedView, zoomRatio: frame.view.zoom / maximizedView.zoom },
  })
}

/** How much the toolbar can zoom: pixels per unit, or how near a 3D camera is. */
const CAMERA_ZOOM = [0.05, 50] as const
const zoomOfCamera = ({ position, target }: Camera) =>
  distance(DEFAULT_CAMERA.position, DEFAULT_CAMERA.target) / distance(position, target)

/** The zoom of what fills the window: the board or the maximized frame. */
export function currentZoom(state: AppState): { zoom: number; limits: readonly [number, number] } {
  const { maximized, history: { board } } = state
  const frame = findFrame(state, maximized?.id ?? null)
  if (maximized && frame?.mode === '3d') return { zoom: zoomOfCamera(frame.camera), limits: CAMERA_ZOOM }
  return { zoom: maximized?.view.zoom ?? board.view.zoom, limits: LIMITS.boardZoom }
}

function zoomTo(zoom: number) {
  const state = getState()
  const { maximized, history: { board } } = state
  const frame = findFrame(state, maximized?.id ?? null)
  if (!maximized || !frame) {
    setBoardView({ ...board.view, zoom })
  } else if (frame.mode === '3d') {
    const { position, target } = frame.camera
    const allowed = Math.min(CAMERA_ZOOM[1], Math.max(CAMERA_ZOOM[0], zoom))
    const away = scale(subtract(position, target), zoomOfCamera(frame.camera) / allowed)
    setFrameView(frame.id, maximized.view, { target, position: add(target, away) })
  } else {
    setFrameView(frame.id, { ...maximized.view, zoom })
  }
}

export const zoomBy = (factor: number) => zoomTo(currentZoom(getState()).zoom * factor)

export function resetZoom(): void {
  const state = getState()
  const frame = findFrame(state, state.maximized?.id ?? null)
  if (frame?.mode === '3d') setFrameView(frame.id, state.maximized!.view, DEFAULT_CAMERA)
  else zoomTo(DEFAULT_BOARD_VIEW.zoom)
}

export const minimize = () => setState({ maximized: null })
