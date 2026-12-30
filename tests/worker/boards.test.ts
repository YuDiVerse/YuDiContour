import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packContent } from '../../src/core/board/content'
import { joinPictures } from '../../src/core/board/pictureFile'
import { OLD_VERSIONS, TRASH_MS } from '../../worker/platform/boards'
import { beginAt, call, codeIn, codeOf, contentOf, list, patch, picture, put, server, versionsOf } from './boardCalls'
import { connect, runTool } from './connecting'
import { webp } from './webp'

/** The boards of an account. No save is ever lost or written over. */

describe('saving', () => {
  it('replaces the content within a session, and keeps the one from before it', async () => {
    expect(await put('ada', 'one', 0, 's1', 'a')).toMatchObject({ status: 201, count: 1, data: { title: 'My board', folder: '' } })
    expect(await put('ada', 'one', 1, 's1', 'b', 'New name')).toMatchObject({ status: 200, count: 2, data: { title: 'New name' } })
    expect(await versionsOf('one')).toEqual([])
    await put('ada', 'one', 2, 's2', 'c')
    await put('ada', 'one', 3, 's2', 'd')
    expect(await codeOf('one')).toBe('d')
    const versions = await versionsOf('one')
    expect(versions).toHaveLength(1)
    expect(await codeIn((await call('ada', 'GET', `/api/boards/one/versions/${versions[0].version}`)).bytes)).toBe('b')
  })

  it('refuses a save that is based on an older version, says which one is there, and changes nothing', async () => {
    await put('ada', 'one', 0, 'phone', 'a')
    await put('ada', 'one', 1, 'phone', 'from the phone')
    const late = await put('ada', 'one', 1, 'laptop', 'from the laptop')
    expect(late).toMatchObject({ status: 409, count: 2, data: { error: { code: 'conflict', present: { session: 'phone' } } } })
    expect(await codeOf('one')).toBe('from the phone')
    // Also a board that seems to be new, and a version from the future
    expect((await put('ada', 'one', 0, 'laptop', 'x')).data.error?.code).toBe('conflict')
    expect((await put('ada', 'one', 9, 'laptop', 'x')).data.error?.code).toBe('conflict')
    expect(await codeOf('one')).toBe('from the phone')
  })

  it('lets exactly one of many saves at the same moment through', async () => {
    await put('ada', 'one', 0, 's', 'start')
    const names = Array.from({ length: 8 }, (_, index) => `device${index}`)
    const answers = await Promise.all(names.map(name => put('ada', 'one', 1, name, name)))
    const winners = names.filter((_, index) => answers[index].status === 200)
    expect(winners).toHaveLength(1)
    expect(answers.filter(({ status }) => status === 409)).toHaveLength(7)
    expect(await codeOf('one')).toBe(winners[0])
    expect(await versionsOf('one')).toHaveLength(1)
    // The same when the board is new
    const made = await Promise.all(names.map(name => put('ada', 'two', 0, name, name)))
    expect(made.filter(({ status }) => status === 201)).toHaveLength(1)
    expect(await codeOf('two')).toBe(names[made.findIndex(({ status }) => status === 201)])
  })

  it('keeps the last 10 sessions', async () => {
    await put('ada', 'one', 0, 's0', 'code 0')
    for (let index = 1; index <= 14; index++) await put('ada', 'one', index, `s${index}`, `code ${index}`)
    const versions = await versionsOf('one')
    expect(versions).toHaveLength(OLD_VERSIONS)
    const codes = await Promise.all(versions.map(async ({ version }) => codeIn((await call('ada', 'GET', `/api/boards/one/versions/${version}`)).bytes)))
    expect(codes).toEqual(Array.from({ length: 10 }, (_, index) => `code ${13 - index}`))
    expect(await codeOf('one')).toBe('code 14')
  })

  it('refuses everything that is no board, and leaves the one that is there', async () => {
    const { data: { version } } = await put('ada', 'one', 0, 's', 'good')
    const gzip = async (text: string) => new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
    const good = contentOf('one', 'x')
    const bodies = [
      new Uint8Array(), new TextEncoder().encode(JSON.stringify(good)), (await packContent(good)).slice(0, 60), await gzip('{'), await gzip('null'),
      await gzip(JSON.stringify({ ...good, more: 1 })), await gzip(JSON.stringify({ ...good, foreign: ['b'] })), await gzip(JSON.stringify({ ...good, finished: undefined })),
      await packContent(contentOf('two', 'x')), await packContent({ ...good, board: { ...good.board, view: { x: 0, y: 0, zoom: 1e9 } } }),
      // Small as it is sent, and huge when it is unpacked
      await gzip(' '.repeat(5_000_000)), await packContent(contentOf('one', 'x'.repeat(51 * 1024))),
    ]
    for (const [index, body] of bodies.entries()) expect([index, (await call('ada', 'PUT', '/api/boards/one?base=1&session=s', body)).data.error?.code]).toEqual([index, 'bad-request'])
    for (const query of ['', '?base=1', '?session=s', '?base=-1&session=s', '?base=1.5&session=s', '?base=x&session=s', '?base=1&session=a%20b']) {
      expect((await call('ada', 'PUT', `/api/boards/one${query}`, await packContent(good))).data.error?.code).toBe('bad-request')
    }
    expect((await call('ada', 'PUT', '/api/boards/one?base=1&session=s', new Uint8Array(600_000))).status).toBe(413)
    expect((await call('ada', 'PATCH', '/api/boards/one', JSON.stringify({ folder: 'x'.repeat(5000) }))).status).toBe(413)
    expect((await call('ada', 'GET', `/api/boards/${'x'.repeat(65)}`)).data.error?.code).toBe('bad-request')
    expect(await codeOf('one')).toBe('good')
    expect((await list()).boards[0].version).toBe(version)
  }, 60_000)
})

