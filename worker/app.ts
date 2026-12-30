import type { ExecutionContext, ScheduledController } from '@cloudflare/workers-types'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { adminRoutes, isAdmin } from './admin'
import { backUp } from './backup'
import { boardRoutes, clean, limitOf } from './boards'
import { withBudget } from './budget'
import { connectionRoutes, dropAllGrants } from './connections'
import { answerOf, isUsedUp, Problem } from './errors'
import { checkUserExists, deleteFirebaseUser } from './firebase'
import { oauthRoutes } from './oauth'
import { pageRoutes, troublePage } from './pages'
import type { Bindings } from './platform/bindings'
import { listConnections } from './platform/connections'
import { removeAllFiles } from './platform/folders'
import { sharesOf } from './platform/shares'
import { answers, createUser, deleteUser, emptyUser, findUser, keySecretOf, refreshUser, renameUser, type User } from './platform/users'
import { publicRoutes } from './public'
import { bodyOf, nameOf, withAccount } from './request'
import { tableRoutes } from './tables'
import type { Identity } from './token'

/** The API, the MCP server with its sign-in, and the pages of shared boards. Nothing else comes here, because Cloudflare serves the files of the app itself. */

export interface Outside {
  /** Who sent this token, or null when it is not valid. */
  readToken(token: string, project: string): Promise<Identity | null>
  /** Where Firebase answers. */
  firebase: string
}

export interface Env { Bindings: Bindings; Variables: { /** Where the request comes from, for the limits. */ visitor: string; identity: Identity; token: string; /** Only below `/api/boards`, `/api/data` and `/api/connections`. */ user: User; /** See worker/budget.ts */ work?: number } }

/** Deleting an account needs somebody who has just signed in, not an open window on a shared computer. */
const FRESH_SECONDS = 5 * 60

/** A home has many IPv6 addresses, but only one beginning. */
export function visitorOf(address: string): string {
  if (!address.includes(':')) return address
  const [head, tail] = address.split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const all = address.includes('::') ? [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end] : start
  return all.slice(0, 4).map(part => part.replace(/^0+(?=.)/, '').toLowerCase()).join(':')
}

/** What the user may see of the own account. */
const shown = ({ id, email, name, createdAt, maxBoards }: User, { env, get }: Context<Env>) =>
  ({ id, email, name, createdAt, maxBoards, ...isAdmin(env.ADMINS, get('identity').uid) && { isAdmin: true } })

