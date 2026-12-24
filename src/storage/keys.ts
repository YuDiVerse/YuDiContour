import { PROVIDERS, type Access, type Price, type ProviderName } from '../ai/provider'

/**
 * The keys of the user for AI providers. They are in this browser only: in a database of their own, or until the tab closes.
 * Both places have them encrypted, with a secret that the browser uses for us and never gives out. Whoever looks at the storage
 * finds no key. It does not help against a script in this page, or against somebody who copies all files of the browser.
 * Nothing else in the app reads this.
 */

export interface StoredAccess extends Access {
  model: string
  /** For the interface, when the provider said it. */
  modelLabel: string
  price?: Price
  /** It is gone when the tab closes. */
  isForTab: boolean
}

type StoredEntry = Omit<StoredAccess, 'key' | 'isForTab'> & {
  /** The key of the user, encrypted, after the random start of its encryption. */
  sealed: string
}

const DATABASE = 'yudimath-keys'
/** The first version had keys that everybody could read, so nothing of it stays. */
const VERSION = 2
const STORE = 'keys'
const SECRETS = 'secrets'
const SECRET = 'this browser'
const TAB = 'yudimath-keys'

const NAMES = Object.keys(PROVIDERS) as ProviderName[]

/** Runs one request in a connection of its own, because this is rare. */
async function request<T>(name: typeof STORE | typeof SECRETS, mode: IDBTransactionMode, start: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, VERSION)
    opening.onupgradeneeded = () => {
      const { result } = opening
      for (const old of [...result.objectStoreNames]) result.deleteObjectStore(old)
      result.createObjectStore(STORE, { keyPath: 'provider' })
      result.createObjectStore(SECRETS)
    }
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(name, mode)
      const started = start(transaction.objectStore(name))
      transaction.oncomplete = () => resolve(started.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? started.error)
    })
  } finally {
    database.close()
  }
}

const storedSecret = () => request<CryptoKey | undefined>(SECRETS, 'readonly', store => store.get(SECRET))

/** Made once for this browser. No script can read it, only use it. */
async function secretOfBrowser(): Promise<CryptoKey> {
  const known = await storedSecret()
  if (known) return known
  const made = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  // Another tab can have made one meanwhile. The first one counts
  await request(SECRETS, 'readwrite', store => store.add(made, SECRET)).catch(() => {})
  const kept = await storedSecret()
  if (!kept) throw new Error('The browser did not keep the secret')
  return kept
}

const START = 12
/** The key only opens together with who gets it, so nobody can change the address of a stored one. */
const howTo = (iv: Uint8Array<ArrayBuffer>, { provider, address }: Pick<Access, 'provider' | 'address'>) =>
  ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(JSON.stringify([provider, address ?? ''])) })

async function seal({ key, isForTab: _, ...rest }: StoredAccess): Promise<StoredEntry> {
  const start = crypto.getRandomValues(new Uint8Array(START))
  const closed = new Uint8Array(await crypto.subtle.encrypt(howTo(start, rest), await secretOfBrowser(), new TextEncoder().encode(key)))
  return { ...rest, sealed: btoa(String.fromCharCode(...start, ...closed)) }
}

/** Null for an entry that is broken, or that this browser cannot open. */
async function open(value: unknown, isForTab: boolean, secret: CryptoKey): Promise<StoredAccess | null> {
  if (typeof value !== 'object' || value === null) return null
  const { provider, sealed, address, model, modelLabel, price } = value as Partial<Record<keyof StoredEntry, unknown>>
  if (!NAMES.includes(provider as ProviderName) || typeof sealed !== 'string' || typeof model !== 'string') return null
  const access = { provider: provider as ProviderName, ...(typeof address === 'string' && { address }) }
  try {
    const bytes = Uint8Array.from(atob(sealed), letter => letter.charCodeAt(0))
    const key = new TextDecoder().decode(await crypto.subtle.decrypt(howTo(bytes.slice(0, START), access), secret, bytes.slice(START)))
    return { ...access, key, model, isForTab, modelLabel: typeof modelLabel === 'string' ? modelLabel : model, ...(typeof price === 'object' && price !== null && { price: price as Price }) }
  } catch {
    return null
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
  const [stored, ofTab] = [await request(STORE, 'readonly', store => store.getAll()), Object.values(inTab())]
  const secret = stored.length + ofTab.length > 0 ? await storedSecret() : undefined
  if (!secret) return {}
  const opened = await Promise.all([...stored.map(one => open(one, false, secret)), ...ofTab.map(one => open(one, true, secret))])
  return Object.fromEntries(opened.flatMap(one => (one ? [[one.provider, one]] : [])))
}

/** One change after the other. Else a key that was forgotten could come back, because the change before it was still encrypting. */
let last: Promise<unknown> = Promise.resolve()
function inOrder(change: () => Promise<void>): Promise<void> {
  const next = last.then(change)
  last = next.catch(() => {})
  return next
}

/** In one of the two places, and not in the other one any more. */
export const storeKey = (access: StoredAccess): Promise<void> => inOrder(async () => {
  const entry = await seal(access)
  const { [access.provider]: _, ...others } = inTab()
  if (access.isForTab) {
    await request(STORE, 'readwrite', store => store.delete(access.provider))
    writeTab({ ...others, [access.provider]: entry })
  } else {
    await request(STORE, 'readwrite', store => store.put(entry))
    writeTab(others)
  }
})

export const forgetKey = (provider: ProviderName): Promise<void> => inOrder(async () => {
  const { [provider]: _, ...others } = inTab()
  writeTab(others)
  await request(STORE, 'readwrite', store => store.delete(provider))
})