describe('the list', () => {
  it('has all boards in pages, each one once', async () => {
    await server.db.exec("UPDATE users SET max_boards = 300 WHERE firebase_uid = 'ada'")
    const { id: owner } = (await server.db.prepare("SELECT id FROM users WHERE firebase_uid = 'ada'").first<{ id: string }>())!
    await server.db.batch(Array.from({ length: 230 }, (_, index) => server.db.prepare('INSERT INTO boards (owner, id, title, version, content_version, session, created_at, updated_at) VALUES (?, ?, ?, 1, 1, ?, 1, 1)').bind(owner, `b${index}`, `Board ${index}`, 's')))
    const ids: string[] = []
    let next: string | null = ''
    let pages = 0
    while (next !== null) {
      const page = (await call('ada', 'GET', `/api/boards${next && `?after=${next}`}`)).data as unknown as Awaited<ReturnType<typeof list>>
      ids.push(...page.boards.map(({ id }) => id))
      next = page.next
      pages++
    }
    expect([pages, ids.length, new Set(ids).size]).toEqual([3, 230, 230])
  })

  it('has the folder, also with a name in any language', async () => {
    const { data: { version } } = await put('ada', 'one', 0, 's', 'a')
    expect((await patch('ada', 'one', { folder: '  Приклади 📐 ' })).data.folder).toBe('Приклади 📐')
    expect((await list()).boards[0]).toMatchObject({ folder: 'Приклади 📐', version })
    expect((await patch('ada', 'one', { folder: '' })).data.folder).toBe('')
    for (const change of [{}, { folder: 7 }, { folder: 'x'.repeat(61) }, { isDeleted: 'yes' }, { folder: 'a', isDeleted: true }]) expect((await patch('ada', 'one', change)).data.error?.code).toBe('bad-request')
  })
})

describe('the trash', () => {
  it('keeps a board with its versions, refuses saves, and gives it back', async () => {
    await put('ada', 'one', 0, 's1', 'a')
    await put('ada', 'one', 1, 's2', 'b')
    expect((await call('ada', 'DELETE', '/api/boards/one')).data.error?.code).toBe('bad-request')
    const first = (await patch('ada', 'one', { isDeleted: true })).data.deletedAt
    expect(first).toBeGreaterThan(0)
    expect((await patch('ada', 'one', { isDeleted: true })).data.deletedAt).toBe(first)
    expect((await put('ada', 'one', 2, 's2', 'c')).data.error?.code).toBe('in-trash')
    expect((await patch('ada', 'one', { isDeleted: false })).data.deletedAt).toBeNull()
    expect((await put('ada', 'one', 2, 's2', 'c')).status).toBe(200)
    expect(await versionsOf('one')).toHaveLength(1)
  })

  it('removes a board for ever with its versions and its picture', async () => {
    await put('ada', 'one', 0, 's1', 'a')
    await put('ada', 'two', 0, 's1', 'b')
    for (const id of ['one', 'two']) await call('ada', 'PUT', `/api/boards/${id}/picture`, picture())
    await patch('ada', 'one', { isDeleted: true })
    expect((await call('ada', 'DELETE', '/api/boards/one')).status).toBe(200)
    expect((await server.db.prepare('SELECT board FROM board_content').all()).results).toEqual([{ board: 'two' }])
    expect((await server.pictures.list()).objects.map(({ key }) => key)).toEqual([expect.stringMatching(/two$/)])
  })

  it('goes on above the old versions when a board comes back after that, so that a device with the old one sees it', async () => {
    const { data: { version } } = await put('ada', 'one', 0, 's1', 'a')
    await patch('ada', 'one', { isDeleted: true })
    await call('ada', 'DELETE', '/api/boards/one')
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
    const again = await put('ada', 'one', 0, 's2', 'b')
    vi.mocked(Date.now).mockRestore()
    expect(again.status).toBe(201)
    expect(again.data.version).toBeGreaterThan(version)
    expect(await codeOf('one')).toBe('b')
  })

  it('empties itself after 30 days, and not one hour earlier', async () => {
    for (const id of ['old', 'young', 'used']) await put('ada', id, 0, 's', id)
    await call('ada', 'PUT', '/api/boards/old/picture', picture())
    const now = Date.now()
    const setTime = (id: string, time: number) => server.db.prepare('UPDATE boards SET deleted_at = ? WHERE id = ?').bind(time, id).run()
    await setTime('old', now - TRASH_MS - 60_000)
    await setTime('young', now - TRASH_MS + 3600_000)
    await server.app.scheduled({ cron: '17 3 * * *' }, server.env)
    expect((await list()).boards.map(({ id }) => id)).toEqual(['used', 'young'])
    expect((await server.db.prepare('SELECT board FROM board_content ORDER BY board').all()).results).toEqual([{ board: 'used' }, { board: 'young' }])
    expect((await server.pictures.list()).objects).toEqual([])
  })
})

