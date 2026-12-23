import { newBoard, newId } from '../core/board/create'
import { checkBoard, renewBoard } from '../core/board/file'
import { startHistory, withBoardId } from '../core/board/history'
import { LIMITS } from '../core/board/limits'
import type { Board } from '../core/board/schema'
import { loadPython, onPythonStatus } from '../runtime/python'
import { loadAllStored, loadStored, removeStored, store } from '../storage/boards'
import { downloadBoard } from '../storage/files'
import { dismiss, dispatch, markForeign, notify } from './actions'
import { hasFinished, rememberFinished, requestRun, resetRunner, resumeRuns, watchViews } from './runner'
import { currentBoard, emptyState, useApp } from './state'

/**
 * Which board is open, and saving it. Only one tab saves a board. The others that show it wait for
 * the lock, and tell the user.
 */

const { getState, setState } = useApp

const SAVE_AFTER_MS = 500
/** After a reload the old page can still hold the lock for a moment. */
const LOCK_WAIT_MS = 500
/** Each tab keeps its own board, also when it is reloaded. */
const OPEN_BOARD_KEY = 'yudimath-open-board'

/** The `updatedAt` of the stored board that this tab shows, or 0 when it is not stored. */
let savedAt = 0
/** An empty new board is not worth saving. */
let isWorthSaving = false
let hasUnsavedChanges = false
let ownsBoard = false
let releaseLock = () => {}
let timer: ReturnType<typeof setTimeout> | undefined

/** Opening and saving take time, so they happen one after the other. */
let queue: Promise<unknown> = Promise.resolve()
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(error => console.error('[session]', error))
  return result
}

// Saving

async function save(): Promise<void> {
  clearTimeout(timer)
  if (!hasUnsavedChanges || !ownsBoard) return
  hasUnsavedChanges = false
  const { history: { board }, foreignIds } = getState()
  const updatedAt = Math.max(Date.now(), savedAt + 1)
  const idsOf = (frames: Board['frames']) => frames.map(({ id }) => id)
  try {
    await store({
      id: board.id, updatedAt, board,
      finished: idsOf(board.frames.filter(hasFinished)),
      foreign: idsOf(board.frames.filter(({ id }) => foreignIds.has(id))),
    })
    savedAt = updatedAt
    setState(({ boards }) => ({
      boards: [{ id: board.id, name: board.settings.name }, ...boards.filter(({ id }) => id !== board.id)],
      saving: hasUnsavedChanges ? 'pending' : 'saved',
    }))
    dismiss('saving')
    dismiss('leave')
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

function saveSoon() {
  if (!isWorthSaving) return
  hasUnsavedChanges = true
  if (!ownsBoard) return
  if (getState().saving === 'saved') setState({ saving: 'pending' })
  clearTimeout(timer)
  timer = setTimeout(() => void inOrder(save), SAVE_AFTER_MS)
}

/** Runs `next`, which replaces the open board, after saving it. When that is not possible, the user decides. */
async function leaveFor(next: () => Promise<void>): Promise<void> {
  await save()
  // The board can change while it is being written, for example because a run ended
  while (hasUnsavedChanges && ownsBoard && getState().saving !== 'failed') await save()
  // Only looking around in a second tab is no loss
  if (!hasUnsavedChanges || (!ownsBoard && getState().history.past.length === 0)) return next()
  notify({
    key: 'leave', kind: 'error',
    text: 'The changes on this board are not saved, and you would lose them. Export it first if you want to keep it.',
    action: { label: 'Leave without saving', run: () => void inOrder(next) },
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
  sessionStorage.setItem(OPEN_BOARD_KEY, id)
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
  sessionStorage.setItem(OPEN_BOARD_KEY, board.id)
  savedAt = updatedAt
  isWorthSaving = updatedAt > 0
  hasUnsavedChanges = false
  ownsBoard = false
  setState(({ boards, notices }) => ({
    ...emptyState(), boards, history: startHistory(board),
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

export const openBoard = (id: string) => inOrder(async () => {
  dismiss('file')
  const stored = id === currentBoard().id ? null : await findStored(id)
  if (stored) await leaveFor(() => openStored(stored))
})

/** Opens the board with this id, or a new one when that is not possible. */
async function openOrNew(id: string | undefined) {
  const stored = id === undefined ? null : await findStored(id)
  await (stored ? openStored(stored) : openNew())
}

async function openNew() {
  const names = new Set(getState().boards.map(({ name }) => name))
  let name = 'My board'
  for (let number = 2; names.has(name); number++) name = `My board ${number}`
  const board = newBoard(newId(), name)
  show(board)
  await takeBoard(board.id)
}

export const createBoard = () => inOrder(() => leaveFor(openNew))

/** Opens a board from a file next to the ones that are there. */
export const openImported = (imported: Board) => inOrder(() => leaveFor(async () => {
  const board = renewBoard(imported, newId)
  show(board, { foreign: board.frames.map(({ id }) => id) })
  isWorthSaving = true
  await takeBoard(board.id)
  saveSoon()
}))

/** This cannot be undone, so the interface asks first. */
export const deleteBoard = () => inOrder(async () => {
  if (!ownsBoard) return tellAboutOtherTab()
  const { id } = currentBoard()
  try {
    if (savedAt > 0) await removeStored(id)
  } catch (error) {
    console.error('[session] Deleting failed:', error)
    notify({ key: 'saving', kind: 'error', text: 'This browser could not delete the board.' })
    return
  }
  clearTimeout(timer)
  // A run that finishes now must not bring it back
  isWorthSaving = false
  hasUnsavedChanges = false
  setState(({ boards }) => ({ boards: boards.filter(board => board.id !== id) }))
  await openOrNew(getState().boards[0]?.id)
})

/** Starts Python and opens the last board. Called once, before React. */
export function startSession(): Promise<void> {
  onPythonStatus(resumeRuns)
  loadPython()
  watchViews()

  useApp.subscribe((state, before) => {
    if (state.history.board.id !== before.history.board.id) return
    if (state.history.past !== before.history.past) isWorthSaving = true
    if (state.history.board !== before.history.board || state.foreignIds !== before.foreignIds || state.scenes !== before.scenes) saveSoon()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void inOrder(save)
  })
  window.addEventListener('pagehide', () => void save())

  return inOrder(async () => {
    try {
      const records = (await loadAllStored()) as { id: string; updatedAt?: number; board?: { settings?: { name?: unknown } } }[]
      records.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      setState({ boards: records.map(({ id, board }) => ({ id, name: String(board?.settings?.name ?? 'Damaged board') })) })
    } catch (error) {
      console.error('[session] There is no database:', error)
      notify({ key: 'saving', kind: 'error', text: 'This browser does not let the app save boards. Export your board as a file to keep it.' })
    }
    const { boards } = getState()
    const lastId = sessionStorage.getItem(OPEN_BOARD_KEY)
    await openOrNew((boards.find(({ id }) => id === lastId) ?? boards[0])?.id)
  })
}
