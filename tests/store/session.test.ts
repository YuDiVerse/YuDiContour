import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Board } from '../../src/core/board/schema'
import { newBoard } from '../../src/core/board/create'
import { frame } from '../core/board/helpers'

/**
 * Every tab is a new copy of the modules, with the same database and the same locks, like in a browser.
 * The locks are a small version of `navigator.locks`, which jsdom does not have.
 */
interface Waiting { start: () => void; signal: AbortSignal }
const locks = new Map<string, Waiting[]>()

function request(name: string, { signal }: { signal: AbortSignal }, whileHeld: () => Promise<void> | undefined) {
  return new Promise<void>((resolve, reject) => {
    const queue = locks.get(name) ?? locks.set(name, []).get(name)!
    const entry: Waiting = {
      signal,
      start: () => void Promise.resolve(whileHeld()).then(() => {
        queue.shift()
        while (queue[0]?.signal.aborted) queue.shift()
        queue[0]?.start()
        resolve()
      }),
    }
    signal.addEventListener('abort', () => {
      if (queue[0] !== entry) reject(new DOMException('', 'AbortError'))
    })
    queue.push(entry)
    if (queue.length === 1) entry.start()
  })
}

/** The code that ran, in all tabs */
let ran: string[] = []

async function openTab(openBoardId?: string) {
  sessionStorage.clear()
  if (openBoardId) sessionStorage.setItem('yudimath-open-board', openBoardId)
  vi.resetModules()
  vi.doMock('../../src/runtime/python', () => ({
    isPythonReady: () => true, onPythonReady: () => () => {}, loadPython: async () => {},
    runPython: async (code: string) => {
      ran.push(code)
      return { ok: true }
    },
  }))
  const session = await import('../../src/store/session')
  const actions = await import('../../src/store/actions')
  const { useApp } = await import('../../src/store/state')
  await session.startSession()
  const state = useApp.getState
  const board = () => state().history.board
  const saved = () => vi.waitFor(() => expect(state().saving).toBe('saved'), { timeout: 3000 })
  const notice = (key: string) => state().notices.find(one => one.key === key)
  return { ...session, ...actions, state, board, saved, notice }
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  locks.clear()
  ran = []
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
})

const draw = (tab: { addFrame: (one: ReturnType<typeof frame>) => void }, id: string) => tab.addFrame(frame(id))

describe('saving', () => {
  it('brings the board back in the next visit, and shows what has finished before', async () => {
    const first = await openTab()
    draw(first, 'a')
    draw(first, 'b')
    first.dispatch({ type: 'setCode', id: 'a', code: 'draw([1, 2])' })
    first.dispatch({ type: 'setCode', id: 'b', code: 'while True: pass' })
    first.setBoardView({ x: 1, y: 2, zoom: 100 })
    first.runByUser('a')
    await vi.waitFor(() => expect(first.state().runs.a?.status).toBe('done'))
    expect(first.state().saving).toBe('pending')
    await first.saved()

    locks.clear()
    ran = []
    const second = await openTab()
    expect(second.board()).toEqual(first.board())
    expect(second.state().history.past).toEqual([])
    // The code of b never finished, so it could lock the page again
    await vi.waitFor(() => expect(ran).toEqual(['draw([1, 2])']))
  })

  it('does not save an empty board that nobody used', async () => {
    const tab = await openTab()
    tab.setBoardView({ x: 1, y: 2, zoom: 100 })
    await new Promise(resolve => setTimeout(resolve, 700))
    locks.clear()
    expect((await openTab()).state().boards).toEqual([])
  })

  it('tells the user when saving fails, and when it works again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const tab = await openTab()
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    draw(tab, 'a')
    await vi.waitFor(() => expect(tab.state().saving).toBe('failed'), { timeout: 3000 })
    expect(tab.notice('saving')).toMatchObject({ kind: 'error', text: expect.stringContaining('could not save'), action: { label: 'Export board' } })
    // Another board would replace the only copy
    const { id } = tab.board()
    await tab.createBoard()
    expect(tab.board().id).toBe(id)
    expect(tab.notice('leave')?.text).toContain('you would lose them')

    put.mockRestore()
    draw(tab, 'b')
    await tab.saved()
    expect(tab.state().notices).toEqual([])
  })

  it('goes on saving while the board changes during the writing', async () => {
    const tab = await openTab()
    draw(tab, 'a')
    const { id } = tab.board()
    const original = IDBObjectStore.prototype.put
    let changes = 0
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value) {
      // Like a run that ends while the board is being written
      if (changes++ < 2) tab.dispatch({ type: 'setCode', id: 'a', code: `change ${changes}` })
      return original.call(this, value)
    })
    await tab.createBoard()
    vi.restoreAllMocks()
    expect(tab.board().id).not.toBe(id)
    await tab.openBoard(id)
    expect(tab.board().frames[0].code).toBe('change 2')
  })

  it('works without a database, and says so', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    globalThis.indexedDB = { open: () => { throw new Error('Not allowed') } } as unknown as IDBFactory
    const tab = await openTab()
    expect(tab.notice('saving')?.text).toContain('does not let the app save')
    draw(tab, 'a')
    expect(tab.board().frames).toHaveLength(1)
    // The user can still get another board, when they say so
    await tab.createBoard()
    expect(tab.board().frames).toHaveLength(1)
    tab.notice('leave')!.action!.run()
    await vi.waitFor(() => expect(tab.board().frames).toEqual([]))
    draw(tab, 'b')
    await tab.deleteBoard()
    expect(tab.board().frames).toEqual([])
  })
})

