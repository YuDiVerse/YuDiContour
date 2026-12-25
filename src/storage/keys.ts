import { PROVIDERS, type Access, type Price, type ProviderName } from '../ai/provider'

/**
 * The keys of the user for AI providers. They are in this browser only: in a database of their own, or until the tab closes.
 * Both places have them encrypted, and two secrets together open them. One belongs to the browser, which uses it for us and
 * never gives it out. The other one belongs to the account, and our server gives it only to who is signed in. So a key stays
 * here when the user signs out, and nobody can open it before the same account is there again. Whoever looks at the storage
 * or copies all files of the browser finds no key. It does not help against a script in this page while the user is signed in.
 * Only `store/providers.ts` reads this.
 */

/** What an account opens its keys with. It is never stored. */
export interface Lock { owner: string; secret: string }

export interface StoredAccess extends Access {
  model: string
  /** For the interface, when the provider said it. */
  modelLabel: string
  price?: Price
  /** It is gone when the tab closes. */
  isForTab: boolean
}

type StoredEntry = Omit<StoredAccess, 'key' | 'isForTab'> & {
  /** The id of the account. */
  owner: string
  /** The key of the user, encrypted, after the random start of its encryption. */
  sealed: string
}

const DATABASE = 'yudimath-keys'
/** Older versions had keys that belong to no account, so nothing of them stays. */
const VERSION = 3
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
      result.createObjectStore(STORE, { keyPath: ['owner', 'provider'] })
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
  const made = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  // Another tab can have made one meanwhile. The first one counts
  await request(SECRETS, 'readwrite', store => store.add(made, SECRET)).catch(() => {})
  const kept = await storedSecret()
  if (!kept) throw new Error('The browser did not keep the secret')
  return kept
}

/** What encrypts, made of both secrets. Without one of them, nobody can make it again. */
async function bothOf(ofBrowser: CryptoKey, { owner, secret }: Lock): Promise<CryptoKey> {
  const made = await crypto.subtle.sign('HMAC', ofBrowser, new TextEncoder().encode(JSON.stringify([owner, secret])))
  return crypto.subtle.importKey('raw', made, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

const START = 12
/** The key only opens together with who gets it, so nobody can change the address of a stored one. */
const howTo = (iv: Uint8Array<ArrayBuffer>, { provider, address }: Pick<Access, 'provider' | 'address'>) =>
  ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(JSON.stringify([provider, address ?? ''])) })

async function seal({ key, isForTab: _, ...rest }: StoredAccess, lock: Lock): Promise<StoredEntry> {
  const start = crypto.getRandomValues(new Uint8Array(START))
  const closed = new Uint8Array(await crypto.subtle.encrypt(howTo(start, rest), await bothOf(await secretOfBrowser(), lock), new TextEncoder().encode(key)))
  return { ...rest, owner: lock.owner, sealed: btoa(String.fromCharCode(...start, ...closed)) }
}

/** Null for an entry that is broken, or that this browser cannot open for this account. */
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

/** The entries of all accounts, by `placeOf`. */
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

const placeOf = (owner: string, provider: ProviderName) => `${owner} ${provider}`
const isOf = (owner: string) => (entry: unknown) => typeof entry === 'object' && entry !== null && (entry as Partial<StoredEntry>).owner === owner

/** The keys of one account. Those of others stay where they are. */
export async function loadKeys(lock: Lock): Promise<Partial<Record<ProviderName, StoredAccess>>> {
  const [stored, ofTab] = [await request<unknown[]>(STORE, 'readonly', store => store.getAll()), Object.values(inTab())].map(all => all.filter(isOf(lock.owner)))
  const ofBrowser = stored.length + ofTab.length > 0 ? await storedSecret() : undefined
  if (!ofBrowser) return {}
  const secret = await bothOf(ofBrowser, lock)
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
export const storeKey = (access: StoredAccess, lock: Lock): Promise<void> => inOrder(async () => {
  const entry = await seal(access, lock)
  const place = placeOf(lock.owner, access.provider)
  const { [place]: _, ...others } = inTab()
  if (access.isForTab) {
    await request(STORE, 'readwrite', store => store.delete([lock.owner, access.provider]))
    writeTab({ ...others, [place]: entry })
  } else {
    await request(STORE, 'readwrite', store => store.put(entry))
    writeTab(others)
  }
})

export const forgetKey = (owner: string, provider: ProviderName): Promise<void> => inOrder(async () => {
  const { [placeOf(owner, provider)]: _, ...others } = inTab()
  writeTab(others)
  await request(STORE, 'readwrite', store => store.delete([owner, provider]))
})

/** For an account that is gone. Nobody could open them any more. */
export async function forgetKeysOf(owner: string): Promise<void> {
  for (const provider of NAMES) await forgetKey(owner, provider)
}
