import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { ORDER, REPAIRS, rulesOf, statementsOf } from '../../scripts/restoreSql'
import { BACKUP_TIMES } from '../../worker/app'
import { backUp, columnsOf, COPIED, folderOf, KEPT_DAYS, NEWEST, newestCopy, NOT_COPIED, removeOldCopies, type Copy } from '../../worker/backup'
import { call, codeIn, put, server, share } from './boardCalls'

/** The weekly copy of the database, and a new database made of it. */

const DAY = 24 * 3600_000
const SUNDAY = Date.UTC(2027, 0, 3, 4, 0)

beforeEach(async () => {
  const { objects } = await server.backups.list()
  if (objects.length > 0) await server.backups.delete(objects.map(({ key }) => key))
})

/** Runs every minute until it is complete. Returns the number of runs. */
async function copy(now = SUNDAY): Promise<number> {
  for (let run = 1; run < 200; run++) if (await backUp(server.db, server.backups, now + run * 60_000)) return run
  throw new Error('It never ends')
}
const textOf = async (key: string) => (await server.backups.get(key))!.text()
const aboutOf = async (date: string) => JSON.parse(await textOf(`${folderOf(date)}/about.json`)) as Copy

const migrations = readdirSync('worker/migrations').sort().map(file => readFileSync(`worker/migrations/${file}`, 'utf8'))
const rules = rulesOf(migrations)

async function restore(date: string): Promise<DatabaseSync> {
  const db = new DatabaseSync(':memory:')
  for (const statement of [...migrations, ...rules.off, 'PRAGMA foreign_keys = OFF']) db.exec(statement)
  const { files } = await aboutOf(date)
  for (const table of ORDER) {
    for (const { name } of files.filter(file => file.table === table)) {
      for (const statement of statementsOf(table, await textOf(`${folderOf(date)}/${name}`))) {
        // The limit of D1 for one statement
        expect(Buffer.byteLength(statement)).toBeLessThan(100_000)
        db.exec(statement)
      }
    }
  }
  for (const statement of [...REPAIRS, ...rules.on]) db.exec(statement)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  return db
}

/** All rows, with the bytes as text. */
const everything = (rows: Record<string, unknown>[]) => rows.map(row => JSON.stringify(Object.values(row).map(value => (value instanceof ArrayBuffer || value instanceof Uint8Array || Array.isArray(value) ? Buffer.from(value as Uint8Array).toString('hex') : value)))).sort()
const query = (table: string) => `SELECT ${columnsOf(table).map(({ name }) => name).join(', ')} FROM ${table}`

/** What the server has and what the restored database has. */
async function expectSame(db: DatabaseSync) {
  for (const table of Object.keys(COPIED)) {
    const real = await server.db.prepare(query(table)).all<Record<string, unknown>>()
    expect(everything(db.prepare(query(table)).all() as Record<string, unknown>[]), table).toEqual(everything(real.results))
  }
}

