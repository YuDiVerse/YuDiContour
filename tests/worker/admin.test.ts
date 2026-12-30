import { describe, expect, it, vi } from 'vitest'
import { adminRoutes } from '../../worker/admin'
import { listKept } from '../../worker/platform/usage'
import { askFor, call, list, put, server, share, shareOf } from './boardCalls'

/** What only an administrator may do. Root is one, by the settings of the Worker. */

const LINK = 'L'.repeat(24)
const ROUTES = [
  ['GET', '/api/admin', undefined], ['GET', '/api/admin/status', undefined], ['GET', '/api/admin/storage', undefined], ['PATCH', '/api/admin', '{"isPublicOff":true}'],
  ['PATCH', `/api/admin/boards/${LINK}`, '{"review":"hidden","files":""}'], ['DELETE', `/api/admin/boards/${LINK}/reports`, undefined],
  ['PATCH', '/api/admin/accounts/ACCOUNT', '{"isBlocked":true}'],
] as const

const accountOf = async (name: string) => (await server.db.prepare('SELECT id FROM users WHERE firebase_uid = ?').bind(name).first<string>('id'))!
const state = async () => (await call('root', 'GET', '/api/admin')).data as unknown as { isPublicOff: boolean; boards: { link: string; files: string; review: string; title: string; ownerName: string }[]; blocked: { name: string }[] }
const decide = (link: string, review: string, files: string) => call('root', 'PATCH', `/api/admin/boards/${link}`, JSON.stringify({ review, files }))
const status = async (link: string) => (await call(null, 'GET', `/api/public/boards/${link}`)).status

describe('who is an administrator', () => {
  it('tries every route that there is', () => {
    const tried = ROUTES.map(([method, path]) => `${method} ${path.replace('/api/admin', '').replace(LINK, ':link').replace('ACCOUNT', ':id') || '/'}`)
    expect(tried.sort()).toEqual(adminRoutes().routes.filter(({ method }) => method !== 'ALL').map(({ method, path }) => `${method} ${path}`).sort())
  })

  it.each(ROUTES)('%s %s does not exist for anybody else', async (method, pattern, body) => {
    const { link } = await share('ada', 'one', 'public')
    const path = pattern.replace(LINK, link).replace('ACCOUNT', await accountOf('ada'))
    expect((await call(null, method, path, body)).status).toBe(401)
    expect(await call('ada', method, path, body)).toMatchObject({ status: 404, data: { error: { code: 'not-found' } } })
    expect((await call('ada', method, '/api/admin/nothing', body)).status).toBe(404)
    expect(await status(link)).toBe(200)
    expect((await call('root', method, path, body)).status).toBe(200)
  })

  it('is nobody when the settings name nobody', async () => {
    const { ADMINS } = server.env
    for (const nobody of [undefined, '', ' , ']) {
      server.env.ADMINS = nobody
      expect((await call('root', 'GET', '/api/admin')).status).toBe(404)
    }
    server.env.ADMINS = ADMINS
    expect((await call('root', 'GET', '/api/account')).data.isAdmin).toBe(true)
    expect((await call('ada', 'GET', '/api/account')).data.isAdmin).toBeUndefined()
  })
})

