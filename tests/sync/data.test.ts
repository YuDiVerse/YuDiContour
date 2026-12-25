import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readTable } from '../../src/core/data/table'
import { MOST_DATA } from '../../worker/platform/tables'
import { makeAccount, newDevice, server, type Device, type Net } from './devices'

/** The data of the boards on two devices, with bad connections and closed pages. A board never gets to the account without its data by mistake. */

let account: string
let laptop: Device
let phone: Device
beforeEach(async () => {
  account = await makeAccount('ada')
  laptop = newDevice('ada', account)
  phone = newDevice('ada', account)
})

function tableOf(text: string) {
  const read = readTable(text)
  if ('problem' in read) throw new Error(read.problem.text)
  return read.table
}

/** Adds a table to the open board, as the window for data does. Returns its hash. */
const addData = (device: Device, name: string, text: string) => device.on(async page => {
  expect(await page.adding.addData(name, tableOf(text), false)).toBe(true)
  await page.save()
  return page.board().data!.find(one => one.name === name)!.hash
})
/** The account is full, or it has room again. */
const fill = () => server.db.prepare("INSERT INTO tables (owner, hash, file, size, stored_at) VALUES (?, 'full', 'none', ?, ?)").bind(account, MOST_DATA, Date.now()).run()
const makeRoom = () => server.db.exec("DELETE FROM tables WHERE hash = 'full'")
const boardWithData = async (text = 'a,b\n1,2\n') => {
  const id = await laptop.on(async page => {
    await page.openBoard(null)
    page.draw('first')
    return page.board().id
  })
  return { id, hash: await addData(laptop, 'mine', text) }
}
const send = (device: Device) => device.on(page => page.send())
const textOn = (device: Device, hash: string) => device.on(page => page.tables.textOf(hash))
const inAccount = async () => (await server.db.prepare('SELECT hash, size FROM tables').all<{ hash: string; size: number }>()).results.map(({ hash }) => hash)
/** What the present version on the server names. */
const usedOnServer = async () => (await server.db.prepare('SELECT hash, version FROM table_uses ORDER BY version, hash').all<{ hash: string; version: number }>()).results
const paths = (device: Device) => device.machine.asked.map(one => one.replace(/[0-9a-f]{64}|\?.*/g, '')).filter(one => /^PUT/.test(one) && !one.includes('picture'))

describe('the data of a board', () => {
  it('comes to another device, which checks it and keeps it', async () => {
    const { id, hash } = await boardWithData()
    await send(laptop)
    expect(await inAccount()).toEqual([hash])
    await phone.on(page => page.openBoard(id))
    expect(await phone.on(page => page.board().data?.[0].name)).toBe('mine')
    expect(await textOn(phone, hash)).toEqual({ text: '"a","b"\n1,2\n' })
    phone.close()
    phone.net('offline')
    expect(await textOn(phone, hash)).toEqual({ text: '"a","b"\n1,2\n' })
  })

  it('is sent once, and not again with the next change', async () => {
    const { id } = await boardWithData()
    await send(laptop)
    expect(paths(laptop)).toEqual([`PUT /api/boards/${id}`, 'PUT /api/data/', `PUT /api/boards/${id}`])
    await laptop.on(async page => { page.draw('second'); await page.save(); await page.send() })
    expect(paths(laptop).slice(3)).toEqual([`PUT /api/boards/${id}`])
  })

  // Every request on the way can be the one whose answer is lost
  it.each([1, 2, 3])('gets there when the answer to request %i is lost and the page closes', async which => {
    const { id, hash } = await boardWithData()
    let count = 0
    laptop.net((method): Net => (method === 'PUT' && ++count === which ? 'lost' : 'good'))
    await send(laptop)
    laptop.close()
    laptop.net('good')
    await send(laptop)
    expect(await inAccount()).toEqual([hash])
    await phone.on(page => page.openBoard(id))
    expect(await textOn(phone, hash)).toHaveProperty('text')
    expect(await laptop.on(page => page.recordOf(id))).toMatchObject({ problem: null, lacking: [], isUnsure: false })
    expect((await laptop.stored()).map(one => one.id)).toEqual([id])
  })

  it('is not lost when the page closes right after the board was saved here', async () => {
    laptop.net('offline')
    const { id, hash } = await boardWithData()
    laptop.close()
    laptop.net('good')
    await laptop.on(page => page.openBoard(id))
    expect(await textOn(laptop, hash)).toHaveProperty('text')
    await send(laptop)
    expect(await inAccount()).toEqual([hash])
  })

  it('says why it is missing, and does not invent any', async () => {
    const { id, hash } = await boardWithData()
    await send(laptop)
    await phone.on(page => page.openBoard(id))
    phone.net('offline')
    expect(await textOn(phone, hash)).toEqual({ why: expect.stringContaining('The server cannot be reached') })
    phone.net('good')
    // Damaged on the way or in the storage
    const { file } = (await server.db.prepare('SELECT file FROM tables').first<{ file: string }>())!
    await server.pictures.put(file, new Uint8Array([1, 2, 3]))
    expect(await textOn(phone, hash)).toEqual({ why: expect.stringContaining('neither in this browser nor in your account') })
  })

  it('stays with the older versions, and goes away with the last one that uses it', async () => {
    const { id, hash } = await boardWithData()
    await send(laptop)
    const [{ version }] = await usedOnServer()
    await laptop.on(async page => {
      await page.sync.closeSession(id)
      page.dispatch({ type: 'removeData', name: 'mine' })
      await page.save()
      await page.send()
      await page.sync.closeSession(id)
    })
    expect(await usedOnServer()).toEqual([{ hash, version }])
    // The way back has the data again
    await phone.on(async page => {
      await page.openBoard(id)
      expect(page.board().data).toBeUndefined()
      await page.goBackTo(id, version)
      expect(page.board().data?.[0].hash).toBe(hash)
      await page.save()
      await page.send()
    })
    expect(await textOn(phone, hash)).toHaveProperty('text')
    await laptop.on(async page => { await page.trashBoard(id); await page.deleteForEver([id]) })
    expect(await usedOnServer()).toEqual([])
  })
})

