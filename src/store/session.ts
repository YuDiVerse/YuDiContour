import { newBoard, newId } from '../core/board/create'
import { checkBoard, renewBoard } from '../core/board/file'
import { startHistory, withBoardId } from '../core/board/history'
import { LIMITS } from '../core/board/limits'
import type { Board } from '../core/board/schema'
import type { Tables } from '../core/data/packed'
import type { BuilderName } from '../core/code/builders'
import { onPythonStatus } from '../runtime/python'
import { isApiProblem } from '../cloud/problem'
import { cleanTables, loadAllStored, loadPicture, loadStored, removeStored, storePicture, type StoredBoard } from '../storage/boards'
import { askToKeep } from '../storage/keep'
import { dismiss, dispatch, markForeign, notify, replaceBoard } from './actions'
import { cloudChanged, cloudPictured, isBehind, loadSync, readRecords, recordOf, startCloud, storeBoard, useCloud } from './cloud'
import { holdStart, playWhenThere } from './playing'
import { pictureSoon, startPictures } from './pictures'
import { accountIsKnown, hasRoom, readRoom } from './room'
import { isBoardPage, navigate, replaceRoute, routeNow, useRoute, type Route } from './route'
import { hasFinished, rememberFinished, requestRun, resetRunner, resumeRuns, watchViews } from './runner'
import { accountIdNow, useSignedIn } from './signedIn'
import { currentBoard, emptyState, useApp } from './state'
import type { Theirs } from './sync'
import { addPacked, exportBoard, knownTablesOf, tablesOf } from './tables'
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
/** The open board is a lesson or an example, and nobody has changed it yet. */
let isMade = false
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
    await storeBoard({
      id: board.id, updatedAt, board,
      finished: idsOf(board.frames.filter(hasFinished)),
      foreign: idsOf(board.frames.filter(({ id }) => foreignIds.has(id))),
    }, savedAt === 0, knownTablesOf(board))
    savedAt = updatedAt
    setAddress(board.id)
    setState(({ boards }) => ({
      boards: [{ id: board.id, name: board.settings.name, updatedAt }, ...boards.filter(({ id }) => id !== board.id)],
      saving: hasUnsavedChanges ? 'pending' : 'saved',
    }))
    dismiss('saving')
    dismiss('leave')
    pictureSoon(board.id)
    cloudChanged(board.id)
    void askToKeep()
  } catch (error) {
    console.error('[session] Saving failed:', error)
    hasUnsavedChanges = true
    setState({ saving: 'failed' })
    notify({
      key: 'saving', kind: 'error',
      text: 'This browser could not save the board. Export it as a file, so that you do not lose it.',
      action: { label: 'Export board', run: () => void saveAsFile() },
    })
  }
}

/** Saves the open board as a file. */
export const saveAsFile = () => putIntoFile(currentBoard())

async function putIntoFile(board: Board): Promise<void> {
  const missing = await exportBoard(board)
  if (missing.length === 0) return dismiss('file')
  notify({ key: 'file', kind: 'error', text: `The file does not have this data, because it could not be loaded: ${missing.map(name => `“${name}”`).join(', ')}.` })
}

/** From the first time that it is saved, a board has its own address. */
function setAddress(id: string) {
  const route: Route = { page: 'board', id }
  const isShown = openRoute === routeNow()
  openRoute = route
  if (isShown) replaceRoute(route)
}

/**
 * A lesson or an example becomes a board of one's own with the first change. Without an account, and when the account is full,
 * it stays as it is, and `mayChange` asks. So this is known before the user has done something, and follows when it changes.
 */