describe('several boards', () => {
  it('makes, opens and deletes them', async () => {
    const tab = await openTab()
    draw(tab, 'a')
    const first = tab.board()
    await tab.createBoard()
    expect(tab.board()).toMatchObject({ frames: [], settings: { name: 'My board 2' } })
    draw(tab, 'b')
    const second = tab.board()
    // Leaving a board saves it, so there is no need to wait
    await tab.openBoard(first.id)
    expect(tab.board()).toEqual(first)
    expect(tab.state().boards.map(({ name }) => name)).toEqual(['My board 2', 'My board'])

    await tab.deleteBoard()
    expect(tab.board()).toEqual(second)
    await tab.deleteBoard()
    expect(tab.board().frames).toEqual([])
    expect(tab.state().boards).toEqual([])
  })

  it('opens an import next to the other boards, with new ids, and does not run it', async () => {
    const tab = await openTab()
    draw(tab, 'a')
    const before = tab.board()
    const file: Board = { ...newBoard(before.id, 'From a friend'), frames: [frame('a'), frame('inner', 'a')] }
    await tab.openImported(file)
    const imported = tab.board()
    expect(imported.settings.name).toBe('From a friend')
    expect(imported.id).not.toBe(before.id)
    expect(imported.frames.map(({ id }) => id)).not.toContain('a')
    expect(imported.frames[1].parentId).toBe(imported.frames[0].id)
    await tab.saved()
    await tab.openBoard(before.id)
    expect(tab.board()).toEqual(before)

    // Also after a reload its code waits for the user
    locks.clear()
    const next = await openTab(imported.id)
    expect(next.board().frames).toHaveLength(2)
    expect(next.notice('foreign')).toBeDefined()
    expect(ran).toEqual([])
  })

  it('does not open a damaged board, and keeps the current one', async () => {
    const tab = await openTab()
    draw(tab, 'a')
    await tab.saved()
    const before = tab.board()
    const { store } = await import('../../src/storage/boards')
    const damaged = { ...newBoard('damaged'), view: { x: 0, y: 0, zoom: 1e9 } }
    await store({ id: 'damaged', updatedAt: 1, board: damaged, finished: [], foreign: [] })
    await tab.openBoard('damaged')
    expect(tab.board()).toBe(before)
    expect(tab.notice('file')).toMatchObject({ kind: 'error', text: expect.stringMatching(/cannot be opened.*view/) })
  })
})

describe('two tabs', () => {
  async function twoTabs() {
    const first = await openTab()
    draw(first, 'a')
    await first.saved()
    const second = await openTab()
    return { first, second }
  }
  /** Closing a tab gives its locks back. */
  const close = (tab: Awaited<ReturnType<typeof openTab>>) => tab.createBoard()

  it('tells the second one, which goes on when the first one is closed', async () => {
    const { first, second } = await twoTabs()
    expect(first.notice('tab')).toBeUndefined()
    expect(second.notice('tab')).toMatchObject({ kind: 'error', text: expect.stringContaining('another tab') })
    expect(second.state().saving).toBe('off')

    draw(first, 'late')
    await close(first)
    await vi.waitFor(() => expect(second.notice('tab')).toBeUndefined())
    // It had no changes of its own, so it shows the last version
    expect(second.board().frames.map(({ id }) => id)).toEqual(['a', 'late'])
    draw(second, 'mine')
    await second.saved()
  })

  it('shows the newest version when the first one saves while the second one opens', async () => {
    const first = await openTab()
    draw(first, 'a')
    await first.saved()
    draw(first, 'late')
    // The second tab reads the board, and then the first one saves and gives the lock back at once
    const opening = openTab()
    await vi.waitFor(() => expect([...locks.values()].some(queue => queue.length === 2)).toBe(true), { interval: 1 })
    await close(first)
    const second = await opening
    await vi.waitFor(() => expect(second.board().frames.map(({ id }) => id)).toEqual(['a', 'late']))
    expect(second.notice('tab')).toBeUndefined()
    draw(second, 'mine')
    await second.saved()
    expect(second.board().frames).toHaveLength(3)
  })

  it('shows the result of a run after the board became a copy', async () => {
    const { second } = await twoTabs()
    second.runByUser('a')
    second.notice('tab')!.action!.run()
    await vi.waitFor(() => expect(second.state().saving).toBe('saved'))
    await vi.waitFor(() => expect(second.state().runs.a.status).toBe('done'))
  })

  it('never saves over the changes of the first one', async () => {
    const { first, second } = await twoTabs()
    draw(second, 'mine')
    draw(first, 'late')
    await close(first)
    await vi.waitFor(() => expect(second.notice('tab')?.text).toContain('was changed in another tab'))
    await second.createBoard()
    expect(second.board().frames.map(({ id }) => id)).toEqual(['a', 'mine'])

    const original = second.board().id
    second.notice('tab')!.action!.run()
    await vi.waitFor(() => expect(second.state().saving).toBe('saved'))
    expect(second.board()).toMatchObject({ settings: { name: 'My board (copy)' } })
    expect(second.notice('tab')).toBeUndefined()
    // Undo does not go back to the original
    second.undoChange()
    second.undoChange()
    expect(second.board().id).not.toBe(original)
    await second.saved()
    await second.openBoard(original)
    expect(second.board().frames.map(({ id }) => id)).toEqual(['a', 'late'])
  })
})
