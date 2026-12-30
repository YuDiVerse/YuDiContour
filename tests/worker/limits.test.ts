import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LARGEST_CONTENT, packContent } from '../../src/core/board/content'
import { MOST_WORK, WORK_TO_TAKE_BACK } from '../../worker/budget'
import { ACCOUNT_BYTES, OLD_VERSIONS } from '../../worker/platform/boards'
import { storeTable } from '../../worker/platform/tables'
import { askFor, beginAt, call, codeOf, contentOf, list, patch, picture, put, server, share, shareOf } from './boardCalls'
import { runTool, connect } from './connecting'

/** What one account can use up. The free amounts are for all of us together. */

const DAY = 24 * 3600_000
const files = async () => (await server.pictures.list()).objects.map(({ key }) => key)
const idOf = async (name: string) => (await server.db.prepare('SELECT id FROM users WHERE firebase_uid = ?').bind(name).first<string>('id'))!
const setBytes = (id: string, bytes: number) => server.db.prepare('UPDATE boards SET bytes = ? WHERE id = ?').bind(bytes, id).run()
const bytesOf = (id: string) => server.db.prepare('SELECT bytes, (SELECT SUM(length(content)) FROM board_content WHERE board = id AND board_content.owner = boards.owner) AS real FROM boards WHERE id = ?').bind(id).first<{ bytes: number; real: number }>()
const workOf = async () => await server.db.prepare('SELECT work FROM day_counts WHERE owner = ?').bind(await idOf('ada')).first<number>('work') ?? 0
const setWork = async (work: number) => server.db.prepare('INSERT OR REPLACE INTO day_counts (owner, day, work) VALUES (?, ?, ?)').bind(await idOf('ada'), Math.floor(Date.now() / DAY), work).run()

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('the room for the boards of an account', () => {
  it('counts every version, and forgets those that go', async () => {
    await put('ada', 'one', 0, 's0', 'x')
    for (let index = 1; index < OLD_VERSIONS + 5; index++) {
      await put('ada', 'one', index, index % 3 === 0 ? `s${index - 1}` : `s${index}`, randomBytes(100 * index).toString('hex'))
      const { bytes, real } = (await bytesOf('one'))!
      expect(bytes).toBe(real)
    }
  })

  it('refuses what is too much, keeps what was there, and has room again after something was deleted for ever', async () => {
    await put('ada', 'full', 0, 's', 'x')
    await put('ada', 'one', 0, 's', 'before')
    await setBytes('full', ACCOUNT_BYTES - 1000)
    const long = randomBytes(2000).toString('hex')
    // In the same session, in a new one, and as a new board
    for (const [id, base, session] of [['one', 1, 's'], ['one', 1, 'later'], ['two', 0, 's']] as const) expect((await put('ada', id, base, session, long)).data.error?.code, session).toBe('full')
    expect(await codeOf('one')).toBe('before')
    expect((await list()).boards.map(({ id }) => id)).toEqual(['full', 'one'])
    // Nobody else is in the way, and the trash is no way around it
    expect((await put('eve', 'two', 0, 's', long)).status).toBe(201)
    await patch('ada', 'full', { isDeleted: true })
    expect((await put('ada', 'one', 1, 's', long)).data.error?.code).toBe('full')
    await call('ada', 'DELETE', '/api/boards/full')
    expect((await put('ada', 'one', 1, 's', long)).status).toBe(200)
  })

  it('lets a board become smaller when there is too much already', async () => {
    await put('ada', 'full', 0, 's', 'x')
    await put('ada', 'one', 0, 's', randomBytes(2000).toString('hex'))
    // As when the limit gets lower one day
    await server.db.prepare('UPDATE boards SET bytes = ? WHERE id = ?').bind(ACCOUNT_BYTES - 3000, 'full').run()
    expect((await put('ada', 'one', 1, 's', 'short')).status).toBe(200)
  })

  it('is also there for many saves at the same moment', async () => {
    await put('ada', 'full', 0, 's', 'x')
    await setBytes('full', ACCOUNT_BYTES - 5000)
    const answers = await Promise.all(Array.from({ length: 8 }, (_, index) => put('ada', `b${index}`, 0, 's', randomBytes(1000).toString('hex'))))
    expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([201, 409]))
    expect(await server.db.prepare('SELECT SUM(bytes) AS sum FROM boards').first('sum')).toBeLessThanOrEqual(ACCOUNT_BYTES)
  })

  it('does not depend on the end of the address', async () => {
    const content = await packContent(contentOf('share', 'x'))
    // The name of a file in the head of gzip can be as long as somebody likes
    const padded = new Uint8Array([...content.slice(0, 3), 8, ...content.slice(4, 10), ...new Uint8Array(LARGEST_CONTENT).fill(65), 0, ...content.slice(10)])
    expect((await call('ada', 'PUT', '/api/boards/share?base=0&session=s', padded)).status).toBe(413)
    expect((await call('ada', 'PUT', '/api/boards/share?base=0&session=s', content)).status).toBe(201)
  })
})