async function followRoom(): Promise<void> {
  const { id } = currentBoard()
  const { isGuest, isFull } = isMade ? await readRoom() : { isGuest: false, isFull: false }
  if (id === currentBoard().id) useUi.setState({ isViewer: isMade && !isWorthSaving && (isGuest || isFull) })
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
  dispatch({ type: 'changeSettings', changes: { name: copyName(history.board.settings.name) } })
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
  isMade = false
  hasUnsavedChanges = false
  ownsBoard = false
  // They can be left from a board whose page never came
  useUi.setState({ opensTool: null, fitsNext: false, isViewer: false })
  setState(({ boards, notices }) => ({
    ...emptyState(), boards, areBoardsKnown: true, isOpen: true, history: startHistory(board),
    // The others are about the board that was open
    notices: notices.filter(({ key }) => key === 'saving' || key === 'file' || key === '3d' || key === 'cloud'),
  }))
  if (foreign.length > 0) markForeign(foreign)
  for (const frame of board.frames) {
    if (!finished.includes(frame.id) || foreign.includes(frame.id)) continue
    rememberFinished(frame)
    requestRun(frame.id)
  }
}

/** The stored board, or null after telling the user why there is none. It comes from the account when that has a newer one. */
async function findStored(id: string): Promise<Stored | null> {
  const refuse = (text: string) => {
    notify({ key: 'file', kind: 'error', text })
    return null
  }
  const record = recordOf(id)
  if (!record && useCloud.getState().records[id]) return refuse('This board belongs to an account. Sign in to open it.')
  if (record?.deletedAt) return refuse('This board is in the trash. Take it out of there to open it.')
  try {
    const stored = await readStored(id)
    // What this tab shows is changed by `catchUp` only. Otherwise the next save would go on top of a version that nobody saw
    const isShown = id === currentBoard().id && ownsBoard
    if (accountIdNow() !== null && (!stored || (record && isBehind(record) && !isShown))) {
      const newer = await fetchNewer(id, stored !== null).catch((error: unknown) => {
        if (stored) return null
        throw error
      })
      if (newer) return newer
    }
    if (stored) return stored
    setState(({ boards }) => ({ boards: boards.filter(board => board.id !== id) }))
    return refuse('This board does not exist any more.')
  } catch (error) {
    if (isApiProblem(error)) {
      return refuse(error.code === 'not-found' ? 'This board does not exist any more.' : `This board is in your account and not in this browser yet. ${error.message}`)
    }
    return refuse(`This board cannot be opened. ${error instanceof Error ? error.message : ''}`)
  }
}

/** The version of the server, after it was stored here. Null when the one that is here has work of its own, or is open in another tab. */
async function fetchNewer(id: string, isHere: boolean): Promise<Stored | null> {
  const sync = await loadSync()
  const cleanAt = isHere ? await sync.cleanAt(id) : undefined
  if (cleanAt === null) return null
  const theirs = await sync.download(id)
  if (theirs.deletedAt !== null) return null
  let taken: StoredBoard | null = null
  await whileFree(id, async () => { taken = await sync.takeTheirs(id, theirs, cleanAt) })
  await listStored()
  return taken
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
  holdStart()
  playWhenThere()
  isMade = true
  // Until it is known whether there is room, everybody can read it and nobody can change it
  useUi.setState({ isViewer: true })
  void accountIsKnown().then(followRoom)
  useUi.setState({ fitsNext: true })
  // A space fills the board, because that is the best way to look at it
  const [frame, ...others] = board.frames
  if (frame.mode === '3d' && others.length === 0) setState({ selectedId: frame.id, maximized: { id: frame.id, view: frame.view, zoomRatio: 1 } })
  await takeBoard(board.id)
}

