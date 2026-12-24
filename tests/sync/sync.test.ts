import { beforeEach, describe, expect, it, vi } from 'vitest'
import { unpackContent } from '../../src/core/board/content'
import { makeAccount, newDevice, server, type Device } from './devices'

/** Two devices, bad connections and closed pages. No work may ever be lost, and nobody is asked without a reason. */

let account: string
let laptop: Device
let phone: Device
beforeEach(async () => {
  account = await makeAccount('ada')
  laptop = newDevice('ada', account)
  phone = newDevice('ada', account)
})

/** The frames of what the server has: of the present version, and of the older ones, the newest first. */
async function onServer(id: string): Promise<string[][]> {
  const { results } = await server.db.prepare('SELECT content FROM board_content WHERE board = ? ORDER BY version DESC').bind(id).all<{ content: number[] }>()
  return Promise.all(results.map(async ({ content }) => {
    const read = await unpackContent(new Uint8Array(content))
    if (!read.ok) throw new Error(read.problems[0])
    return read.content.board.frames.map(frame => frame.id)
  }))
}

/** A board with one frame that both devices have. */
async function shared() {
  const id = await laptop.on(async page => {
    await page.openBoard(null)
    page.draw('first')
    await page.save()
    await page.send()
    return page.board().id
  })
  await phone.on(page => page.openBoard(id))
  expect(await phone.on(page => page.markers())).toEqual(['first'])
  return id
}
const draw = (device: Device, marker: string) => device.on(async page => { page.draw(marker); await page.save() })
const send = (device: Device) => device.on(page => page.send())
const problem = (device: Device, id: string) => device.on(page => page.recordOf(id)?.problem)

/** Both have worked on the same version. The laptop was faster. */
async function conflict() {
  const id = await shared()
  await draw(laptop, 'laptop')
  await draw(phone, 'phone')
  await send(laptop)
  await send(phone)
  expect(await problem(phone, id)).toBe('conflict')
  return id
}

describe('a board of the account', () => {
  it('is on every device, with its newest version', async () => {
    const id = await shared()
    await draw(phone, 'second')
    await send(phone)
    await laptop.on(async page => {
      await page.sync.refresh(0)
      await vi.waitFor(() => expect(page.markers()).toEqual(['first', 'second']))
      expect(page.state().notices.map(({ key }) => key)).toEqual(['cloud'])
      page.draw('third')
      await page.save()
      await page.send()
    })
    expect(await problem(laptop, id)).toBeNull()
    expect((await onServer(id))[0]).toEqual(['first', 'second', 'third'])
  })

  it('needs no request for looking around, and no choice either', async () => {
    const id = await shared()
    await phone.on(async page => {
      page.setBoardView({ x: 5, y: 5, zoom: 80 })
      await page.save()
    })
    const before = phone.machine.asked.length
    await send(phone)
    expect(phone.machine.asked.slice(before)).toEqual([])
    await draw(laptop, 'more')
    await send(laptop)
    await phone.on(async page => {
      await page.sync.refresh(0)
      await vi.waitFor(() => expect(page.markers()).toEqual(['first', 'more']))
    })
    expect(await problem(phone, id)).toBeNull()
  })

  it('keeps on every device that code of a file did not run yet', async () => {
    const { boardOf, frame } = await import('../core/board/helpers')
    const id = await laptop.on(async page => {
      await page.openImported(boardOf(frame('strange', null, { code: 'x' })))
      await page.save()
      await page.send()
      return page.board().id
    })
    await phone.on(async page => {
      await page.openBoard(id)
      expect(page.state().foreignIds.size).toBe(1)
      expect(page.state().notices.map(({ key }) => key)).toContain('foreign')
      expect(page.state().runs).toEqual({})
    })
  })
})

