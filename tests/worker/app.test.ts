import { readFileSync } from 'node:fs'
import type { D1Database } from '@cloudflare/workers-types'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import { createApp, visitorOf } from '../../worker/app'
import { checkToken } from '../../worker/token'
import { goodClaims, newKeys, only, PROJECT, sign } from './tokens'

/** The API with the real database engine of Cloudflare and tokens that are really signed. Only Firebase is a stand-in. */

let platform: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>
let db: D1Database
let keys: CryptoKeyPair
beforeAll(async () => {
  platform = await getPlatformProxy({ configPath: 'worker/wrangler.local.jsonc', persist: false })
  db = platform.env.DB
  const sql = readFileSync('worker/migrations/0001_users.sql', 'utf8').replace(/--.*$/gm, '').replace(/\s+/g, ' ')
  await db.exec(sql.trim())
  keys = await newKeys()
}, 60_000)
afterAll(() => platform?.dispose())

const limits = { visitor: true, user: true }
const firebase = vi.fn<(action: string) => Response>()
beforeEach(async () => {
  await db.exec('DELETE FROM users')
  Object.assign(limits, { visitor: true, user: true })
  firebase.mockReset().mockImplementation(() => Response.json({}))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    expect(address).toMatch(/^https:\/\/firebase\.test\/v1\/accounts:(lookup|delete)\?key=public$/)
    return firebase(/:(\w+)\?/.exec(address)![1])
  }))
  return () => { vi.unstubAllGlobals(); vi.restoreAllMocks() }
})

const seconds = () => Math.floor(Date.now() / 1000)
const tokenOf = (sub: string, change: object = {}) => sign(keys, { ...goodClaims(seconds()), sub, email: `${sub}@example.com`, picture: `https://example.com/${sub}.png`, ...change })
const app = createApp({ firebase: 'https://firebase.test', readToken: (token, project) => checkToken(token, project, only(keys)) })