describe('data that nobody has any more', () => {
  /** The phone has the board, and its table is neither there nor in the account. */
  async function lost() {
    const { id, hash } = await boardWithData()
    await fill()
    await send(laptop)
    await phone.on(page => page.openBoard(id))
    return { id, hash }
  }

  it('does not keep a board in a browser that does not have it either', async () => {
    const { id } = await lost()
    await phone.on(async page => { page.draw('second'); await page.save(); await page.send() })
    expect(await phone.on(page => page.recordOf(id))).toMatchObject({ problem: null, lacking: [] })
    expect(await phone.on(page => page.leaveAccount())).toBe(0)
  })

  it.each(['good', 'lost'] as const)('is stored and sent when somebody adds it again, with a %s connection and a closed page', async net => {
    const { id, hash } = await lost()
    await makeRoom()
    phone.net(net)
    expect(await addData(phone, 'mine', 'a,b\n1,2\n')).toBe(hash)
    phone.close()
    phone.net('good')
    await phone.on(page => page.openBoard(id))
    expect(await textOn(phone, hash)).toHaveProperty('text')
    await send(phone)
    expect(await inAccount()).toEqual([hash])
    expect(await phone.on(page => page.recordOf(id))).toMatchObject({ problem: null, lacking: [], isUnsure: false })
  })

  it('is named when it is missing in a file, and in the copy of the account', async () => {
    await lost()
    vi.stubGlobal('document', { ...document, createElement: () => ({ click: () => {} }) })
    const { all, missing } = await phone.on(async page => {
      await page.saveAsFile()
      expect(page.state().notices.map(({ text }) => text)).toEqual([expect.stringContaining('“mine”')])
      const all = await page.sync.everyBoard(() => {})
      return { all, missing: page.tables.namesWithout(all[0].board, all[0].tables) }
    })
    expect([all.length, missing]).toEqual([1, ['mine']])
  })
})

it('the copy of the account does not leave out data because the server did not answer', async () => {
  const { id } = await boardWithData()
  await send(laptop)
  await phone.on(page => page.openBoard(id))
  phone.net((_, path): Net => (path.startsWith('/api/data/') ? 'offline' : 'good'))
  await expect(phone.on(page => page.sync.everyBoard(() => {}))).rejects.toMatchObject({ code: 'offline' })
})

