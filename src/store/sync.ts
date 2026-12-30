import {
  ApiProblem, changeBoard, changeShare, deleteBoard, endShare, getBoard, getPicture, getVersion, listBoards, getTable, listVersions, putShare, saveBoard, savePicture, saveTable, type CloudBoard, type ShareRow, type ShareText, type Version, type Visibility,
} from '../cloud/api'
import { markOf, packContent, runsOf, unpackContent, type Content } from '../core/board/content'
import { newId } from '../core/board/create'
import { checkBoard, writeBoard } from '../core/board/file'
import { byteLength, LIMITS } from '../core/board/limits'
import type { Board } from '../core/board/schema'
import type { Tables } from '../core/data/packed'
import { joinPictures, kindOf, LARGEST_PICTURE, splitPictures } from '../core/board/pictureFile'
import { loadAllStored, loadPicture, loadRecords, storePicture, together, type CloudRecord, type StoredBoard, type StoredPicture } from '../storage/boards'
import { notify } from './actions'
import { isBehind, isUnsent, newRecord, readRecords, recordOf, saidBy, useCloud, type CloudState } from './cloud'
import { MOST_SAVES, untilNextDay, waitFor } from './pace'
import { isBoardPage, routeNow } from './route'
import { accountIdNow, rememberSignedIn } from './signedIn'
import { currentBoard } from './state'
import { bytesHere, tablesOf } from './tables'

/**
 * Brings the boards of this browser to the account, and says what is new there.
 *
 * The rules that keep all work safe:
 * - The board in this browser is the truth of this browser. Sending it changes only its record.
 * - A save names the version it is based on. The server refuses it when it has another one. Then the user decides.
 * - Before a save is sent, its session is stored. When the answer gets lost, the server has our save or not. If it
 *   has a version of our own session, that is an earlier state of what is here, so the next save goes on top of it.
 * - The server takes no board whose data it does not have, so that comes first. When there is no room for it, the board goes
 *   there without it, and the user is told.
 * - A board is never removed from this browser because it is missing in an answer. It then is one of this browser only.
 * - One tab at a time talks to the server about changes.
 */

/** Without a save for so long, the next one begins a new session, and the server keeps the version from before it. */
const SESSION_MS = 30 * 60_000
/** Somebody who looks at the page again may come from another device. */
const LIST_AGAIN_MS = 15_000
/** For the picture of a board that is open. */
const PICTURE_AGAIN_MS = 5 * 60_000
const RETRY_MS = [10_000, 30_000, 60_000, 2 * 60_000, 5 * 60_000] as const

interface Connection { owner: string; token: () => Promise<string> }
let connection: Connection | null = null
let listedAt = -Infinity
let tellNews = () => {}

// Talking to the server

/** The first and the last change that was not sent, see `pace.ts`. */
let firstAt: number | null = null
let lastAt = 0
let sent: number[] = []
let timer: ReturnType<typeof setTimeout> | undefined
let retry: ReturnType<typeof setTimeout> | undefined
let failures = 0

const setState = (state: CloudState) => { if (useCloud.getState().state !== state) useCloud.setState({ state }) }

/** Without the locks of the browser, at least this tab does one thing after the other. */
let queue: Promise<unknown> = Promise.resolve()
function alone<T>(task: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request('contour-cloud', task) as Promise<T>
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}

type Firebase = typeof import('../cloud/firebase')
let isFollowing = false

async function connect(): Promise<Connection> {
  const firebase: Firebase = await import('../cloud/firebase').catch(() => { throw new ApiProblem('offline') })
  const person = await firebase.whoIsThere()
  if (!isFollowing) {
    isFollowing = true
    let last = person?.uid ?? null
    firebase.onPerson(uid => {
      if (uid === last) return
      last = uid
      connection = null
      if (uid !== null) void syncNow()
      else if (accountIdNow() !== null) setState('signed-out')
    })
  }
  if (!person) throw new ApiProblem('signed-out')
  const token = async () => {
    try {
      return await firebase.tokenOf(person)
    } catch (error) {
      connection = null
      throw new ApiProblem(firebase.isOffline(error) ? 'offline' : 'signed-out')
    }
  }
  return { token, owner: await list(token) }
}

