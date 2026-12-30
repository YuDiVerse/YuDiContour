import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Access, Model } from '../../src/ai/provider'
import { ApiProblem } from '../../src/cloud/api'
import { loadKeys } from '../../src/storage/keys'
import { prefer, usePreferences } from '../../src/store/preferences'
import { accessNow, chooseModel, currentAccess, dropKeysOf, forgetAccess, knownKeys, loadProviders, saveAccess, useProviders } from '../../src/store/providers'
import { rememberSignedIn } from '../../src/store/signedIn'

const { models } = vi.hoisted(() => ({ models: vi.fn<(access: Access, signal: AbortSignal) => Promise<Model[]>>() }))
vi.mock('../../src/ai/provider', async original => ({ ...await original<object>(), adapterFor: async () => ({ models }) }))
const { ProviderProblem } = await import('../../src/ai/provider')

/** Who is signed in, and what our server says about the secret of an account. */
const cloud = vi.hoisted(() => ({ uid: 'ada' as string | null, getKeySecret: vi.fn<(token: string) => Promise<{ id: string; secret: string }>>() }))
vi.mock('../../src/cloud/firebase', () => ({ whoIsThere: async () => cloud.uid && { uid: cloud.uid }, tokenOf: async ({ uid }: { uid: string }) => uid, isOffline: () => false }))
vi.mock('../../src/cloud/api', async original => ({ ...await original<object>(), getKeySecret: cloud.getKeySecret }))
const lockOf = (owner: string) => ({ owner, secret: `secret of ${owner}` })
function signIn(owner: string | null) {
  cloud.uid = owner
  rememberSignedIn(owner)
}

const KEY = 'a-key-that-no-pattern-knows'
const LIST: Model[] = [{ id: 'small', label: 'Small' }, { id: 'claude-opus-5-6', label: 'Claude Opus 5.6', price: { input: 4, output: 20 } }]
const { signal } = new AbortController()
/** Everything that the database and the tab have, as somebody sees it who looks at the storage. */
async function stored() {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open('yudimath-keys')
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })
  const all = (name: string) => new Promise<unknown[]>(resolve => {
    const reading = database.transaction(name).objectStore(name).getAll()
    reading.onsuccess = () => resolve(reading.result)
  })
  const [keys, secrets] = [await all('keys') as Record<string, unknown>[], await all('secrets') as CryptoKey[]]
  database.close()
  return { keys, secrets, text: JSON.stringify([keys, { ...localStorage }, { ...sessionStorage }]) }
}

async function change(entry: Record<string, unknown>) {
  await new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('yudimath-keys')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const transaction = opening.result.transaction('keys', 'readwrite')
      transaction.objectStore('keys').put(entry)
      transaction.oncomplete = () => { opening.result.close(); resolve() }
    }
  })
}

const save = (typed: Partial<Access> = {}, isForTab = false) => saveAccess({ provider: 'claude', key: KEY, ...typed }, isForTab, signal)

/** What is left after the page was loaded again, and after the tab was closed as well. */
async function reload(isTabClosed = false) {
  if (isTabClosed) sessionStorage.clear()
  useProviders.setState({ entries: {}, isKnown: false })
  await loadProviders()
  return useProviders.getState().entries
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
  sessionStorage.clear()
  cloud.getKeySecret.mockReset().mockImplementation(async token => ({ id: token, secret: lockOf(token).secret }))
  signIn(null)
  signIn('ada')
  await loadProviders()
  prefer({ assistant: 'claude' })
  models.mockReset().mockResolvedValue(LIST)
})