describe('a bad connection', () => {
  it('brings changes made offline to the account later, also when the page was closed in between', async () => {
    const id = await shared()
    phone.net('offline')
    await draw(phone, 'on-the-train')
    await send(phone)
    expect(await phone.on(page => page.useCloud.getState().state)).toBe('offline')
    await draw(phone, 'still-there')
    phone.close()
    phone.net('good')
    await phone.on(page => page.settled())
    expect((await onServer(id))[0]).toEqual(['first', 'on-the-train', 'still-there'])
    expect(await phone.on(page => page.useCloud.getState().state)).toBe('idle')
  })

  it('knows its own save again when the answer was lost, also when more changed after it and the page was closed', async () => {
    const id = await shared()
    for (const marker of ['a', 'b', 'c']) {
      phone.net('lost')
      await draw(phone, marker)
      await send(phone)
      await draw(phone, `${marker}-later`)
      phone.close()
      phone.net('good')
      await phone.on(page => page.openBoard(id))
      await send(phone)
      expect(await problem(phone, id)).toBeNull()
    }
    expect((await onServer(id))[0]).toEqual(['first', 'a', 'a-later', 'b', 'b-later', 'c', 'c-later'])
  })

  it('does so also for a new board', async () => {
    await phone.on(page => page.openBoard(null))
    phone.net('lost')
    await draw(phone, 'new')
    await send(phone)
    phone.net('good')
    await send(phone)
    const id = await phone.on(page => page.board().id)
    expect(await problem(phone, id)).toBeNull()
    expect(await onServer(id)).toEqual([['new']])
  })

  it('does not bring back what the user took back after an answer was lost', async () => {
    const id = await shared()
    phone.net('lost')
    await draw(phone, 'mistake')
    await send(phone)
    // Now the board is again as the last version that was confirmed
    await phone.on(async page => { page.undoChange(); await page.save() })
    phone.net('good')
    await phone.on(async page => { await page.sync.refresh(0); await page.settled(); await page.settled() })
    expect(await phone.on(page => page.markers())).toEqual(['first'])
    expect((await onServer(id))[0]).toEqual(['first'])
  })

  it('still finds a conflict after a lost answer, when somebody else was there too', async () => {
    const id = await shared()
    phone.net('lost')
    await draw(phone, 'phone-1')
    await send(phone)
    await laptop.on(async page => { await page.sync.refresh(0); await vi.waitFor(() => expect(page.markers()).toContain('phone-1')) })
    await draw(laptop, 'laptop')
    await send(laptop)
    await draw(phone, 'phone-2')
    phone.net('good')
    await send(phone)
    expect(await problem(phone, id)).toBe('conflict')
    expect((await onServer(id))[0]).toEqual(['first', 'phone-1', 'laptop'])
    expect(await phone.on(page => page.markers())).toEqual(['first', 'phone-1', 'phone-2'])
  })

  it('says it when a login in front of the page has ended, and sends everything after it', async () => {
    const id = await shared()
    phone.net('locked')
    await draw(phone, 'kept')
    await send(phone)
    expect(await phone.on(page => page.useCloud.getState().state)).toBe('locked')
    phone.net('good')
    phone.close()
    await phone.on(page => page.settled())
    expect((await onServer(id))[0]).toEqual(['first', 'kept'])
  })

  it('tries again when there were too many requests, or the server has a problem', async () => {
    const id = await shared()
    server.limits.user = false
    await draw(phone, 'kept')
    await send(phone)
    expect(await phone.on(page => page.useCloud.getState().state)).toBe('offline')
    server.limits.user = true
    await send(phone)
    expect((await onServer(id))[0]).toEqual(['first', 'kept'])
  })

  it('opens a board that is here without the server, and says why another one cannot open', async () => {
    const id = await shared()
    const other = await laptop.on(async page => { await page.openBoard(null); page.draw('x'); await page.save(); await page.send(); return page.board().id })
    phone.net('offline')
    phone.close()
    await phone.on(async page => {
      await page.openBoard(id)
      expect(page.markers()).toEqual(['first'])
      await page.openBoard(other)
      expect(page.state().notices.find(({ key }) => key === 'file')?.text).toMatch(/in your account and not in this browser yet.*cannot be reached/)
    })
  })
})

