import { AuthorizationError, authorizationErrorRedirect, CimdFetchError } from '@cloudflare/workers-oauth-provider'
import { Hono, type Context } from 'hono'
import type { Env } from './app'
import { Problem } from './errors'
import { SCOPES } from './mcp/caller'
import { oauthApi, type Approval } from './oauth'
import type { Bindings } from './platform/bindings'
import { countToken, listConnections, removeConnection } from './platform/connections'
import { bodyOf, cleanName } from './request'

/**
 * The apps that the user has connected, below `/api/connections`, and the question whether another one may be. The page
 * `/authorize` of our app asks it. Only a request with the token of the user can say yes, so no other page can do it.
 */

/** What the page shows. All of it comes from the app that asks, except the domains, which were checked. */
export interface ConnectionRequest {
  name: string
  /** Of the address that says who the app is. The app has control over it. */
  domain: string | null
  /** Where the answer goes. */
  host: string
  /** The answer goes to a program on the computer of the user. */
  isLocal: boolean
  wantsToWrite: boolean
}

const LONGEST_APP_NAME = 60

const orMissing = <T>(found: T | null): T => {
  if (found === null) throw new Problem('not-found')
  return found
}

/** Checks the question of the app again each time. What comes from the page could be different from what the user saw. */
async function read({ env }: Context<Env>, query: string) {
  const api = oauthApi(env)
  try {
    const request = await api.parseAuthRequest(new Request(`${env.APP}/authorize?${query}`))
    // One that only signs in with a key of its own could never get a token here
    if ((await api.lookupClient(request.clientId))?.tokenEndpointAuthMethod !== 'none') throw new Problem('app-unknown')
    const { clientName, clientDomain, redirectHost, redirectIsLoopback } = await api.describeConsent(request)
    // Without a choice of its own an app gets both, as our metadata says
    const wants = (scope: string) => request.scope.length === 0 || request.scope.includes(scope)
    const shown: ConnectionRequest = {
      name: cleanName(clientName, LONGEST_APP_NAME) || redirectHost, domain: clientDomain ?? null,
      host: redirectHost, isLocal: redirectIsLoopback, wantsToWrite: wants(SCOPES.write),
    }
    return { api, request, shown }
  } catch (error) {
    if (error instanceof CimdFetchError) throw new Problem('app-unknown', { cause: error })
    // The address of the app is only safe to go to when the library has checked it. Then the user decides about it
    if (error instanceof AuthorizationError) throw new Problem('app-mistake', { cause: error, back: error.redirectTo })
    throw error
  }
}

export function connectionRoutes() {
  const app = new Hono<Env>()

  app.get('/', async context => context.json({ connections: await listConnections(context.env.DB, context.get('user').id) }))

  app.get('/request', async context => context.json((await read(context, new URL(context.req.url).search.slice(1))).shown))

  // The answer of the user. The app gets it through the address where the browser goes next
  app.post('/', async context => {
    const { query, isAllowed, canWrite } = await bodyOf(context)
    if (typeof query !== 'string' || typeof isAllowed !== 'boolean' || typeof canWrite !== 'boolean') throw new Problem('bad-request')
    const { api, request, shown } = await read(context, query)
    if (!isAllowed) return context.json({ goTo: authorizationErrorRedirect(request, 'access_denied') })
    const { id } = context.get('user')
    if (!await countToken(context.env.DB, id, Date.now())) throw new Problem('too-many-connections')
    const approval: Approval = { name: shown.name, canWrite: canWrite && shown.wantsToWrite }
    const { redirectTo } = await api.completeAuthorization({
      request, userId: id, metadata: null, props: approval, scope: approval.canWrite ? [SCOPES.read, SCOPES.write] : [SCOPES.read],
    })
    return context.json({ goTo: redirectTo })
  })

  app.delete('/:id', async context => {
    const { id: owner } = context.get('user')
    const id = context.req.param('id')
    if (!/^[\w-]{1,64}$/.test(id)) throw new Problem('bad-request')
    // This is what disconnects the app. The rest only cleans up
    const isGone = await removeConnection(context.env.DB, owner, id)
    await dropGrants(context.env, owner, [id])
    return context.json({ isDisconnected: orMissing(isGone || null) })
  })

  return app
}

/** All of them, also those of apps that are not in our list any more, because too many others came after them. */
export async function dropAllGrants(env: Bindings, owner: string): Promise<void> {
  let cursor: string | undefined
  try {
    do {
      const page = await oauthApi(env).listUserGrants(owner, { cursor })
      await dropGrants(env, owner, page.items.map(({ id }) => id))
      ;({ cursor } = page)
    } while (cursor)
  } catch (error) {
    // Without an account they open nothing, and they expire
    console.error('oauth', 'The grants of an account stay until they expire', error instanceof Error ? error.message : '')
  }
}

/** Takes the tokens out of KV. When it fails, they stay there without any use until they expire. */
async function dropGrants(env: Bindings, owner: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    await oauthApi(env).revokeGrant(id, owner).catch((error: unknown) => console.error('oauth', 'A grant stays until it expires', error instanceof Error ? error.message : ''))
  }
}