/** Does something with the server, while no other tab does. What goes wrong shows in the state, and the caller gets it too. */
async function inCloud<T>(task: (cloud: Connection) => Promise<T>): Promise<T> {
  try {
    const result = await alone(async () => task(connection ??= await connect()))
    failures = 0
    clearTimeout(retry)
    setState('idle')
    return result
  } catch (error) {
    failed(error)
    throw error
  } finally {
    await readRecords().catch(error => console.error('[sync]', error))
  }
}

const REFUSALS = new Set<ApiProblem['code']>(['full', 'not-found', 'bad-request', 'in-trash', 'too-large', 'too-many-shared', 'hidden'])

function failed(error: unknown) {
  const code = error instanceof ApiProblem ? error.code : null
  if (code === null) console.error('[sync]', error)
  if (code === 'signed-out' || code === 'no-account' || code === 'blocked') {
    connection = null
    return setState(code === 'blocked' ? 'blocked' : 'signed-out')
  }
  // The server has answered, and the user hears about it from who asked
  if (code !== null && REFUSALS.has(code)) return setState('idle')
  setState(code === 'locked' || code === 'resting' ? code : 'offline')
  clearTimeout(retry)
  if (code === 'resting') return void (retry = setTimeout(() => void syncNow(), untilNextDay(Date.now(), Math.random())))
  const wait = RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]
  retry = setTimeout(() => void syncNow(), code === 'too-many' ? Math.max(wait, 60_000) : wait)
}

/** Gets the list of the boards, and returns the id of the account. */
async function list(token: () => Promise<string>): Promise<string> {
  const boards: CloudBoard[] = []
  let page = await listBoards(await token(), null)
  boards.push(...page.boards)
  const shares = page.shares ?? []
  while (page.next !== null) {
    page = await listBoards(await token(), page.next)
    boards.push(...page.boards)
  }
  const { id: owner, maxBoards } = page.account
  await remember(owner, boards, shares)
  // Somebody else can have signed in with another tab
  rememberSignedIn(owner)
  useCloud.setState({ maxBoards })
  listedAt = Date.now()
  return owner
}

const remember = (owner: string, boards: readonly CloudBoard[], shares: readonly ShareRow[]) => together(async stores => {
  const shareOf = new Map(shares.map(share => [share.board, share]))
  const known = new Map((await stores.records()).filter(record => record.owner === owner).map(record => [record.id, record]))
  for (const board of boards) {
    const record = known.get(board.id)
    known.delete(board.id)
    // The same board can be there from an account that was here before. Its work was not sent, so it stays with it
    if (!record && await stores.record(board.id)) continue
    const next = { ...record ?? newRecord(board.id, owner, board.title, 0), ...saidBy(board), share: shareOf.get(board.id) ?? null }
    // Another device has taken it out of the trash
    stores.putRecord(next.problem === 'in-trash' && next.deletedAt === null ? { ...next, problem: null } : next)
  }
  for (const record of known.values()) {
    // Not sent yet, or perhaps sent a moment ago
    if (record.version === 0 || record.isUnsure) continue
    const board = await stores.board(record.id)
    // It was in the trash and somebody emptied that. Everything else stays, as a board of this browser only
    if (board && record.deletedAt !== null && record.sameAt === board.updatedAt) stores.removeBoard(record.id)
    stores.removeRecord(record.id)
  }
})

/** Changes the record as it is now, because this browser can have changed it meanwhile. */
const change = (id: string, next: Partial<CloudRecord>) => together(async stores => {
  const record = await stores.record(id)
  if (record) stores.putRecord({ ...record, ...next })
})

// Sending

interface Mine { record: CloudRecord; stored: StoredBoard }

