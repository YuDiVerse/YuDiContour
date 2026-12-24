import type { D1Database } from '@cloudflare/workers-types'
import { USER_COLUMNS, type User } from './users'

/** The table of the connected apps. Every query names the owner, and `cleanConnections` is the only one that does not. */

export interface Connection {
  /** The id of the grant in KV. */
  id: string
  /** The address that says who the app is. */
  client: string
  name: string
  canWrite: boolean
  createdAt: number
  /** Exact to an hour. */
  usedAt: number
}

/** With more of them, the one that was not used for the longest time goes. */
const MOST_CONNECTIONS = 20
const HOUR_MS = 3600 * 1000
const DAY_MS = 24 * HOUR_MS
/** Longer than a client can come back with its tokens, see `REFRESH_SECONDS` in worker/oauth.ts. */
const UNUSED_MS = 31 * DAY_MS
/** Each of them is one or two writes to KV. An app that is in use all the time needs three a day. */
const TOKENS_A_DAY = 60

/** False when there is no such user, or when the user is blocked. It can come twice, when the first answer did not reach the app. */
export async function addConnection(db: D1Database, owner: string, { id, client, name, canWrite, createdAt }: Omit<Connection, 'usedAt'>): Promise<boolean> {
  const [added] = await db.batch<{ id: string }>([
    db.prepare(`INSERT INTO connections (owner, id, client, name, can_write, created_at, used_at)
      SELECT id, ?2, ?3, ?4, ?5, ?6, ?6 FROM users WHERE id = ?1 AND blocked_at IS NULL ON CONFLICT DO UPDATE SET used_at = excluded.used_at RETURNING id`)
      .bind(owner, id, client, name, Number(canWrite), createdAt),
    db.prepare(`DELETE FROM connections WHERE owner = ?1 AND id NOT IN (SELECT id FROM connections WHERE owner = ?1 ORDER BY used_at DESC, id LIMIT ${MOST_CONNECTIONS})`).bind(owner),
  ])
  return added.results.length > 0
}

export async function listConnections(db: D1Database, owner: string): Promise<Connection[]> {
  const { results } = await db.prepare(`SELECT id, client, name, can_write AS canWrite, created_at AS createdAt, used_at AS usedAt
    FROM connections WHERE owner = ? ORDER BY used_at DESC, id`).bind(owner).all<Omit<Connection, 'canWrite'> & { canWrite: number }>()
  return results.map(row => ({ ...row, canWrite: row.canWrite === 1 }))
}

/** Who is behind a token, or null when the app is disconnected or the user is blocked. It also remembers that the app was here. */
export async function findConnected(db: D1Database, owner: string, id: string, now: number): Promise<User | null> {
  const found = await db.prepare(`SELECT ${USER_COLUMNS}, (SELECT used_at FROM connections WHERE owner = users.id AND id = ?2) AS usedAt
    FROM users WHERE id = ?1 AND blocked_at IS NULL`).bind(owner, id).first<User & { usedAt: number | null }>()
  if (!found || found.usedAt === null) return null
  const { usedAt, ...user } = found
  if (now - usedAt >= HOUR_MS) await db.prepare('UPDATE connections SET used_at = ? WHERE owner = ? AND id = ?').bind(now, owner, id).run()
  return user
}

export const removeConnection = async (db: D1Database, owner: string, id: string) =>
  (await db.prepare('DELETE FROM connections WHERE owner = ? AND id = ? RETURNING id').bind(owner, id).first('id')) !== null

/** Counts one more. False when the user had enough for today, so that nobody uses up what all of us have. */
export const countToken = async (db: D1Database, owner: string, now: number) =>
  (await db.prepare(`INSERT INTO token_counts (owner, day, count) SELECT id, ?2, 1 FROM users WHERE id = ?1
    ON CONFLICT (owner) DO UPDATE SET count = CASE WHEN day = excluded.day THEN count + 1 ELSE 1 END, day = excluded.day
    WHERE day <> excluded.day OR count < ${TOKENS_A_DAY} RETURNING owner`).bind(owner, Math.floor(now / DAY_MS)).first('owner')) !== null

/** Those whose tokens have expired. Nobody can use them any more. */
export const cleanConnections = (db: D1Database, now: number) => db.prepare('DELETE FROM connections WHERE used_at < ?').bind(now - UNUSED_MS).run()
