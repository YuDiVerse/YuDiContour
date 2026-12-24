import { afterEach, describe, expect, it, vi } from 'vitest'
import { OAuthAuthorizationServer } from '@cloudflare/workers-oauth-provider'
import { about, answer, APP, ask, askToken, CLIENT, connect, connectionsOf, newQuestion, publish, refresh, runTool } from './connecting'
import { call, server } from './boardCalls'

afterEach(() => { vi.useRealTimers() })

const HOUR = 3600 * 1000
const storedFor = async (token: string) => (await server.tokens.list()).keys.map(({ name }) => name).filter(name => name.includes(token.split(':')[0]))
const usedAtNow = () => server.db.prepare('SELECT used_at FROM connections').first<number>('used_at')

describe('what an app finds at first', () => {
  it('is where to sign in, from the answer without a token', async () => {
    const { status, headers } = await ask(null, 'tools/list')
    expect(status).toBe(401)
    expect(headers.get('WWW-Authenticate')).toContain(`resource_metadata="${APP}/.well-known/oauth-protected-resource/mcp"`)
    expect(headers.get('WWW-Authenticate')).toContain('scope="boards:read boards:write"')
    const read = async (path: string) => (await call(null, 'GET', path)).data
    expect(await read('/.well-known/oauth-protected-resource/mcp')).toMatchObject({ resource: `${APP}/mcp`, authorization_servers: [APP] })
    const metadata = await read('/.well-known/oauth-authorization-server')
    expect(metadata).toMatchObject({
      issuer: APP, authorization_endpoint: `${APP}/authorize`, token_endpoint: `${APP}/oauth/token`,
      client_id_metadata_document_supported: true, code_challenge_methods_supported: ['S256'], scopes_supported: ['boards:read', 'boards:write'],
    })
    // Claude only uses the address of its document when this is there too
    expect(metadata.token_endpoint_auth_methods_supported).toEqual(['none'])
    expect(metadata).not.toHaveProperty('registration_endpoint')
  })
})

