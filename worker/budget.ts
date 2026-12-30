import type { D1Database } from '@cloudflare/workers-types'
import type { MiddlewareHandler } from 'hono'
import type { Env } from './app'
import { Problem } from './errors'

/**
 * What one account can write on one day, in rows of the database. The free plan has 100,000 a day for all of us, and the
 * limits for a minute do not protect them. Eight hours of work without a break are about 4,000.
 */
export const MOST_WORK = 5000
/** So much more is there for taking something back, or a board with something private in it would stay open until the next day. Enough to do it with every shared board. */
export const WORK_TO_TAKE_BACK = 1000

const DAY_MS = 24 * 3600_000
const dayOf = (now: number) => Math.floor(now / DAY_MS)

/** Ends the request when the account had enough for today. */
export async function checkWork(db: D1Database, owner: string, now: number, most = MOST_WORK): Promise<void> {
  const work = await db.prepare('SELECT work FROM day_counts WHERE owner = ? AND day = ?').bind(owner, dayOf(now)).first<number>('work')
  if (work !== null && work >= most) throw new Problem('resting')
}

export async function addWork(db: D1Database, owner: string, now: number, work: number): Promise<void> {
  if (work === 0) return
  await db.prepare(`INSERT INTO day_counts (owner, day, work) SELECT id, ?2, ?3 FROM users WHERE id = ?1
    ON CONFLICT (owner) DO UPDATE SET work = CASE WHEN day = excluded.day THEN work + excluded.work ELSE excluded.work END, day = excluded.day`)
    .bind(owner, dayOf(now), work).run()
}

/**
 * Counting is a written row too. So of the usual saves only every tenth counts, for ten. Its version says which one, and
 * each save makes it one larger. A save with tables can write 30 rows, so it always counts.
 */
export const workOfSave = (version: number, tables: number) => (tables > 0 ? 3 + 3 * tables : version % 10 === 0 ? 20 : 0)

/** Sharing also uploads up to five files, and those are what can cost money. */
export const WORK_OF_SHARE = 40
/** Of all else that changes something. */
const WORK = 5

/** Around every address that changes something for an account. The handler can say in `work` that it was another amount. */
export const withBudget: MiddlewareHandler<Env> = async (context, next) => {
  if (context.req.method === 'GET') return next()
  const { env: { DB } } = context
  const { id } = context.get('user')
  const now = Date.now()
  const { method, path } = context.req
  const isTakingBack = method === 'DELETE' || (method === 'PATCH' && path.endsWith('/share'))
  await checkWork(DB, id, now, isTakingBack ? MOST_WORK + WORK_TO_TAKE_BACK : MOST_WORK)
  await next()
  if (context.res.ok) await addWork(DB, id, now, context.get('work') ?? WORK)
}
