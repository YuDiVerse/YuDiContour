import { newBoard, newId } from '../core/board/create'
import { checkBoard, renewBoard } from '../core/board/file'
import { startHistory, withBoardId } from '../core/board/history'
import { LIMITS } from '../core/board/limits'
import type { Board } from '../core/board/schema'
import type { BuilderName } from '../core/code/builders'
import { onPythonStatus } from '../runtime/python'
import { loadAllStored, loadStored, removeStored, store } from '../storage/boards'
import { downloadBoard } from '../storage/files'
import { dismiss, dispatch, markForeign, notify } from './actions'
import { pictureSoon, startPictures } from './pictures'
import { isBoardPage, navigate, replaceRoute, routeNow, useRoute, type Route } from './route'
import { hasFinished, rememberFinished, requestRun, resetRunner, resumeRuns, watchViews } from './runner'
import { currentBoard, emptyState, useApp } from './state'
import { useUi } from './ui'

/**
 * Which board is open, and saving it. Only one tab saves a board. The others that show it wait for
 * the lock, and tell the user.
 */

const { getState, setState } = useApp

const SAVE_AFTER_MS = 500
/** While one change follows the other, for example when a slider plays, the board is saved this often. */
const SAVE_AT_LEAST_MS = 5000
/** After a reload the old page can still hold the lock for a moment. */
const LOCK_WAIT_MS = 500

/** The `updatedAt` of the stored board that this tab shows, or 0 when it is not stored. */
let savedAt = 0
/** An empty new board is not worth saving. */
let isWorthSaving = false
let hasUnsavedChanges = false
/** The address that the open board belongs to. Null: no board is open. */
let openRoute: Route | null = null
let ownsBoard = false
let releaseLock = () => {}
let timer: ReturnType<typeof setTimeout> | undefined
/** When the first change came that `timer` is for. */
let changedAt: number | null = null

/** Opening and saving take time, so they happen one after the other. */
let queue: Promise<unknown> = Promise.resolve()
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(error => console.error('[session]', error))
  return result
}

// Saving

function stopTimer() {
  clearTimeout(timer)
  changedAt = null
}

async function save(): Promise<void> {
  stopTimer()
  if (!hasUnsavedChanges || !ownsBoard) return
  hasUnsavedChanges = false
  const { history, foreignIds, trialId } = getState()
  // What a form tries out is not a part of the board
  const board = { ...history.board, frames: history.board.frames.filter(({ id }) => id !== trialId) }
  const updatedAt = Math.max(Date.now(), savedAt + 1)
  const idsOf = (frames: Board['frames']) => frames.map(({ id }) => id)
  try {
    await store({
      id: board.id, updatedAt, board,
      finished: idsOf(board.frames.filter(hasFinished)),
      foreign: idsOf(board.frames.filter(({ id }) => foreignIds.has(id))),
    })
    savedAt = updatedAt
    setAddress(board.id)
    setState(({ boards }) => ({
      boards: [{ id: board.id, name: board.settings.name, updatedAt }, ...boards.filter(({ id }) => id !== board.id)],
      saving: hasUnsavedChanges ? 'pending' : 'saved',
    }))
    dismiss('saving')
    dismiss('leave')
    pictureSoon(board.id)
  } catch (error) {
    console.error('[session] Saving failed:', error)
    hasUnsavedChanges = true
    setState({ saving: 'failed' })
    notify({
      key: 'saving', kind: 'error',
      text: 'This browser could not save the board. Export it as a file, so that you do not lose it.',
      action: { label: 'Export board', run: () => downloadBoard(currentBoard()) },
    })
  }
}

/** From the first time that it is saved, a board has its own address. */
function setAddress(id: string) {
  const route: Route = { page: 'board', id }
  const isShown = openRoute === routeNow()
  openRoute = route
  if (isShown) replaceRoute(route)
}

