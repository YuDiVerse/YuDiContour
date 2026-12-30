import { Hono, type Context } from 'hono'
import type { Env } from './app'
import { newestCopy, type Newest } from './backup'
import { MOST_WORK } from './budget'
import { Problem } from './errors'
import { block, decide, dropReports, isPublicOff, listBlocked, listForReview, turnPublicOff } from './platform/admin'
import { isLink } from './platform/shares'
import { countAll, fileBytes, listKept, usedToday, type Counts, type Kept, type Used } from './platform/usage'
import { bodyOf } from './request'

/**
 * For the administrators, below `/api/admin`. Who that is stands in the secret `ADMINS` of the Worker, and nothing in
 * the database or in a request can change it. For everybody else these addresses do not exist.
 */

export const isAdmin = (admins: string | undefined, uid: string) => (admins ?? '').split(/[\s,]+/).filter(Boolean).includes(uid)

function linkOf(context: Context<Env>): string {
  const link = context.req.param('link') ?? ''
  if (!isLink(link)) throw new Problem('not-found')
  return link
}

export interface Status {
  counts: Counts
  /** Null without the secret `STATS_TOKEN`. */
  used: Used[] | null
  copy: Newest | null
}

export interface Storage {
  databaseBytes: number
  /** `no-token`: the secret `STATS_TOKEN` is not set. `no-answer`: Cloudflare did not say it. */
  fileBytes: number | 'no-token' | 'no-answer'
  /** All of them. The first ones use most. */
  accounts: Kept[]
  /** There are more than one answer has. */
  hasMore: boolean
}

export function adminRoutes() {
  const app = new Hono<Env>()

  app.use(async (context, next) => {
    if (!isAdmin(context.env.ADMINS, context.get('identity').uid)) throw new Problem('not-found')
    await next()
  })

  app.get('/', async context => {
    const { DB } = context.env
    const [isOff, boards, blocked] = [await isPublicOff(DB), await listForReview(DB), await listBlocked(DB)]
    return context.json({ isPublicOff: isOff, boards, blocked })
  })

  /** How much room is left. The page of the administrators asks for it each time, see docs/costs.md for what that reads. */
  app.get('/storage', async context => {
    const { DB, ACCOUNT, STATS_TOKEN } = context.env
    const [kept, files] = await Promise.all([listKept(DB), STATS_TOKEN ? fileBytes(ACCOUNT, STATS_TOKEN, Date.now()) : 'no-token' as const])
    return context.json({ ...kept, fileBytes: files ?? 'no-answer' } satisfies Storage)
  })

  /** What was used today, and how many there are of everything. Only behind a button, because it reads every row. */
  app.get('/status', async context => {
    const { DB, BACKUPS, ACCOUNT, STATS_TOKEN } = context.env
    const now = Date.now()
    const [counts, used, copy] = await Promise.all([countAll(DB, now, MOST_WORK), STATS_TOKEN ? usedToday(ACCOUNT, STATS_TOKEN, now) : null, newestCopy(BACKUPS)])
    return context.json({ counts, used, copy } satisfies Status)
  })

  /** `files` names the copy that was looked at, so nobody approves one that the owner has changed meanwhile. */
  app.patch('/boards/:link', async context => {
    const link = linkOf(context)
    const { review, files } = await bodyOf(context)
    if ((review !== 'approved' && review !== 'hidden' && review !== 'waiting') || typeof files !== 'string') throw new Problem('bad-request')
    if (!await decide(context.env.DB, link, review, files)) throw new Problem('not-found')
    return context.json({ review })
  })

  app.delete('/boards/:link/reports', async context => {
    await dropReports(context.env.DB, linkOf(context))
    return context.json({ reports: [] })
  })

  app.patch('/accounts/:id', async context => {
    const { isBlocked } = await bodyOf(context)
    if (typeof isBlocked !== 'boolean') throw new Problem('bad-request')
    if (!await block(context.env.DB, context.req.param('id'), isBlocked ? Date.now() : null)) throw new Problem('not-found')
    return context.json({ isBlocked })
  })

  app.patch('/', async context => {
    const { isPublicOff: isOff } = await bodyOf(context)
    if (typeof isOff !== 'boolean') throw new Problem('bad-request')
    await turnPublicOff(context.env.DB, isOff, Date.now())
    return context.json({ isPublicOff: isOff })
  })

  return app
}
