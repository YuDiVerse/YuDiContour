import { beforeEach, describe, expect, it, vi } from 'vitest'
import { unpackContent } from '../../src/core/board/content'
import { newBoard } from '../../src/core/board/create'
import { makeAccount, newDevice, server, type Device } from './devices'

/** What happens when there is no room for another board. The question comes before the work, and no board ever gets lost. */

let account: string
let laptop: Device
let phone: Device
beforeEach(async () => {
  account = await makeAccount('ada')
  await setMost(2)
  laptop = newDevice('ada', account)
  phone = newDevice('ada', account)
})

type Page = Parameters<Parameters<Device['on']>[0]>[0]
const setMost = (count: number) => server.db.exec(`UPDATE users SET max_boards = ${count}`)

/** The boards of the account that are not in the trash, each with its frames. */
async function onServer(): Promise<Record<string, string[]>> {
  const { results } = await server.db.prepare('SELECT id, content FROM boards JOIN board_content ON board = id AND board_content.owner = boards.owner AND board_content.version = content_version WHERE deleted_at IS NULL').all<{ id: string; content: number[] }>()
  return Object.fromEntries(await Promise.all(results.map(async ({ id, content }) => {
    const read = await unpackContent(new Uint8Array(content))
    if (!read.ok) throw new Error(read.problems[0])
    return [id, read.content.board.frames.map(frame => frame.id)] as const
  })))
}
const inBrowser = async (device: Device) => Object.fromEntries((await device.stored()).map(({ id, board }) => [id, board.frames.map(frame => frame.id)]))

/** Makes a board with one frame and saves it in the browser. Its id. */
const make = (device: Device, marker: string) => device.on(async page => {
  await page.openBoard(null)
  expect(page.useUi.getState().dialog).toBeNull()
  page.draw(marker)
  await saved(page)
  return page.board().id
})
/** Until the database has it. */
async function saved(page: Page) {
  await page.save()
  await vi.waitFor(() => {
    expect(page.state().saving).toBe('saved')
    expect(page.state().boards.map(({ id }) => id)).toContain(page.board().id)
  })
}
const send = (device: Device) => device.on(page => page.send())
const problem = (device: Device, id: string) => device.on(page => page.recordOf(id)?.problem)
const asked = (device: Device) => device.on(page => page.useUi.getState().dialog === 'room')

describe('an account without room', () => {
  it('asks before a board is made, for every way to one, and goes on when there is room', async () => {
    const [one, two] = [await make(laptop, 'one'), await make(laptop, 'two')]
    await send(laptop)
    const ways: ((page: Page) => Promise<unknown>)[] = [
      page => page.openBoard(null), page => page.duplicateBoard(one), page => page.openImported({ ...newBoard('file', 'From a file') }, new Map()),
    ]
    for (const way of ways) {
      await laptop.on(async page => { page.useUi.setState({ dialog: null }); await way(page) })
      expect(await asked(laptop)).toBe(true)
      expect(Object.keys(await inBrowser(laptop)).sort()).toEqual([one, two].sort())
    }
    // The last wish was the file
    await laptop.on(async page => {
      await page.trashBoard(one)
      page.useWanted.getState().goOn!()
      await vi.waitFor(() => expect(page.board().settings.name).toBe('From a file'))
      await saved(page)
      await page.send()
    })
    const now = await onServer()
    expect(Object.keys(now)).toHaveLength(2)
    expect(now[two]).toEqual(['two'])
  })

  it('is known on a new device before the first board there', async () => {
    await make(laptop, 'one')
    await make(laptop, 'two')
    await send(laptop)
    await phone.on(page => page.openBoard(null))
    expect(await asked(phone)).toBe(true)
    expect(await inBrowser(phone)).toEqual({})
  })

  it('goes on saving what is there, also when it is above the limit', async () => {
    const one = await make(laptop, 'one')
    await make(laptop, 'two')
    await send(laptop)
    await setMost(1)
    await laptop.on(async page => {
      await page.sync.refresh(0)
      await page.openBoard(one)
      page.draw('more')
      await saved(page)
      await page.send()
      expect(page.recordOf(one)?.problem).toBeNull()
      // Two of one is as many as boards and trash can have together, but the trash is empty and cannot help
      expect(await (await import('../../src/store/room')).readRoom()).toMatchObject({ used: 2, most: 1, isFull: true, isTrashFull: false })
    })
    expect((await onServer())[one]).toEqual(['one', 'more'])
  })
})