function saveSoon() {
  if (!isWorthSaving) return
  hasUnsavedChanges = true
  if (!ownsBoard) return
  if (getState().saving === 'saved') setState({ saving: 'pending' })
  clearTimeout(timer)
  changedAt ??= performance.now()
  timer = setTimeout(() => void inOrder(save), Math.max(0, Math.min(SAVE_AFTER_MS, changedAt + SAVE_AT_LEAST_MS - performance.now())))
}

/** Runs `next`, which replaces the open board, after saving it. When that is not possible, the user decides. */
async function leaveFor(next: () => Promise<void>): Promise<void> {
  await save()
  // The board can change while it is being written, for example because a run ended
  while (hasUnsavedChanges && ownsBoard && getState().saving !== 'failed') await save()
  // Only looking around in a second tab is no loss
  if (!hasUnsavedChanges || (!ownsBoard && getState().history.past.length === 0)) return next()
  // The page goes on with this board, so its address does too
  if (openRoute) replaceRoute(openRoute)
  setState({ isOpen: true })
  notify({
    key: 'leave', kind: 'error',
    text: 'The changes on this board are not saved, and you would lose them. Export it first if you want to keep it.',
    action: {
      label: 'Leave without saving',
      run: () => void inOrder(async () => {
        await next()
        if (openRoute) replaceRoute(openRoute)
      }),
    },
  })
}

// The lock

const tellAboutOtherTab = () => notify({
  key: 'tab', kind: 'error',
  text: 'This board is open in another tab, so changes here are not saved. Close the other tab, or save this as a copy.',
  action: { label: 'Save as a copy', run: () => void inOrder(saveAsCopy) },
})

/** Starts to save when no other tab has the board. Until then the user is told. */
async function takeBoard(id: string): Promise<void> {
  releaseLock()
  ownsBoard = false
  dismiss('tab')
  if (!navigator.locks) {
    ownsBoard = true
    return
  }
  const waiting = new AbortController()
  let end = () => {}
  const held = new Promise<void>(resolve => { end = resolve })
  releaseLock = () => { waiting.abort(); end() }
  let [isGranted, isLate] = [false, false]
  const granted = new Promise<void>(resolve => {
    navigator.locks.request(`yudimath-board-${id}`, { signal: waiting.signal }, () => {
      if (waiting.signal.aborted) return
      isGranted = true
      if (isLate) void inOrder(() => takeOver(id))
      resolve()
      return held
    }).catch(() => {
      // The user opened another board while this one was waiting
    })
  })
  await Promise.race([granted, new Promise(resolve => setTimeout(resolve, LOCK_WAIT_MS))])
  if (isGranted) return takeOver(id)
  isLate = true
  setState({ saving: 'off' })
  tellAboutOtherTab()
}

/**
 * This tab has the lock now. Another tab can have saved since this one read the board. Then this one
 * shows the newer version, unless it has changes of its own.
 */
async function takeOver(id: string): Promise<void> {
  if (currentBoard().id !== id) return
  // Without an answer there is nothing to protect. Saving tells the user when the database does not work
  const stored = await readStored(id).catch(() => null)
  const isNewer = stored !== null && stored.updatedAt !== savedAt
  if (isNewer && getState().history.past.length > 0) {
    notify({
      key: 'tab', kind: 'error',
      text: 'This board was changed in another tab, so changes here are not saved. Save this as a copy, or reload the page to get the other version.',
      action: { label: 'Save as a copy', run: () => void inOrder(saveAsCopy) },
    })
    return
  }
  if (isNewer) show(stored.board, stored)
  ownsBoard = true
  dismiss('tab')
  setState({ saving: 'saved' })
  if (hasUnsavedChanges) saveSoon()
}

async function saveAsCopy(): Promise<void> {
  const { history } = getState()
  const id = newId()
  setState({ history: withBoardId(history, id) })
  dispatch({ type: 'changeSettings', changes: { name: `${history.board.settings.name.slice(0, LIMITS.nameLength - 7)} (copy)` } })
  savedAt = 0
  isWorthSaving = true
  await takeBoard(id)
  hasUnsavedChanges = true
  setState({ saving: 'pending' })
  await save()
}

