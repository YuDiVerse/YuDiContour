import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Board } from '../../src/core/board/schema'
import { newBoard } from '../../src/core/board/create'
import { frame } from '../core/board/helpers'
import { done, python } from './fakePython'

/**
 * Every tab is a new copy of the modules, with the same database and the same locks, like in a browser.
 * The locks are a small version of `navigator.locks`, which jsdom does not have.
 */
interface Waiting { start: () => void; signal: AbortSignal }
const locks = new Map<string, Waiting[]>()

function request(name: string, { signal, ifAvailable }: { signal: AbortSignal; ifAvailable?: boolean }, whileHeld: (lock?: unknown) => Promise<void> | undefined) {
  if (ifAvailable) return Promise.resolve(whileHeld(locks.get(name)?.length ? null : {}))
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

async function openTab(id = 'new') {
  // A tab of the test before can still run something, and that is not for this test
  const mine = ran
  history.replaceState(null, '', `/board/${id}`)
  vi.resetModules()
  vi.doMock('../../src/runtime/python', () => ({
    ...python,
    runPython: async ({ code }: { code: string }) => {
      mine.push(code)
      return done()
    },
  }))
  const session = await import('../../src/store/session')
  const actions = await import('../../src/store/actions')
  const looking = await import('../../src/store/looking')
  const { navigate, routeNow } = await import('../../src/store/route')
  const { useApp } = await import('../../src/store/state')
  const { useUi } = await import('../../src/store/ui')
  await session.startSession()
  /** What the session does happens in order, so this ends after everything that was asked before. */
  const settled = () => session.deleteBoard('no-such-board')
  const openBoard = async (one: string | null) => {
    navigate({ page: 'board', id: one })
    await settled()
  }
  await settled()
  const state = useApp.getState
  const board = () => state().history.board
  const saved = () => vi.waitFor(() => expect(state().saving).toBe('saved'), { timeout: 3000 })
  const notice = (key: string) => state().notices.find(one => one.key === key)
  const { useSignedIn } = await import('../../src/store/signedIn')
  const { goToStep } = await import('../../src/store/lesson')
  return { ...session, ...actions, ...looking, useUi, useSignedIn, goToStep, settled, navigate, routeNow, openBoard, createBoard: () => openBoard(null), state, board, saved, notice }
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
  locks.clear()
  ran = []
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
})

it('asks the browser to keep the boards when there is one, and not before', async () => {
  const persist = vi.fn(async () => true)
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist, persisted: async () => false } })
  localStorage.clear()
  const tab = await openTab()
  expect(persist).not.toHaveBeenCalled()
  draw(tab, 'a')
  await tab.saved()
  await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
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
    // From now on the board has its own address
    expect(first.routeNow()).toEqual({ page: 'board', id: first.board().id })
    expect(location.pathname).toBe(`/board/${first.board().id}`)

    locks.clear()
    ran = []
    const second = await openTab(first.board().id)
    expect(second.board()).toEqual(first.board())
    expect(second.state().history.past).toEqual([])
    // The code of b never finished, so it could lock the page again
    await vi.waitFor(() => expect(ran).toEqual(['draw([1, 2])']))
  })

  it('saves while one change follows the other, as when a slider plays', async () => {
    const tab = await openTab()
    const { id } = tab.board()
    const { loadStored } = await import('../../src/storage/boards')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    try {
      draw(tab, 'a')
      for (let step = 1; step <= 30; step++) {
        tab.dispatch({ type: 'setParameters', id: 'a', parameters: [{ name: 'k', value: step, min: 0, max: 50, step: 1 }] })
        await vi.advanceTimersByTimeAsync(200)
        // Nothing is written for each of the changes
        if (step === 20) expect(await loadStored(id)).toBeUndefined()
      }
    } finally {
      vi.useRealTimers()
    }
    await vi.waitFor(async () => {
      const stored = await loadStored(id) as { board: Board } | undefined
      // The value after 5 seconds, or a later one, because a board that gets its address is saved once more
      expect(stored?.board.frames[0].parameters[0].value).toBeGreaterThanOrEqual(25)
    })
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
    expect(tab.state().isOpen).toBe(true)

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
    expect(tab.routeNow()).toEqual({ page: 'board', id: null })
  })
})