it('gives an account 25 boards, also to a connected app, and saves those that are too many already', async () => {
  const token = (await connect()).access_token
  for (let number = 1; number <= 25; number++) expect((await put('ada', `b${number}`, 0, 's', 'a')).status).toBe(201)
  expect(await put('ada', 'b26', 0, 's', 'a')).toMatchObject({ status: 409, data: { error: { code: 'full' } } })
  expect(await runTool(token, 'create_board', { name: 'One more', frames: [] })).toMatchObject({ isError: true, text: expect.stringContaining('no room') })
  expect((await list()).boards).toHaveLength(25)
  // As for somebody who had more of them before
  await server.db.exec("UPDATE users SET max_boards = 20 WHERE firebase_uid = 'ada'")
  expect((await put('ada', 'b25', 1, 's', 'b')).status).toBe(200)
  expect(await codeOf('b25')).toBe('b')
})

describe('the limit of boards', () => {
  beforeEach(async () => { await server.db.exec("UPDATE users SET max_boards = 2 WHERE firebase_uid = 'ada'") })

  it('stops new boards and never the ones that are there', async () => {
    await put('ada', 'one', 0, 's', 'a')
    await put('ada', 'two', 0, 's', 'a')
    expect(await put('ada', 'three', 0, 's', 'a')).toMatchObject({ status: 409, data: { error: { code: 'full' } } })
    expect((await put('ada', 'one', 1, 's', 'b')).status).toBe(200)
    await patch('ada', 'one', { isDeleted: true })
    expect((await put('ada', 'three', 0, 's', 'a')).status).toBe(201)
    expect((await patch('ada', 'one', { isDeleted: false })).data.error?.code).toBe('full')
    // Asking again for one that is not in the trash is fine
    expect((await patch('ada', 'two', { isDeleted: false })).status).toBe(200)
  })

  it('counts the trash too, so that nobody can fill the database through it', async () => {
    for (const id of ['a', 'b', 'c', 'd']) {
      expect((await put('ada', id, 0, 's', 'x')).status).toBe(201)
      await patch('ada', id, { isDeleted: true })
    }
    expect((await put('ada', 'e', 0, 's', 'x')).data.error?.code).toBe('full')
  })
})

describe('pictures', () => {
  it('come back as they were sent, for the owner only and never as a page', async () => {
    await put('ada', 'one', 0, 's', 'a')
    expect((await call('ada', 'GET', '/api/boards/one/picture')).status).toBe(404)
    expect((await call('ada', 'PUT', '/api/boards/one/picture', picture())).data.picturedAt).toBeGreaterThan(0)
    const { bytes, headers } = await call('ada', 'GET', '/api/boards/one/picture')
    expect(bytes).toEqual(picture())
    expect([headers.get('Content-Type'), headers.get('Cache-Control'), headers.get('X-Content-Type-Options')]).toEqual(['application/octet-stream', 'no-store', 'nosniff'])
    for (const who of [null, 'eve']) expect((await call(who, 'GET', '/api/boards/one/picture')).status).toBe(who ? 404 : 401)
  })

  it('are pictures', async () => {
    await put('ada', 'one', 0, 's', 'a')
    const page = new TextEncoder().encode('<svg onload=alert(1)>')
    for (const body of [new Uint8Array(), page, joinPictures(webp(), page), joinPictures(page, webp()), Uint8Array.from([255, 255, 255, 255, 1])]) {
      expect((await call('ada', 'PUT', '/api/boards/one/picture', body)).data.error?.code).toBe('bad-request')
    }
    expect((await call('ada', 'PUT', '/api/boards/one/picture', joinPictures(webp(600_000), webp(600_000)))).status).toBe(413)
    expect((await server.pictures.list()).objects).toEqual([])
  })
})