describe('the numbers for an administrator', () => {
  type Answer = { counts: Record<string, number>; used: { name: string; used: number }[] | null; copy: object | null }
  const numbers = async () => (await call('root', 'GET', '/api/admin/status')).data as unknown as Answer

  it('are those of the database, and those of Cloudflare only with the token for them', async () => {
    await share('ada', 'one')
    await put('eve', 'two', 0, 's', 'x')
    vi.mocked(fetch).mockClear()
    const { counts, used, copy } = await numbers()
    expect(counts).toMatchObject({ users: 3, newUsers: 3, activeUsers: 2, boards: 2, shared: 1, connections: 0, tables: 0, atTheirLimit: 0 })
    expect([used, copy]).toEqual([null, null])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('are still there when Cloudflare refuses one of them', async () => {
    const asked: { query: string; account: string; token: string | null }[] = []
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(fetch).mockImplementation(async (address, init) => {
      expect(address).toBe('https://api.cloudflare.com/client/v4/graphql')
      const { query, variables } = JSON.parse(init!.body as string) as { query: string; variables: { account: string } }
      asked.push({ query, account: variables.account, token: new Headers(init!.headers).get('Authorization') })
      const rows = query.includes('workersInvocations') ? [{ sum: { requests: 40 } }, { sum: { requests: 2 } }]
        : query.includes('rowsRead') ? [] : null
      return Response.json(rows ? { data: { viewer: { accounts: [{ rows }] } }, errors: null } : { data: null, errors: [{ message: 'not allowed' }] })
    })
    server.env.STATS_TOKEN = 'only-reads'
    try {
      expect((await numbers()).used).toEqual([{ name: 'requests', used: 42 }, { name: 'rowsRead', used: 0 }])
    } finally {
      delete server.env.STATS_TOKEN
      vi.restoreAllMocks()
    }
    expect(asked).toHaveLength(5)
    expect(new Set(asked.map(({ account, token }) => `${account} ${token}`))).toEqual(new Set(['our-account Bearer only-reads']))
  })
})

describe('the storage', () => {
  type Answer = { databaseBytes: number; fileBytes: number | string; accounts: { id: string; uid: string; name: string; database: number; files: number }[]; hasMore: boolean }
  const storage = async () => (await call('root', 'GET', '/api/admin/storage')).data as unknown as Answer
  /** An account with one board and one table of these sizes. */
  const keep = async (name: string, database: number, files: number) => {
    await put(name, 'one', 0, 's', 'x')
    const id = await accountOf(name)
    await server.db.prepare('UPDATE boards SET bytes = ? WHERE owner = ?').bind(database, id).run()
    if (files > 0) await server.db.prepare("INSERT INTO tables (owner, hash, file, size, stored_at) VALUES (?, 'h', 'f', ?, 1)").bind(id, files).run()
    return id
  }

  it('says how large the database is, and lists all accounts, first those that use most of the one or the other', async () => {
    // 20 times more files than database are the same part of what is free
    const ada = await keep('ada', 1000, 5000)
    const eve = await keep('eve', 10, 30_000)
    await share('eve', 'one')
    const shared = (await server.db.prepare('SELECT bytes FROM shares').first<number>('bytes'))!
    expect(shared).toBeGreaterThan(0)
    const { databaseBytes, fileBytes, accounts, hasMore } = await storage()
    expect(databaseBytes).toBeGreaterThan(10_000)
    expect(fileBytes).toBe('no-token')
    expect(accounts).toEqual([
      { id: eve, uid: 'eve', name: 'eve', database: expect.any(Number), files: 30_000 + shared }, { id: ada, uid: 'ada', name: 'ada', database: 1000, files: 5000 },
      // Nothing saved yet
      { id: await accountOf('root'), uid: 'root', name: 'root', database: 0, files: 0 },
    ])
    expect(hasMore).toBe(false)
    expect(await listKept(server.db, 2)).toMatchObject({ accounts: [{ uid: 'eve' }, { uid: 'ada' }], hasMore: true })
  })

  it('has the files from Cloudflare, or says that it did not answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let isBroken = false
    vi.mocked(fetch).mockImplementation(async (_, init) => {
      expect((JSON.parse(init!.body as string) as { query: string }).query).toContain('r2StorageAdaptiveGroups')
      if (isBroken) return new Response('Oops', { status: 500 })
      return Response.json({ data: { viewer: { accounts: [{ rows: [{ max: { payloadSize: 1000, metadataSize: 10 } }, { max: { payloadSize: 500, metadataSize: 5 } }] }] } } })
    })
    server.env.STATS_TOKEN = 'only-reads'
    try {
      expect((await storage()).fileBytes).toBe(1515)
      isBroken = true
      expect(await storage()).toMatchObject({ fileBytes: 'no-answer', databaseBytes: expect.any(Number) })
    } finally {
      delete server.env.STATS_TOKEN
      vi.restoreAllMocks()
    }
  })

  it('reads as many rows as docs/costs.md says', async () => {
    await put('ada', 'zero', 0, 's', 'x')
    const id = await accountOf('ada')
    await server.db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
      INSERT INTO boards (owner, id, title, version, content_version, session, created_at, updated_at, bytes) SELECT ?, 'b' || i, '', 1, 1, 's', 1, 1, 10 FROM n`).bind(id).run()
    await server.db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
      INSERT INTO users (id, firebase_uid, name, adult_confirmed_at, created_at) SELECT 'u' || i, 'f' || i, 'x', 1, 1 FROM n`).run()
    const { rowsRead, rowsWritten } = await server.costOf(storage)
    // One for each board, two for each account, and some for who asks
    expect(rowsRead).toBeLessThanOrEqual(301 + 2 * 203 + 15)
    expect(rowsWritten).toBe(0)
  })
})