async function mineOf(id: string): Promise<Mine | null> {
  const [record, stored] = await together(async stores => [await stores.record(id), await stores.board(id)] as const)
  return record && stored ? { record, stored: stored as StoredBoard } : null
}

/** What could not be sent and will not work before it changes: by its id, the `updatedAt`. */
const refused = new Map<string, number>()
/** There was no room for a new board, so this pass does not ask for each of them. */
let isFull = false
/** Boards that ended in an error of the server, and when the pass began in which that happened first. */
const failing = new Map<string, number>()
/** When the server saved a board for this page. */
let savedAt = 0
/** After so many errors in a row, the server is the problem and not the boards. */
const MOST_ERRORS = 3

/** Sends the tables that a board needs on the server. Returns those that cannot go there, and which of them are here. */
async function sendTables({ token }: Connection, { hashes, room }: { hashes: readonly string[]; room: number }): Promise<{ without: string[]; lacking: string[] }> {
  const without: string[] = []
  const nowhere = new Set<string>()
  for (const hash of hashes) {
    const bytes = await bytesHere(hash)
    if (!bytes || bytes.length > room) {
      without.push(hash)
      if (!bytes) nowhere.add(hash)
      continue
    }
    try {
      await saveTable(await token(), hash, bytes)
      room -= bytes.length
    } catch (error) {
      if (!(error instanceof ApiProblem) || (error.code !== 'no-room' && error.code !== 'too-large' && error.code !== 'bad-request')) throw error
      without.push(hash)
    }
  }
  return { without, lacking: without.filter(hash => !nowhere.has(hash)) }
}

/** Sends the board if the server does not have its work. Throws when there is no answer. */
async function push(cloud: Connection, id: string): Promise<void> {
  /** The tables that the server does not get. */
  let without: string[] = []
  /** Those of them that are in this browser. */
  let lacking: string[] = []
  for (let turn = 0; turn < 4; turn++) {
    const mine = await mineOf(id)
    if (!mine || mine.record.owner !== cloud.owner) return
    const { record, stored } = mine
    if (record.problem === 'conflict' || record.problem === 'in-trash' || refused.get(id) === stored.updatedAt) return
    if (!isUnsent(record, stored.updatedAt)) return
    const checked = checkBoard(stored.board)
    const bytes = checked.ok ? byteLength(writeBoard(checked.board)) : 0
    if (!checked.ok || bytes > LIMITS.boardBytes) {
      refused.set(id, stored.updatedAt)
      return change(id, { problem: checked.ok ? 'too-large' : 'refused' })
    }
    if (isFull && record.version === 0) return change(id, { problem: 'full' })
    const { board } = checked
    const isThere = (one: string) => board.frames.some(frame => frame.id === one)
    const content: Content = { board, finished: stored.finished.filter(isThere), foreign: stored.foreign.filter(isThere) }
    const [mark, runs] = [await markOf(board), runsOf(content)]
    // After a save without an answer the server can have something else than `base`, so going back to that by hand
    // is a change that it has to get
    const isSameWork = !record.isUnsure && record.base?.mark === mark
    // Somebody only looked around. Which code has run is worth a save, but never a choice between two versions
    if (isSameWork && (record.base?.runs === runs || isBehind(record))) return change(id, { sameAt: stored.updatedAt, problem: null })

    const now = Date.now()
    const goesOn = record.session !== null && (record.isUnsure || now - record.sentAt < SESSION_MS)
    const session = goesOn ? record.session! : newId()
    const packed = await packContent(content)
    const token = await cloud.token()
    await change(id, { session, sentAt: now, isUnsure: true })
    sent = [...sent, now].slice(-MOST_SAVES)
    setState('working')
    try {
      const row = await saveBoard(token, id, record.base?.version ?? 0, session, packed, without)
      savedAt = Date.now()
      await change(id, { ...saidBy(row), base: { version: row.version, mark, runs }, sameAt: stored.updatedAt, isUnsure: false, problem: null, lacking })
      if (id === currentBoard().id) tellAboutSize(bytes)
      return
    } catch (error) {
      if (!(error instanceof ApiProblem)) throw error
      const { code, present, missing } = error
      if (code === 'data-missing' && missing) {
        const left = await sendTables(cloud, missing)
        without = [...without, ...left.without]
        lacking = [...lacking, ...left.lacking]
      } else if (code === 'conflict' && present) {
        // An earlier save of ours arrived, and only its answer got lost
        if (present.session === session) await change(id, { base: { version: present.version, mark: '', runs: '' }, version: present.version, isUnsure: false })
        else if (isSameWork) return change(id, { version: present.version, sameAt: stored.updatedAt, isUnsure: false, session: null })
        else return change(id, { problem: 'conflict', version: present.version, isUnsure: false, session: null })
      } else if (code === 'in-trash') {
        return change(id, { problem: 'in-trash', deletedAt: record.deletedAt ?? now, isUnsure: false })
      } else if (code === 'full') {
        isFull = true
        return change(id, { problem: 'full', isUnsure: false })
      } else if (code === 'not-found') {
        await together(async stores => stores.removeRecord(id))
        return notify({ key: 'cloud', kind: 'info', text: `“${board.settings.name}” was deleted for ever on another device. Your version is still in this browser. You can add it to your account again from My boards.` })
      } else if (code === 'bad-request' || code === 'too-large') {
        console.error('[sync] The server refused a board', id)
        refused.set(id, stored.updatedAt)
        return change(id, { problem: 'refused', isUnsure: false })
      } else throw error
    }
  }
  // Every answer was about another version. The next try starts again
  throw new ApiProblem('internal')
}

