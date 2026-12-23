import type { Board } from '../core/board/schema'

/** The boards in the database of this browser. This file only stores. `store/session` decides what and when. */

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

const DATABASE = 'yudimath'
const STORE = 'boards'

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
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
async function request<T>(mode: IDBTransactionMode, start: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const transaction = (await open()).transaction(STORE, mode)
  return new Promise((resolve, reject) => {
    const started = start(transaction.objectStore(STORE))
    transaction.oncomplete = () => resolve(started.result)
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? started.error)
  })
}

/** What is stored is as untrusted as a file: an older version of the app or an extension can have written it. */
export const loadStored = (id: string): Promise<unknown> => request('readonly', store => store.get(id))
export const loadAllStored = (): Promise<unknown[]> => request('readonly', store => store.getAll())
export const store = (record: StoredBoard) => request('readwrite', store => store.put(record))
export const removeStored = (id: string) => request('readwrite', store => store.delete(id))