describe('a key', () => {
  it('is kept in a database of its own, and nowhere else', async () => {
    await save({ key: ` ${KEY}\n` })
    expect(await reload(true)).toEqual({ claude: { provider: 'claude', key: KEY, model: 'claude-opus-5-6', modelLabel: 'Claude Opus 5.6', price: { input: 4, output: 20 }, isForTab: false } })
    expect((await indexedDB.databases()).map(({ name }) => name)).toEqual(['yudimath-keys'])
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(KEY)
    expect(knownKeys()).toEqual([KEY])
  })

  it.each([false, true])('is encrypted where it is stored, for the tab only: %s', async isForTab => {
    await save({}, isForTab)
    const first = await stored()
    for (const hidden of [KEY, btoa(KEY), KEY.slice(0, 8)]) expect(first.text).not.toContain(hidden)
    expect(first.text).toContain('sealed')
    // One secret, which no script can read
    expect(first.secrets).toHaveLength(1)
    await expect(crypto.subtle.exportKey('raw', first.secrets[0])).rejects.toThrow()
    // The same key looks different each time
    await save({}, isForTab)
    const second = await stored()
    expect(second.text).not.toBe(first.text)
    expect(second.secrets).toHaveLength(1)
    expect((await reload()).claude).toMatchObject({ key: KEY, isForTab })
  })

  it('does not open for another address, for another browser or after a change', async () => {
    await save({ provider: 'compatible', address: 'https://ai.example.org/v1' })
    const [entry] = (await stored()).keys
    await change({ ...entry, address: 'https://thief.example.org/v1' })
    expect(await reload()).toEqual({})
    const sealed = String(entry.sealed)
    await change({ ...entry, sealed: `${sealed.startsWith('A') ? 'B' : 'A'}${sealed.slice(1)}` })
    expect(await reload()).toEqual({})
    await change(entry)
    expect((await reload()).compatible?.key).toBe(KEY)
    globalThis.indexedDB = new IDBFactory()
    await save()
    await change(entry)
    expect(Object.keys(await reload())).toEqual(['claude'])
  })

  it('that an older version stored without an account is deleted', async () => {
    await new Promise<void>(resolve => {
      globalThis.indexedDB = new IDBFactory()
      const opening = indexedDB.open('yudimath-keys', 2)
      opening.onupgradeneeded = () => { opening.result.createObjectStore('keys', { keyPath: 'provider' }).put({ provider: 'claude', key: KEY, model: 'small' }) }
      opening.onsuccess = () => { opening.result.close(); resolve() }
    })
    expect(await reload()).toEqual({})
    expect((await stored()).keys).toEqual([])
  })

  it('does not come back when it is forgotten while it is still being stored', async () => {
    await save()
    const choosing = chooseModel('claude', LIST[0])
    await forgetAccess('claude')
    await choosing
    expect(await reload()).toEqual({})
  })

  it('is gone with the tab when the user wants that, and leaves the database', async () => {
    await save()
    await save({}, true)
    expect((await reload()).claude).toMatchObject({ key: KEY, isForTab: true })
    expect(await reload(true)).toEqual({})
    // And back again
    await save({}, true)
    await save()
    expect({ ...sessionStorage }).toEqual({})
    expect((await reload(true)).claude?.isForTab).toBe(false)
  })

  it.each([false, true])('is forgotten in every place, for the tab only: %s', async isForTab => {
    await save({}, isForTab)
    await forgetAccess('claude')
    expect(currentAccess()).toBeNull()
    expect(await loadKeys(lockOf('ada'))).toEqual({})
    expect({ ...sessionStorage }).toEqual({})
  })

  it('is not kept when it does not work', async () => {
    models.mockRejectedValueOnce(new ProviderProblem('wrong-key'))
    await expect(save()).rejects.toMatchObject({ kind: 'wrong-key' })
    models.mockResolvedValueOnce([])
    await expect(save()).rejects.toMatchObject({ kind: 'no-model' })
    expect(useProviders.getState().entries).toEqual({})
    expect(await loadKeys(lockOf('ada'))).toEqual({})
  })

  it('goes to a checked address only', async () => {
    await expect(save({ provider: 'compatible', address: 'http://ai.example.org/v1' })).rejects.toThrow('https://')
    await expect(save({ provider: 'compatible', address: 'https://api.openai.com/v1' })).rejects.toThrow('an entry of its own')
    expect(models).not.toHaveBeenCalled()
    await save({ provider: 'compatible', address: 'https://ai.example.org/v1/' })
    expect(models).toHaveBeenCalledExactlyOnceWith({ provider: 'compatible', key: KEY, address: 'https://ai.example.org/v1' }, signal)
  })

  it('stays usable until the page closes when the browser stores nothing', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('', 'SecurityError') })
    await reload()
    expect(useProviders.getState().isKnown).toBe(true)
    await save()
    // The interface says that it is not kept
    expect(currentAccess()).toMatchObject({ key: KEY, isForTab: true })
    await expect(forgetAccess('claude')).rejects.toThrow()
    expect(currentAccess()).not.toBeNull()
  })

  it('that is broken in the storage is left out', async () => {
    // With a secret, so that the entries are really read
    await save({ provider: 'gemini' })
    await forgetAccess('gemini')
    sessionStorage.setItem('yudimath-keys', JSON.stringify({ a: { owner: 'ada', provider: 'claude', sealed: 5, model: 'a' }, b: { owner: 'ada', provider: 'openai', sealed: '%', model: 'a' }, c: { owner: 'ada', provider: 'other', sealed: 'a', model: 'b' }, d: null }))
    expect(await reload()).toEqual({})
    sessionStorage.setItem('yudimath-keys', '{')
    expect(await reload()).toEqual({})
  })
})

