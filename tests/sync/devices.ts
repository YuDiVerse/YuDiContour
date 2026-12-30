import 'fake-indexeddb/auto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, beforeAll, beforeEach, vi } from 'vitest'
import type { Board, Frame } from '../../src/core/board/schema'
import { frame } from '../core/board/helpers'
import { done, python } from '../store/fakePython'
import { startServer, type Server } from '../worker/server'

/**
 * Several devices with the real code of the app, and the real API with its database. Each device has a database,
 * a storage, locks and a connection of its own. A device can be closed and opened again, which keeps the first two.
 */

/** `lost`: the server does what it is asked, and its answer never arrives. `broken`: Cloudflare ends the request with a page of its own. `resting`: Cloudflare does so because of the limit for one day. */
export type Net = 'good' | 'offline' | 'lost' | 'locked' | 'broken' | 'resting'

interface Machine {
  idb: IDBFactory
  storage: Map<string, string>
  held: Map<string, Promise<unknown>>
  net: Net | ((method: string, path: string) => Net)
  /** Every request, also those without an answer. */
  asked: string[]
  /** Who is signed in at Firebase. */
  who: string | null
  /** Milliseconds until an answer, for tests in which the order of things may differ */
  delay: () => number
  /** Every page that was open, to end the ones that closed */
  pages: { isOver: boolean; databases: IDBDatabase[]; /** What the app does when the page goes away */ leave: (() => void)[] }[]
}
interface Life { machine: Machine; page: Machine['pages'][number] }

const present = new AsyncLocalStorage<Life>()
const here = () => {
  const life = present.getStore()
  if (!life) throw new Error('This ran outside of a device')
  // A page that crashed does nothing any more, also when one of its timers comes
  if (life.page.isOver) throw new Error('This page is closed')
  return life.machine
}

/** The database of the device. A page that closes loses its connection. */
function databaseOf({ machine: { idb }, page }: Life) {
  return {
    open(name: string, version: number) {
      const opening = idb.open(name, version)
      opening.addEventListener('success', () => { page.databases.push(opening.result); if (page.isOver) opening.result.close() })
      return opening
    },
  }
}

/** Each lock is given to one after the other, as in a browser. */
function request(name: string, second: unknown, third?: unknown): Promise<unknown> {
  const work = (third ?? second) as (lock: object | null) => unknown
  const { signal, ifAvailable } = (third === undefined ? {} : second) as { signal?: AbortSignal; ifAvailable?: boolean }
  const { held } = here()
  const before = held.get(name)
  if (before && ifAvailable) return Promise.resolve(work(null))
  const run = (before ?? Promise.resolve()).catch(() => {}).then(() => (signal?.aborted ? undefined : work({})))
  const mine = run.catch(() => {}).then(() => { if (held.get(name) === mine) held.delete(name) })
  held.set(name, mine)
  return run
}

export let server: Server
beforeAll(async () => { server = await startServer() }, 60_000)
afterAll(() => server?.stop())

const define = (name: string, value: PropertyDescriptor) => Object.defineProperty(globalThis, name, { configurable: true, ...value })

beforeEach(async () => {
  await server.db.exec('DELETE FROM users')
  Object.assign(server.limits, { visitor: true, user: true })
  define('indexedDB', { get: () => { here(); return databaseOf(present.getStore()!) } })
  define('localStorage', { value: {
    getItem: (key: string) => here().storage.get(key) ?? null, setItem: (key: string, value: string) => here().storage.set(key, value), removeItem: (key: string) => here().storage.delete(key),
  } })
  define('window', { value: globalThis })
  define('addEventListener', { value: (type: string, listener: () => void) => { if (type === 'pagehide') present.getStore()?.page.leave.push(listener) } })
  define('document', { value: { addEventListener: () => {}, visibilityState: 'visible' } })
  define('location', { value: { pathname: '/boards', origin: 'https://contour.test', hash: '' } })
  define('history', { value: { pushState: () => {}, replaceState: () => {} } })
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit & { redirect: string }) => {
    if (path.startsWith('https://firebase.test')) return Response.json({})
    const machine = here()
    await new Promise(resolve => setTimeout(resolve, machine.delay()))
    const net = typeof machine.net === 'function' ? machine.net(init.method!, path) : machine.net
    machine.asked.push(`${init.method} ${path}`)
    if (net === 'locked') return Object.defineProperties(new Response(null), { type: { value: 'opaqueredirect' }, status: { value: 0 }, ok: { value: false } })
    if (net === 'broken') return new Response('<title>Worker exceeded resource limits</title>', { status: 503, headers: { 'Content-Type': 'text/html' } })
    if (net === 'resting') return new Response('<title>Error 1027</title>', { status: 429, headers: { 'Content-Type': 'text/html' } })
    if (net === 'offline') throw new TypeError('Failed to fetch')
    const answer = await server.fetch(new Request(`https://contour.test${path}`, { method: init.method, headers: init.headers, body: init.body }))
    await new Promise(resolve => setTimeout(resolve, machine.delay()))
    here()
    if (net === 'lost') throw new TypeError('Failed to fetch')
    return answer
  })
  return () => { vi.unstubAllGlobals(); vi.restoreAllMocks() }
})