describe('a copy of the database', () => {
  it('knows every table and every column', async () => {
    const { results } = await server.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'").all<{ name: string }>()
    expect(results.map(({ name }) => name).sort()).toEqual([...Object.keys(COPIED), ...NOT_COPIED].sort())
    for (const table of Object.keys(COPIED)) {
      const { results: columns } = await server.db.prepare('SELECT name, type, pk FROM pragma_table_info(?)').bind(table).all<{ name: string; type: string; pk: number }>()
      expect(columnsOf(table).map(({ name }) => name).sort(), table).toEqual(columns.map(({ name }) => name).sort())
      expect(columnsOf(table).filter(({ isBytes }) => isBytes).map(({ name }) => name), table).toEqual(columns.filter(({ type }) => type === 'BLOB').map(({ name }) => name))
      const key = columns.filter(({ pk }) => pk > 0).sort((a, b) => a.pk - b.pk).map(({ name }) => name)
      expect(columnsOf(table).slice(0, COPIED[table].key).map(({ name }) => name), table).toEqual(key)
    }
  })

  it('becomes the same database again, with boards that open', async () => {
    await share('ada', 'one', 'public', "It's Ada's; -- \"board\" 😀", 'A line\nand another one')
    await put('ada', 'one', 1, 'later', 'newer code')
    await put('eve', 'two', 0, 's', 'code of Eve')
    await call('ada', 'PATCH', '/api/boards/one', '{"folder":"Linear algebra"}')
    await server.db.prepare('INSERT INTO reports (owner, board, id, reported_at, reason, text) SELECT owner, id, ?, 1, ?, ? FROM boards WHERE id = ?').bind('r', 'other', "a\r\nb\u2028c'", 'one').run()
    await copy()
    expect(await newestCopy(server.backups)).toMatchObject({ date: '2027-01-03', rows: 3 + 2 + 3 + 1 + 1 })
    const db = await restore('2027-01-03')
    await expectSame(db)
    const { content } = db.prepare("SELECT content FROM board_content JOIN boards ON boards.owner = board_content.owner AND id = board AND version = content_version WHERE id = 'one'".replace('version = content', 'board_content.version = content')).get() as { content: Uint8Array }
    expect(await codeIn(new Uint8Array(content))).toBe('newer code')
  })

  it('has room for the largest boards, and for many of them', async () => {
    await put('ada', 'one', 0, 's', 'code')
    // As large as a board can be, and nothing that can be compressed
    const large = (size: number) => new Uint8Array(randomBytes(size))
    const add = (version: number, content: Uint8Array) => server.db.prepare("INSERT INTO board_content (owner, board, version, saved_at, content) SELECT owner, id, ?, 1, ? FROM boards WHERE id = 'one'").bind(version, content).run()
    await add(1, large(533 * 1024))
    await add(2, large(533 * 1024))
    await add(3, new Uint8Array(0))
    for (let version = 4; version < 40; version++) await add(version, large(20_000))
    await server.db.batch(Array.from({ length: 1100 }, (_, index) => server.db.prepare("INSERT INTO boards (owner, id, title, version, content_version, session, created_at, updated_at) SELECT id, ?, 'A board', 1, 1, 's', 1, 1 FROM users WHERE firebase_uid = 'eve'").bind(`b${index}`)))
    const runs = await copy()
    expect(runs).toBeGreaterThan(3)
    const { files } = await aboutOf('2027-01-03')
    expect(files.filter(({ table }) => table === 'boards').map(({ rows }) => rows)).toEqual([500, 500, 101])
    // Those boards have no content, so they would not open
    await server.db.exec("DELETE FROM boards WHERE id LIKE 'b%'")
    await expectSame(await restore('2027-01-03'))
  }, 30_000)

  it('brings an account back that has more than its room, and keeps the rule for later', async () => {
    await put('ada', 'one', 0, 's', 'x')
    await put('ada', 'two', 0, 's', 'x')
    for (const rule of rules.off) await server.db.exec(rule)
    await server.db.exec('UPDATE boards SET bytes = 15000000')
    for (const rule of rules.on) await server.db.prepare(rule).run()
    await copy()
    const db = await restore('2027-01-03')
    await expectSame(db)
    expect(() => db.exec("UPDATE boards SET bytes = bytes + 1 WHERE id = 'one'")).toThrow('no room for boards')
    expect(() => db.exec("INSERT INTO boards SELECT owner, 'three', title, folder, version, content_version, session, created_at, updated_at, pictured_at, deleted_at, bytes FROM boards WHERE id = 'one'")).toThrow('no room for boards')
  })

  it('is still good when people work while it is made', async () => {
    await put('ada', 'one', 0, 's', 'first')
    await put('ada', 'two', 0, 's', 'first')
    await put('eve', 'three', 0, 's', 'first')
    const real = server.db.prepare.bind(server.db)
    let step = 0
    /** Something changes between two files. */
    const busy = { prepare: (sql: string) => {
      const statement = real(sql)
      const wrap = (inner: typeof statement): typeof statement => ({ bind: (...values: unknown[]) => wrap(inner.bind(...values)), all: async () => {
        const answer = await inner.all()
        const work = [
          () => put('ada', 'one', 1, `t${step}`, 'second'), () => put('ada', `new-${step}`, 0, 's', 'new'), () => call('ada', 'PATCH', '/api/boards/two', '{"isDeleted":true}'),
          () => call('ada', 'DELETE', '/api/boards/two'), () => call('eve', 'POST', '/api/account', '{}'), () => server.db.prepare("DELETE FROM users WHERE firebase_uid = 'eve'").run(),
        ][step++ % 6]
        await work()
        return answer
      } }) as typeof statement
      return wrap(statement)
    } } as unknown as typeof server.db
    for (let run = 1; !await backUp(busy, server.backups, SUNDAY + run * 60_000); run++) expect(run).toBeLessThan(50)
    // `restore` looks at what belongs together
    const db = await restore('2027-01-03')
    expect(db.prepare("SELECT 1 FROM boards WHERE id = 'one'").all()).toHaveLength(1)
    expect(db.prepare('SELECT 1 FROM boards WHERE NOT EXISTS (SELECT 1 FROM board_content WHERE board_content.owner = boards.owner AND board = id AND board_content.version = content_version)').all()).toEqual([])
  })

  it('is made once on a Sunday, by the schedule, and goes away after five weeks', async () => {
    await server.backups.put('d1/2026-11-29/about.json', 'old')
    await server.backups.put('d1/2026-11-30/about.json', 'just young enough')
    await removeOldCopies(server.backups, SUNDAY)
    await copy()
    const names = async () => (await server.backups.list()).objects.map(({ key }) => key)
    expect(KEPT_DAYS).toBe(34)
    expect((await names()).filter(key => key.startsWith('d1/2026'))).toEqual(['d1/2026-11-30/about.json'])
    const before = await textOf(NEWEST)
    expect(await backUp(server.db, server.backups, SUNDAY + 3 * 3600_000)).toBe(true)
    expect(await textOf(NEWEST)).toBe(before)
    await copy(SUNDAY + 7 * DAY)
    expect(await newestCopy(server.backups)).toMatchObject({ date: '2027-01-10' })
    expect(await names()).toContain('d1/2027-01-03/about.json')

    const today = new Date().toISOString().slice(0, 10)
    // The daily cleaning takes the old ones, also when no new one was ever complete
    await server.backups.put('d1/2025-06-01/about.json', 'old')
    await server.app.scheduled({ cron: '17 3 * * *' }, server.env)
    expect(await names()).not.toContain('d1/2025-06-01/about.json')
    expect(await names()).not.toContain(`d1/${today}/about.json`)
    await server.app.scheduled({ cron: BACKUP_TIMES }, server.env)
    expect(await names()).toContain(`d1/${today}/about.json`)
  })
})

it('takes a copy from before the last column was added', () => {
  // As it was until phase 16, without the bytes
  const old = ['ada', 'one', 'link', 'link', 'waiting', 'Title', 'title', '', 'AI', 'mark', 'files', 5, 0]
  expect(statementsOf('shares', JSON.stringify(old))).toEqual([
    "INSERT INTO shares (owner, board, link, visibility, review, title, search, about, subject, mark, files, shared_at, has_data) VALUES ('ada', 'one', 'link', 'link', 'waiting', 'Title', 'title', '', 'AI', 'mark', 'files', 5, 0);",
  ])
})

it('does not turn a damaged copy into a database', () => {
  expect(() => statementsOf('nothing', '[]')).toThrow('Unknown table')
  expect(() => statementsOf('switches', '["a",1,2]')).toThrow('3 values and not 2')
  expect(() => statementsOf('shares', '["a"]')).toThrow('1 values and not 14')
  expect(() => statementsOf('switches', '["a",{"b":1}]')).toThrow('Not a value')
  expect(() => statementsOf('board_content', '["a","b",1,1,"XYZ"]')).toThrow('damaged')
})