/** As on a new device before the first list is there. */
const forget = (page: Page, state: 'idle' | 'off' = 'idle') => page.useCloud.setState({ state, maxBoards: null, records: {} })
const isViewer = (page: Page) => page.useUi.getState().isViewer
/** Opens a lesson while the account has not answered yet. */
async function readLesson(page: Page) {
  forget(page)
  page.navigate({ page: 'lesson', name: 'squares' })
  await vi.waitFor(() => expect(page.board().lesson?.at).toBe(0), { timeout: 5000 })
  await page.settled()
  expect([page.useCloud.getState().maxBoards, isViewer(page)]).toEqual([null, true])
}

describe('an account that has not answered yet', () => {
  it('shows a lesson at once, and lets the user change it when there is room', async () => {
    await phone.on(async page => {
      await readLesson(page)
      await page.sync.refresh(0)
      await vi.waitFor(() => expect(isViewer(page)).toBe(false))
      page.draw('mine')
      await saved(page)
      await page.send()
    })
    expect(Object.values(await onServer())).toEqual([expect.arrayContaining(['mine'])])
  })

  it('leaves the lesson as it is when there is no room', async () => {
    await make(laptop, 'one')
    await make(laptop, 'two')
    await send(laptop)
    await phone.on(async page => {
      await readLesson(page)
      await page.sync.refresh(0)
      await page.settled()
      expect([page.useCloud.getState().maxBoards, isViewer(page), page.useUi.getState().dialog]).toEqual([2, true, null])
    })
    expect(await inBrowser(phone)).toEqual({})
  })

  it('loses no change to a lesson when its answer gets lost and the page closes', async () => {
    await phone.on(page => page.settled())
    phone.net('lost')
    const id = await phone.on(async page => {
      await readLesson(page)
      await page.sync.refresh(0)
      await vi.waitFor(() => expect(isViewer(page)).toBe(false))
      page.draw('mine')
      await saved(page)
      return page.board().id
    })
    phone.close()
    phone.net('good')
    await send(phone)
    expect((await inBrowser(phone))[id]).toContain('mine')
    expect((await onServer())[id]).toContain('mine')
  })

  it('asks nobody who has gone somewhere else meanwhile', async () => {
    await make(laptop, 'one')
    await make(laptop, 'two')
    await send(laptop)
    await phone.on(async page => {
      forget(page)
      page.navigate({ page: 'board', id: null })
      await new Promise(resolve => setTimeout(resolve, 20))
      page.navigate({ page: 'lessons' })
      await page.sync.refresh(0)
      await page.settled()
      expect([page.useUi.getState().dialog, page.routeNow().page]).toEqual([null, 'lessons'])
    })
  })

  it('is asked by the page of a shared board, once and without sending a board', async () => {
    await make(laptop, 'one')
    await make(laptop, 'two')
    await send(laptop)
    phone.net('offline')
    const waiting = await make(phone, 'waiting')
    phone.close()
    await phone.on(async page => {
      const { accountIsKnown, readRoom } = await import('../../src/store/room')
      // This page follows the account too, so it ends that first
      await page.send()
      forget(page, 'off')
      phone.machine.asked.length = 0
      // Without an answer the copy is made, and the account says later that it is full
      await accountIsKnown()
      expect([(await readRoom()).isFull, phone.machine.asked.length]).toEqual([false, 1])
      phone.net('good')
      await accountIsKnown()
      expect(await readRoom()).toMatchObject({ used: 3, most: 2, isFull: true })
      expect(phone.machine.asked.every(one => one.startsWith('GET /api/boards'))).toBe(true)
    })
    expect(await inBrowser(phone)).toEqual({ [waiting]: ['waiting'] })
  })
})

describe('two devices that fill the account at the same time', () => {
  it('lose no board: one has no room, stays in its browser and goes there later', async () => {
    const first = await make(laptop, 'first')
    await send(laptop)
    await send(phone)
    laptop.net('offline')
    phone.net('offline')
    const [mine, theirs] = [await make(laptop, 'laptop'), await make(phone, 'phone')]
    laptop.net('good')
    phone.net('good')
    await Promise.all([send(laptop), send(phone)])

    const there = await onServer()
    expect(Object.keys(there)).toHaveLength(2)
    expect(there[first]).toEqual(['first'])
    const problems = { [mine]: await problem(laptop, mine), [theirs]: await problem(phone, theirs) }
    expect(Object.values(problems).sort()).toEqual(['full', null])
    const [device, waiting, marker] = problems[mine] === 'full' ? [laptop, mine, 'laptop'] as const : [phone, theirs, 'phone'] as const
    expect((await inBrowser(device))[waiting]).toEqual([marker])

    // The page closes, somebody works on it all the same, and room comes from the other device
    device.close()
    await device.on(async page => { await page.openBoard(waiting); page.draw('later'); await saved(page); await page.send() })
    expect(await problem(device, waiting)).toBe('full')
    await (device === laptop ? phone : laptop).on(async page => { await page.sync.refresh(0); await page.trashBoard(first) })
    await send(device)
    expect(await problem(device, waiting)).toBeNull()
    expect((await onServer())[waiting]).toEqual([marker, 'later'])
  })
})