describe('without room in the account', () => {
  it('the only copy stays when the user takes the version of another device', async () => {
    const { id, hash } = await boardWithData()
    await fill()
    await send(laptop)
    await phone.on(async page => { await page.openBoard(id); page.draw('phone'); await page.save(); await page.send() })
    await laptop.on(async page => {
      page.draw('laptop')
      await page.save()
      await page.send()
      expect(page.recordOf(id)?.problem).toBe('conflict')
      await page.settleConflict(id, await page.sync.download(id), 'theirs')
    })
    expect(await laptop.on(page => page.recordOf(id))).toMatchObject({ problem: null, lacking: [hash] })
    expect(await laptop.on(page => page.leaveAccount())).toBe(1)
    expect(await textOn(laptop, hash)).toHaveProperty('text')
  })

  it('the board is saved without its data, the user is told, and the data stays here', async () => {
    const { id, hash } = await boardWithData()
    await fill()
    await send(laptop)
    expect(await laptop.on(page => page.recordOf(id))).toMatchObject({ problem: null, lacking: [hash], version: expect.any(Number) as number })
    expect(await inAccount()).toEqual(['full'])
    // It did not even send the bytes
    expect(paths(laptop).filter(one => one.includes('data'))).toEqual([])
    await phone.on(page => page.openBoard(id))
    expect(await textOn(phone, hash)).toHaveProperty('why')
    // Signing out would delete the only copy
    expect(await laptop.on(page => page.leaveAccount())).toBe(1)
    expect((await laptop.stored()).map(one => one.id)).toEqual([id])
    expect(await textOn(laptop, hash)).toHaveProperty('text')
  })

  it('it goes there with the next change after there is room again', async () => {
    const { id, hash } = await boardWithData()
    await fill()
    await send(laptop)
    await makeRoom()
    await laptop.on(async page => { page.draw('second'); await page.save(); await page.send() })
    expect(await laptop.on(page => page.recordOf(id)?.lacking)).toEqual([])
    expect(await inAccount()).toEqual([hash])
  })
})

describe('the data in this browser', () => {
  it('goes away with the last board that uses it, and a copy of a board shares it', async () => {
    const { id, hash } = await boardWithData()
    await laptop.on(async page => {
      await page.duplicateBoard(id)
      await page.openBoard(null)
      await page.deleteBoard(id)
    })
    laptop.close()
    laptop.net('offline')
    expect(await textOn(laptop, hash)).toHaveProperty('text')
    const [copy] = await laptop.stored()
    await laptop.on(page => page.deleteBoard(copy.id))
    laptop.close()
    expect(await textOn(laptop, hash)).toHaveProperty('why')
  })

  it('is stored again when undo needs it after another tab has cleaned up', async () => {
    const { id, hash } = await boardWithData()
    laptop.net('offline')
    await laptop.on(async page => {
      page.dispatch({ type: 'removeData', name: 'mine' })
      await page.save()
      // Deleting any board cleans up
      await page.deleteBoard('another')
      page.undoChange()
      await page.save()
    })
    laptop.close()
    await laptop.on(page => page.openBoard(id))
    expect(await textOn(laptop, hash)).toHaveProperty('text')
  })

  it.each(['removes it', 'puts another one in its place'])('comes back with undo after somebody %s in a later visit, without a run before', async what => {
    laptop.net('offline')
    const { id, hash } = await boardWithData()
    laptop.close()
    await laptop.on(async page => {
      await page.openBoard(id)
      if (what === 'removes it') await page.adding.removeData('mine')
      else await page.adding.addData('mine', tableOf('a\n9\n'), false)
      await page.save()
      await page.deleteBoard('another')
      page.undoChange()
      await page.save()
    })
    laptop.close()
    await laptop.on(page => page.openBoard(id))
    expect(await textOn(laptop, hash)).toHaveProperty('text')
  })

  it('comes back with undo after the version of another device took its place', async () => {
    const { id, hash } = await boardWithData()
    await send(laptop)
    laptop.close()
    await phone.on(async page => { await page.openBoard(id); await page.adding.removeData('mine'); await page.save(); await page.send() })
    laptop.net('offline')
    await laptop.on(async page => { await page.openBoard(id); page.draw('laptop'); await page.save() })
    laptop.net('good')
    await laptop.on(async page => {
      await page.send()
      expect(page.recordOf(id)?.problem).toBe('conflict')
      await page.settleConflict(id, await page.sync.download(id), 'theirs')
      expect(page.board().data).toBeUndefined()
      await page.deleteBoard('another')
      page.undoChange()
      await page.save()
    })
    laptop.close()
    laptop.net('offline')
    await laptop.on(page => page.openBoard(id))
    expect(await textOn(laptop, hash)).toHaveProperty('text')
  })
})
