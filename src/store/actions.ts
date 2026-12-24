import { applyCommand, copyFrame, withDescendants, type Command } from '../core/board/commands'
import { newId, nextFrameName } from '../core/board/create'
import { renewFrames } from '../core/board/file'
import { execute, redo, undo, type ExecuteResult, type History } from '../core/board/history'
import { hasSameInputs } from '../core/board/inputs'
import type { Board, Frame } from '../core/board/schema'
import { hasFinished, hasFinishedOnce, requestRun } from './runner'
import { currentBoard, useApp, type Notice } from './state'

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
  setState(({ scenes, runs, drawnBy, selectedId, maximized }) => ({
    history,
    scenes: keep(scenes),
    runs: keep(runs),
    drawnBy: keep(drawnBy),
    selectedId: selectedId !== null && ids.has(selectedId) ? selectedId : null,
    maximized: maximized && ids.has(maximized.id) ? maximized : null,
  }))
  dismiss('change')
  const { foreignIds } = getState()
  for (const frame of frames) {
    const old = before.get(frame.id)
    if (!(old && hasSameInputs(old, frame)) && !foreignIds.has(frame.id) && mayRun(frame, old)) requestRun(frame.id, { isDraft })
  }
}

/** Changes the board, or tells the user why that is not possible. */
export function dispatch(command: Command): boolean {
  const { trialId } = getState()
  // Deleting the frame of an open form is the same as closing the form
  if (command.type === 'deleteFrames' && trialId !== null && command.ids.includes(trialId)) endTrial(null)
  const { history } = getState()
  const result = executeBeside(history, command)
  if (!result.ok) {
    notify({ key: 'change', kind: 'error', text: result.message })
    return false
  }
  // Code runs when the user asks for it. When something else changes that it uses, it runs again at once
  const mayRun = (frame: Frame, before: Frame | undefined) => command.type !== 'setCode' && before !== undefined &&
    (hasFinishedOnce(frame) || getState().runs[frame.id]?.status === 'failed')
  if (result.history !== history) show(result.history, mayRun, command.type === 'setParameters')
  return true
}

/** A frame of an open form gets its changes, but none of them is a step of undo, and no step has the frame. */
function executeBeside(history: History, command: Command): ExecuteResult {
  const { frames } = history.board
  const trial = frames.find(({ id }) => id === getState().trialId)
  if (!trial) return execute(history, command, performance.now())
  if ('id' in command && command.id === trial.id) {
    const result = applyCommand(history.board, command)
    return result.ok ? { ok: true, history: { ...history, board: result.board } } : result
  }
  const result = execute(withFrames(history, frames.filter(one => one !== trial)), command, performance.now())
  return result.ok ? { ok: true, history: withFrames(result.history, [...result.history.board.frames, trial]) } : result
}

/** Undo closes an open form first, because that is the last thing the user did. */
export function undoChange(): void {
  if (getState().trialId !== null) endTrial(null)
  else show(undo(getState().history), hasFinishedOnce)
}

export function redoChange(): void {
  if (getState().trialId === null) show(redo(getState().history), hasFinishedOnce)
}

const withFrames = (history: History, frames: Frame[]): History => ({ ...history, board: { ...history.board, frames } })

/** Shows a frame that is not a part of the board yet, for an open form. */
export function startTrial(frame: Frame): void {
  const { history } = getState()
  setState({ history: withFrames(history, [...history.board.frames, frame]), trialId: frame.id, selectedId: frame.id })
}

/** Ends that. With a content the frame becomes a part of the board, as one step of undo. */
export function endTrial(content: Pick<Frame, 'code' | 'parameters'> | null): boolean {
  const { history, trialId } = getState()
  const frame = history.board.frames.find(({ id }) => id === trialId)
  setState({ trialId: null })
  if (!frame) return false
  const without = withFrames(history, history.board.frames.filter(one => one !== frame))
  const result = content && execute(without, { type: 'addFrames', frames: [{ ...frame, ...content }] }, performance.now())
  if (result?.ok) {
    show(result.history, hasFinishedOnce)
    return true
  }
  show(without, () => false)
  if (result) notify({ key: 'change', kind: 'error', text: result.message })
  return false
}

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
  const named = { name: nextFrameName(currentBoard().frames), ...frame }
  if (dispatch({ type: 'addFrames', frames: [named] })) select(frame.id)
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
