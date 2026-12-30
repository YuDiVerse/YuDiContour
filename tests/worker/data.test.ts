import { describe, expect, it } from 'vitest'
import { packContent, unpackContent } from '../../src/core/board/content'
import { LIMITS } from '../../src/core/board/limits'
import { joinParts, splitParts } from '../../src/core/board/parts'
import { joinShare, splitShown } from '../../src/core/board/shareFile'
import { packTable, unpackTable, type Bytes } from '../../src/core/data/packed'
import { readTable } from '../../src/core/data/table'
import { clean } from '../../worker/boards'
import { cleanTables, MOST_DATA, WAITS_MS } from '../../worker/platform/tables'
import { jpeg, webpOf } from '../core/board/images'
import { askFor, call, contentOf, patch, put, server, share } from './boardCalls'
import { shareFileOf } from './shareFile'

/** The data of the boards in the account, and of shared ones. What an attacker could want: the data of others, and room without an end. */

const HOUR = WAITS_MS + 1000

async function tableOf(name: string, text = 'secret name,b\n1,2\n') {
  const read = readTable(text)
  if ('problem' in read) throw new Error(read.problem.text)
  return (await packTable(name, read.table))!
}
type Packed = Awaited<ReturnType<typeof tableOf>>
const send = (who: string | null, { about, bytes }: Packed) => call(who, 'PUT', `/api/data/${about.hash}`, bytes)
const contentWith = (id: string, ...tables: Packed[]) => {
  const content = contentOf(id, 'dataset("mine")')
  return { ...content, board: { ...content.board, data: tables.map(({ about }) => about) } }
}
const save = async (id: string, base: number, session: string, tables: Packed[], more = '') =>
  call('ada', 'PUT', `/api/boards/${id}?base=${base}&session=${session}${more}`, await packContent(contentWith(id, ...tables)))
const versionOf = (answer: { data: object }) => (answer.data as { version: number }).version
const versionNow = () => server.db.prepare("SELECT version FROM boards WHERE id = 'one'").first<number>('version').then(version => version!)
const stored = async () => (await server.pictures.list({ prefix: 'data/' })).objects.length
const rows = async () => (await server.db.prepare('SELECT COUNT(*) AS n FROM tables').first<number>('n'))!
const fill = async (size: number) => server.db.prepare("INSERT INTO tables (owner, hash, file, size, stored_at) SELECT id, 'full', 'none', ?, ? FROM users WHERE firebase_uid = 'ada'").bind(size, Date.now()).run()

