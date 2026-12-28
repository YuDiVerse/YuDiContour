import { applyCommand, copyFrame, withDescendants, type Command } from '../core/board/commands'
import { newId, nextFrameName } from '../core/board/create'
import { renewFrames } from '../core/board/file'
import { execute, executeAll, redo, startHistory, undo, type ExecuteResult, type History } from '../core/board/history'
import { hasSameInputs, hasWork, usesData } from '../core/board/inputs'
import type { Board, Frame } from '../core/board/schema'
import { wantsStillness } from './preferences'
import { dropPicture, hasFinished, hasFinishedOnce, isAwaited, moveGrid, requestRun, startMove } from './runner'
import { currentBoard, useApp, type Notice } from './state'
import { mayChange, useUi } from './ui'

/** Every way to change the state. The interface calls these, and the assistant when the user keeps its proposal. */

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
  const { frames, data } = history.board
  const isDataNew = data !== currentBoard().data
  const ids = new Set(frames.map(({ id }) => id))
  const keep = <T>(record: Readonly<Record<string, T>>) =>
    Object.keys(record).every(id => ids.has(id)) ? record : Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)))
  setState(({ scenes, films, runs, drawnBy, drawnIn, selectedId, maximized }) => ({
    history,
    scenes: keep(scenes),
    films: keep(films),
    runs: keep(runs),
    drawnBy: keep(drawnBy),
    drawnIn: keep(drawnIn),
    selectedId: selectedId !== null && ids.has(selectedId) ? selectedId : null,
    maximized: maximized && ids.has(maximized.id) ? maximized : null,
  }))
  dismiss('change')
  const { foreignIds } = getState()
  for (const frame of frames) {
    const old = before.get(frame.id)
    if (old && hasSameInputs(old, frame) && !(isDataNew && usesData(frame))) continue
    const isBent = old !== undefined && JSON.stringify(old.coordinates) !== JSON.stringify(frame.coordinates)
    const straight = isBent && !isDraft && !wantsStillness() ? straightBetween(old, frame) : null
    if (straight) startMove(frame, straight)
    if (!foreignIds.has(frame.id) && mayRun(frame, old)) requestRun(frame.id, { isDraft })
    else if (isBent && !isAwaited(frame.id)) dropPicture(frame.id)
    if (straight && !isAwaited(frame.id)) moveGrid(frame.id)
  }
}

/** The straight axes, when one of both frames has them and nothing else of their coordinates is different. */
function straightBetween(before: Frame, after: Frame) {
  const [{ straight: old, ...one }, { straight, ...other }] = [before.coordinates ?? { type: null }, after.coordinates ?? { type: null }] as [Partial<NonNullable<Frame['coordinates']>>, Partial<NonNullable<Frame['coordinates']>>]
  return JSON.stringify(one) === JSON.stringify(other) && !(old && straight) ? old ?? straight ?? null : null
}

/** Moving a slider changes nothing but its value. */
function isPlaying(command: Command): boolean {
  if (command.type !== 'setParameters') return false
  const before = currentBoard().frames.find(({ id }) => id === command.id)?.parameters
  return before?.length === command.parameters.length && command.parameters.every(({ value: _, ...one }, index) => {
    const { value: __, ...old } = before[index]
    return JSON.stringify(one) === JSON.stringify(old)
  })
}

/** Changes the board, or tells the user why that is not possible. All changes with the same `gesture` are one step of undo. */
export function dispatch(command: Command, gesture?: string): boolean {
  if (!isPlaying(command) && !mayChange()) return false
  const { trialId } = getState()
  // Deleting the frame of an open form is the same as closing the form
  if (command.type === 'deleteFrames' && trialId !== null && command.ids.includes(trialId)) endTrial(null)
  const { history } = getState()
  const result = executeBeside(history, command, gesture)
  if (!result.ok) {
    notify({ key: 'change', kind: 'error', text: result.message })
    return false
  }
  // Code runs when the user asks for it. When something else changes that it uses, it runs again at once
  const mayRun = (frame: Frame, before: Frame | undefined) => command.type !== 'setCode' && before !== undefined &&
    (hasTried(frame) ||
      // The user has written new formulas for the coordinates, or this makes them 3D
      ((command.type === 'setCoordinates' || command.type === 'setMode') && (hasTried(before) || !hasWork(before))) ||
      // The picture of an open form uses the sliders too
      (command.type === 'setParameters' && getState().preview?.id === frame.id))
  if (result.history !== history) show(result.history, mayRun, command.type === 'setParameters')
  return true
}