describe('a conflict', () => {
  const theirs = (id: string) => phone.on(page => page.sync.download(id))
  const choose = async (id: string, choice: 'mine' | 'theirs' | 'both') => {
    const seen = await theirs(id)
    await phone.on(async page => { await page.settleConflict(id, seen, choice); await page.send() })
  }

  it('changes nothing on either side before the user chooses, however often it is tried', async () => {
    const id = await conflict()
    await draw(phone, 'more')
    await send(phone)
    phone.close()
    await phone.on(page => page.openBoard(id))
    await send(phone)
    expect(await phone.on(page => page.markers())).toEqual(['first', 'phone', 'more'])
    expect(await onServer(id)).toEqual([['first', 'laptop']])
  })

  it('keeps mine, and theirs as an older version', async () => {
    const id = await conflict()
    await choose(id, 'mine')
    expect(await onServer(id)).toEqual([['first', 'phone'], ['first', 'laptop']])
    expect(await problem(phone, id)).toBeNull()
  })

  it('keeps theirs', async () => {
    const id = await conflict()
    await choose(id, 'theirs')
    expect(await phone.on(page => page.markers())).toEqual(['first', 'laptop'])
    await draw(phone, 'after')
    await send(phone)
    expect((await onServer(id))[0]).toEqual(['first', 'laptop', 'after'])
  })

  it('brings mine back with undo after keeping theirs, and loses neither', async () => {
    const id = await conflict()
    await choose(id, 'theirs')
    await phone.on(page => { page.undoChange(); expect(page.markers()).toEqual(['first', 'phone']) })
    await phone.on(page => page.save())
    await send(phone)
    expect((await onServer(id)).slice(0, 2)).toEqual([['first', 'phone'], ['first', 'laptop']])
    expect(await problem(phone, id)).toBeNull()
  })

  it('keeps both as two boards', async () => {
    const id = await conflict()
    await choose(id, 'both')
    const copy = await phone.on(page => page.board().id)
    expect(copy).not.toBe(id)
    expect(await onServer(copy)).toEqual([['first', 'phone']])
    expect(await onServer(id)).toEqual([['first', 'laptop']])
    await phone.on(page => page.openBoard(id))
    expect(await phone.on(page => page.markers())).toEqual(['first', 'laptop'])
  })

  it('asks again when the other device saved once more while the user was thinking', async () => {
    const id = await conflict()
    const seen = await theirs(id)
    await draw(laptop, 'laptop-2')
    await send(laptop)
    await phone.on(page => page.settleConflict(id, seen, 'mine'))
    expect(await problem(phone, id)).toBe('conflict')
    expect((await onServer(id))[0]).toEqual(['first', 'laptop', 'laptop-2'])
  })

  it('loses nothing when the connection breaks in the middle of a choice', async () => {
    const id = await conflict()
    const seen = await theirs(id)
    phone.net('offline')
    await phone.on(page => page.settleConflict(id, seen, 'mine'))
    phone.close()
    phone.net('good')
    await phone.on(page => page.settled())
    expect(await onServer(id)).toEqual([['first', 'phone'], ['first', 'laptop']])
  })
})

describe('the trash', () => {
  it('does not swallow work of another device', async () => {
    const id = await shared()
    await laptop.on(page => page.trashBoard(id))
    expect((await laptop.stored()).map(board => board.id)).toEqual([id])
    await draw(phone, 'late')
    await send(phone)
    expect(await problem(phone, id)).toBe('in-trash')
    expect(await phone.on(page => page.markers())).toEqual(['first', 'late'])
    await phone.on(page => page.sync.outOfTrash(id))
    expect((await onServer(id))[0]).toEqual(['first', 'late'])
  })

  it('leaves the work here when the board was deleted for ever on another device', async () => {
    const id = await shared()
    await draw(phone, 'late')
    await laptop.on(async page => { await page.trashBoard(id); await page.sync.deleteForEver(id) })
    expect(await laptop.stored()).toEqual([])
    await send(phone)
    expect((await phone.stored()).map(({ board }) => board.frames.map(one => one.id))).toEqual([['first', 'late']])
    expect(await phone.on(page => [page.recordOf(id), page.state().notices.at(-1)?.key])).toEqual([undefined, 'cloud'])
    // It can come back as a new one
    await phone.on(page => page.sync.addToAccount([id]))
    expect(await onServer(id)).toEqual([['first', 'late']])
  })

  it('never removes boards because the server has none', async () => {
    const id = await shared()
    await server.db.exec('DELETE FROM boards')
    phone.close()
    await phone.on(page => page.settled())
    expect((await phone.stored()).map(board => board.id)).toEqual([id])
    expect(await phone.on(page => page.recordOf(id))).toBeUndefined()
  })
})

