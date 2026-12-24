import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Access, Model } from '../../src/ai/provider'
import { loadKeys } from '../../src/storage/keys'
import { prefer, usePreferences } from '../../src/store/preferences'
import { accessNow, chooseModel, currentAccess, forgetAccess, knownKeys, loadProviders, saveAccess, useProviders } from '../../src/store/providers'

const { models } = vi.hoisted(() => ({ models: vi.fn<(access: Access, signal: AbortSignal) => Promise<Model[]>>() }))
vi.mock('../../src/ai/provider', async original => ({ ...await original<object>(), adapterFor: async () => ({ models }) }))
const { ProviderProblem } = await import('../../src/ai/provider')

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

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
  sessionStorage.clear()
  useProviders.setState({ entries: {}, isKnown: false })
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
    await change({ ...entry, sealed: `A${String(entry.sealed).slice(1)}`.replace(/^AA/, 'AB') })
    expect(await reload()).toEqual({})
    await change(entry)
    expect((await reload()).compatible?.key).toBe(KEY)
    globalThis.indexedDB = new IDBFactory()
    await save()
    await change(entry)
    expect(Object.keys(await reload())).toEqual(['claude'])
  })

  it('that an older version stored for everybody to read is deleted', async () => {
    await new Promise<void>(resolve => {
      const opening = indexedDB.open('yudimath-keys', 1)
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
    expect(await loadKeys()).toEqual({})
    expect({ ...sessionStorage }).toEqual({})
  })

  it('is not kept when it does not work', async () => {
    models.mockRejectedValueOnce(new ProviderProblem('wrong-key'))
    await expect(save()).rejects.toMatchObject({ kind: 'wrong-key' })
    models.mockResolvedValueOnce([])
    await expect(save()).rejects.toMatchObject({ kind: 'no-model' })
    expect(useProviders.getState().entries).toEqual({})
    expect(await loadKeys()).toEqual({})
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
    await loadProviders()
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
    sessionStorage.setItem('yudimath-keys', JSON.stringify({ claude: { provider: 'claude', sealed: 5, model: 'a' }, openai: { provider: 'openai', sealed: '%', model: 'a' }, other: { provider: 'other', sealed: 'a', model: 'b' } }))
    expect(await reload()).toEqual({})
    sessionStorage.setItem('yudimath-keys', '{')
    expect(await reload()).toEqual({})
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
  expect(accessNow({ entries: {}, isKnown: true }, 'claude')).toBeNull()
})