describe('a lost answer at the limit', () => {
  it('does not count the last board twice, also when the page was closed', async () => {
    await make(laptop, 'one')
    await send(laptop)
    laptop.net((method, path) => (method === 'PUT' && path.startsWith('/api/boards/') ? 'lost' : 'good'))
    const last = await make(laptop, 'last')
    await send(laptop)
    expect((await onServer())[last]).toEqual(['last'])
    laptop.close()
    laptop.net('good')
    await laptop.on(async page => { await page.openBoard(last); page.draw('more'); await saved(page); await page.send() })
    expect(await problem(laptop, last)).toBeNull()
    expect((await onServer())[last]).toEqual(['last', 'more'])
    expect(Object.keys(await onServer())).toHaveLength(2)
  })

  it('keeps a board that the server refused, when nobody heard of it', async () => {
    await make(laptop, 'one')
    await make(laptop, 'two')
    await send(phone)
    phone.net('offline')
    const extra = await make(phone, 'extra')
    await send(laptop)
    phone.net('lost')
    await send(phone)
    phone.close()
    phone.net('good')
    await send(phone)
    expect(await problem(phone, extra)).toBe('full')
    expect((await inBrowser(phone))[extra]).toEqual(['extra'])
    expect(Object.keys(await onServer())).toHaveLength(2)
  })
})

it('keeps both versions of a conflict without room for the second one', async () => {
  const id = await make(laptop, 'first')
  await make(laptop, 'other')
  await send(laptop)
  await phone.on(page => page.openBoard(id))
  for (const [device, marker] of [[laptop, 'laptop'], [phone, 'phone']] as const) await device.on(async page => { await page.openBoard(id); page.draw(marker); await saved(page) })
  await send(laptop)
  await send(phone)
  expect(await problem(phone, id)).toBe('conflict')
  const copy = await phone.on(async page => {
    await page.settleConflict(id, await page.sync.download(id), 'both')
    await page.send()
    expect(page.useUi.getState().dialog).toBeNull()
    return page.board().id
  })
  expect(copy).not.toBe(id)
  expect(await inBrowser(phone)).toMatchObject({ [id]: ['first', 'laptop'], [copy]: ['first', 'phone'] })
  expect(await problem(phone, copy)).toBe('full')
  // It is there after a crash too, and goes to the account when there is room
  phone.close()
  await phone.on(async page => { await page.openBoard(copy); expect(page.markers()).toEqual(['first', 'phone']); await page.trashBoard(id) })
  await send(phone)
  expect((await onServer())[copy]).toEqual(['first', 'phone'])
})

describe('a guest', () => {
  it('has two boards, is asked before the third, and keeps those that are too many already', async () => {
    const guest = newDevice(null, null)
    const [one, two] = [await make(guest, 'one'), await make(guest, 'two')]
    await guest.on(page => page.openBoard(null))
    expect(await asked(guest)).toBe(true)
    // From another tab, or from an account that is gone
    await guest.on(async page => {
      const { storeBoard } = await import('../../src/store/cloud')
      page.useUi.setState({ dialog: null })
      await storeBoard({ id: 'three', updatedAt: 1, board: newBoard('three', 'Third'), finished: [], foreign: [] }, true)
      await page.openBoard('three')
      page.draw('works')
      await saved(page)
      await page.duplicateBoard('three')
    })
    expect(await asked(guest)).toBe(true)
    expect(await inBrowser(guest)).toEqual({ [one]: ['one'], [two]: ['two'], three: ['works'] })
    await guest.on(async page => {
      page.useUi.setState({ dialog: null })
      await page.deleteBoard(one)
      await page.openBoard(null)
      expect(page.useUi.getState().dialog).toBe('room')
      page.useUi.setState({ dialog: null })
      await page.deleteBoard(two)
      page.useWanted.getState().goOn!()
      await page.settled()
      expect([page.useUi.getState().dialog, page.markers()]).toEqual([null, []])
    })
  })
})