describe('the question of an app', () => {
  it('is shown with what was checked about it', async () => {
    publish(about({ client_name: '  Cla\u202eude\n ' }))
    const { data } = await call('ada', 'GET', `/api/connections/request?${newQuestion().query}`)
    expect(data).toEqual({ name: 'Claude', domain: 'claude.test', host: 'claude.test', isLocal: false, wantsToWrite: true })
    const local = await call('ada', 'GET', `/api/connections/request?${newQuestion({ redirect_uri: 'http://localhost:5123/callback', scope: 'boards:read' }).query}`)
    expect(local.data).toMatchObject({ host: 'localhost', isLocal: true, wantsToWrite: false })
  })

  it('needs an account', async () => {
    publish()
    expect((await call(null, 'GET', `/api/connections/request?${newQuestion().query}`)).status).toBe(401)
    expect((await answer(null, newQuestion().query)).status).toBe(401)
  })

  it('that leads to another address is refused, without a way to go there', async () => {
    publish()
    for (const redirect_uri of ['https://evil.test/callback', 'javascript:alert(1)', undefined]) {
      const { status, data } = await answer('ada', newQuestion({ redirect_uri }).query)
      expect([status, data.error]).toEqual([400, { code: 'app-mistake', message: expect.any(String) }])
    }
  })

  it.each([['another server', { resource: 'https://other.test/mcp' }], ['no proof for the code', { code_challenge: undefined }], ['another way', { response_type: 'token' }]])('with %s can only go back', async (_, change) => {
    publish()
    const { status, data } = await answer('ada', newQuestion(change).query)
    expect(status).toBe(400)
    expect(new URL((data.error as unknown as { back: string }).back).searchParams.get('error')).toBeTruthy()
  })

  it('from an app that does not say who it is is refused', async () => {
    publish(null)
    expect((await answer('ada', newQuestion().query)).data.error?.code).toBe('app-unknown')
    publish(about({ client_id: 'https://other.test/client.json' }))
    expect((await answer('ada', newQuestion().query)).data.error?.code).toBe('app-unknown')
    expect((await answer('ada', newQuestion({ client_id: 'made-up' }).query)).data.error?.code).toBe('app-mistake')
  })

  it('from an app that needs a key of its own is refused, and one that can do without is not', async () => {
    const { publicKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
    const jwks = { keys: [{ ...await crypto.subtle.exportKey('jwk', publicKey), kid: 'one', alg: 'ES256', use: 'sig', key_ops: ['verify'] }] }
    const { writes } = server.inTokens
    publish(about({ token_endpoint_auth_method: 'private_key_jwt', jwks }))
    expect((await answer('ada', newQuestion().query)).data.error?.code).toBe('app-unknown')
    expect(server.inTokens.writes).toBe(writes)
    publish(about({ token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'], jwks }))
    expect((await answer('ada', newQuestion().query)).status).toBe(200)
  })

  it('can be answered with no', async () => {
    publish()
    const { goTo } = (await answer('ada', newQuestion().query, false)).data as { goTo?: string }
    const { searchParams } = new URL(goTo!)
    expect([searchParams.get('error'), searchParams.get('state'), searchParams.get('iss')]).toEqual(['access_denied', 'st&te', APP])
    expect(await connectionsOf()).toEqual([])
  })
})

describe('a connection', () => {
  it('works with its token and with the next one', async () => {
    const first = await connect()
    expect(first).toMatchObject({ scope: 'boards:read boards:write', expires_in: 8 * 3600 })
    expect(await connectionsOf()).toMatchObject([{ name: 'Claude', client: CLIENT, canWrite: true }])
    expect((await runTool(first.access_token, 'list_boards')).isError).toBe(false)
    const { data: next } = await refresh(first.refresh_token)
    expect((await runTool(next.access_token, 'list_boards')).isError).toBe(false)
    expect(await connectionsOf()).toHaveLength(1)
    // The list belongs to the user
    expect(await connectionsOf('eve')).toEqual([])
  })

  it('that only reads cannot write, and says which permission is missing', async () => {
    const { access_token, scope } = await connect('ada', false)
    expect(scope).toBe('boards:read')
    expect((await runTool(access_token, 'list_boards')).isError).toBe(false)
    const { status, headers } = await ask(access_token, 'tools/call', { name: 'create_board', arguments: { name: 'New', frames: [] } })
    expect(status).toBe(403)
    expect(headers.get('WWW-Authenticate')).toMatch(/insufficient_scope.*boards:write/)
    expect((await runTool(access_token, 'list_boards')).data.boards).toEqual([])
  })

  it('comes about when the storage of the tokens was busy at first', async () => {
    publish()
    const { verifier, query } = newQuestion()
    const { goTo } = (await answer('ada', query)).data as { goTo?: string }
    const exchange = () => askToken({ grant_type: 'authorization_code', code: new URL(goTo!).searchParams.get('code')!, code_verifier: verifier, redirect_uri: 'https://claude.test/callback' })
    vi.spyOn(server.env.OAUTH_KV, 'put').mockRejectedValueOnce(new Error('KV PUT failed: 429 Too Many Requests'))
    expect((await exchange()).status).toBe(429)
    const { status, data } = await exchange()
    expect(status).toBe(200)
    expect((await runTool(data.access_token, 'list_boards')).status).toBe(200)
    expect(await connectionsOf()).toHaveLength(1)
  })

  it('ends at once when the user disconnects it, also for a new token', async () => {
    const { access_token, refresh_token } = await connect()
    const [{ id }] = await connectionsOf()
    expect((await call('eve', 'DELETE', `/api/connections/${id}`)).status).toBe(404)
    expect((await runTool(access_token, 'list_boards')).status).toBe(200)
    expect((await call('ada', 'DELETE', `/api/connections/${id}`)).status).toBe(200)
    expect((await runTool(access_token, 'list_boards')).status).toBe(401)
    expect(await refresh(refresh_token)).toMatchObject({ status: 400, data: { error: 'invalid_grant' } })
    expect(await storedFor(access_token)).toEqual([])
  })

  it('ends at once even while the store of the tokens still has them', async () => {
    const { access_token, refresh_token } = await connect()
    // As KV does it, which can answer from a cache for a minute
    await server.db.exec('DELETE FROM connections')
    expect((await runTool(access_token, 'list_boards')).status).toBe(401)
    expect((await refresh(refresh_token)).data.error).toBe('invalid_grant')
  })

  it('ends when the app gives its token back', async () => {
    const { refresh_token } = await connect()
    expect((await askToken({ token: refresh_token, token_type_hint: 'refresh_token' })).status).toBe(200)
    expect(await connectionsOf()).toEqual([])
  })

  it('stays when somebody only claims to give a token back', async () => {
    const { access_token } = await connect()
    const [owner, id] = access_token.split(':')
    await askToken({ token: `${owner}:${id}:made-up` })
    expect(await connectionsOf()).toHaveLength(1)
  })

  it('ends for a blocked user, and with the account', async () => {
    const { access_token } = await connect()
    await server.db.exec("UPDATE users SET blocked_at = 1 WHERE firebase_uid = 'ada'")
    expect((await runTool(access_token, 'list_boards')).status).toBe(401)
    await server.db.exec("UPDATE users SET blocked_at = NULL WHERE firebase_uid = 'ada'")
    expect((await runTool(access_token, 'list_boards')).status).toBe(200)
    expect((await call('ada', 'DELETE', '/api/account')).status).toBe(200)
    expect((await runTool(access_token, 'list_boards')).status).toBe(401)
    expect(await storedFor(access_token)).toEqual([])
  })

  it('goes after 31 days without use, and remembers a use once an hour', async () => {
    const { access_token } = await connect()
    const usedAt = (await usedAtNow())!
    vi.useFakeTimers({ now: usedAt + HOUR / 2, toFake: ['Date'] })
    await runTool(access_token, 'list_boards')
    expect(await usedAtNow()).toBe(usedAt)
    vi.setSystemTime(usedAt + HOUR)
    await runTool(access_token, 'list_boards')
    expect(await usedAtNow()).toBe(usedAt + HOUR)
    vi.setSystemTime(usedAt + HOUR + 30 * 24 * HOUR)
    await server.app.scheduled({} as never, server.env)
    expect((await server.db.prepare('SELECT COUNT(*) AS n FROM connections').first('n'))).toBe(1)
    vi.setSystemTime(usedAt + 2 * HOUR + 31 * 24 * HOUR)
    await server.app.scheduled({} as never, server.env)
    expect((await server.db.prepare('SELECT COUNT(*) AS n FROM connections').first('n'))).toBe(0)
  })

  it('is one of at most 20', async () => {
    const first = await connect()
    await server.db.exec('UPDATE connections SET used_at = 1')
    const owner = first.access_token.split(':')[0]
    for (let index = 0; index < 19; index++) await server.db.prepare("INSERT INTO connections VALUES (?, ?, 'c', 'n', 1, 5, 5)").bind(owner, `id${index}`).run()
    expect((await runTool(first.access_token, 'list_boards')).status).toBe(200)
    await server.db.exec("UPDATE connections SET used_at = 1 WHERE client <> 'c'")
    const last = await connect()
    expect(await connectionsOf()).toHaveLength(20)
    expect((await runTool(first.access_token, 'list_boards')).status).toBe(401)
    expect((await runTool(last.access_token, 'list_boards')).status).toBe(200)
  })

  it('cannot use up the storage of the tokens for everybody', async () => {
    const { refresh_token } = await connect()
    await server.db.exec('UPDATE token_counts SET count = 60')
    const before = server.inTokens.writes
    expect((await refresh(refresh_token)).status).toBe(429)
    publish()
    expect((await answer('ada', newQuestion().query)).data.error?.code).toBe('too-many-connections')
    expect(server.inTokens.writes).toBe(before)
    // Another user, and the next day
    expect((await connect('eve')).access_token).toBeTruthy()
    vi.useFakeTimers({ now: Date.now() + 24 * HOUR, toFake: ['Date'] })
    expect((await refresh(refresh_token)).status).toBe(200)
  })
})

describe('a token that is refused', () => {
  const refused = async (token: string) => {
    const { status, headers } = await ask(token, 'tools/list')
    expect(status).toBe(401)
    expect(headers.get('WWW-Authenticate')).toContain('invalid_token')
  }

  it('is one of Firebase', async () => {
    await refused(await server.tokenOf('ada'))
  })

  it('is one that is made up', async () => {
    const { access_token } = await connect()
    const [owner, id] = access_token.split(':')
    await refused(`${owner}:${id}:${'a'.repeat(32)}`)
    await refused('made-up')
  })

  it('is one that is for getting new tokens', async () => {
    await refused((await connect()).refresh_token)
  })

  it('is one that has expired', async () => {
    const { access_token } = await connect()
    vi.useFakeTimers({ now: Date.now() + 8 * HOUR - 60_000, toFake: ['Date'] })
    expect((await runTool(access_token, 'list_boards')).status).toBe(200)
    vi.setSystemTime(Date.now() + 2 * 60_000)
    await refused(access_token)
  })

  it('is one for another server, although it is in the same storage and its connection is there', async () => {
    const { access_token } = await connect()
    const [owner, connection] = access_token.split(':')
    const other = new OAuthAuthorizationServer<typeof server.env>({
      issuer: APP, resources: ['https://other.test/mcp', `${APP}/mcp`], scopesSupported: ['boards:read', 'boards:write'], clientIdMetadataDocumentEnabled: true, clientIdMetadataDocumentFallback: false,
    })
    const tokenFor = async (resource: string) => {
      const { verifier, query } = newQuestion({ resource })
      const api = other.getOAuthApi(server.env)
      const { redirectTo } = await api.completeAuthorization({ request: await api.parseAuthRequest(new Request(`${APP}/authorize?${query}`)), userId: owner, metadata: null, scope: ['boards:read'], props: { connection } })
      const body = new URLSearchParams({ client_id: CLIENT, grant_type: 'authorization_code', code: new URL(redirectTo).searchParams.get('code')!, code_verifier: verifier, redirect_uri: 'https://claude.test/callback' })
      const got = await other.fetch(new Request(`${APP}/oauth/token`, { method: 'POST', body }), server.env, {} as never)
      return ((await got.json()) as { access_token: string }).access_token
    }
    // The same way with our own address works, so the address is the reason
    expect((await runTool(await tokenFor(`${APP}/mcp`), 'list_boards')).status).toBe(200)
    await refused(await tokenFor('https://other.test/mcp'))
  })

  it('is one of the MCP server at the rest of the API', async () => {
    const { access_token } = await connect()
    for (const path of ['/api/account', '/api/boards', '/api/connections']) {
      const got = await server.fetch(new Request(`${APP}${path}`, { headers: { Authorization: `Bearer ${access_token}` } }))
      expect(got.status, path).toBe(401)
    }
  })
})

describe('the limits', () => {
  it('do not let a stranger write into the storage of the tokens', async () => {
    const { access_token } = await connect()
    const { writes, deletes, lists } = server.inTokens
    publish(null)
    await askToken({ grant_type: 'authorization_code', code: 'a:b:c', code_verifier: 'a'.repeat(43), redirect_uri: 'https://claude.test/callback' })
    publish()
    await askToken({ grant_type: 'authorization_code', code: 'a:b:c', code_verifier: 'a'.repeat(43), redirect_uri: 'https://claude.test/callback' })
    await refresh('a:b:c')
    await askToken({ token: 'a:b:c' })
    await askToken({ token: `${access_token}x` })
    expect((await askToken({ grant_type: 'refresh_token', refresh_token: 'a:b:c', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: 'a.b.c' })).status).toBe(401)
    await call(null, 'POST', '/oauth/register', JSON.stringify(about()))
    await ask('a:b:c', 'tools/list')
    expect(server.inTokens).toMatchObject({ writes, deletes, lists })
  })

  it('do not let a stranger send our server to an address', async () => {
    const { access_token, refresh_token } = await connect()
    vi.mocked(fetch).mockClear()
    const [owner, id] = access_token.split(':')
    for (const code of ['a:b:c', 'made-up', '']) await askToken({ grant_type: 'authorization_code', code })
    for (const client_id of ['https://victim.test/page', '']) {
      expect((await askToken({ grant_type: 'refresh_token', refresh_token, client_id })).status).toBe(400)
      expect((await askToken({ token: `${owner}:${id}:x`, client_id })).status).toBe(200)
    }
    const basic = { Authorization: `Basic ${btoa(`${encodeURIComponent('https://victim.test/page')}:x`)}` }
    expect((await server.fetch(new Request(`${APP}/oauth/token`, { method: 'POST', headers: basic, body: new URLSearchParams({ client_id: CLIENT, grant_type: 'refresh_token', refresh_token }) }))).status).toBe(401)
    expect((await server.fetch(new Request(`${APP}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: 'https://victim.test/page', grant_type: 'refresh_token', refresh_token }) }))).ok).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('stop too many requests, by address and by user', async () => {
    const { access_token } = await connect()
    server.limits.user = false
    expect((await ask(access_token, 'tools/list')).status).toBe(429)
    Object.assign(server.limits, { user: true, visitor: false })
    expect((await ask(access_token, 'tools/list')).status).toBe(200)
    server.limits.view = false
    expect((await ask(access_token, 'tools/list')).status).toBe(429)
  })

  it('refuse a page in a browser and a request that is too large', async () => {
    const { access_token } = await connect()
    expect((await ask(access_token, 'tools/list', {}, { Origin: 'https://evil.test' })).status).toBe(403)
    expect((await ask(access_token, 'tools/list', {}, { Origin: APP })).status).toBe(200)
    expect((await ask(access_token, 'tools/list', { text: 'a'.repeat(700_000) })).status).toBe(413)
  })
})

it('costs three writes to KV for a sign-in, two for a new token, and none for the work', async () => {
  const start = { ...server.inTokens }
  const since = () => Object.fromEntries(Object.entries(server.inTokens).map(([kind, count]) => [kind, count - start[kind as keyof typeof start]]))
  const { access_token, refresh_token } = await connect()
  const signIn = since()
  await refresh(refresh_token)
  const refreshed = since()
  await runTool(access_token, 'list_boards')
  const used = since()
  expect(signIn).toMatchObject({ reads: 2, writes: 3 })
  expect([refreshed.reads - signIn.reads, refreshed.writes - signIn.writes]).toEqual([2, 2])
  expect(used.writes).toBe(refreshed.writes)
  expect([used.lists, used.deletes]).toEqual([0, 0])
})