describe('what an account can write on one day', () => {
  it('ends, only for this account, and goes on the next day', async () => {
    const { access_token: token } = await connect('ada')
    await put('ada', 'one', 0, 's', 'before')
    const { version } = (await list()).boards[0]
    await setWork(MOST_WORK)
    const refused = [
      await put('ada', 'one', 1, 's', 'after'), await put('ada', 'two', 0, 's', 'x'), await patch('ada', 'one', { folder: 'x' }), await call('ada', 'PUT', '/api/boards/one/picture', picture()),
      await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, await shareOf('x')), await call('ada', 'PUT', `/api/data/${'0'.repeat(64)}`, new Uint8Array(5)),
    ]
    expect(refused.map(({ status, data }) => [status, data.error?.code])).toEqual(refused.map(() => [503, 'resting']))
    for (const [tool, input] of [['create_board', { name: 'x', frames: [] }], ['change_board', { board: 'one', version, name: 'x' }]] as const) {
      expect(await runTool(token, tool, input)).toMatchObject({ isError: true, text: expect.stringContaining('after midnight UTC') })
    }
    expect(await files()).toEqual([])
    expect(await codeOf('one')).toBe('before')
    // One of the saves that count
    beginAt(0)
    expect((await put('eve', 'one', 0, 's', 'x')).status).toBe(201)
    vi.useRealTimers()

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + DAY })
    const token2 = await server.tokenOf('ada')
    const answer = await server.fetch(new Request('https://contour.test/api/boards/one', { method: 'PATCH', headers: { Authorization: `Bearer ${token2}` }, body: '{"folder":"x"}' }))
    expect(answer.status).toBe(200)
    expect(await workOf()).toBeLessThan(10)
  })

  it('never keeps a board open that its owner wants to close', async () => {
    await share('ada', 'one', 'public')
    await share('ada', 'two')
    await setWork(MOST_WORK)
    expect((await call('ada', 'PATCH', '/api/boards/one/share', '{"visibility":"link"}')).status).toBe(200)
    expect((await call('ada', 'PATCH', '/api/boards/one/share', '{"isNewLink":true}')).status).toBe(200)
    expect((await call('ada', 'DELETE', '/api/boards/one/share')).status).toBe(200)
    await patch('ada', 'two', { isDeleted: true })
    expect((await call('ada', 'DELETE', '/api/boards/two/share')).status).toBe(200)
    expect(await files()).toEqual([])
    // Each of them counts, so this has an end too
    expect(await workOf()).toBe(MOST_WORK + 20)
    await setWork(MOST_WORK + WORK_TO_TAKE_BACK)
    expect((await call('ada', 'DELETE', '/api/boards/one/share')).data.error?.code).toBe('resting')
  })

  it('counts every tenth save for ten, and everything else each time', async () => {
    await put('ada', 'one', 0, 's', 'x')
    for (let index = 1; index <= 20; index++) await put('ada', 'one', index, 's', `${index}`)
    // The version of a new board can be such a tenth one too
    expect([40, 60]).toContain(await workOf())
    await setWork(0)
    await patch('ada', 'one', { folder: 'x' })
    await call('ada', 'PUT', '/api/boards/one/picture', picture())
    expect(await workOf()).toBe(10)
    await share('ada', 'two')
    expect(await workOf()).toBeGreaterThanOrEqual(50)
    // Nothing was written, so nothing counts
    await setWork(0)
    await put('ada', 'one', 1, 'other', 'conflict')
    expect(await workOf()).toBe(0)
  })

  it('is at least what the database has written, also for somebody who wants to do harm', async () => {
    const rowsOf = async () => {
      await setWork(0)
      const { rowsWritten } = await server.costOf(async () => {
        const hashes: string[] = []
        for (let index = 0; index < 10; index++) hashes.push(index.toString(16).repeat(64))
        await server.db.batch(hashes.map(hash => server.db.prepare("INSERT OR IGNORE INTO tables (owner, hash, file, size, stored_at) SELECT id, ?, 'none', 1, ? FROM users WHERE firebase_uid = 'ada'").bind(hash, Date.now())))
        const content = contentOf('one', 'x')
        const data = hashes.map((hash, index) => ({ name: `t${index}`, hash, bytes: 1, rows: 1, columns: [{ name: 'a', kind: 'number' as const }] }))
        for (let index = 0; index < 15; index++) {
          const base = index === 0 ? 0 : (await list()).boards.find(({ id }) => id === 'one')!.version
          const answer = await call('ada', 'PUT', `/api/boards/one?base=${base}&session=s${index}`, await packContent({ ...content, board: { ...content.board, data } }))
          expect(answer.status).toBeLessThan(300)
        }
      })
      return rowsWritten
    }
    const written = await rowsOf()
    expect(written).toBeGreaterThan(300)
    expect(await workOf()).toBeGreaterThan(0.9 * written)
  })

  it('has limits for a minute on what reads many rows', async () => {
    server.limits.list = false
    expect((await call('ada', 'GET', '/api/boards')).data.error?.code).toBe('too-many')
    server.limits.gallery = false
    expect((await call(null, 'GET', '/api/public/boards?q=x')).data.error?.code).toBe('too-many')
    Object.assign(server.limits, { list: true, gallery: true })
  })
})