/** Everything that the server does not have. One board that it cannot take must not keep the others from it. */
async function pushAll(cloud: Connection): Promise<void> {
  let problem: ApiProblem | null = null
  let inARow = 0
  const begin = Date.now()
  for (const id of await unsentIds(cloud.owner)) {
    try {
      await push(cloud, id)
      failing.delete(id)
      inARow = 0
    } catch (error) {
      if (!(error instanceof ApiProblem) || error.code !== 'internal') throw error
      const since = failing.get(id)
      if (since !== undefined && savedAt >= since) {
        // It failed again, and the server has taken another board. The next change tries again, and so does the next page
        failing.delete(id)
        const stored = (await mineOf(id))?.stored
        if (stored) refused.set(id, stored.updatedAt)
        await change(id, { problem: 'refused' })
        continue
      }
      if (since === undefined) failing.set(id, begin)
      problem ??= error
      if (++inARow === MOST_ERRORS) break
    }
  }
  await pushPictures(cloud)
  if (problem) throw problem
}

function tellAboutSize(bytes: number) {
  if (bytes > 0.8 * LIMITS.boardBytes) {
    notify({ key: 'size', kind: 'info', text: `This board has ${Math.ceil(bytes / 1024)} of ${LIMITS.boardBytes / 1024} KB. A larger one stays in this browser only. Go on with a new board before that.` })
  }
}

/** Boards with a picture that the server does not have. */
const unsentPictures = new Set<string>()
const picturesSentAt = new Map<string, number>()

