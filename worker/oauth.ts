import type { ExecutionContext } from '@cloudflare/workers-types'
import { OAuthAuthorizationServer, OAuthError, OAuthResourceServer } from '@cloudflare/workers-oauth-provider'
import { Hono, type Context } from 'hono'
import type { Env } from './app'
import { Problem } from './errors'
import { SCOPES, type Caller } from './mcp/caller'
import { answerMcp } from './mcp/server'
import type { Bindings } from './platform/bindings'
import { addConnection, countToken, findConnected, removeConnection } from './platform/connections'

/**
 * OAuth for the MCP server: who may use the boards of somebody else's account. The library of Cloudflare makes and checks the
 * tokens and keeps them in KV. A token is only worth something as long as its connection is in the database.
 */

/** Long, because each new token is two writes to KV. A disconnected app stops at once all the same. */
const ACCESS_SECONDS = 8 * 3600
/** An app that nobody used for so long has to ask again. */
const REFRESH_SECONDS = 30 * 24 * 3600

/** What the user agreed to. It is in the grant until the app gets its first token. */
export interface Approval { name: string; canWrite: boolean }
/** What a token carries: which connection it belongs to. */
interface Carried { connection: string }

const isCarried = (props: unknown): props is Carried => typeof props === 'object' && props !== null && typeof (props as Partial<Carried>).connection === 'string'

function serversFor(app: string) {
  const resource = `${app}/mcp`
  const authorization = new OAuthAuthorizationServer<Bindings>({
    issuer: app,
    resources: [resource],
    scopesSupported: Object.values(SCOPES),
    accessTokenTTL: ACCESS_SECONDS,
    refreshTokenTTL: REFRESH_SECONDS,
    refreshTokenIdleTTL: REFRESH_SECONDS,
    // An app says who it is with an address. There is no registration, because everybody could fill our storage with it
    clientIdMetadataDocumentEnabled: true,
    // No copy of what stands there, for the same reason
    clientIdMetadataDocumentFallback: false,
    async tokenExchangeCallback({ grantType, grantId, userId, clientId, props, env }) {
      const now = Date.now()
      const isFirst = grantType === 'authorization_code'
      // For an app that is not connected, `invalid_grant` says that it has to ask the user again
      const gone = () => new OAuthError('invalid_grant', { description: 'This app is not connected any more' })
      if (!isFirst && !(isCarried(props) && await findConnected(env.DB, userId, props.connection, now))) throw gone()
      if (!await countToken(env.DB, userId, now)) {
        throw new OAuthError('temporarily_unavailable', { description: 'Too many new tokens today', statusCode: 429, headers: { 'Retry-After': '3600' } })
      }
      if (!isFirst) return
      const { name, canWrite } = props as Approval
      if (!await addConnection(env.DB, userId, { id: grantId, client: clientId, name, canWrite, createdAt: now })) throw gone()
      return { newProps: { connection: grantId } satisfies Carried }
    },
    onError({ code, status, internal }) {
      if (status >= 500) console.error('oauth', code, internal?.reason)
    },
  })
  const boards = new OAuthResourceServer<Bindings, Caller>({
    resourceMetadata: { resource, authorization_servers: [app], resource_name: 'Contour' },
    // Apps ask for these at first. The user can take writing away
    requiredScopes: Object.values(SCOPES),
    validateToken: env => async (audience, token) => {
      const valid = await authorization.validateToken<unknown>(audience, token, env)
      if (!valid || !isCarried(valid.props) || !valid.scope.includes(SCOPES.read)) return null
      const { connection } = valid.props
      const user = await findConnected(env.DB, valid.userId, connection, Date.now())
      if (!user) return null
      // A valid token, but too fast
      if (!(await env.USER_LIMIT.limit({ key: `${user.id} mcp` })).success) {
        throw new OAuthError('temporarily_unavailable', { description: 'Too many requests. Wait a minute', statusCode: 429, headers: { 'Retry-After': '60' } })
      }
      return { ...valid, props: { user, connection, canWrite: valid.scope.includes(SCOPES.write) } }
    },
    handler: { fetch: (request, env, { props, auth }) => answerMcp(request, env, props, auth) },
  })
  return { authorization, boards }
}

