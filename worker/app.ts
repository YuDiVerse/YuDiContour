import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { answerOf, Problem } from './errors'
import { checkUserExists, deleteFirebaseUser } from './firebase'
import type { Bindings } from './platform/bindings'
import { answers, createUser, deleteUser, findUser, refreshUser, renameUser, type User } from './platform/users'
import type { Identity } from './token'

/** The API. Only addresses below `/api/` come here, because Cloudflare serves the files of the app itself. */

export interface Outside {
  /** Who sent this token, or null when it is not valid. */
  readToken(token: string, project: string): Promise<Identity | null>
  /** Where Firebase answers. */
  firebase: string
}

interface Env { Bindings: Bindings; Variables: { identity: Identity; token: string } }

const LONGEST_NAME = 60
/** Nothing here needs more. Phase 10 has its own limit for boards. */
const LARGEST_BODY = 4096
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
const shown = ({ id, email, name, createdAt, maxBoards }: User) => ({ id, email, name, createdAt, maxBoards })

async function bodyOf(context: Context): Promise<Record<string, unknown>> {
  const body: unknown = await context.req.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Problem('bad-request')
  return body as Record<string, unknown>
}

function nameOf(value: unknown): string {
  // Signs that cannot be seen, and those that turn the direction of the text around
  const name = typeof value === 'string' ? value.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, '').trim() : ''
  if (name === '' || name.length > LONGEST_NAME) throw new Problem('bad-request')
  return name
}

export function createApp({ readToken, firebase }: Outside) {
  const app = new Hono<Env>()

  app.use(async (context, next) => {
    const address = visitorOf(context.req.header('CF-Connecting-IP') ?? 'unknown')
    if (!(await context.env.VISITOR_LIMIT.limit({ key: address })).success) throw new Problem('too-many')
    await next()
  })
  app.use(bodyLimit({ maxSize: LARGEST_BODY, onError: () => { throw new Problem('too-large') } }))

  // For the check after a deploy
  app.get('/api/health', async context => context.json({ isWorking: await answers(context.env.DB) }))

  app.use('/api/account/*', async (context, next) => {
    const token = /^Bearer (\S+)$/.exec(context.req.header('Authorization') ?? '')?.[1]
    const identity = token ? await readToken(token, context.env.FIREBASE_PROJECT) : null
    if (!token || !identity) throw new Problem('signed-out')
    if (!(await context.env.USER_LIMIT.limit({ key: identity.uid })).success) throw new Problem('too-many')
    context.set('identity', identity)
    context.set('token', token)
    await next()
  })

  app.get('/api/account', async context => {
    const identity = context.get('identity')
    let user = await findUser(context.env.DB, identity.uid)
    if (!user) throw new Problem('no-account')
    if (user.blockedAt !== null) throw new Problem('blocked')
    if (user.email !== identity.email || user.picture !== identity.picture) user = await refreshUser(context.env.DB, identity) ?? user
    return context.json(shown(user))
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
    return context.json(shown(user), 201)
  })

  app.patch('/api/account', async context => {
    const name = nameOf((await bodyOf(context)).name)
    const { uid } = context.get('identity')
    const user = await findUser(context.env.DB, uid)
    if (!user) throw new Problem('no-account')
    if (user.blockedAt !== null) throw new Problem('blocked')
    return context.json(shown(await renameUser(context.env.DB, uid, name) ?? user))
  })

  // Also for somebody who is blocked: the data belongs to the user
  app.get('/api/account/data', async context => {
    const user = await findUser(context.env.DB, context.get('identity').uid)
    if (!user) throw new Problem('no-account')
    return context.json({ madeAt: Date.now(), account: { firebaseId: context.get('identity').uid, ...user } })
  })

  app.delete('/api/account', async context => {
    const { uid, signedInAt } = context.get('identity')
    if (Date.now() / 1000 - signedInAt > FRESH_SECONDS) throw new Problem('sign-in-again')
    // Our data first. If Firebase does not answer, the user can still sign in and try again
    await deleteUser(context.env.DB, uid)
    await deleteFirebaseUser(firebase, context.env.FIREBASE_KEY, context.get('token'))
    return context.json({ isDeleted: true })
  })

  app.notFound(() => { throw new Problem('not-found') })

  app.onError((error, context) => {
    const code = error instanceof Problem ? error.code : 'internal'
    // The log has the cause, and the answer does not
    if (code === 'internal' || code === 'unavailable') console.error(code, error.message, error.cause ?? error.stack)
    const { status, body } = answerOf(code)
    return context.json(body, status)
  })

  // Around everything, also around the errors
  return {
    async fetch(request: Request, env: Bindings): Promise<Response> {
      const answer = await app.fetch(request, env)
      const response = new Response(answer.body, answer)
      for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value)
      return response
    },
  }
}

/** An answer of the API is data for our own page, and never a page itself. */
const HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
