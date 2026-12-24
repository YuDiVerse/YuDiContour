import { createHash, randomBytes } from 'node:crypto'
import { vi } from 'vitest'
import { call, server } from './boardCalls'

/** An app that connects with OAuth, as Claude does, and then asks the MCP server. */

export const APP = 'https://contour.test'
export const CLIENT = 'https://claude.test/oauth/client.json'
const BACK = 'https://claude.test/callback'

/** What stands at the address of the app. */
export const about = (change: object = {}) => ({
  client_id: CLIENT, client_name: 'Claude', redirect_uris: [BACK, 'http://localhost/callback'], token_endpoint_auth_method: 'none',
  grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], ...change,
})

/** From now on the address of the app answers with this. */
export function publish(document: object | null = about()): void {
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url !== CLIENT) return Response.json({})
    const answer = document ? Response.json(document, { headers: { 'Cache-Control': 'no-store' } }) : new Response(null, { status: 404 })
    Object.defineProperty(answer, 'url', { value: url })
    return answer
  }))
}

export function newQuestion(change: Record<string, string | undefined> = {}) {
  const verifier = randomBytes(32).toString('base64url')
  const all = {
    response_type: 'code', client_id: CLIENT, redirect_uri: BACK, scope: 'boards:read boards:write', state: 'st&te', resource: `${APP}/mcp`,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...change,
  }
  return { verifier, query: new URLSearchParams(Object.entries(all).filter((pair): pair is [string, string] => pair[1] !== undefined)).toString() }
}

export const answer = (who: string | null, query: string, isAllowed = true, canWrite = true) =>
  call(who, 'POST', '/api/connections', JSON.stringify({ query, isAllowed, canWrite }))

export interface Tokens { access_token: string; refresh_token: string; scope: string; expires_in: number }
export async function askToken(fields: Record<string, string>) {
  const got = await server.fetch(new Request(`${APP}/oauth/token`, { method: 'POST', body: new URLSearchParams({ client_id: CLIENT, ...fields }) }))
  const text = await got.text()
  return { status: got.status, data: (text ? JSON.parse(text) : {}) as Tokens & { error?: string } }
}
export const refresh = (refresh_token: string) => askToken({ grant_type: 'refresh_token', refresh_token })

/** The user signs in and says yes, and the app gets its tokens. */
export async function connect(who = 'ada', canWrite = true): Promise<Tokens> {
  publish()
  const { verifier, query } = newQuestion()
  const { goTo } = (await answer(who, query, true, canWrite)).data as { goTo?: string }
  const code = new URL(goTo!).searchParams.get('code')!
  return (await askToken({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: BACK })).data
}

export const connectionsOf = async (who = 'ada') => (await call(who, 'GET', '/api/connections')).data.connections as unknown as { id: string; name: string; client: string; canWrite: boolean; usedAt: number }[]

export async function ask(token: string | null, method: string, params: object = {}, headers: Record<string, string> = {}) {
  const got = await server.fetch(new Request(`${APP}/mcp`, {
    method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...token !== null && { Authorization: `Bearer ${token}` }, ...headers },
  }))
  const text = await got.text()
  // An older client can get the same answer as a stream of one event
  const json = /^data: (.+)$/m.exec(text)?.[1] ?? text
  return { status: got.status, headers: got.headers, data: (json.startsWith('{') ? JSON.parse(json) : {}) as { result?: Record<string, never>; error?: { code: number; message: string } } }
}

export interface ToolAnswer { isError?: boolean; content: { text: string }[]; structuredContent: Record<string, never> }
export async function runTool(token: string, name: string, input: object = {}) {
  const { status, data } = await ask(token, 'tools/call', { name, arguments: input })
  const result = data.result as unknown as ToolAnswer | undefined
  return { status, isError: result ? result.isError ?? false : true, text: result?.content[0].text ?? data.error?.message ?? '', data: (result?.structuredContent ?? {}) as Record<string, never> }
}