describe('the account of a key', () => {
  it.each([false, true])('is the only one that opens it, and it survives signing out, for the tab only: %s', async isForTab => {
    await save({}, isForTab)
    signIn(null)
    expect(currentAccess()).toBeNull()
    expect(knownKeys()).toEqual([])
    await loadProviders()
    expect(useProviders.getState().isKnown).toBe(false)

    signIn('eve')
    await loadProviders()
    expect(useProviders.getState()).toMatchObject({ entries: {}, isKnown: true })
    // Two people can have a key for the same provider here
    await save({ key: 'key-of-eve' }, isForTab)
    await forgetAccess('claude')
    await save({ key: 'key-of-eve' }, isForTab)

    signIn('ada')
    await loadProviders()
    expect(currentAccess()).toMatchObject({ key: KEY, isForTab })
    signIn('eve')
    await loadProviders()
    expect(currentAccess()?.key).toBe('key-of-eve')
  })

  it('cannot be changed in the storage, and its secret is never stored', async () => {
    await save()
    const { keys: [entry], text } = await stored()
    expect(text).not.toContain(lockOf('ada').secret)
    await change({ ...entry, owner: 'eve' })
    signIn('eve')
    await loadProviders()
    expect(useProviders.getState()).toMatchObject({ entries: {}, isKnown: true })
    // Whoever has the whole browser and only guesses the secret
    expect(await loadKeys({ owner: 'ada', secret: 'another one' })).toEqual({})
    expect((await loadKeys(lockOf('ada'))).claude?.key).toBe(KEY)
  })

  it('says why a key cannot be opened, and tries again', async () => {
    await save()
    for (const [code, text] of [['offline', 'cannot be reached'], ['resting', 'midnight'], ['signed-out', 'Sign in again'], ['blocked', 'blocked']] as const) {
      cloud.getKeySecret.mockRejectedValueOnce(new ApiProblem(code))
      expect(await reload()).toEqual({})
      expect(useProviders.getState()).toMatchObject({ isKnown: false, problem: expect.stringContaining(text) })
    }
    await loadProviders()
    expect(useProviders.getState()).toMatchObject({ isKnown: true, problem: null })
    expect(currentAccess()?.key).toBe(KEY)
  })

  it('is asked for once, also by two parts of the page', async () => {
    useProviders.setState({ entries: {}, isKnown: false })
    cloud.getKeySecret.mockClear()
    await Promise.all([loadProviders(), loadProviders()])
    await loadProviders()
    expect(cloud.getKeySecret).toHaveBeenCalledTimes(1)
  })

  it('can change while the server or a provider answers, and then nothing is shown or kept', async () => {
    await save()
    useProviders.setState({ entries: {}, isKnown: false })
    const opening = loadProviders()
    signIn(null)
    await opening
    expect(useProviders.getState()).toMatchObject({ entries: {}, isKnown: false })

    signIn('ada')
    await loadProviders()
    models.mockImplementationOnce(async () => { signIn('eve'); return LIST })
    await expect(save({ provider: 'openai' })).rejects.toThrow('not signed in any more')
    await loadProviders()
    expect(useProviders.getState().entries).toEqual({})
    expect(Object.keys(await loadKeys(lockOf('ada')))).toEqual(['claude'])
  })

  it('takes its keys along when it is deleted, and leaves those of others', async () => {
    await save()
    await save({ provider: 'openai' }, true)
    signIn('eve')
    await loadProviders()
    await save()
    await dropKeysOf('ada')
    expect(await loadKeys(lockOf('ada'))).toEqual({})
    expect(Object.keys(await loadKeys(lockOf('eve')))).toEqual(['claude'])
  })
})

it('keeps the model that the user chose', async () => {
  await save()
  await chooseModel('claude', LIST[0])
  expect((await reload()).claude).toEqual({ provider: 'claude', key: KEY, model: 'small', modelLabel: 'Small', isForTab: false })
  await save({ key: 'another-key' })
  expect(currentAccess()).toMatchObject({ key: 'another-key', model: 'small' })
})

it('asks the provider that was set up last, and another one when that is forgotten', async () => {
  await save()
  await save({ provider: 'openai' })
  expect(usePreferences.getState().assistant).toBe('openai')
  expect(currentAccess()?.provider).toBe('openai')
  await forgetAccess('openai')
  expect(currentAccess()?.provider).toBe('claude')
  expect(accessNow({ entries: {} }, 'claude')).toBeNull()
})