async function call(method: string, path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) {
  const env = {
    DB: db, FIREBASE_PROJECT: PROJECT, FIREBASE_KEY: 'public',
    VISITOR_LIMIT: { limit: async () => ({ success: limits.visitor }) }, USER_LIMIT: { limit: async () => ({ success: limits.user }) },
  }
  const answer = await app.fetch(new Request(`https://contour.test${path}`, {
    method, headers: { ...token !== null && { Authorization: `Bearer ${token}` }, ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  }), env)
  return { status: answer.status, body: await answer.json() as Record<string, unknown> & { error?: { code: string } }, headers: answer.headers }
}
const make = async (sub: string) => call('POST', '/api/account', await tokenOf(sub), { isAdult: true, name: sub })
const rows = async () => (await db.prepare('SELECT firebase_uid AS uid, name, email FROM users ORDER BY uid').all()).results

const ROUTES = [['GET', '/api/account'], ['POST', '/api/account'], ['PATCH', '/api/account'], ['GET', '/api/account/data'], ['DELETE', '/api/account']] as const

describe('an account', () => {
  it('is made with the confirmation of age, and not without it', async () => {
    const token = await tokenOf('ada')
    expect((await call('GET', '/api/account', token)).body.error?.code).toBe('no-account')
    for (const isAdult of [undefined, false, 'true', 1]) {
      expect(await call('POST', '/api/account', token, { name: 'Ada', isAdult })).toMatchObject({ status: 403, body: { error: { code: 'not-adult' } } })
    }
    expect(await rows()).toEqual([])

    const before = Date.now()
    expect(await call('POST', '/api/account', token, { name: '  Ada ', isAdult: true })).toMatchObject({ status: 201, body: { name: 'Ada', email: 'ada@example.com', maxBoards: 200 } })
    const confirmed = await db.prepare('SELECT adult_confirmed_at AS at FROM users').first<number>('at')
    expect(confirmed).toBeGreaterThanOrEqual(before)
    expect((await call('GET', '/api/account', token)).body).toMatchObject({ name: 'Ada' })
  })

  it('is made once, also when two tabs ask at the same time', async () => {
    const answers = await Promise.all([make('ada'), make('ada'), make('ada')])
    expect(new Set(answers.map(({ body }) => body.id)).size).toBe(1)
    expect(await rows()).toHaveLength(1)
  })

  it('takes who it is for from the token, and never from the request', async () => {
    await make('ada')
    const eve = await tokenOf('eve')
    await call('POST', '/api/account?uid=ada', eve, { isAdult: true, name: 'Eve', uid: 'ada', firebase_uid: 'ada', id: 'ada', email: 'ada@example.com', maxBoards: 9999 })
    expect(await rows()).toEqual([{ uid: 'ada', name: 'ada', email: 'ada@example.com' }, { uid: 'eve', name: 'Eve', email: 'eve@example.com' }])
    expect((await call('GET', '/api/account', eve)).body.maxBoards).toBe(200)
  })

  it('is out of reach for another user', async () => {
    await make('ada')
    await make('eve')
    const eve = await tokenOf('eve')
    await call('PATCH', '/api/account', eve, { name: 'Changed' })
    expect(JSON.stringify((await call('GET', '/api/account/data', eve)).body)).not.toContain('ada')
    expect((await call('DELETE', '/api/account', eve)).status).toBe(200)
    expect(await rows()).toEqual([{ uid: 'ada', name: 'ada', email: 'ada@example.com' }])
  })

  it.each(['', '   ', 'a'.repeat(61), '\u0000\u202e', 7, null, undefined])('refuses the name %j', async name => {
    expect(await call('POST', '/api/account', await tokenOf('ada'), { isAdult: true, name })).toMatchObject({ status: 400, body: { error: { code: 'bad-request' } } })
  })

  it('keeps a name as text, whatever it looks like', async () => {
    const name = "<img src=x>'); DROP TABLE users;--"
    await make('ada')
    expect((await call('PATCH', '/api/account', await tokenOf('ada'), { name })).body.name).toBe(name)
    expect(await rows()).toHaveLength(1)
  })

  it('follows the email of the sign-in', async () => {
    await make('ada')
    expect((await call('GET', '/api/account', await tokenOf('ada', { email: 'new@example.com' }))).body.email).toBe('new@example.com')
    expect(await rows()).toMatchObject([{ email: 'new@example.com' }])
  })

  it('gives all of its data to its user', async () => {
    const { body: { id } } = await make('ada')
    const { body } = await call('GET', '/api/account/data', await tokenOf('ada'))
    const columns = (await db.prepare('SELECT * FROM users').first())!
    expect(body.account).toMatchObject({ id, firebaseId: 'ada', name: 'ada', email: 'ada@example.com', picture: 'https://example.com/ada.png' })
    expect(Object.keys(body.account as object)).toHaveLength(Object.keys(columns).length)
  })
})

describe('deleting an account', () => {
  it('removes every row and the Firebase user', async () => {
    await make('ada')
    firebase.mockClear()
    expect(await call('DELETE', '/api/account', await tokenOf('ada'))).toMatchObject({ status: 200, body: { isDeleted: true } })
    expect(await rows()).toEqual([])
    expect(firebase.mock.calls).toEqual([['delete']])
  })

  it('needs a sign-in of the last five minutes', async () => {
    await make('ada')
    expect((await call('DELETE', '/api/account', await tokenOf('ada', { auth_time: seconds() - 301 }))).body.error?.code).toBe('sign-in-again')
    expect(await rows()).toHaveLength(1)
  })

  it('can be tried again when Firebase did not answer', async () => {
    await make('ada')
    firebase.mockImplementation(() => new Response('', { status: 502 }))
    expect(await call('DELETE', '/api/account', await tokenOf('ada'))).toMatchObject({ status: 503, body: { error: { code: 'unavailable' } } })
    firebase.mockImplementation(() => Response.json({}))
    expect((await call('DELETE', '/api/account', await tokenOf('ada'))).status).toBe(200)
  })

  it.each([['TOKEN_EXPIRED', 'signed-out'], ['USER_DISABLED', 'blocked'], ['CREDENTIAL_TOO_OLD_LOGIN_AGAIN : x', 'sign-in-again'], ['QUOTA', 'unavailable']])('does not say that it worked when Firebase answers %s', async (message, code) => {
    await make('ada')
    firebase.mockImplementation(() => Response.json({ error: { message } }, { status: 400 }))
    expect((await call('DELETE', '/api/account', await tokenOf('ada'))).body).toMatchObject({ error: { code } })
  })

  it('works when the Firebase user is gone already, and an old token cannot bring the account back', async () => {
    await make('ada')
    firebase.mockImplementation(() => Response.json({ error: { message: 'USER_NOT_FOUND' } }, { status: 400 }))
    expect((await call('DELETE', '/api/account', await tokenOf('ada'))).status).toBe(200)
    expect((await make('ada')).body.error?.code).toBe('signed-out')
    expect(await rows()).toEqual([])
  })
})

describe('every address of the API', () => {
  it.each(ROUTES)('%s %s refuses who is not signed in', async (method, path) => {
    const expired = await tokenOf('ada', { exp: seconds() - 1 })
    const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${expired.split('.')[1]}.`
    for (const token of [null, '', 'x', expired, unsigned, await sign(await newKeys(), { ...goodClaims(seconds()) })]) {
      expect(await call(method, path, token, method === 'GET' ? undefined : { isAdult: true, name: 'Ada' })).toMatchObject({ status: 401, body: { error: { code: 'signed-out' } } })
    }
    expect(await rows()).toEqual([])
  })

  it.each(ROUTES.slice(0, 3))('%s %s refuses a blocked user', async (method, path) => {
    await make('ada')
    await db.exec('UPDATE users SET blocked_at = 1')
    expect((await call(method, path, await tokenOf('ada'), method === 'GET' ? undefined : { isAdult: true, name: 'Ada' })).body.error?.code).toBe('blocked')
  })

  it('stops after too many requests of a visitor or of a user', async () => {
    limits.visitor = false
    expect(await call('GET', '/api/health', null)).toMatchObject({ status: 429, body: { error: { code: 'too-many' } } })
    Object.assign(limits, { visitor: true, user: false })
    expect((await call('GET', '/api/account', await tokenOf('ada'))).status).toBe(429)
  })

  it('refuses a body that is too large, also when its length is hidden', async () => {
    const token = await tokenOf('ada')
    expect((await call('POST', '/api/account', token, { isAdult: true, name: 'a'.repeat(5000) })).status).toBe(413)
    const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(5000)); controller.close() } })
    const request = new Request('https://contour.test/api/account', { method: 'POST', body: stream, headers: { Authorization: `Bearer ${token}` }, duplex: 'half' } as RequestInit)
    const always = { limit: async () => ({ success: true }) }
    expect((await app.fetch(request, { DB: db, FIREBASE_PROJECT: PROJECT, FIREBASE_KEY: 'public', VISITOR_LIMIT: always, USER_LIMIT: always })).status).toBe(413)
  })

  it.each(['', '[1]', 'null', '{"name":', '"text"'])('refuses the body %j', async text => {
    expect((await call('POST', '/api/account', await tokenOf('ada'), text)).body.error?.code).toBe('bad-request')
  })

  it('says nothing about the inside when something breaks', async () => {
    const answer = await createApp({ firebase: '', readToken: () => { throw new Error('secret detail of table users') } }).fetch(
      new Request('https://contour.test/api/account', { headers: { Authorization: 'Bearer x' } }),
      { DB: db, FIREBASE_PROJECT: PROJECT, FIREBASE_KEY: '', VISITOR_LIMIT: { limit: async () => ({ success: true }) }, USER_LIMIT: { limit: async () => ({ success: true }) } })
    expect(answer.status).toBe(500)
    expect(await answer.text()).toBe('{"error":{"code":"internal","message":"Something went wrong on our side"}}')
  })

  it('is never kept in a cache, opens to no other site and sets no cookie', async () => {
    for (const [path, status] of [['/api/health', 200], ['/api/nothing', 404], ['/api/account', 401]] as const) {
      const { headers, ...answer } = await call('GET', path, null, undefined, { Origin: 'https://evil.example' })
      expect(answer.status).toBe(status)
      expect(headers.get('Cache-Control')).toBe('no-store')
      expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
      expect(headers.get('Access-Control-Allow-Origin')).toBeNull()
      expect(headers.get('Set-Cookie')).toBeNull()
    }
  })
})

it.each([
  ['203.0.113.7', '203.0.113.7'],
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
  ['2001:0DB8:0001:0002::9', '2001:db8:1:2'],
  ['2001:db8::1', '2001:db8:0:0'],
  ['::1', '0:0:0:0'],
])('counts %s as %s, so that one home is one visitor', (address, visitor) => {
  expect(visitorOf(address)).toBe(visitor)
})