async function pushPictures({ owner, token }: Connection): Promise<void> {
  for (const id of unsentPictures) {
    const record = (await mineOf(id))?.record
    const picture = await loadPicture(id)
    if (!record || record.owner !== owner || !picture?.light || !picture.dark || picture.stamp) {
      unsentPictures.delete(id)
      continue
    }
    const isOpen = currentBoard().id === id && document.visibilityState !== 'hidden'
    // It belongs to a version that the server does not have yet, or it changes again soon
    if (record.problem || !record.base || (isOpen && Date.now() - (picturesSentAt.get(id) ?? 0) < PICTURE_AGAIN_MS)) continue
    unsentPictures.delete(id)
    const joined = joinPictures(new Uint8Array(await picture.light.arrayBuffer()), new Uint8Array(await picture.dark.arrayBuffer()))
    if (joined.length > LARGEST_PICTURE) continue
    try {
      const { picturedAt } = await savePicture(await token(), id, joined)
      picturesSentAt.set(id, Date.now())
      await change(id, { picturedAt })
      const now = await loadPicture(id)
      // A newer one can be there already
      if (now?.light && now.dark && now.stamp === null && now.takenAt === picture.takenAt) await storePicture({ ...now as StoredPicture, stamp: picturedAt })
    } catch (error) {
      if (!(error instanceof ApiProblem)) throw error
      if (error.code === 'not-found' || error.code === 'bad-request' || error.code === 'too-large') continue
      unsentPictures.add(id)
      // A picture is extra. The boards matter, and they went well
      if (error.code === 'unavailable' || error.code === 'internal' || error.code === 'too-many') return
      throw error
    }
  }
}

/** Sends everything that the server does not have. */
export async function syncNow(): Promise<void> {
  if (accountIdNow() === null) return
  clearTimeout(timer)
  firstAt = null
  try {
    await inCloud(async cloud => {
      isFull = false
      await pushAll(cloud)
    })
  } catch (error) {
    // The state says it, and there is another try. An error with one board does not hold back what is new
    if (!(error instanceof ApiProblem) || error.code !== 'internal') return
  }
  // Something changed meanwhile, when it was not clear yet whether the server answers
  plan()
  tellNews()
}

/** The open board comes first, and those with which the server had an error come last. */
async function unsentIds(owner: string): Promise<string[]> {
  const stored = new Map((await loadAllStored() as StoredBoard[]).map(({ id, updatedAt }) => [id, updatedAt]))
  const open = currentBoard().id
  return (await loadRecords())
    .filter(record => record.owner === owner && stored.has(record.id) && isUnsent(record, stored.get(record.id)!))
    .map(({ id }) => id).sort((a, b) => Number(failing.has(a)) - Number(failing.has(b)) || Number(b === open) - Number(a === open))
}

function plan() {
  clearTimeout(timer)
  // The next try comes by itself
  if (firstAt === null || ['offline', 'locked', 'resting', 'signed-out', 'blocked'].includes(useCloud.getState().state)) return
  timer = setTimeout(() => void syncNow(), waitFor({ now: Date.now(), firstAt, lastAt, sent, isHidden: document.visibilityState === 'hidden' }))
}

/** The board was stored in this browser. */
export async function changed(id: string): Promise<void> {
  const mine = await mineOf(id)
  if (!mine) return
  const checked = checkBoard(mine.stored.board)
  const { base, isUnsure, problem } = mine.record
  if (!isUnsure && base && checked.ok && base.runs === runsOf(mine.stored) && base.mark === await markOf(checked.board)) {
    // Undo has also taken back what the server did not want
    await change(id, { sameAt: mine.stored.updatedAt, problem: problem === 'too-large' || problem === 'refused' ? null : problem })
    return readRecords()
  }
  lastAt = Date.now()
  firstAt ??= lastAt
  // The pauses are for somebody who works on a board. A new name in the list and the last change before leaving go at once
  if (id === currentBoard().id && isBoardPage(routeNow().page)) plan()
  else if (useCloud.getState().state === 'idle') void syncNow()
}

/** A new picture of the board is in this browser. */
export function pictured(id: string): void {
  unsentPictures.add(id)
  if (firstAt === null && useCloud.getState().state === 'idle') {
    lastAt = firstAt = Date.now()
    plan()
  }
}

let later: ReturnType<typeof setTimeout> | undefined

/** Asks for the list again, and sends what is left. When the last list is from a moment ago, the next one comes when that time is over. */
export async function refresh(age = LIST_AGAIN_MS): Promise<void> {
  clearTimeout(later)
  const early = listedAt + age - Date.now()
  // Without this, somebody who looked twice in a short time would not see what another device changed in between
  if (early > 0) later = setTimeout(() => { if (document.visibilityState === 'visible') void refresh(age) }, early)
  if (Date.now() - listedAt >= age && connection) {
    try {
      await inCloud(async cloud => { if (Date.now() - listedAt >= age) await list(cloud.token) })
    } catch {
      return
    }
  }
  await syncNow()
}