describe('the data of an account', () => {
  it('is only for its owner', async () => {
    const table = await tableOf('mine')
    const path = `/api/data/${table.about.hash}`
    expect(await send(null, table)).toMatchObject({ status: 401, data: { error: { code: 'signed-out' } } })
    expect(await stored()).toBe(0)
    expect((await send('ada', table)).status).toBe(200)
    expect(await call(null, 'GET', path)).toMatchObject({ status: 401 })
    // The same answer as for data that nobody has
    const [other, nobody] = [await call('eve', 'GET', path), await call('eve', 'GET', `/api/data/${'0'.repeat(64)}`)]
    expect(other).toMatchObject({ status: 404, data: { error: { code: 'not-found' } } })
    expect(other.data).toEqual(nobody.data)
    const { status, bytes, headers } = await call('ada', 'GET', path)
    expect([status, headers.get('Content-Type'), headers.get('Cache-Control')]).toEqual([200, 'application/octet-stream', 'no-store'])
    expect(await unpackTable(bytes, table.about.hash)).toBe('"secret name","b"\n1,2\n')
  })

  it('does not tell a user that somebody else has a table', async () => {
    const table = await tableOf('mine')
    await send('ada', table)
    const answer = await call('eve', 'PUT', '/api/boards/one?base=0&session=s', await packContent(contentWith('one', table)))
    expect(answer).toMatchObject({ status: 409, data: { error: { code: 'data-missing', missing: { hashes: [table.about.hash], room: MOST_DATA } } } })
  })

  it('refuses a wrong hash, an empty and a too large table, and keeps nothing of them', async () => {
    const { bytes } = await tableOf('mine')
    for (const [path, body, status] of [
      [`/api/data/${'0'.repeat(64)}`, bytes, 400], ['/api/data/short', bytes, 400], [`/api/data/${'g'.repeat(64)}`, bytes, 400],
      [`/api/data/${'0'.repeat(64)}`, new Uint8Array(), 400], [`/api/data/${'0'.repeat(64)}`, new Uint8Array(LIMITS.dataBytes + 1), 413],
    ] as const) expect((await call('ada', 'PUT', path, body)).status, path).toBe(status)
    expect([await stored(), await rows()]).toEqual([0, 0])
  })

  it('has to come before the board, and coming twice does no harm', async () => {
    const table = await tableOf('mine')
    expect((await save('one', 0, 's', [table])).data.error?.code).toBe('data-missing')
    expect((await call('ada', 'GET', '/api/boards/one')).status).toBe(404)
    await send('ada', table)
    await send('ada', table)
    expect(await rows()).toBe(1)
    expect((await save('one', 0, 's', [table])).status).toBe(201)
  })

  it('has room for so much, and then the board can go without it', async () => {
    const table = await tableOf('mine')
    await fill(MOST_DATA - table.bytes.length + 1)
    expect((await save('one', 0, 's', [table])).data.error).toMatchObject({ code: 'data-missing', missing: { room: table.bytes.length - 1 } })
    expect(await send('ada', table)).toMatchObject({ status: 409, data: { error: { code: 'no-room' } } })
    expect(await stored()).toBe(0)
    expect((await save('one', 0, 's', [table], `&without=${table.about.hash}`)).status).toBe(201)
    // Others are not touched by it
    expect((await send('eve', table)).status).toBe(200)
  })

  it('makes room from what no board uses any more', async () => {
    const [old, next] = [await tableOf('old', 'a\n1\n'), await tableOf('next', 'a\n2\n')]
    await send('ada', old)
    await server.db.prepare('UPDATE tables SET size = ?, stored_at = ?').bind(MOST_DATA, Date.now() - HOUR).run()
    expect((await send('ada', next)).status).toBe(200)
    expect([await stored(), await rows()]).toEqual([1, 1])
  })

  it('says that there is room when only data that no board uses takes it', async () => {
    const [old, next, large] = [await tableOf('old', 'a\n1\n'), await tableOf('next', 'a\n2\n'), await tableOf('large', 'a\n3\n')]
    await send('ada', old)
    await send('eve', large)
    await server.db.prepare('UPDATE tables SET size = ?, stored_at = ?').bind(MOST_DATA, Date.now() - HOUR).run()
    expect((await save('one', 0, 's', [next])).data.error).toMatchObject({ code: 'data-missing', missing: { hashes: [next.about.hash], room: MOST_DATA } })
    // Only ada's
    expect(await rows()).toBe(1)
  })

  it('keeps the bytes of a table that comes again while the old one is removed', async () => {
    const table = await tableOf('mine')
    await send('ada', table)
    const { env } = server
    let again: Promise<unknown> | null = null
    // The row is gone and its bytes are not, and in that moment a device sends the same table
    const late = new Proxy(env.PICTURES, {
      get: (bucket, name) => name === 'delete' ? async (names: string[]) => { await (again = send('ada', table)); return bucket.delete(names) } : (bucket[name as keyof typeof bucket] as () => void).bind(bucket),
    })
    await cleanTables(env.DB, late, Date.now() + HOUR)
    expect(await again).toMatchObject({ status: 200 })
    const { status, bytes } = await call('ada', 'GET', `/api/data/${table.about.hash}`)
    expect([status, await unpackTable(bytes, table.about.hash)]).toEqual([200, '"secret name","b"\n1,2\n'])
    expect([await stored(), await rows()]).toEqual([1, 1])
  })

  it('is stored once when two devices send it at the same time', async () => {
    const table = await tableOf('mine')
    expect((await Promise.all([send('ada', table), send('ada', table)])).map(({ status }) => status)).toEqual([200, 200])
    expect([await stored(), await rows()]).toEqual([1, 1])
  })

  it('goes away with the account, and that of others stays', async () => {
    const table = await tableOf('mine')
    for (const who of ['ada', 'eve']) await send(who, table)
    expect((await call('ada', 'DELETE', '/api/account')).status).toBe(200)
    expect([await stored(), await rows()]).toEqual([1, 1])
    expect((await call('eve', 'GET', `/api/data/${table.about.hash}`)).status).toBe(200)
  })
})