it('deletes everything of an account with it, and nothing of others', async () => {
  for (const who of ['ada', 'eve']) {
    await put(who, 'one', 0, 's1', who)
    await put(who, 'one', 1, 's2', who)
    await call(who, 'PUT', '/api/boards/one/picture', picture())
  }
  expect((await call('ada', 'DELETE', '/api/account')).status).toBe(200)
  const count = async (table: string) => server.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>('n')
  expect([await count('users'), await count('boards'), await count('board_content'), (await server.pictures.list()).objects.length]).toEqual([2, 1, 2, 1])
  expect((await call('eve', 'GET', '/api/boards/one')).status).toBe(200)
  // A device that is still signed in cannot bring anything back
  expect((await put('ada', 'one', 0, 's3', 'late')).data.error?.code).toBe('no-account')
})

it('costs what docs/costs.md says', async () => {
  beginAt(1)
  const cost = {
    make: await server.costOf(() => put('ada', 'one', 0, 's1', 'a')),
    save: await server.costOf(() => put('ada', 'one', 1, 's1', 'b')),
    'first save of a session': await server.costOf(() => put('ada', 'one', 2, 's2', 'c')),
    'the same with 10 older versions': await (async () => {
      for (let index = 3; index < 13; index++) await put('ada', 'one', index, `t${index}`, 'x')
      return server.costOf(() => put('ada', 'one', 13, 's3', 'c'))
    })(),
    open: await server.costOf(() => call('ada', 'GET', '/api/boards/one')),
    list: await server.costOf(() => call('ada', 'GET', '/api/boards')),
    picture: await server.costOf(() => call('ada', 'PUT', '/api/boards/one/picture', picture())),
    trash: await server.costOf(() => patch('ada', 'one', { isDeleted: true })),
    'delete for ever': await server.costOf(() => call('ada', 'DELETE', '/api/boards/one')),
  }
  expect(cost).toEqual({
    make: { rowsRead: 5, rowsWritten: 2 },
    save: { rowsRead: 9, rowsWritten: 2 },
    'first save of a session': { rowsRead: 12, rowsWritten: 2 },
    'the same with 10 older versions': { rowsRead: 33, rowsWritten: 3 },
    open: { rowsRead: 3, rowsWritten: 0 },
    list: { rowsRead: 2, rowsWritten: 0 },
    picture: { rowsRead: 6, rowsWritten: 2 },
    trash: { rowsRead: 5, rowsWritten: 3 },
    'delete for ever': { rowsRead: 51, rowsWritten: 13 },
  })
})

it('finds every row with an index', async () => {
  // The tests above asked everything there is, so no question can be forgotten here
  const asked = [...server.statements].filter(sql => /\b(boards|board_content)\b/.test(sql) && !/FROM shares WHERE|INTO shares/.test(sql.replace(/EXISTS \([^)]*\)/g, '')))
  expect(asked.length).toBeGreaterThanOrEqual(19)
  const steps = new Set<string>()
  for (const sql of asked) {
    const { results } = await server.db.prepare(`EXPLAIN QUERY PLAN ${sql.replace(/\?\d*/g, '1')}`).all<{ detail: string }>()
    for (const { detail } of results) steps.add(detail)
  }
  // SEARCH goes to the rows through a key, and SCAN would read all rows of all accounts. The shares and their reports are here only for the trash and for deleting
  expect([...steps].sort()).toEqual([
    'CORRELATED SCALAR SUBQUERY 1', 'SCALAR SUBQUERY 1', 'SCALAR SUBQUERY 2', 'SCAN CONSTANT ROW',
    'SEARCH board_content USING PRIMARY KEY (owner=? AND board=? AND version<?)',
    'SEARCH board_content USING PRIMARY KEY (owner=? AND board=? AND version=?)',
    'SEARCH board_content USING PRIMARY KEY (owner=? AND board=?)',
    'SEARCH boards USING COVERING INDEX trash (deleted_at<?)',
    'SEARCH boards USING PRIMARY KEY (owner=? AND id=?)',
    'SEARCH boards USING PRIMARY KEY (owner=? AND id>?)',
    'SEARCH boards USING PRIMARY KEY (owner=?)',
    'SEARCH reports USING PRIMARY KEY (owner=? AND board=?)',
    'SEARCH shares USING PRIMARY KEY (owner=? AND board=?)',
    'SEARCH table_uses USING COVERING INDEX uses_of_version (owner=? AND board=? AND version=?)',
  ])
})