// Opening

interface Stored { board: Board; updatedAt: number; finished: string[]; foreign: string[] }

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter(one => typeof one === 'string') : [])

/** Null when there is no such board. An error says what is wrong with it. */
async function readStored(id: string): Promise<Stored | null> {
  const record = await loadStored(id) as Partial<Record<keyof Stored, unknown>> | undefined
  if (!record) return null
  const result = checkBoard(record.board)
  if (!result.ok) throw new Error(result.problems[0])
  return {
    board: result.board, updatedAt: Number(record.updatedAt) || 0,
    finished: strings(record.finished), foreign: strings(record.foreign),
  }
}

/** Puts a board on the screen in place of the current one. */
function show(board: Board, { updatedAt = 0, finished = [], foreign = [] }: Partial<Stored> = {}) {
  resetRunner()
  stopTimer()
  savedAt = updatedAt
  isWorthSaving = updatedAt > 0
  hasUnsavedChanges = false
  ownsBoard = false
  // They can be left from a board whose page never came
  useUi.setState({ opensTool: null, fitsNext: false })
  setState(({ boards, notices }) => ({
    ...emptyState(), boards, areBoardsKnown: true, isOpen: true, history: startHistory(board),
    // The others are about the board that was open
    notices: notices.filter(({ key }) => key === 'saving' || key === 'file' || key === '3d'),
  }))
  if (foreign.length > 0) markForeign(foreign)
  for (const frame of board.frames) {
    if (!finished.includes(frame.id) || foreign.includes(frame.id)) continue
    rememberFinished(frame)
    requestRun(frame.id)
  }
}

/** The stored board, or null after telling the user why there is none. */
async function findStored(id: string): Promise<Stored | null> {
  try {
    const stored = await readStored(id)
    if (stored) return stored
    setState(({ boards }) => ({ boards: boards.filter(board => board.id !== id) }))
    notify({ key: 'file', kind: 'error', text: 'This board does not exist any more.' })
  } catch (error) {
    notify({ key: 'file', kind: 'error', text: `This board cannot be opened. ${error instanceof Error ? error.message : ''}` })
  }
  return null
}

async function openStored(stored: Stored): Promise<void> {
  show(stored.board, stored)
  await takeBoard(stored.board.id)
}

async function openNew(tool: BuilderName | null = null) {
  const names = new Set(getState().boards.map(({ name }) => name))
  let name = 'My board'
  for (let number = 2; names.has(name); number++) name = `My board ${number}`
  const board = newBoard(newId(), name)
  show(board)
  useUi.setState({ opensTool: tool })
  await takeBoard(board.id)
}

/** A new board with the frames of an example. We wrote its code, so it runs at once. */
async function openExample(name: string, values: Readonly<Record<string, number>> = {}): Promise<boolean> {
  const [{ exampleBoard }, { tryoutBoard }] = await Promise.all([import('../examples/examples'), import('../examples/tryouts')])
  const found = exampleBoard(name) ?? tryoutBoard(name)
  if (!found) return false
  await openMade({ ...found, frames: found.frames.map(frame => ({ ...frame, parameters: frame.parameters.map(one => ({ ...one, value: values[one.name] ?? one.value })) })) })
  return true
}

async function openLesson(name: string): Promise<boolean> {
  const { lessonBoard } = await import('../examples/lessonBoards')
  const board = lessonBoard(name)
  if (!board) return false
  // The text is what the user reads first
  useUi.setState({ isPanelOpen: false })
  await openMade(board)
  return true
}

/** Shows a board that we made. */
async function openMade(board: Board): Promise<void> {
  show(board, { finished: board.frames.map(({ id }) => id) })
  useUi.setState({ fitsNext: true })
  // A space fills the board, because that is the best way to look at it
  const [frame, ...others] = board.frames
  if (frame.mode === '3d' && others.length === 0) setState({ selectedId: frame.id, maximized: { id: frame.id, view: frame.view, zoomRatio: 1 } })
  await takeBoard(board.id)
}