let isStarted = false
export async function start(onNews: () => void): Promise<void> {
  tellNews = onNews
  if (!isStarted) {
    isStarted = true
    window.addEventListener('online', () => void syncNow())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') readRecords().then(() => refresh()).catch(error => console.error('[sync]', error))
      else if (firstAt !== null) plan()
    })
    for (const { id } of await loadRecords()) if ((await loadPicture(id))?.stamp === null) unsentPictures.add(id)
  }
  await syncNow()
}

// What the interface asks for. These throw an `ApiProblem` with a text for the user

/** The version of the server. */
export interface Theirs { version: number; updatedAt: number; deletedAt: number | null; content: Content }

const connected = async () => connection ?? inCloud(async cloud => cloud)

/** Gets the list of the boards for a page that does not follow the account. It sends no board and tries only once. */
export const learnBoards = async (): Promise<void> => { await alone(async () => { connection ??= await connect() }) }

async function read(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<Content> {
  const result = await unpackContent(bytes)
  if (!result.ok) {
    console.error('[sync]', result.problems)
    throw new ApiProblem('internal')
  }
  return { ...result.content, board: { ...result.content.board, id } }
}

export async function download(id: string): Promise<Theirs> {
  const cloud = await connected()
  const { about, content } = await getBoard(await cloud.token(), id)
  return { ...about, content: await read(content, id) }
}

/** A table of the account, or null when it is not there. */
export async function tableOf(hash: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const cloud = await connected()
  try {
    return await getTable(await cloud.token(), hash)
  } catch (error) {
    if (error instanceof ApiProblem && error.code === 'not-found') return null
    throw error
  }
}

/** The `updatedAt` of the board in this browser when it has no work that the server lacks, otherwise null. */
export async function cleanAt(id: string): Promise<number | null> {
  const mine = await mineOf(id)
  if (!mine?.record.base || mine.record.isUnsure) return null
  const { record: { base, sameAt }, stored } = mine
  if (sameAt === stored.updatedAt) return stored.updatedAt
  const checked = checkBoard(stored.board)
  return checked.ok && base?.mark === await markOf(checked.board) ? stored.updatedAt : null
}

/**
 * Puts the version of the server into this browser, in place of the one that is here. `onlyAt`: only when the
 * one here still has this `updatedAt`. Null when it has not. Nobody else may have the board open.
 */
export async function takeTheirs(id: string, { version, updatedAt: theirTime, deletedAt, content }: Theirs, onlyAt?: number): Promise<StoredBoard | null> {
  const mark = await markOf(content.board)
  const owner = connection?.owner ?? accountIdNow()
  if (owner === null) return null
  const taken = await together(async stores => {
    const [stored, record] = [await stores.board(id), await stores.record(id)]
    if (onlyAt !== undefined && stored?.updatedAt !== onlyAt) return null
    if (record && record.owner !== owner) return null
    const updatedAt = Math.max(theirTime, (stored?.updatedAt ?? 0) + 1)
    const next: StoredBoard = { id, updatedAt, ...content }
    stores.putBoard(next)
    stores.removePicture(id)
    stores.putRecord({
      ...record ?? newRecord(id, owner, content.board.settings.name, theirTime), deletedAt, version: Math.max(version, record?.version ?? 0),
      base: { version, mark, runs: runsOf(content) }, sameAt: updatedAt, session: null, isUnsure: false, problem: null,
      // The account still does not have it, so this browser can have the only copy
      lacking: (record?.lacking ?? []).filter(hash => content.board.data?.some(table => table.hash === hash)),
    })
    return next
  })
  await readRecords()
  return taken
}

/** The version here goes on top of theirs, which stays as an older one. */
export async function sendOver(id: string, version: number): Promise<void> {
  await change(id, { base: { version, mark: '', runs: '' }, session: null, problem: null })
  await syncNow()
}

export const versionsOf = async (id: string): Promise<Version[]> => {
  const cloud = await connected()
  return listVersions(await cloud.token(), id)
}
export const contentOf = async (id: string, version: number): Promise<Content> => {
  const cloud = await connected()
  return read(await getVersion(await cloud.token(), id, version), id)
}

/** The next save keeps the version that the server has now. False when the server does not have everything yet. */
export async function closeSession(id: string): Promise<boolean> {
  await syncNow()
  if (await cleanAt(id) === null) return false
  await change(id, { session: null })
  return true
}

/** The newest picture that this browser has or can get. */
export async function pictureOf(id: string, isTheirs = false): Promise<StoredPicture | null> {
  const here = await loadPicture(id)
  const picturedAt = recordOf(id)?.picturedAt ?? null
  const isGood = here?.light && here.dark && (here.stamp === null || here.stamp === picturedAt)
  if (isGood && !isTheirs) return here as StoredPicture
  if (picturedAt === null) return null
  const cloud = await connected()
  const parts = splitPictures(await getPicture(await cloud.token(), id))
  if (!parts) return null
  const blob = (theme: 'light' | 'dark') => new Blob([parts[theme]], { type: kindOf(parts[theme])! })
  const picture: StoredPicture = { id, light: blob('light'), dark: blob('dark'), stamp: picturedAt, takenAt: picturedAt }
  if (!isTheirs && (await loadPicture(id))?.stamp !== null) await storePicture(picture)
  return picture
}

export const moveTo = (id: string, folder: string) => inCloud(async cloud => {
  await push(cloud, id)
  await change(id, saidBy(await changeBoard(await cloud.token(), id, { folder })))
})

/** What was not sent goes first, so that the trash has it too. */
export const intoTrash = (id: string) => inCloud(async cloud => {
  await push(cloud, id)
  await change(id, saidBy(await changeBoard(await cloud.token(), id, { isDeleted: true })))
}).then(useRoom)

// Sharing. Asking twice does no harm, and the link stays the same

/** Does something with how a board is shared. Without an answer nobody knows what the server did, so the next pass asks for the list. */
const sharing = (id: string, work: (token: string) => Promise<ShareRow | null>) => inCloud(async cloud => {
  try {
    await change(id, { share: await work(await cloud.token()) })
  } catch (error) {
    if (!(error instanceof ApiProblem) || !REFUSALS.has(error.code) || error.code === 'hidden') connection = null
    throw error
  }
}).catch((error: unknown) => {
  if (error instanceof ApiProblem && error.code === 'hidden') void syncNow()
  throw error
})

/** Lets others see this copy of a board. The account gets its newest work first, because only a board of the account can be shared. */
export async function share(id: string, text: ShareText, file: Uint8Array<ArrayBuffer>): Promise<void> {
  await inCloud(cloud => push(cloud, id))
  const { version = 0, problem = null } = recordOf(id) ?? {}
  if (problem === 'full') throw new ApiProblem('full')
  if (version === 0) throw new Error('This board is not in your account yet. Look at the message beside its name.')
  await sharing(id, token => putShare(token, id, text, file))
}
export const shareWith = (id: string, visibility: Visibility) => sharing(id, token => changeShare(token, id, { visibility }))
/** The old link shows nothing from now on. */
export const renewLink = (id: string) => sharing(id, token => changeShare(token, id, { isNewLink: true }))
export const makePrivate = (id: string) => sharing(id, async token => { await endShare(token, id); return null })

/** After a board went away: those that had no room are sent. */
async function useRoom(): Promise<void> {
  if ((await loadRecords()).some(({ owner, problem }) => owner === accountIdNow() && problem === 'full')) void syncNow()
}

export const outOfTrash = (id: string) => inCloud(async cloud => {
  await change(id, { ...saidBy(await changeBoard(await cloud.token(), id, { isDeleted: false })), problem: null })
  await push(cloud, id)
})

/** The work that was here is in another board now, so this one is again what the account has. Nobody may have it open. */
export async function giveUp(id: string): Promise<void> {
  await together(async stores => {
    const record = await stores.record(id)
    if (!record) return
    stores.removeBoard(id)
    stores.putRecord({ ...record, base: null, sameAt: 0, session: null, isUnsure: false, problem: null })
  })
  await readRecords()
}

export interface Copied { folder: string; deletedAt: number | null; board: Board; /** The hashes and the bytes of its data. */ tables: Tables }

/** Every board of the account as it is on the server, also those in the trash. `onStep` hears how many are done. */
export async function everyBoard(onStep: (done: number, all: number) => void): Promise<Copied[]> {
  await refresh(0)
  const { owner, token } = await connected()
  const records = (await loadRecords()).filter(record => record.owner === owner && record.version > 0)
  const all: Copied[] = []
  for (const { id, folder, deletedAt } of records) {
    onStep(all.length, records.length)
    for (let turn = 1; ; turn++) {
      try {
        const { board } = await read((await getBoard(await token(), id)).content, id)
        all.push({ folder, deletedAt, board, tables: await tablesOf(board, true) })
        break
      } catch (error) {
        // The server allows so many requests in a minute, and somebody can have more boards than that
        if (!(error instanceof ApiProblem) || error.code !== 'too-many' || turn > 3) throw error
        await new Promise(resolve => setTimeout(resolve, 30_000))
      }
    }
  }
  return all
}

export const deleteForEver = (id: string) => inCloud(async cloud => {
  await deleteBoard(await cloud.token(), id)
  await together(async stores => {
    stores.removeBoard(id)
    stores.removeRecord(id)
  })
}).then(useRoom)

/** Boards that were made without an account, or that were too many before. */
export async function addToAccount(ids: readonly string[]): Promise<void> {
  const { owner } = await connected()
  const added = await together(async stores => {
    const all: string[] = []
    for (const id of ids) {
      const board = await stores.board(id)
      if (!board || await stores.record(id)) continue
      stores.putRecord(newRecord(id, owner, board.board?.settings.name ?? '', Date.now()))
      all.push(id)
    }
    return all
  })
  for (const id of added) {
    const picture = await loadPicture(id)
    if (!picture?.light || !picture.dark) continue
    // The account does not have it, also when an account had it once
    await storePicture({ ...picture as StoredPicture, stamp: null })
    unsentPictures.add(id)
  }
  await syncNow()
}

/**
 * Before somebody signs out: sends what is left, and removes the boards that the account has from this browser,
 * which others may use too. `isFree` says whether no tab has the board open. Returns how many stay because they were not sent.
 */
export async function leaveBrowser(owner: string, whenFree: (id: string, work: () => Promise<void>) => Promise<boolean>): Promise<number> {
  await syncNow()
  let left = 0
  for (const { id } of (await loadRecords()).filter(record => record.owner === owner)) {
    const at = await cleanAt(id)
    const wasFree = await whenFree(id, () => together(async stores => {
      const [board, record] = [await stores.board(id), await stores.record(id)]
      if (board && (board.updatedAt !== at || record?.problem || record?.lacking.length)) return void left++
      stores.removeBoard(id)
      stores.removeRecord(id)
    }))
    if (!wasFree) left++
  }
  connection = null
  await readRecords()
  return left
}

/** The account is gone. What is in this browser stays, without an account, except for what was in the trash. */
export async function forgetAccount(owner: string): Promise<void> {
  connection = null
  await together(async stores => {
    for (const { id, owner: whose, deletedAt, problem } of await stores.records()) {
      if (whose !== owner) continue
      if (deletedAt !== null && problem === null) stores.removeBoard(id)
      stores.removeRecord(id)
    }
  })
  await readRecords()
}