describe('files that nobody would find any more', () => {
  it('do not stay when the same board is shared many times at once', async () => {
    const { link } = await share('ada', 'one')
    for (let turn = 0; turn < 3; turn++) {
      const answers = await Promise.all(Array.from({ length: 5 }, async (_, index) => call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, await shareOf(`copy ${turn} ${index}`))))
      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200])
    }
    expect(await files()).toHaveLength(4)
    expect((await call(null, 'GET', `/api/public/boards/${link}`)).status).toBe(200)
    // Also for a board that was not shared before
    await put('ada', 'two', 0, 's', 'x')
    await Promise.all(Array.from({ length: 5 }, async () => call('ada', 'PUT', `/api/boards/two/share${askFor('link')}`, await shareOf('x'))))
    expect(await files()).toHaveLength(8)
  })

  it('do not stay when another device sends something while the account is deleted', async () => {
    await put('ada', 'one', 0, 's', 'x')
    await put('eve', 'one', 0, 's', 'x')
    await call('eve', 'PUT', '/api/boards/one/picture', picture())
    const [ada, eve] = [await idOf('ada'), await idOf('eve')]
    const { DB } = server.env
    const late = { ...DB, prepare: (sql: string) => {
      if (!sql.startsWith('DELETE FROM users')) return DB.prepare(sql)
      return { bind: (...values: unknown[]) => ({ run: async () => {
        for (const name of [`boards/${ada}/one`, `shared/${ada}/one/files/light`, `data/${ada}/table`]) await server.pictures.put(name, 'late')
        return DB.prepare(sql).bind(...values).run()
      } }) }
    } }
    Object.assign(server.env, { DB: late })
    try {
      expect((await call('ada', 'DELETE', '/api/account')).status).toBe(200)
    } finally {
      Object.assign(server.env, { DB })
    }
    expect(await files()).toEqual([`boards/${eve}/one`])
  })

  it('do not stay when the account of a table is gone before its row', async () => {
    const bytes = new TextEncoder().encode('table')
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex')
    await expect(storeTable(server.db, server.pictures, 'nobody', hash, bytes.buffer, Date.now())).rejects.toThrow('FOREIGN KEY')
    expect(await files()).toEqual([])
  })

  it('do not stay in the storage of the tokens, also for an app that is not in the list any more', async () => {
    await connect('ada')
    await server.db.exec('DELETE FROM connections')
    const id = await idOf('ada')
    const left = async () => (await server.tokens.list()).keys.filter(({ name }) => name.includes(id))
    expect(await left()).not.toEqual([])
    expect((await call('ada', 'DELETE', '/api/account')).status).toBe(200)
    expect(await left()).toEqual([])
  })
})