/** A frame of an open form gets its changes, but none of them is a step of undo, and no step has the frame. */
function executeBeside(history: History, command: Command, gesture?: string): ExecuteResult {
  const { frames } = history.board
  const trial = frames.find(({ id }) => id === getState().trialId)
  if (!trial) return execute(history, command, performance.now(), gesture)
  if ('id' in command && command.id === trial.id) {
    const result = applyCommand(history.board, command)
    return result.ok ? { ok: true, history: { ...history, board: result.board } } : result
  }
  const result = execute(withFrames(history, frames.filter(one => one !== trial)), command, performance.now(), gesture)
  return result.ok ? { ok: true, history: withFrames(result.history, [...result.history.board.frames, trial]) } : result
}

/** The form that is open. `building.ts` sets it, because it builds on this file. */
let form = { isOpen: () => false, close: () => {} }
export const setForm = (next: typeof form) => { form = next }

/** Undo closes an open form first, because that is the last thing the user did, and the form would go on with the code from before. */
export function undoChange(): void {
  if (form.isOpen()) form.close()
  else show(undo(getState().history), hasFinishedOnce)
}

export function redoChange(): void {
  if (!form.isOpen()) show(redo(getState().history), hasFinishedOnce)
}

/** Shows a step of a lesson. Like looking around it is no step of undo. `isMoving`: more changes are coming. */
export function showStep(board: Board, isMoving: boolean): void {
  show({ ...getState().history, board }, hasTried, isMoving)
}

/** Its code has run here, perhaps with an error that a change of something else can solve. */
const hasTried = (frame: Frame) => hasFinishedOnce(frame) || getState().runs[frame.id]?.status === 'failed'

/** Puts other content in place of the whole board, as one step of undo. Code of others waits, as after opening a file. */
export function replaceBoard(board: Board, finished: readonly string[], foreign: readonly string[]): void {
  if (getState().trialId !== null) form.close()
  const { history, foreignIds } = getState()
  const isIn = (id: string) => board.frames.some(frame => frame.id === id)
  // Undo can bring the other frames back, and nobody has looked at their code since then
  setState({ foreignIds: new Set([...foreign, ...[...foreignIds].filter(id => !isIn(id))]) })
  show({ ...startHistory(board), past: [...history.past, history.board] }, frame => finished.includes(frame.id))
  if (foreign.length > 0) markForeign(foreign)
}

/** All of it is one step of undo. What is new runs, and so does what uses something of it. */
export function addCommands(commands: readonly Command[], changedIds: readonly string[] = [], problem = ''): boolean {
  if (!mayChange()) return false
  if (form.isOpen()) form.close()
  const result = executeAll(getState().history, commands)
  if (!result.ok) {
    notify({ key: 'change', kind: 'error', text: `${problem}${result.message}` })
    return false
  }
  show(result.history, frame => changedIds.includes(frame.id) || hasTried(frame))
  return true
}

/** The user keeps what the assistant proposed. */
export const keepCommands = (commands: readonly Command[], changedIds: readonly string[]): boolean =>
  addCommands(commands, changedIds, 'This proposal does not fit to the board any more. ')

const withFrames = (history: History, frames: Frame[]): History => ({ ...history, board: { ...history.board, frames } })

