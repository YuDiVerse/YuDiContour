import type { ShareRow } from '../../worker/platform/shares'
import type { Board } from '../core/board/schema'

/**
 * The boards in the database of this browser, their pictures, and what we know about their copies in the account.
 * This file only stores. `store/session`, `store/pictures` and `store/sync` decide what and when.
 */

export interface StoredBoard {
  id: string
  /** Changes with every save, so that a tab can see that another one has saved */
  updatedAt: number
  board: Board
  /** Frames whose code has finished. They run again when the board opens */
  finished: string[]
  /** Frames from a file that the user did not run yet */
  foreign: string[]
}

/**
 * What this browser knows about a board of an account. It is apart from the board, so that writing one never
 * touches the other. A board without a record is only in this browser.
 */
export interface CloudRecord {
  id: string
  /** The id of the account. Another account on this browser does not see the board */
  owner: string
  // What the server said last
  title: string
  folder: string
  createdAt: number
  updatedAt: number
  picturedAt: number | null
  deletedAt: number | null
  /** Who else can see it, and how. Null: nobody */
  share: ShareRow | null
  /** The newest version on the server that we heard of. 0: none */
  version: number
  /** The version that the board in this browser is based on, the mark of its work, and `runsOf` it. Null: it was never there, or never sent */
  base: { version: number; mark: string; runs: string } | null
  /** The `updatedAt` of the stored board that had the work of `base` the last time that somebody compared them */
  sameAt: number
  /** The editing session of the last save, see `push` in `store/sync` */
  session: string | null
  sentAt: number
  /** A save was sent and no answer came, so the server can have it or not */
  isUnsure: boolean
  /** Why the board is not sent */
  problem: 'conflict' | 'in-trash' | 'full' | 'too-large' | 'refused' | null
  /** The hashes of its tables that the account did not take, because it has no room for them */
  lacking: string[]
}

const DATABASE = 'yudimath'
const BOARDS = 'boards'
const PICTURES = 'pictures'
const CLOUD = 'cloud'
const TABLES = 'tables'

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 4)
    request.onupgradeneeded = () => {
      const { result: database } = request
      for (const name of [BOARDS, PICTURES, CLOUD, TABLES]) if (!database.objectStoreNames.contains(name)) database.createObjectStore(name, { keyPath: 'id' })
    }
    request.onsuccess = () => {
      const database = request.result
      // The browser can close it, for example when the user deletes the data of the site
      database.onclose = () => { opening = null }
      database.onversionchange = () => { database.close(); opening = null }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('The database is used by an older version of the app in another tab'))
  }).catch(error => {
    opening = null
    throw error
  })
  return opening
}

/** Runs one request and waits until its transaction is complete, because only then the data is safe. */
async function request<T>(name: string, mode: IDBTransactionMode, start: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const transaction = (await open()).transaction(name, mode)
  return new Promise((resolve, reject) => {
    const started = start(transaction.objectStore(name))
    transaction.oncomplete = () => resolve(started.result)
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? started.error)
  })
}

type Bytes = Uint8Array<ArrayBuffer>
/** Hashes with their bytes. */
export type PackedTables = readonly (readonly [hash: string, bytes: Bytes])[]

const putTables = (store: IDBObjectStore, tables: PackedTables) => {
  for (const [id, bytes] of tables) {
    const count = store.count(id)
    count.onsuccess = () => { if (count.result === 0) store.put({ id, bytes }) }
  }
}

/** All stores within one transaction. Only wait for its own promises in there, or the transaction ends too early. */
export interface Stores {
  board(id: string): Promise<Partial<StoredBoard> | undefined>
  putBoard(board: StoredBoard): void
  /** The tables of data by their hashes. What is there already stays. */
  putTables(tables: PackedTables): void
  record(id: string): Promise<CloudRecord | undefined>
  records(): Promise<CloudRecord[]>
  putRecord(record: CloudRecord): void
  /** The board and its picture. */
  removeBoard(id: string): void
  removeRecord(id: string): void
  removePicture(id: string): void
}