/** There is only one address in each environment, so they are made once. */
const known = new Map<string, ReturnType<typeof serversFor>>()
function serversOf(app: string) {
  const servers = known.get(app) ?? serversFor(app)
  known.set(app, servers)
  return servers
}

export const oauthApi = (env: Bindings) => serversOf(env.APP).authorization.getOAuthApi(env)

/** The library compares addresses with the public one, and in development the request came through another port. */
function publicRequest({ req, env }: Context<Env>): Request {
  const { pathname, search } = new URL(req.url)
  return new Request(`${env.APP}${pathname}${search}`, req.raw)
}

/** The tests have no context of Cloudflare. The library writes into this one, so each request gets its own. */
function executionOf(context: Context<Env>): ExecutionContext {
  try {
    return context.executionCtx as unknown as ExecutionContext
  } catch {
    return { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext
  }
}

/** What a code or a token belongs to stands in its first two parts. They can be made up. */
interface Named { owner: string; id: string }
function namedIn(form: FormData): Named | null {
  const given = form.get('code') ?? form.get('refresh_token') ?? form.get('token')
  const [owner, id] = typeof given === 'string' ? given.split(':') : []
  return owner && id ? { owner, id } : null
}
const grantOf = ({ OAUTH_KV }: Bindings, { owner, id }: Named) => OAUTH_KV.get<{ clientId?: string }>(`grant:${owner}:${id}`, 'json')

export function oauthRoutes() {
  const app = new Hono<Env>()

  app.all('/.well-known/oauth-protected-resource/*', context => serversOf(context.env.APP).boards.fetch(publicRequest(context), context.env, executionOf(context)))
  app.all('/.well-known/*', async context => {
    const answer = await serversOf(context.env.APP).authorization.fetch(publicRequest(context), context.env, executionOf(context))
    if (!answer.ok || context.req.method !== 'GET') return answer
    // Only what works here, see below. An app takes one of the ways that stand here
    const { token_endpoint_auth_signing_alg_values_supported: _, ...metadata } = await answer.json() as Record<string, unknown>
    return new Response(JSON.stringify({ ...metadata, token_endpoint_auth_methods_supported: ['none'] }), answer)
  })

  app.all('/oauth/*', async context => {
    const request = publicRequest(context)
    const form = request.method === 'POST' ? await request.clone().formData().catch(() => null) : null
    // The library remembers each signature of an app in KV. A stranger could fill it with them, and PKCE already protects the sign-in
    if (form?.has('client_assertion') || request.headers.has('Authorization')) return context.json({ error: 'invalid_client', error_description: 'This server only has public clients with PKCE' }, 401)
    // The library asks the address of the app before it looks at the code. Without this, a stranger could send our server to any address
    const named = form && namedIn(form)
    const isGivenBack = form !== null && form.has('token') && !form.has('grant_type')
    if (form && (!named || (await grantOf(context.env, named))?.clientId !== form.get('client_id'))) {
      return isGivenBack ? context.body(null, 200) : context.json({ error: 'invalid_grant', error_description: 'This app is not connected any more' }, 400)
    }
    const answer = await serversOf(context.env.APP).authorization.fetch(request, context.env, executionOf(context))
    // An app can give back its token, which is its way to disconnect. Then the user must not see it in the list any more
    if (answer.ok && isGivenBack && named && await grantOf(context.env, named) === null) await removeConnection(context.env.DB, named.owner, named.id)
    return answer
  })

  app.all('/mcp', context => {
    // Only a page in a browser sends it, and no page has to ask here. It also stops an address that was made to lead to this computer
    const origin = context.req.header('Origin')
    if (origin !== undefined && origin !== context.env.APP) throw new Problem('foreign-page')
    return serversOf(context.env.APP).boards.fetch(publicRequest(context), context.env, executionOf(context))
  })
  return app
}