/** Shows a frame that is not a part of the board yet, for an open form. It lies outside of a maximized one. */
export function startTrial(frame: Frame): void {
  const { history } = getState()
  setState({ history: withFrames(history, [...history.board.frames, frame]), trialId: frame.id, selectedId: frame.id, maximized: null })
}

/** Ends that. With a content the frame becomes a part of the board, as one step of undo. When that is not possible, it stays as it is. */
export function endTrial(content: Pick<Frame, 'code' | 'parameters'> | null): boolean {
  const { history, trialId } = getState()
  const frame = history.board.frames.find(({ id }) => id === trialId)
  const without = withFrames(history, history.board.frames.filter(one => one !== frame))
  const result = frame && content && execute(without, { type: 'addFrames', frames: [{ ...frame, ...content }] }, performance.now())
  if (result && !result.ok) {
    notify({ key: 'change', kind: 'error', text: result.message })
    return false
  }
  setState({ trialId: null })
  if (result) show(result.history, hasFinishedOnce)
  else if (frame) show(without, () => false)
  return Boolean(result)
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

/** Frames from a file or from a board that somebody else shared do not run by themselves. This tells the user, with a way to do it. */
export function markForeign(ids: readonly string[]): void {
  setState(({ foreignIds }) => ({ foreignIds: new Set([...foreignIds, ...ids]) }))
  const { foreignIds } = getState()
  if (!currentBoard().frames.some(({ id }) => foreignIds.has(id))) return
  notify({
    key: 'foreign', kind: 'info',
    text: 'Code from somebody else, or from a connected app, does not run by itself. Look at it first, or run it if you trust where it comes from.',
    action: { label: 'Run all frames', run: () => runAll(currentBoard().frames) },
  })
}

// Frames

export function addFrame(frame: Frame): void {
  const named = { name: nextFrameName(currentBoard().frames), ...frame }
  if (!dispatch({ type: 'addFrames', frames: [named] })) return
  select(frame.id)
  // Only Python knows the grid of an own mapping, which the user has just chosen. Code waits for its button
  if (!frame.code.trim() && hasWork(frame)) runByUser(frame.id)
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

/** Puts the frames of another board into this one, with the data that they use. One undo takes all of it away. */
export function addFramesOf(board: Board): void {
  if (!mayChange()) return
  const frames = renewFrames(board.frames, newId)
  const mine = new Map(currentBoard().data?.map(({ name, hash }) => [name, hash]))
  const needed = frames.some(usesData) ? board.data ?? [] : []
  const taken = needed.filter(({ name, hash }) => mine.has(name) && mine.get(name) !== hash).map(({ name }) => `“${name}”`)
  if (taken.length > 0) return notify({ key: 'change', kind: 'error', text: `This board has other data with the name ${taken.join(' and ')}, so the frames would show something else. Open the file as a new board.` })
  if (form.isOpen()) form.close()
  const tables = needed.filter(({ name }) => !mine.has(name)).map(table => ({ type: 'putData', table }) as const)
  const result = executeAll(getState().history, [...tables, { type: 'addFrames', frames }])
  if (!result.ok) return notify({ key: 'change', kind: 'error', text: result.message })
  show(result.history, () => false)
  markForeign(frames.map(({ id }) => id))
}

/** A frame that fills the board is left when the user selects another one that is not inside of it. */
export const select = (id: string | null) => {
  const { selectedId, maximized } = getState()
  const isSeen = id === null || !maximized || withDescendants(currentBoard().frames, [maximized.id]).has(id)
  if (selectedId !== id || !isSeen) setState({ selectedId: id, maximized: isSeen ? maximized : null })
}

/** The panel shows the code of the selected frame, so the frame of the line is selected too. */
export function goToLine(id: string, line: number): void {
  select(id)
  useUi.setState({ isPanelOpen: true, tab: 'code', goTo: { id, line } })
}

/** One undo brings them back. */
export const clearBoard = () => dispatch({ type: 'deleteFrames', ids: currentBoard().frames.map(({ id }) => id) })