/** All of `work` happens or nothing of it, and no other tab comes in between. */
export async function together<T>(work: (stores: Stores) => Promise<T>): Promise<T> {
  const transaction = (await open()).transaction([BOARDS, PICTURES, CLOUD, TABLES], 'readwrite')
  const [boards, pictures, cloud, data] = [BOARDS, PICTURES, CLOUD, TABLES].map(name => transaction.objectStore(name))
  const read = <V>(asked: IDBRequest<V>) => new Promise<V>((resolve, reject) => {
    asked.onsuccess = () => resolve(asked.result)
    asked.onerror = () => reject(asked.error)
  })
  const isOver = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('Nothing was stored'))
  })
  // It is waited for below, also when the work fails first
  isOver.catch(() => {})
  try {
    const result = await work({
      board: id => read(boards.get(id)), putBoard: board => { boards.put(board) }, putTables: tables => putTables(data, tables),
      record: id => read(cloud.get(id)), records: () => read(cloud.getAll()), putRecord: record => { cloud.put(record) },
      removeBoard: id => { boards.delete(id); pictures.delete(id) }, removeRecord: id => { cloud.delete(id) }, removePicture: id => { pictures.delete(id) },
    })
    await isOver
    return result
  } catch (error) {
    try { transaction.abort() } catch { /* It is over already */ }
    throw error
  }
}

export const loadRecords = (): Promise<CloudRecord[]> => request(CLOUD, 'readonly', store => store.getAll())

/** What is stored is as untrusted as a file: an older version of the app or an extension can have written it. */
export const loadStored = (id: string): Promise<unknown> => request(BOARDS, 'readonly', store => store.get(id))
export const loadAllStored = (): Promise<unknown[]> => request(BOARDS, 'readonly', store => store.getAll())
export const removeStored = (id: string) => together(async stores => {
  stores.removeBoard(id)
  stores.removeRecord(id)
})

// The tables of data. See `src/store/tables.ts`

export async function loadTable(hash: string): Promise<Bytes | null> {
  const found = await request(TABLES, 'readonly', store => store.get(hash) as IDBRequest<{ bytes?: unknown } | undefined>)
  return found?.bytes instanceof Uint8Array ? found.bytes as Bytes : null
}

export const storeTable = (hash: string, bytes: Bytes) => request(TABLES, 'readwrite', store => store.put({ id: hash, bytes }))

/** Removes the tables that no board in this browser uses any more. A page that still needs one stores it again. */
export async function cleanTables(): Promise<void> {
  const transaction = (await open()).transaction([BOARDS, TABLES], 'readwrite')
  const [boards, tables] = [BOARDS, TABLES].map(name => transaction.objectStore(name))
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('Nothing was cleaned'))
    const keys = tables.getAllKeys()
    keys.onsuccess = () => {
      const unused = new Set(keys.result)
      if (unused.size === 0) return
      const reading = boards.openCursor()
      reading.onsuccess = () => {
        const cursor = reading.result
        if (!cursor) return unused.forEach(key => tables.delete(key))
        // A damaged board has no list
        const data = (cursor.value as { board?: { data?: unknown } }).board?.data
        if (Array.isArray(data)) for (const one of data as { hash?: string }[]) unused.delete(one?.hash ?? '')
        cursor.continue()
      }
    }
  })
}

/** How a board looks in the list, in each theme. */
export interface StoredPicture {
  id: string
  light: Blob
  dark: Blob
  /** The `picturedAt` of the server when both have the same picture. Null: it was made here and not sent yet */
  stamp: number | null
  /** Tells two pictures of this browser apart */
  takenAt: number
}

export const storePicture = (picture: StoredPicture) => request(PICTURES, 'readwrite', store => store.put(picture))
export const removePicture = (id: string) => request(PICTURES, 'readwrite', store => store.delete(id))
export const loadPicture = (id: string): Promise<Partial<StoredPicture> | undefined> => request(PICTURES, 'readonly', store => store.get(id))