describe('several boards', () => {
  it('opens the form of a new board on no other one', async () => {
    const tab = await openTab()
    draw(tab, 'a')
    const { id } = tab.board()
    tab.navigate({ page: 'board', id: null, tool: 'function' })
    await tab.settled()
    expect(tab.useUi.getState().opensTool).toBe('function')
    // The page of the board never came, so nothing used it
    await tab.openBoard(id)
    expect(tab.useUi.getState().opensTool).toBeNull()
  })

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

    await tab.deleteBoard(second.id)
    expect(tab.board()).toEqual(first)
    expect(tab.state().boards.map(({ id }) => id)).toEqual([first.id])
    await tab.deleteBoard(first.id)
    expect(tab.board().frames).toEqual([])
    expect(tab.state().boards).toEqual([])
    // Going back to its address does not bring it back
    tab.navigate({ page: 'board', id: first.id })
    await vi.waitFor(() => expect(tab.notice('file')?.text).toContain('does not exist'))
    expect(tab.routeNow()).toEqual({ page: 'boards' })
  })

  /** An example is there when its frame is, and can be changed or not when the database has answered. */
  async function openExample(tab: Awaited<ReturnType<typeof openTab>>) {
    tab.navigate({ page: 'example', name: 'tangent' })
    await vi.waitFor(() => expect(tab.board().frames).toHaveLength(1))
    await tab.settled()
  }
  const rename = (tab: Awaited<ReturnType<typeof openTab>>, name: string) =>
    tab.dispatch({ type: 'changeFrame', id: tab.board().frames[0].id, changes: { name } })

  it('opens a new board for each example, and saves it in an account only when something changes', async () => {
    localStorage.setItem('contour-account', 'ada')
    const tab = await openTab()
    await openExample(tab)
    // We wrote its code, so it runs at once
    await vi.waitFor(() => expect(ran).toHaveLength(1))
    await tab.createBoard()
    expect(tab.state().boards).toEqual([])
    await openExample(tab)
    expect(rename(tab, 'Mine')).toBe(true)
    await vi.waitFor(() => expect(tab.state().boards).toHaveLength(1), { timeout: 3000 })
    expect(tab.routeNow()).toEqual({ page: 'board', id: tab.board().id })
  }, 15_000)

  it('lets a guest play with an example, and asks before anything else changes', async () => {
    const tab = await openTab()
    await openExample(tab)
    const [{ id, parameters, code }] = tab.board().frames
    expect(parameters.length).toBeGreaterThan(0)
    const moved = parameters.map(one => ({ ...one, value: one.min }))
    expect(tab.dispatch({ type: 'setParameters', id, parameters: moved })).toBe(true)
    expect(tab.board().frames[0].parameters).toEqual(moved)
    expect(tab.useUi.getState().dialog).toBeNull()

    const changes = [
      () => rename(tab, 'Mine'), () => tab.dispatch({ type: 'setCode', id, code: 'draw([1, 2])' }), () => tab.dispatch({ type: 'deleteFrames', ids: [id] }),
      () => tab.dispatch({ type: 'setParameters', id, parameters: [] }), () => draw(tab, 'a'),
    ]
    for (const change of changes) {
      change()
      expect(tab.useUi.getState().dialog).toBe('room')
      tab.useUi.setState({ dialog: null })
    }
    expect(tab.board().frames.map(frame => [frame.id, frame.code, frame.name])).toEqual([[id, code, tab.board().frames[0].name]])
    await expect(tab.saveNow()).rejects.toThrow('not yours yet')
    await tab.settled()
    expect(tab.state().boards).toEqual([])
    expect(tab.routeNow()).toEqual({ page: 'example', name: 'tangent' })
  })

  it('can be changed as soon as the guest has signed in, and the moved sliders stay', async () => {
    const tab = await openTab()
    await openExample(tab)
    const [{ id, parameters }] = tab.board().frames
    const moved = parameters.map(one => ({ ...one, value: one.max }))
    tab.dispatch({ type: 'setParameters', id, parameters: moved })
    tab.useSignedIn.setState({ accountId: 'ada' })
    await vi.waitFor(() => expect(tab.useUi.getState().isViewer).toBe(false))
    expect(rename(tab, 'Mine')).toBe(true)
    await vi.waitFor(() => expect(tab.state().boards).toHaveLength(1), { timeout: 3000 })
    expect(tab.board().frames[0].parameters).toEqual(moved)
  })

  it('opens a lesson with its first step, and stores nothing while a guest goes through it', async () => {
    const tab = await openTab()
    tab.navigate({ page: 'lesson', name: 'squares' })
    // The code of the lessons loads first, which takes longer while the browser tests run beside it
    await vi.waitFor(() => expect(tab.board().lesson?.at).toBe(0), { timeout: 5000 })
    // Two frames stay beside each other on the board, and all of them run
    expect(tab.state().maximized).toBeNull()
    await vi.waitFor(() => expect(new Set(ran).size).toBe(2))
    await tab.settled()
    ran.length = 0
    tab.goToStep(1)
    expect(tab.board().lesson?.at).toBe(1)
    await vi.waitFor(() => expect(new Set(ran).size).toBe(2))
    await tab.settled()
    expect(tab.state().saving).toBe('saved')
    expect(tab.routeNow()).toEqual({ page: 'lesson', name: 'squares' })
  })

  it('goes to the lessons when there is no such lesson', async () => {
    const tab = await openTab()
    tab.navigate({ page: 'lesson', name: 'nothing' })
    await vi.waitFor(() => expect(tab.routeNow()).toEqual({ page: 'lessons' }))
  })

  it('goes to the examples when there is no such example', async () => {
    const tab = await openTab()
    tab.navigate({ page: 'example', name: 'nothing' })
    await vi.waitFor(() => expect(tab.routeNow()).toEqual({ page: 'examples' }))
  })

  it('opens an import next to the other boards, with new ids, and does not run it', async () => {
    const tab = await openTab()
    draw(tab, 'a')
    const before = tab.board()
    const file: Board = { ...newBoard(before.id, 'From a friend'), frames: [frame('a'), frame('inner', 'a')] }
    await tab.openImported(file, new Map())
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
    const { together } = await import('../../src/storage/boards')
    const damaged = { ...newBoard('damaged'), view: { x: 0, y: 0, zoom: 1e9 } }
    await together(async stores => stores.putBoard({ id: 'damaged', updatedAt: 1, board: damaged, finished: [], foreign: [] }))
    tab.navigate({ page: 'board', id: 'damaged' })
    await vi.waitFor(() => expect(tab.notice('file')).toMatchObject({ kind: 'error', text: expect.stringMatching(/cannot be opened.*view/) }))
    expect(tab.board()).toBe(before)
  })
})

describe('two tabs', () => {
  async function twoTabs() {
    const first = await openTab()
    draw(first, 'a')
    await first.saved()
    const second = await openTab(first.board().id)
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
    const opening = openTab(first.board().id)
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