describe('an administrator', () => {
  it('sees what waits, and approves only what is still the same', async () => {
    const { link } = await share('ada', 'one', 'public', 'Nice')
    await share('ada', 'two')
    const { boards: [first, ...others] } = await state()
    expect(first).toMatchObject({ link, title: 'Nice', ownerName: 'ada', review: 'waiting' })
    expect(others).toEqual([])
    // The owner puts something else there while the administrator looks at it
    await call('ada', 'PUT', `/api/boards/one/share${askFor('public')}`, await shareOf('evil'))
    expect((await decide(link, 'approved', first.files)).status).toBe(404)
    expect((await decide(link, 'approved', (await state()).boards[0].files)).status).toBe(200)
    expect((await state()).boards).toEqual([])
  })

  it('hides a board, and the owner cannot bring it back or forget it', async () => {
    const { link } = await share('ada', 'one', 'public')
    expect((await decide(link, 'hidden', 'whatever it is now')).status).toBe(200)
    expect(await status(link)).toBe(404)
    for (const [method, path, body] of [
      ['PUT', `/api/boards/one/share${askFor('link')}`, await shareOf('x')], ['PATCH', '/api/boards/one/share', '{"visibility":"link"}'],
      ['PATCH', '/api/boards/one/share', '{"isNewLink":true}'], ['DELETE', '/api/boards/one/share', undefined],
    ] as const) expect((await call('ada', method, path, body)).data.error?.code).toBe('hidden')
    // It is still the board of the owner
    expect((await list()).boards).toHaveLength(1)
    expect((await decide(link, 'waiting', (await state()).boards[0].files)).status).toBe(200)
    expect(await status(link)).toBe(200)
  })

  it('blocks an account, whose boards are gone for visitors and not for the owner', async () => {
    const { link } = await share('ada', 'one')
    const id = await accountOf('ada')
    await call('root', 'PATCH', `/api/admin/accounts/${id}`, '{"isBlocked":true}')
    expect(await status(link)).toBe(404)
    expect((await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, await shareOf('x'))).data.error?.code).toBe('blocked')
    expect((await call('ada', 'GET', '/api/boards/one')).status).toBe(200)
    expect((await state()).blocked).toMatchObject([{ name: 'ada' }])
    await call('root', 'PATCH', `/api/admin/accounts/${id}`, '{"isBlocked":false}')
    expect(await status(link)).toBe(200)
  })

  it('keeps an account blocked that is deleted and made again, and nothing else of it', async () => {
    await share('ada', 'one')
    await call('root', 'PATCH', `/api/admin/accounts/${await accountOf('ada')}`, '{"isBlocked":true}')
    expect((await call('ada', 'DELETE', '/api/account')).status).toBe(200)
    expect((await server.db.prepare("SELECT email, name, picture FROM users WHERE firebase_uid = 'ada'").first())).toEqual({ email: null, name: '', picture: null })
    expect((await server.pictures.list()).objects).toEqual([])
    expect((await server.db.prepare('SELECT COUNT(*) AS count FROM boards').first('count'))).toBe(0)
    expect((await call('ada', 'POST', '/api/account', '{"isAdult":true,"name":"New"}')).data.error?.code).toBe('blocked')
    expect((await put('ada', 'two', 0, 's', 'x')).data.error?.code).toBe('blocked')
  })

  it('turns off everything that is public, and on again', async () => {
    const { link } = await share('ada', 'one', 'public')
    await decide(link, 'approved', (await state()).boards[0].files)
    await call('root', 'PATCH', '/api/admin', '{"isPublicOff":true}')
    expect((await state()).isPublicOff).toBe(true)
    expect(await status(link)).toBe(404)
    expect((await call(null, 'GET', `/s/${link}`)).status).toBe(404)
    expect((await call(null, 'GET', '/api/public/boards')).data.boards).toEqual([])
    expect((await call('ada', 'GET', '/api/boards/one')).status).toBe(200)
    await call('root', 'PATCH', '/api/admin', '{"isPublicOff":false}')
    expect(await status(link)).toBe(200)
  })
})
