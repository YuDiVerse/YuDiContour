import { describe, expect, it } from 'vitest'
import { packContent } from '../../src/core/board/content'
import { boardRoutes } from '../../worker/boards'
import { askFor, call, codeOf, contentOf, patch, picture, put, server, shareOf } from './boardCalls'

/** Who may do what with a board. */

/** All of them. Each one is asked for a board of Ada that has a picture and an older version, and that is shared. */
const ROUTES: readonly (readonly [method: string, path: string, body: () => Promise<string | Uint8Array<ArrayBuffer> | undefined>, works: number])[] = [
  ['GET', '/api/boards', async () => undefined, 200],
  ['GET', '/api/boards/one', async () => undefined, 200],
  ['PUT', '/api/boards/one?base=SECOND&session=s3', () => packContent(contentOf('one', 'third')), 200],
  ['PATCH', '/api/boards/one', async () => '{"folder":"Maths"}', 200],
  ['PATCH', '/api/boards/one', async () => '{"isDeleted":true}', 200],
  ['PATCH', '/api/boards/one', async () => '{"isDeleted":false}', 200],
  ['GET', '/api/boards/one/versions', async () => undefined, 200],
  ['GET', '/api/boards/one/versions/FIRST', async () => undefined, 200],
  ['GET', '/api/boards/one/picture', async () => undefined, 200],
  ['PUT', '/api/boards/one/picture', async () => picture(), 200],
  ['DELETE', '/api/boards/one', async () => undefined, 200],
  ['PUT', `/api/boards/one/share${askFor('public')}`, () => shareOf('new'), 200],
  ['PATCH', '/api/boards/one/share', async () => '{"visibility":"public"}', 200],
  ['PATCH', '/api/boards/one/share', async () => '{"isNewLink":true}', 200],
  ['DELETE', '/api/boards/one/share', async () => undefined, 200],
]

it('tries every route that there is', () => {
  const tried = ROUTES.map(([method, path]) => `${method} ${path.replace(/\?.*/, '').replace('/api/boards', '').replace('/one', '/:id').replace('/FIRST', '/:version') || '/'}`)
  const real = boardRoutes().routes.filter(({ method }) => method !== 'ALL').map(({ method, path }) => `${method} ${path}`)
  expect([...new Set(tried)].sort()).toEqual([...new Set(real)].sort())
})

describe('who may use a board', () => {
  const prepare = async (method: string, pattern: string) => {
    const { data: { version } } = await put('ada', 'one', 0, 's1', 'first')
    await put('ada', 'one', 1, 's2', 'second')
    await call('ada', 'PUT', '/api/boards/one/picture', picture())
    await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, await shareOf('shared'))
    if (method === 'DELETE' && !pattern.endsWith('/share')) await patch('ada', 'one', { isDeleted: true })
    return (path: string) => path.replace('FIRST', `${version}`).replace('SECOND', `${version + 1}`)
  }
  const everything = async () => JSON.stringify([
    (await server.db.prepare('SELECT * FROM boards ORDER BY owner, id').all()).results,
    (await server.db.prepare('SELECT * FROM board_content ORDER BY owner, board, version').all()).results,
    (await server.db.prepare('SELECT * FROM shares ORDER BY owner, board').all()).results,
    (await server.pictures.list()).objects.map(({ key, etag }) => [key, etag]),
  ])

  it.each(ROUTES)('%s %s: signed out gives 401, another user finds nothing, and the owner succeeds', async (method, pattern, body, works) => {
    const path = (await prepare(method, pattern))(pattern)
    const before = await everything()
    expect(await call(null, method, path, await body())).toMatchObject({ status: 401, data: { error: { code: 'signed-out' } } })
    const other = await call('eve', method, path, await body())
    if (path === '/api/boards') expect(other).toMatchObject({ status: 200, data: { boards: [], next: null } })
    else expect(other).toMatchObject({ status: 404, data: { error: { code: 'not-found' } } })
    // The same answer as for a board that nobody has
    if (path !== '/api/boards' && (method !== 'PUT' || path.includes('/share'))) expect(await call('eve', method, path.replace('one', 'none'), await body())).toMatchObject({ status: other.status, data: other.data })
    expect(await everything()).toBe(before)
    expect((await call('ada', method, path, await body())).status).toBe(works)
  })

  it('lets two users have a board with the same id, and neither can see the other one', async () => {
    await put('ada', 'one', 0, 's', 'of ada')
    expect((await put('eve', 'one', 0, 's', 'of eve')).status).toBe(201)
    expect(await codeOf('one')).toBe('of ada')
  })

  it('lets a blocked user read and nothing else, and needs an account', async () => {
    await put('ada', 'one', 0, 's', 'first')
    await server.db.exec("UPDATE users SET blocked_at = 1 WHERE firebase_uid = 'ada'")
    expect((await call('ada', 'GET', '/api/boards/one')).status).toBe(200)
    expect((await put('ada', 'one', 1, 's', 'more')).data.error?.code).toBe('blocked')
    await server.db.exec('DELETE FROM users')
    expect((await call('ada', 'GET', '/api/boards')).data.error?.code).toBe('no-account')
  })
})