/** Opens what an address names. When there is no such board, the start page says why. */
const openRouteNow = (route: Route) => inOrder(async () => {
  if (route !== routeNow() || route === openRoute || !isBoardPage(route.page)) return
  if (route.page === 'board' && route.id !== null && route.id === currentBoard().id && openRoute) {
    openRoute = route
    setState({ isOpen: true })
    return
  }
  dismiss('file')
  // The board of the last page is not shown under the new address
  setState({ isOpen: false })
  const stored = route.page === 'board' && route.id !== null ? await findStored(route.id) : null
  if (route.page === 'board' && route.id !== null && !stored) return replaceRoute({ page: 'boards' })
  await leaveFor(async () => {
    openRoute = route
    if (stored) return openStored(stored)
    if (route.page === 'board') return openNew(route.tool)
    if (route.page === 'lesson' ? await openLesson(route.name) : route.page === 'example' && await openExample(route.name, route.values)) return
    openRoute = null
    replaceRoute({ page: route.page === 'lesson' ? 'lessons' : 'examples' })
  })
})

/** Opens a board from a file next to the ones that are there. */
export const openImported = (imported: Board) => inOrder(() => leaveFor(async () => {
  const board = renewBoard(imported, newId)
  navigate({ page: 'board', id: board.id })
  openRoute = routeNow()
  show(board, { foreign: board.frames.map(({ id }) => id) })
  isWorthSaving = true
  await takeBoard(board.id)
  saveSoon()
}))

/** True when no other tab has this board open. */
async function isFree(id: string): Promise<boolean> {
  if (!navigator.locks || (id === currentBoard().id && ownsBoard)) return true
  return navigator.locks.request(`yudimath-board-${id}`, { ifAvailable: true }, lock => lock !== null)
}

/** This cannot be undone, so the interface asks first. It also deletes boards that cannot be opened. */
export const deleteBoard = (id: string) => inOrder(async () => {
  dismiss('file')
  try {
    if (!await isFree(id)) {
      return notify({ key: 'file', kind: 'error', text: 'This board is open in another tab. Close that tab first.' })
    }
    await removeStored(id)
  } catch (error) {
    console.error('[session] Deleting failed:', error)
    return notify({ key: 'file', kind: 'error', text: 'This browser could not delete the board.' })
  }
  if (id === currentBoard().id) {
    // A run that finishes now must not bring it back
    releaseLock()
    show(newBoard(newId()))
    openRoute = null
  }
  setState(({ boards }) => ({ boards: boards.filter(board => board.id !== id) }))
})

async function listBoards() {
  try {
    const records = (await loadAllStored()) as { id: string; updatedAt?: number; board?: { settings?: { name?: unknown } } }[]
    records.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    setState({ boards: records.map(({ id, updatedAt = 0, board }) => ({ id, updatedAt, name: String(board?.settings?.name ?? 'Damaged board') })) })
  } catch (error) {
    console.error('[session] There is no database:', error)
    notify({ key: 'saving', kind: 'error', text: 'This browser does not let the app save boards. Export your board as a file to keep it.' })
  }
  setState({ areBoardsKnown: true })
}

/** Lists the boards, and opens the one of the address. Called once, before React. */
export function startSession(): Promise<void> {
  onPythonStatus(resumeRuns)
  watchViews()
  startPictures()

  useApp.subscribe((state, before) => {
    if (state.history.board.id !== before.history.board.id) return
    if (state.history.past !== before.history.past) isWorthSaving = true
    if (state.history.board !== before.history.board || state.foreignIds !== before.foreignIds || state.scenes !== before.scenes) saveSoon()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void inOrder(save)
  })
  window.addEventListener('pagehide', () => void save())

  const opened = inOrder(listBoards)
  useRoute.subscribe(({ route }) => {
    // Another page: what was changed a moment ago is saved now
    void inOrder(save)
    void openRouteNow(route)
  })
  void openRouteNow(routeNow())
  return opened
}
