import { beforeEach, describe, expect, it } from 'vitest'
import { unpackContent } from '../../src/core/board/content'
import { makeAccount, newDevice, server, type Device, type Net } from './devices'

/**
 * Three devices do anything in any order, with a connection that breaks at any point, and pages that close
 * without a word. Every frame that somebody drew has a name of its own, so a lost one is found. The order comes
 * from a fixed seed: a test that fails does so every time.
 */

let account: string
beforeEach(async () => { account = await makeAccount('ada') })

/** Mulberry32: small and the same everywhere. */
function randomFrom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The frames of the boards as they are now, on the server and in the browsers. `withOlder`: also of the versions that the server keeps. */
async function framesOf(devices: readonly Device[], withOlder = false): Promise<Set<string>> {
  const { results } = await server.db.prepare(
    `SELECT content FROM board_content AS one ${withOlder ? '' : 'WHERE version = (SELECT MAX(version) FROM board_content WHERE owner = one.owner AND board = one.board)'}`,
  ).all<{ content: number[] }>()
  const contents = await Promise.all(results.map(({ content }) => unpackContent(new Uint8Array(content))))
  const boards = contents.flatMap(read => (read.ok ? [read.content.board] : []))
  for (const device of devices) boards.push(...(await device.stored()).map(({ board }) => board))
  return new Set(boards.flatMap(({ frames }) => frames.map(({ id }) => id)))
}

const NETS: readonly Net[] = ['good', 'good', 'good', 'offline', 'lost', 'lost', 'locked']
const STEPS = 45

describe.each([1, 2, 3, 4, 5, 6])('anything in any order, number %i', seed => {
  it('loses no work', async () => {
    const random = randomFrom(seed)
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]
    const devices = Array.from({ length: 3 }, () => newDevice('ada', account))
    for (const device of devices) device.machine.delay = () => Math.random() * 6
    const id = await devices[0].on(async page => { await page.openBoard(null); page.draw('start'); await page.save(); await page.send(); return page.board().id })
    for (const device of devices.slice(1)) await device.on(page => page.openBoard(id))

    const drawn = new Set(['start'])
    /** What the user gave up by choosing the other version. */
    const givenUp = new Set<string>()
    /** The server keeps the version that "Keep mine" replaces. */
    const replaced = new Set<string>()
    const log: string[] = []

    const settle = async (device: Device, choice: 'mine' | 'theirs' | 'both') => {
      await device.on(async page => {
        const open = page.board().id
        const problem = page.recordOf(open)?.problem
        if (problem === 'in-trash') return void await page.sync.outOfTrash(open).catch(() => {})
        if (problem !== 'conflict') return
        const mine = page.markers()
        try {
          const theirs = await page.sync.download(open)
          await page.settleConflict(open, theirs, choice)
          const other = theirs.content.board.frames.map(frame => frame.id)
          if (choice === 'theirs') for (const marker of mine) if (!other.includes(marker)) givenUp.add(marker)
          if (choice === 'mine') for (const marker of other) if (!mine.includes(marker)) replaced.add(marker)
        } catch { /* No connection. The choice comes again */ }
      })
    }

    for (let step = 0; step < STEPS; step++) {
      const device = pick(devices)
      const name = devices.indexOf(device)
      const action = random()
      device.net(pick(NETS))
      log.push(`${name} ${action.toFixed(2)} ${String(device.machine.net)} ${await device.on(page => `${page.board().id === id ? 'the board' : 'a copy'} ${page.recordOf(page.board().id)?.problem ?? ''}`)}`)
      if (action < 0.45) {
        const marker = `d${name}-${step}`
        await device.on(async page => { page.draw(marker); await page.save() })
        drawn.add(marker)
      } else if (action < 0.75) await device.on(page => page.send())
      else if (action < 0.85) {
        device.close()
        await device.on(page => page.openBoard(id))
      } else await settle(device, pick(['mine', 'theirs', 'both']))
    }

    for (const device of devices) device.net('good')
    for (let round = 0; round < 4; round++) {
      for (const device of devices) {
        await device.on(page => page.send())
        await settle(device, 'both')
      }
    }
    const [found, older] = [await framesOf(devices), await framesOf(devices, true)]
    expect([...drawn].filter(marker => !found.has(marker) && !givenUp.has(marker) && !replaced.has(marker)), log.join('\n')).toEqual([])
    const { count } = (await server.db.prepare('SELECT MAX(n) AS count FROM (SELECT COUNT(*) AS n FROM board_content GROUP BY owner, board)').first<{ count: number }>())!
    if (count < 11) expect([...replaced].filter(marker => !older.has(marker) && !givenUp.has(marker))).toEqual([])
    // Nothing waits any more
    for (const device of devices) {
      // The top bar compares these two
      expect(await device.on(page => page.state().boards.filter(({ id: one, updatedAt }) => page.recordOf(one)?.sameAt !== updatedAt))).toEqual([])
      const left = await device.on(page => Object.values(page.useCloud.getState().records).filter(({ isUnsure, problem }) => isUnsure || problem).map(record => ({ ...record, isOpen: record.id === page.board().id })))
      expect(left, `${devices.indexOf(device)}\n${log.join('\n')}`).toEqual([])
    }
  }, 60_000)
})

describe('one device alone', () => {
  it.each([11, 12, 13])('is never asked to choose, however bad the connection is, number %i', async seed => {
    const random = randomFrom(seed)
    const device = newDevice('ada', account)
    const id = await device.on(async page => { await page.openBoard(null); page.draw('start'); await page.save(); return page.board().id })
    const wanted = new Set(['start'])
    for (let step = 0; step < 40; step++) {
      device.net(NETS[Math.floor(random() * NETS.length)])
      const action = random()
      if (action < 0.4) {
        await device.on(async page => { page.draw(`s${step}`); await page.save() })
        wanted.add(`s${step}`)
      } else if (action < 0.55) {
        // Deleting must not come back either
        const marker = [...wanted].at(-1)!
        await device.on(async page => { page.dispatch({ type: 'deleteFrames', ids: [marker] }); await page.save() })
        wanted.delete(marker)
      } else if (action < 0.9) await device.on(page => page.send())
      else {
        device.close()
        await device.on(page => page.openBoard(id))
      }
      expect(await device.on(page => [page.recordOf(id)?.problem ?? null, page.board().id])).toEqual([null, id])
      expect(new Set(await device.on(page => page.markers()))).toEqual(wanted)
    }
    device.net('good')
    await device.on(async page => { await page.send(); await page.send() })
    const { results } = await server.db.prepare('SELECT content FROM board_content ORDER BY version DESC LIMIT 1').all<{ content: number[] }>()
    const read = await unpackContent(new Uint8Array(results[0].content))
    expect(new Set(read.ok ? read.content.board.frames.map(frame => frame.id) : [])).toEqual(wanted)
  }, 60_000)
})