describe('changes on a board that is in the trash', () => {
  it('become a board of their own, and the trash keeps what it had', async () => {
    const id = await shared()
    await laptop.on(page => page.trashBoard(id))
    await draw(phone, 'late')
    await send(phone)
    await phone.on(page => page.keepOutOfTrash())
    await send(phone)
    const copy = await phone.on(page => page.board().id)
    expect(copy).not.toBe(id)
    expect(await onServer(copy)).toEqual([['first', 'late']])
    expect((await onServer(id))[0]).toEqual(['first'])
    expect((await phone.stored()).map(board => board.id)).toEqual([copy])
    expect(await problem(phone, id)).toBeNull()
  })
})

describe('older versions', () => {
  it('go back as a step that can be undone, and nothing gets lost', async () => {
    const id = await shared()
    await draw(phone, 'second')
    await send(phone)
    const [old] = await phone.on(page => page.sync.versionsOf(id))
    await phone.on(async page => {
      await page.goBackTo(id, old.version)
      expect(page.markers()).toEqual(['first'])
      await page.save()
      await page.send()
    })
    expect(await onServer(id)).toEqual([['first'], ['first', 'second'], ['first']])
    await phone.on(page => { page.undoChange(); expect(page.markers()).toEqual(['first', 'second']) })
  })

  it('do not replace anything that is not in the account yet', async () => {
    const id = await shared()
    await draw(phone, 'second')
    await send(phone)
    const [old] = await phone.on(page => page.sync.versionsOf(id))
    await draw(phone, 'third')
    phone.net(method => (method === 'GET' ? 'good' : 'offline'))
    await expect(phone.on(page => page.goBackTo(id, old.version))).rejects.toThrow()
    expect(await phone.on(page => page.markers())).toEqual(['first', 'second', 'third'])
  })
})

describe('signing in and out', () => {
  it('adds the boards that were made before, when the user wants that', async () => {
    const tablet = newDevice('ada', null)
    const id = await tablet.on(async page => { await page.openBoard(null); page.draw('early'); await page.save(); return page.board().id })
    await tablet.on(async page => { page.rememberSignedIn(account); await page.send(); expect(page.recordOf(id)).toBeUndefined() })
    expect(await onServer(id)).toEqual([])
    await tablet.on(page => page.sync.addToAccount([id]))
    expect(await onServer(id)).toEqual([['early']])
  })

  it('leaves nothing of the account on this computer, except what was not sent', async () => {
    const id = await shared()
    const other = await phone.on(async page => { await page.openBoard(null); page.draw('x'); await page.save(); await page.send(); return page.board().id })
    phone.net('offline')
    await draw(phone, 'unsent')
    expect(await phone.on(page => page.leaveAccount())).toBe(1)
    expect((await phone.stored()).map(board => board.id)).toEqual([other])
    await phone.on(page => page.rememberSignedIn(null))
    // Somebody else on this computer
    phone.machine.who = 'eve'
    const eve = await makeAccount('eve')
    phone.net('good')
    phone.close()
    await phone.on(async page => {
      page.rememberSignedIn(eve)
      await page.send()
      expect(page.recordOf(other)).toBeUndefined()
      await page.openBoard(other)
      expect(page.state().notices.find(({ key }) => key === 'file')?.text).toContain('belongs to an account')
    })
    expect(await onServer(other)).toEqual([['x']])
    // Ada comes back, and so does the work
    phone.machine.who = 'ada'
    phone.close()
    await phone.on(async page => { page.rememberSignedIn(account); await page.send() })
    expect((await onServer(other))[0]).toEqual(['x', 'unsent'])
    expect(await onServer(id)).toEqual([['first']])
  })
})

describe('limits', () => {
  it('keep a board in this browser that has no room in the account, and send it when there is some', async () => {
    const id = await shared()
    await server.db.exec('UPDATE users SET max_boards = 1')
    const other = await phone.on(async page => { await page.openBoard(null); page.draw('x'); await page.save(); await page.send(); return page.board().id })
    expect(await problem(phone, other)).toBe('full')
    expect((await phone.stored()).map(board => board.id)).toContain(other)
    await laptop.on(page => page.trashBoard(id))
    await send(phone)
    expect(await problem(phone, other)).toBeNull()
    expect(await onServer(other)).toEqual([['x']])
  })
})
