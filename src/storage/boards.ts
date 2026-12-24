import type { Board } from '../core/board/schema'

/** The boards in the database of this browser, and their pictures. This file only stores. `store/session` and `store/pictures` decide what and when. */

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
const BOARDS = 'boards'
const PICTURES = 'pictures'

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 2)
    request.onupgradeneeded = () => {
      const { result: database } = request
      for (const name of [BOARDS, PICTURES]) if (!database.objectStoreNames.contains(name)) database.createObjectStore(name, { keyPath: 'id' })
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

/** What is stored is as untrusted as a file: an older version of the app or an extension can have written it. */
export const loadStored = (id: string): Promise<unknown> => request(BOARDS, 'readonly', store => store.get(id))
export const loadAllStored = (): Promise<unknown[]> => request(BOARDS, 'readonly', store => store.getAll())
export const store = (record: StoredBoard) => request(BOARDS, 'readwrite', store => store.put(record))
export async function removeStored(id: string): Promise<void> {
  await request(BOARDS, 'readwrite', store => store.delete(id))
  await removePicture(id)
}

/** How a board looks in the list, in each theme. */
export interface StoredPicture { id: string; light: Blob; dark: Blob }

export const storePicture = (picture: StoredPicture) => request(PICTURES, 'readwrite', store => store.put(picture))
export const removePicture = (id: string) => request(PICTURES, 'readwrite', store => store.delete(id))
export const loadPicture = (id: string): Promise<Partial<StoredPicture> | undefined> => request(PICTURES, 'readonly', store => store.get(id))