/** Opens what an address names. When there is no such board, the start page says why. */
const openRouteNow = (route: Route) => inOrder(async () => {
  if (route !== routeNow() || route === openRoute || !isBoardPage(route.page)) return
  // It opens above the list of the boards, and the last one stays as it was
  if (route.page === 'board' && route.id === null) {
    const isRoom = await hasRoom(() => navigate(route), () => route === routeNow())
    // The answer can take some seconds, and the user can be somewhere else since then
    if (route !== routeNow()) return
    if (!isRoom) return replaceRoute({ page: 'boards' })
  }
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
export const openImported = (imported: Board, tables: Tables): Promise<void> => inOrder(async () => {
  if (!await hasRoom(() => void openImported(imported, tables))) return
  await leaveFor(async () => {
    await addPacked(tables)
    const board = renewBoard(imported, newId)
    navigate({ page: 'board', id: board.id })
    openRoute = routeNow()
    show(board, { foreign: board.frames.map(({ id }) => id) })
    isWorthSaving = true
    await takeBoard(board.id)
    saveSoon()
  })
})

/** Does something with a stored board. False when another tab has the board open, and then nothing happens. */
async function whileFree(id: string, work: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks || (id === currentBoard().id && ownsBoard)) {
    await work()
    return true
  }
  return navigator.locks.request(`yudimath-board-${id}`, { ifAvailable: true }, async lock => {
    if (lock === null) return false
    await work()
    return true
  })
}

/** For a board that this tab has just left, because the browser needs a moment to free its lock. */
async function whenFree(id: string, work: () => Promise<void>): Promise<boolean> {
  for (let turn = 0; turn < 10; turn++) {
    if (await whileFree(id, work)) return true
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return false
}

const tellBusy = () => notify({ key: 'file', kind: 'error', text: 'This board is open in another tab. Close that tab first.' })

/** After its board went away, this tab must not bring it back. */
function closeBoard(id: string) {
  if (id !== currentBoard().id) return
  releaseLock()
  show(newBoard(newId()))
  openRoute = null
}

/** This cannot be undone, so the interface asks first. It also deletes boards that cannot be opened. */
export const deleteBoard = (id: string) => inOrder(async () => {
  dismiss('file')
  try {
    if (!await whileFree(id, () => removeStored(id))) return tellBusy()
    await readRecords()
  } catch (error) {
    console.error('[session] Deleting failed:', error)
    return notify({ key: 'file', kind: 'error', text: 'This browser could not delete the board.' })
  }
  closeBoard(id)
  setState(({ boards }) => ({ boards: boards.filter(board => board.id !== id) }))
  await cleanUp()
})

/** Saves the open board now, also when nobody has changed it yet. Throws when that does not work. */
export const saveNow = () => inOrder(async () => {
  if (useUi.getState().isViewer) throw new Error('This board is not yours yet, so it cannot be saved.')
  if (savedAt === 0) isWorthSaving = hasUnsavedChanges = true
  await save()
  if (!ownsBoard) throw new Error('This board is open in another tab. Close that tab first.')
  if (savedAt === 0 || getState().saving === 'failed') throw new Error('This browser could not save the board.')
  await readRecords()
})

/** Gives a stored board another name. It is a change like every other one, also for the account. */
export const renameBoard = (id: string, name: string) => inOrder(async () => {
  if (id === currentBoard().id && ownsBoard) {
    dispatch({ type: 'changeSettings', changes: { name } })
    return save()
  }
  const stored = await findStored(id)
  if (!stored) return
  const updatedAt = Math.max(Date.now(), stored.updatedAt + 1)
  const board = { ...stored.board, settings: { ...stored.board.settings, name } }
  if (!await whileFree(id, () => storeBoard({ id, ...stored, updatedAt, board }, false))) return tellBusy()
  cloudChanged(id)
  await listStored()
})

const copyName = (name: string) => `${name.slice(0, LIMITS.nameLength - 7)} (copy)`

/** Saves a board of the list as a file. When it cannot be read, the user is told. */
export const saveBoardAsFile = (id: string) => inOrder(async () => {
  dismiss('file')
  if (id === currentBoard().id) await save()
  const stored = await findStored(id)
  if (stored) await putIntoFile(stored.board)
})

/** Makes a second board like this one. */
export const duplicateBoard = (id: string): Promise<void> => inOrder(async () => {
  if (!await hasRoom(() => void duplicateBoard(id))) return
  if (id === currentBoard().id) await save()
  const stored = await findStored(id)
  if (!stored) return
  const copy = newId()
  const board = { ...stored.board, id: copy, settings: { ...stored.board.settings, name: copyName(stored.board.settings.name) } }
  await storeBoard({ id: copy, updatedAt: Date.now(), board, finished: stored.finished, foreign: stored.foreign }, true)
  cloudChanged(copy)
  // They look the same
  const picture = await loadPicture(id)
  if (picture?.light && picture.dark) {
    await storePicture({ id: copy, light: picture.light, dark: picture.dark, stamp: null, takenAt: Date.now() })
    cloudPictured(copy)
  }
  await listStored()
})

async function listStored() {
  const records = (await loadAllStored()) as { id: string; updatedAt?: number; board?: { settings?: { name?: unknown } } }[]
  records.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
  setState({ boards: records.map(({ id, updatedAt = 0, board }) => ({ id, updatedAt, name: String(board?.settings?.name ?? 'Damaged board') })) })
}

async function listBoards() {
  try {
    await Promise.all([listStored(), readRecords()])
  } catch (error) {
    console.error('[session] There is no database:', error)
    notify({ key: 'saving', kind: 'error', text: 'This browser does not let the app save boards. Export your board as a file to keep it.' })
  }
  setState({ areBoardsKnown: true })
}

// The account

/** Shows what is stored now in place of the open board, which this tab goes on to save. */
function showStored(stored: Stored) {
  show(stored.board, stored)
  ownsBoard = true
  setState({ saving: 'saved' })
}

/** The server has told us something. If it has a newer version of the open board, that one is shown, unless there is work here. */
async function catchUp(): Promise<void> {
  void inOrder(listStored)
  const { id } = currentBoard()
  const isWaiting = () => {
    const record = recordOf(id)
    // An open form would lose what is in it
    return record && isBehind(record) && !record.problem && currentBoard().id === id && ownsBoard && getState().trialId === null
  }
  if (!isWaiting()) return
  const sync = await loadSync()
  try {
    // Waiting for the server must not stop the saving in this browser
    const theirs = await sync.download(id)
    await inOrder(async () => {
      await save()
      const cleanAt = await sync.cleanAt(id)
      if (!isWaiting() || theirs.deletedAt !== null) return
      // The server refuses the next save, and that is how the user gets to choose
      if (cleanAt === null) return void sync.syncNow()
      const taken = await sync.takeTheirs(id, theirs, cleanAt)
      if (!taken) return
      showStored(taken)
      await listStored()
      notify({ key: 'cloud', kind: 'info', text: 'This board was changed on another device. You see the newest version.' })
    })
  } catch (error) {
    if (!isApiProblem(error)) console.error('[session]', error)
  }
}

/** What the user does when the same board was changed in two places. `theirs` is the version that the user has seen. */
export type Choice = 'mine' | 'theirs' | 'both'

/** Throws an `ApiProblem`, or an error with a text, when it does not work. Then nothing is lost, and the user can choose again. */
export const settleConflict = (id: string, theirs: Theirs, choice: Choice) => inOrder(async () => {
  if (currentBoard().id !== id || !ownsBoard) throw new Error('This board is not open here any more.')
  await save()
  if (getState().saving === 'failed') throw new Error('This browser could not save your version, so nothing was changed.')
  const sync = await loadSync()
  if (choice === 'mine') return sync.sendOver(id, theirs.version)
  if (choice === 'both') {
    // Mine is safe under its own name before theirs takes its place
    await saveAsCopy()
    if (hasUnsavedChanges) throw new Error('This browser could not save your version as a copy, so the other one was not touched.')
    await whenFree(id, async () => { await sync.takeTheirs(id, theirs) })
    await listStored()
    return
  }
  // Undo can bring mine back, and it needs its data
  await tablesOf(currentBoard())
  const taken = await sync.takeTheirs(id, theirs)
  if (!taken) throw new Error('This browser could not store the other version, so nothing was changed.')
  // Mine is one step of undo away, as long as this page is open
  savedAt = taken.updatedAt
  replaceBoard(taken.board, taken.finished, taken.foreign)
})

/** The open board is in the trash and has changes that are not there. They become a board of their own. */
export const keepOutOfTrash = () => inOrder(async () => {
  const { id } = currentBoard()
  await saveAsCopy()
  if (hasUnsavedChanges) throw new Error('This browser could not save your version as a new board, so nothing was changed.')
  const sync = await loadSync()
  await whenFree(id, () => sync.giveUp(id))
  await listStored()
})

/** Shows an older version. It is a step of undo, and the server keeps the version from before it. */
export const goBackTo = (id: string, version: number) => inOrder(async () => {
  if (currentBoard().id !== id || !ownsBoard) throw new Error('This board is not open here any more.')
  await save()
  const sync = await loadSync()
  const { board, finished, foreign } = await sync.contentOf(id, version)
  if (!await sync.closeSession(id)) throw new Error('What you see now is not in your account yet, so it could get lost. Try again in a moment.')
  await tablesOf(currentBoard())
  replaceBoard(board, finished, foreign)
})

/** Puts a board into the trash of the account. */
export const trashBoard = (id: string) => inOrder(async () => {
  if (id === currentBoard().id) await save()
  const sync = await loadSync()
  let problem: unknown
  const wasFree = await whileFree(id, () => sync.intoTrash(id).catch((error: unknown) => { problem = error }))
  if (!wasFree) return tellBusy()
  if (problem) throw problem
  closeBoard(id)
  await listStored()
})

/** Before the user signs out, see `leaveBrowser`. Returns how many boards stay, because the server does not have them. */
export const leaveAccount = () => inOrder(async () => {
  await save()
  const owner = accountIdNow()
  if (owner === null) return 0
  const sync = await loadSync()
  return listAfter(() => sync.leaveBrowser(owner, whileFree))
})

/** For work that can remove boards from this browser, also the open one. */
async function listAfter<T>(work: () => Promise<T>): Promise<T> {
  const { id } = currentBoard()
  const wasListed = getState().boards.some(board => board.id === id)
  try {
    return await work()
  } finally {
    await listStored()
    await cleanUp()
    if (wasListed && !getState().boards.some(board => board.id === id)) closeBoard(id)
  }
}

/** After the account was deleted. */
export const forgetAccount = (owner: string) => inOrder(async () => {
  await save()
  const sync = await loadSync()
  await listAfter(() => sync.forgetAccount(owner))
})

/** Deletes boards of the trash on every device. */
export const deleteForEver = (ids: readonly string[]) => inOrder(async () => {
  const sync = await loadSync()
  await listAfter(async () => {
    for (const id of ids) {
      let problem: unknown
      const wasFree = await whileFree(id, () => sync.deleteForEver(id).catch((error: unknown) => { problem = error }))
      if (!wasFree) return tellBusy()
      if (problem) throw problem
    }
  })
})

/** Frees the data of boards that went away. It is only for the room, so nobody waits for it. */
const cleanUp = () => cleanTables().catch(error => console.error('[session] The data could not be cleaned:', error))

/** Lists the boards, and opens the one of the address. Called once, before React. */
export function startSession(): Promise<void> {
  onPythonStatus(resumeRuns)
  watchViews()
  startPictures()

  useApp.subscribe((state, before) => {
    if (state.history.board.id !== before.history.board.id) return
    // Sliders move in a lesson that cannot be changed too, and that is no work
    if (state.history.past !== before.history.past && !useUi.getState().isViewer) isWorthSaving = true
    if (state.history.board !== before.history.board || state.foreignIds !== before.foreignIds || state.scenes !== before.scenes) saveSoon()
  })
  const follow = () => { if (isMade && !isWorthSaving) void followRoom() }
  useSignedIn.subscribe(follow)
  useCloud.subscribe((state, before) => { if (state.records !== before.records || state.maxBoards !== before.maxBoards) follow() })
  useApp.subscribe((state, before) => { if (state.boards !== before.boards) follow() })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void inOrder(save)
  })
  window.addEventListener('pagehide', () => void save())

  const opened = inOrder(listBoards)
  void inOrder(cleanUp)
  startCloud(() => void catchUp())
  useRoute.subscribe(({ route }) => {
    // Another page: what was changed a moment ago is saved now
    void inOrder(save)
    void openRouteNow(route)
  })
  void openRouteNow(routeNow())
  return opened
}
