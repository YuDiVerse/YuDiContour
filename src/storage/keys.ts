import { PROVIDERS, type Access, type Price, type ProviderName } from '../ai/provider'

/**
 * The keys of the user for AI providers. They are in this browser only: in a database of their own, or until the tab closes.
 * They are not encrypted, because a page that can use a key can also decrypt it. Nothing else in the app reads this.
 */

export interface StoredAccess extends Access {
  model: string
  /** For the interface, when the provider said it. */
  modelLabel: string
  price?: Price
  /** It is gone when the tab closes. */
  isForTab: boolean
}

const DATABASE = 'yudimath-keys'
const STORE = 'keys'
const TAB = 'yudimath-keys'

const NAMES = Object.keys(PROVIDERS) as ProviderName[]

/** Runs one request in a connection of its own, because this is rare. */
async function request<T>(mode: IDBTransactionMode, start: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1)
    opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE, { keyPath: 'provider' }) }
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const started = start(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(started.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? started.error)
    })
  } finally {
    database.close()
  }
}

function read(value: unknown, isForTab: boolean): StoredAccess | null {
  if (typeof value !== 'object' || value === null) return null
  const { provider, key, address, model, modelLabel, price } = value as Partial<Record<keyof StoredAccess, unknown>>
  if (!NAMES.includes(provider as ProviderName) || typeof key !== 'string' || typeof model !== 'string') return null
  return {
    provider: provider as ProviderName, key, model, isForTab, modelLabel: typeof modelLabel === 'string' ? modelLabel : model,
    ...(typeof address === 'string' && { address }), ...(typeof price === 'object' && price !== null && { price: price as Price }),
  }
}

function inTab(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(TAB) ?? '{}')
    return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

const writeTab = (entries: Record<string, unknown>) =>
  (Object.keys(entries).length === 0 ? sessionStorage.removeItem(TAB) : sessionStorage.setItem(TAB, JSON.stringify(entries)))

export async function loadKeys(): Promise<Partial<Record<ProviderName, StoredAccess>>> {
  const stored = (await request('readonly', store => store.getAll())).map(one => read(one, false))
  const ofTab = Object.values(inTab()).map(one => read(one, true))
  return Object.fromEntries([...stored, ...ofTab].flatMap(one => (one ? [[one.provider, one]] : [])))
}

/** In one of the two places, and not in the other one any more. */
export async function storeKey(access: StoredAccess): Promise<void> {
  const { [access.provider]: _, ...others } = inTab()
  if (access.isForTab) {
    await request('readwrite', store => store.delete(access.provider))
    writeTab({ ...others, [access.provider]: access })
  } else {
    await request('readwrite', store => store.put(access))
    writeTab(others)
  }
}

export async function forgetKey(provider: ProviderName): Promise<void> {
  const { [provider]: _, ...others } = inTab()
  writeTab(others)
  await request('readwrite', store => store.delete(provider))
}