export function createApp({ readToken, firebase }: Outside) {
  const app = new Hono<Env>()

  app.use(async (context, next) => {
    const address = visitorOf(context.req.header('CF-Connecting-IP') ?? 'unknown')
    // A whole school can have one address, and each view of a shared board is three requests. Everybody who uses Claude comes from the same few, and so do the servers that ask how to show a link
    const limit = /^\/((s|embed|api\/public\/boards|oauth|\.well-known)\/.|mcp$|api\/public\/oembed$)/.test(context.req.path) ? context.env.VIEW_LIMIT : context.env.VISITOR_LIMIT
    if (!(await limit.limit({ key: address })).success) throw new Problem('too-many')
    context.set('visitor', address)
    await next()
  })
  app.use((context, next) => bodyLimit({ maxSize: limitOf(context.req.method, context.req.path), onError: () => { throw new Problem('too-large') } })(context, next))

  // For the check after a deploy
  app.get('/api/health', async context => context.json({ isWorking: await answers(context.env.DB) }))

  const signedIn: MiddlewareHandler<Env> = async (context, next) => {
    const token = /^Bearer (\S+)$/.exec(context.req.header('Authorization') ?? '')?.[1]
    const identity = token ? await readToken(token, context.env.FIREBASE_PROJECT) : null
    if (!token || !identity) throw new Problem('signed-out')
    // A new device asks for many pictures at once, and that must not stop it from saving
    const key = context.req.path.endsWith('/picture') ? `${identity.uid} pictures` : identity.uid
    if (!(await context.env.USER_LIMIT.limit({ key })).success) throw new Problem('too-many')
    context.set('identity', identity)
    context.set('token', token)
    await next()
  }
  app.use('/api/account/*', signedIn)
  app.use('/api/boards/*', signedIn)
  app.use('/api/admin/*', signedIn)
  app.use('/api/connections/*', signedIn)
  app.use('/api/data/*', signedIn)
  app.use('/api/boards/*', withAccount)
  app.use('/api/data/*', withAccount)
  app.use('/api/connections/*', withAccount)
  app.use('/api/boards/*', withBudget)
  app.use('/api/data/*', withBudget)
  app.route('/api/boards', boardRoutes())
  app.route('/api/data', tableRoutes())
  app.route('/api/connections', connectionRoutes())
  app.route('/api/admin', adminRoutes())
  app.route('/api/public', publicRoutes())
  app.route('/', oauthRoutes())
  app.route('/', pageRoutes())

  app.get('/api/account', async context => {
    const identity = context.get('identity')
    let user = await findUser(context.env.DB, identity.uid)
    if (!user) throw new Problem('no-account')
    if (user.blockedAt !== null) throw new Problem('blocked')
    if (user.email !== identity.email || user.picture !== identity.picture) user = await refreshUser(context.env.DB, identity) ?? user
    return context.json(shown(user, context))
  })

  app.post('/api/account', async context => {
    const { env } = context
    const identity = context.get('identity')
    const { isAdult, name } = await bodyOf(context)
    if (isAdult !== true) throw new Problem('not-adult')
    const chosen = nameOf(name)
    await checkUserExists(firebase, env.FIREBASE_KEY, context.get('token'))
    const user = await createUser(env.DB, identity, chosen, Date.now())
    if (user.blockedAt !== null) throw new Problem('blocked')
    return context.json(shown(user, context), 201)
  })

  app.patch('/api/account', async context => {
    const name = nameOf((await bodyOf(context)).name)
    const { uid } = context.get('identity')
    const user = await findUser(context.env.DB, uid)
    if (!user) throw new Problem('no-account')
    if (user.blockedAt !== null) throw new Problem('blocked')
    return context.json(shown(await renameUser(context.env.DB, uid, name) ?? user, context))
  })

  // Without it nobody can open the keys for AI providers that the browsers of this account keep. The keys themselves never come here
  app.get('/api/account/secret', async context => {
    const { uid } = context.get('identity')
    const user = await findUser(context.env.DB, uid)
    if (!user) throw new Problem('no-account')
    if (user.blockedAt !== null) throw new Problem('blocked')
    return context.json({ id: user.id, secret: await keySecretOf(context.env.DB, uid) })
  })

  // Also for somebody who is blocked: the data belongs to the user
  app.get('/api/account/data', async context => {
    const user = await findUser(context.env.DB, context.get('identity').uid)
    if (!user) throw new Problem('no-account')
    return context.json({ madeAt: Date.now(), account: { firebaseId: context.get('identity').uid, ...user }, shared: await sharesOf(context.env.DB, user.id), connections: await listConnections(context.env.DB, user.id) })
  })

  app.delete('/api/account', async context => {
    const { uid, signedInAt } = context.get('identity')
    if (Date.now() / 1000 - signedInAt > FRESH_SECONDS) throw new Problem('sign-in-again')
    const user = await findUser(context.env.DB, uid)
    // The files first. When this breaks off, the account is still there and the user can try again
    if (user) {
      await removeAllFiles(context.env.PICTURES, user.id)
      await dropAllGrants(context.env, user.id)
    }
    // The way to sign in stays too then, or the same person would come back as somebody new
    if (user && user.blockedAt !== null) {
      await emptyUser(context.env.DB, uid)
      await removeAllFiles(context.env.PICTURES, user.id)
      return context.json({ id: user.id })
    }
    // Our data first. If Firebase does not answer, the user can still sign in and try again
    await deleteUser(context.env.DB, uid)
    // Another device can have sent something meanwhile. From here on nothing new comes, because there is no account
    if (user) await removeAllFiles(context.env.PICTURES, user.id)
    await deleteFirebaseUser(firebase, context.env.FIREBASE_KEY, context.get('token'))
    return context.json({ id: user?.id ?? null })
  })

  app.notFound(() => { throw new Problem('not-found') })

  app.onError((error, context) => {
    const code = isUsedUp(error) ? 'resting' : error instanceof Problem ? error.code : 'internal'
    // The log has the cause, and the answer does not
    if (code === 'internal' || code === 'unavailable' || code === 'resting') console.error(code, error.message, error.cause ?? error.stack)
    const { status, body } = answerOf(code, error instanceof Problem ? error : undefined)
    return troublePage(context.req.url, code, status, context.env.SANDBOX) ?? context.json(body, status)
  })

  // Around everything, also around the errors
  return {
    async fetch(request: Request, env: Bindings, execution?: ExecutionContext): Promise<Response> {
      const answer = await app.fetch(request, env, execution as Parameters<typeof app.fetch>[2])
      const response = new Response(answer.body, answer)
      // Only the pages have a policy of their own
      for (const [name, value] of Object.entries(HEADERS)) if (!response.headers.has(name)) response.headers.set(name, value)
      return response
    },
    /** See `triggers` in wrangler.jsonc. */
    async scheduled({ cron }: Pick<ScheduledController, 'cron'>, env: Bindings): Promise<void> {
      if (cron === BACKUP_TIMES) await backUp(env.DB, env.BACKUPS, Date.now())
      else await clean(env, Date.now())
    },
  }
}

/** The minutes on Sunday in which the database is copied. They are enough for the 500 MB that it can have, and nearly always the first few do it. */
export const BACKUP_TIMES = '* 4-23 * * SUN'

/** An answer of the API is data for our own page, and never a page itself. */
const HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