export const makeAccount = async (name: string): Promise<string> => {
  const answer = await server.fetch(new Request('https://contour.test/api/account', {
    method: 'POST', headers: { Authorization: `Bearer ${await server.tokenOf(name)}` }, body: JSON.stringify({ isAdult: true, name }),
  }))
  return (await answer.json() as { id: string }).id
}

/** A new browser. `who` is signed in there. */
export function newDevice(who: string | null, accountId: string | null) {
  const machine: Machine = { idb: new IDBFactory(), storage: new Map(accountId === null ? [] : [['contour-account', accountId]]), held: new Map(), net: 'good', asked: [], who, delay: () => 0, pages: [] }

  async function open() {
    // What the last page held is free when it closes
    machine.held = new Map()
    vi.resetModules()
    vi.doMock('../../src/runtime/python', () => ({ ...python, runPython: async () => done() }))
    vi.doMock('../../src/store/pictures', () => ({ pictureSoon: () => {}, startPictures: () => {} }))
    vi.doMock('../../src/cloud/firebase', () => ({
      whoIsThere: async () => here().who && { uid: here().who, email: null, name: null, providers: [] },
      tokenOf: async ({ uid }: { uid: string }) => {
        if (uid !== here().who) throw new Error('Another person')
        return server.tokenOf(uid)
      },
      onPerson: () => {}, isOffline: () => false,
    }))
    const session = await import('../../src/store/session')
    const actions = await import('../../src/store/actions')
    const sync = await import('../../src/store/sync')
    const { useCloud, recordOf } = await import('../../src/store/cloud')
    const { rememberSignedIn } = await import('../../src/store/signedIn')
    const { navigate, routeNow } = await import('../../src/store/route')
    const { useApp } = await import('../../src/store/state')
    const tables = await import('../../src/store/tables')
    const { setBoardView } = await import('../../src/store/looking')
    const adding = await import('../../src/store/adding')
    const { useWanted } = await import('../../src/store/room')
    const { useUi } = await import('../../src/store/ui')
    const board = () => useApp.getState().history.board
    /** What the session does happens in order, so this ends after everything that was asked before. */
    const settled = () => session.goBackTo('no-such-board', 0).catch(() => {})
    await session.startSession()
    await settled()
    await sync.syncNow()
    await settled()
    return {
      ...session, ...actions, useApp, useCloud, recordOf, rememberSignedIn, navigate, routeNow, setBoardView, board, settled, sync, tables, adding, useUi, useWanted, state: useApp.getState,
      markers: () => board().frames.map(({ id }) => id),
      /** Saves the board in this browser, as looking at another tab does. */
      async save() {
        present.getStore()!.page.leave.forEach(leave => leave())
        await settled()
        await settled()
        // The mark of the board is calculated after the saving
        await vi.waitFor(async () => { if (machine.held.has('contour-cloud')) throw new Error('busy') })
      },
      async openBoard(id: string | null) {
        navigate({ page: 'board', id })
        await settled()
        await settled()
      },
      async send() {
        await sync.syncNow()
        await settled()
        await settled()
      },
      draw: (id: string, parts: Partial<Frame> = {}) => actions.addFrame(frame(id, null, parts)),
    }
  }
  type Page = Awaited<ReturnType<typeof open>>

  let page: Page | null = null
  /** Runs something on this device. */
  const on = <T>(work: (page: Page) => T | Promise<T>): Promise<T> => {
    if (!page) machine.pages.push({ isOver: false, databases: [], leave: [] })
    return present.run({ machine, page: machine.pages.at(-1)! }, async () => work(page ??= await open()))
  }
  return {
    machine, on,
    net: (net: Machine['net']) => { machine.net = net },
    /** Closes the page without a word, as a crash does. */
    close: () => {
      page = null
      const last = machine.pages.at(-1)
      if (!last) return
      last.isOver = true
      last.databases.forEach(database => database.close())
    },
    /** What is in the database, whatever the page thinks. */
    stored: () => new Promise<{ id: string; board: Board }[]>((resolve, reject) => {
      const opening = machine.idb.open('yudimath')
      opening.onerror = () => reject(opening.error)
      opening.onsuccess = () => {
        const reading = opening.result.transaction('boards').objectStore('boards').getAll()
        reading.onsuccess = () => { opening.result.close(); resolve(reading.result) }
      }
    }),
  }
}
export type Device = ReturnType<typeof newDevice>
