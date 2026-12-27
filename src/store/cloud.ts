import { create } from 'zustand'
import type { CloudBoard } from '../cloud/api'
import { loadRecords, together, type CloudRecord, type PackedTables, type StoredBoard } from '../storage/boards'
import { accountIdNow, followSignedIn, useSignedIn } from './signedIn'

/**
 * What the interface knows about the copies of the boards in the account. The work is in `sync.ts`, which only
 * loads when somebody has an account.
 */

export type CloudState =
  /** Nobody has signed in on this browser */
  | 'off'
  | 'idle'
  /** A board is being sent */
  | 'working'
  | 'offline'
  /** A login in front of the whole page has ended, see `ApiProblem` */
  | 'locked'
  /** The server has reached what it may do in one day */
  | 'resting'
  /** Firebase or the server does not know this person any more */
  | 'signed-out'
  | 'blocked'

interface Cloud {
  state: CloudState
  records: Readonly<Record<string, CloudRecord>>
  /** Null until the server has answered */
  maxBoards: number | null
}

export const useCloud = create<Cloud>(() => ({ state: 'off', records: {}, maxBoards: null }))

type Sync = typeof import('./sync')
let loading: Promise<Sync> | null = null
export function loadSync(): Promise<Sync> {
  loading ??= import('./sync').catch((error: unknown) => {
    // Without a connection. The next one can try again
    loading = null
    throw error
  })
  return loading
}

/** Reads again what this browser knows, because another tab can have changed it. */
export async function readRecords(): Promise<void> {
  const records = await loadRecords()
  useCloud.setState({ records: Object.fromEntries(records.map(record => [record.id, record])) })
}

/** The record of a board of the account that is signed in. */
export function recordOf(id: string): CloudRecord | undefined {
  const record = useCloud.getState().records[id]
  return record?.owner === accountIdNow() ? record : undefined
}

/** Older versions are only in the account. So nobody without one is asked to look at them, also when the sign-in has ended. */
const NO_VERSIONS: ReadonlySet<CloudState> = new Set(['off', 'signed-out', 'blocked'])
export const useCanSeeVersions = () => useCloud(({ state }) => !NO_VERSIONS.has(state))

/** The board in this browser has work that the server may not have. `updatedAt` is the one of the stored board. */
export const isUnsent = ({ base, sameAt, isUnsure }: CloudRecord, updatedAt: number) => base === null || isUnsure || sameAt !== updatedAt
/** The server has a newer version than this browser. */
export const isBehind = ({ base, version }: CloudRecord) => version > (base?.version ?? 0)

/** What the server says about a board, for the record. */
export const saidBy = ({ title, folder, createdAt, updatedAt, picturedAt, deletedAt, version }: CloudBoard) =>
  ({ title, folder, createdAt, updatedAt, picturedAt, deletedAt, version })

export const newRecord = (id: string, owner: string, title: string, now: number): CloudRecord => ({
  id, owner, title, folder: '', createdAt: now, updatedAt: now, picturedAt: null, deletedAt: null, share: null, version: 0,
  base: null, sameAt: 0, session: null, sentAt: 0, isUnsure: false, problem: null, lacking: [],
})

/**
 * Stores a board together with its data, so that no stored board names data that is not there. A new one belongs to the
 * account of who is signed in. It is one transaction that starts at once, because the page can be closing.
 */
export async function storeBoard(board: StoredBoard, isNew: boolean, tables: PackedTables = []): Promise<void> {
  const owner = isNew ? accountIdNow() : null
  await together(async stores => {
    stores.putBoard(board)
    stores.putTables(tables)
    if (owner !== null && !await stores.record(board.id)) stores.putRecord(newRecord(board.id, owner, board.board.settings.name, board.updatedAt))
  })
  if (owner !== null) await readRecords()
}

/** Stores data that a stored board names already, but that was missing. The account is asked again whether it has it. */
export async function storeAgain(id: string, tables: PackedTables): Promise<void> {
  await together(async stores => {
    stores.putTables(tables)
    const record = await stores.record(id)
    if (record?.base) stores.putRecord({ ...record, base: { ...record.base, mark: '' }, sameAt: 0 })
  })
  await readRecords()
  cloudChanged(id)
}

/** The work is safe in this browser, and the next change tries again. */
const tell = (problem: unknown) => console.error('[cloud]', problem)

/** Call it when a board was stored. */
export function cloudChanged(id: string): void {
  if (recordOf(id)) loadSync().then(sync => sync.changed(id)).catch(tell)
}

/** Call it when there is a new picture of a board. */
export function cloudPictured(id: string): void {
  if (recordOf(id)) loadSync().then(sync => sync.pictured(id)).catch(tell)
}

/** Asks the server for what is new, for example when the list of the boards opens. */
export function askCloud(): void {
  if (accountIdNow() !== null) loadSync().then(sync => sync.refresh()).catch(tell)
}

/** Starts to follow who is signed in. Called once. `onNews`: the server has told us something. */
export function startCloud(onNews: () => void): void {
  followSignedIn()
  const start = () => {
    if (accountIdNow() === null) return useCloud.setState({ state: 'off', maxBoards: null })
    useCloud.setState(({ state }) => ({ state: state === 'off' ? 'idle' : state }))
    loadSync().then(sync => sync.start(onNews)).catch((problem: unknown) => {
      tell(problem)
      useCloud.setState({ state: 'offline' })
    })
  }
  useSignedIn.subscribe(start)
  start()
}