describe('the daily cleaning', () => {
  it('waits for the board of a new table, and keeps what any version uses', async () => {
    const [first, second, loose] = [await tableOf('mine', 'a\n1\n'), await tableOf('mine', 'a\n2\n'), await tableOf('loose', 'a\n3\n')]
    for (const one of [first, second, loose]) await send('ada', one)
    const version = versionOf(await save('one', 0, 's1', [first]))
    expect((await save('one', version, 's2', [second])).status).toBe(200)
    await clean(server.env, Date.now())
    expect(await rows()).toBe(3)
    await clean(server.env, Date.now() + HOUR)
    expect([await stored(), await rows()]).toEqual([2, 2])
    expect((await call('ada', 'GET', `/api/data/${loose.about.hash}`)).status).toBe(404)

    await patch('ada', 'one', { isDeleted: true })
    await clean(server.env, Date.now() + HOUR)
    expect(await rows()).toBe(2)
    await call('ada', 'DELETE', '/api/boards/one')
    await clean(server.env, Date.now() + HOUR)
    expect([await stored(), await rows()]).toEqual([0, 0])
  })

  it('forgets what a session took out again, because no version has it', async () => {
    const table = await tableOf('mine')
    await send('ada', table)
    const version = versionOf(await save('one', 0, 's1', [table]))
    await save('one', version, 's1', [])
    await clean(server.env, Date.now() + HOUR)
    expect(await rows()).toBe(0)
  })

  it('writes nothing about the data when a save comes too late', async () => {
    const table = await tableOf('mine')
    await send('ada', table)
    const version = versionOf(await save('one', 0, 's1', []))
    await save('one', version, 's2', [])
    expect((await save('one', version, 's3', [table])).data.error?.code).toBe('conflict')
    expect((await server.db.prepare('SELECT * FROM table_uses').all()).results).toEqual([])
  })
})

describe('the data of a shared board', () => {
  const shareWith = async (tables: Packed[], data: Bytes | null) => {
    await put('ada', 'one', 0, 's', 'x')
    return call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, await shareFileOf(contentWith('shared', ...tables), data))
  }

  it('is there for everybody with the link, until the sharing ends', async () => {
    const table = await tableOf('mine')
    const { link } = (await shareWith([table], joinParts([table.bytes]))).data as unknown as { link: string }
    const { status, bytes } = await call(null, 'GET', `/api/public/boards/${link}/data`)
    expect(status).toBe(200)
    expect(await unpackTable(splitParts(bytes, 1)![0], table.about.hash)).toContain('secret name')
    // Shared again without its data
    await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, await shareFileOf(contentOf('shared', 'x')))
    expect((await call(null, 'GET', `/api/public/boards/${link}/data`)).status).toBe(404)
    expect((await server.pictures.list({ prefix: 'shared/' })).objects).toHaveLength(4)
    await shareWith([table], joinParts([table.bytes]))
    await call('ada', 'DELETE', '/api/boards/one/share')
    expect((await call(null, 'GET', `/api/public/boards/${link}/data`)).status).toBe(404)
    expect((await server.pictures.list({ prefix: 'shared/' })).objects).toEqual([])
  })

  it('never has a table that the board does not name, and never names one that is not there', async () => {
    const table = await tableOf('mine')
    expect((await shareWith([table], null)).status).toBe(400)
    expect((await shareWith([], joinParts([table.bytes]))).status).toBe(400)
    // Two names, and what is there does not have two parts. The visitors check the bytes themselves
    expect((await shareWith([table, await tableOf('other')], new Uint8Array(3))).status).toBe(400)
  })

  it('has nothing for a board without data', async () => {
    const { link } = await share('ada', 'one')
    expect((await call(null, 'GET', `/api/public/boards/${link}/data`)).status).toBe(404)
    const read = await unpackContent(splitShown((await call(null, 'GET', `/api/public/boards/${link}`)).bytes)!.content)
    expect(read.ok && read.content.board.data).toBeUndefined()
  })

  it('is not larger than it may be', async () => {
    const file = joinShare({ content: await packContent(contentOf('shared', 'x')), scenes: new Uint8Array(3), light: webpOf(9, 9), dark: webpOf(9, 9), card: jpeg(9, 9), data: new Uint8Array(5 * 1024 * 1024 + 1) })
    await put('ada', 'one', 0, 's', 'x')
    expect((await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, file)).status).toBeGreaterThanOrEqual(400)
  })
})

it('costs what docs/costs.md says', async () => {
  const table = await tableOf('mine')
  const cost = {
    send: await server.costOf(() => send('ada', table)),
    make: await server.costOf(() => save('one', 0, 's1', [table])),
    save: await server.costOf(async () => save('one', await versionNow(), 's1', [table])),
    read: await server.costOf(() => call('ada', 'GET', `/api/data/${table.about.hash}`)),
    clean: await server.costOf(() => clean(server.env, Date.now() + HOUR)),
  }
  expect(cost).toEqual({
    send: { rowsRead: 3, rowsWritten: 2 },
    make: { rowsRead: 9, rowsWritten: 5 },
    // One more than without data, because it always counts for the day
    save: { rowsRead: 14, rowsWritten: 3 },
    read: { rowsRead: 2, rowsWritten: 0 },
    clean: { rowsRead: 8, rowsWritten: 0 },
  })
})
