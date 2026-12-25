import type { D1Database, R2Bucket } from '@cloudflare/workers-types'
import { LIMITS } from '../../src/core/board/limits'
import type { Board } from '../../src/core/board/schema'
import { removeFolder } from './folders'

/**
 * The tables of data of the accounts: the bytes in R2, and in the database how large they are. Which versions of the boards use
 * them is written down with each save, see `boards.ts`.
 */

/** Of one account, for all of its boards and their older versions together. */
export const MOST_DATA = LIMITS.accountData
/** A table comes before the board that uses it, so a new one has this time. */
export const WAITS_MS = 3600 * 1000
/** At one time. More wait for the next one. */
const MOST_CLEANED = 500

const nameOf = (owner: string, hash: string) => `data/${owner}/${hash}`

/** The tables that a board uses, for `Save`. */
export const hashesOf = ({ data = [] }: Board): string[] => [...new Set(data.map(({ hash }) => hash))]

/** Of these tables, the ones that the account does not have. */
export async function missingTables(db: D1Database, owner: string, hashes: readonly string[]): Promise<string[]> {
  if (hashes.length === 0) return []
  const { results } = await db.prepare(`SELECT hash FROM tables WHERE owner = ? AND hash IN (${hashes.map(() => '?').join(', ')})`).bind(owner, ...hashes).all<{ hash: string }>()
  const there = new Set(results.map(({ hash }) => hash))
  return [...new Set(hashes)].filter(hash => !there.has(hash))
}

/** How many bytes the account can still store. */
export async function roomOf(db: D1Database, owner: string): Promise<number> {
  const used = await db.prepare('SELECT SUM(size) AS used FROM tables WHERE owner = ?').bind(owner).first<number>('used')
  return Math.max(0, MOST_DATA - (used ?? 0))
}

/** The number of the answer of R2 when the bytes do not have the hash that they should have. */
const WRONG_HASH = '(10037)'

/** Stores a table. Asking twice does no harm. R2 checks that the bytes belong to the hash, so we do not have to. */
export async function storeTable(db: D1Database, bucket: R2Bucket, owner: string, hash: string, bytes: ArrayBuffer, now: number): Promise<'stored' | 'no-room' | 'wrong-hash'> {
  const isThere = async () => (await missingTables(db, owner, [hash])).length === 0
  if (await isThere()) return 'stored'
  if (await roomOf(db, owner) < bytes.byteLength) {
    await cleanTables(db, bucket, now, owner)
    if (await roomOf(db, owner) < bytes.byteLength) return 'no-room'
  }
  try {
    await bucket.put(nameOf(owner, hash), bytes, { sha256: hash, httpMetadata: { contentType: 'application/octet-stream' } })
  } catch (error) {
    if (error instanceof Error && error.message.includes(WRONG_HASH)) return 'wrong-hash'
    throw error
  }
  // It asks for the room again, because another device can have stored something meanwhile
  await db.prepare(`INSERT INTO tables (owner, hash, size, stored_at) SELECT ?1, ?2, ?3, ?4
    WHERE (SELECT COALESCE(SUM(size), 0) FROM tables WHERE owner = ?1) + ?3 <= ${MOST_DATA} ON CONFLICT DO NOTHING`).bind(owner, hash, bytes.byteLength, now).run()
  if (await isThere()) return 'stored'
  await bucket.delete(nameOf(owner, hash))
  return 'no-room'
}

export async function readTable(db: D1Database, bucket: R2Bucket, owner: string, hash: string): Promise<ArrayBuffer | null> {
  if ((await missingTables(db, owner, [hash])).length > 0) return null
  return await (await bucket.get(nameOf(owner, hash)))?.arrayBuffer() ?? null
}

/** Removes the tables that no version of a board uses any more, of one account or of all. */
export async function cleanTables(db: D1Database, bucket: R2Bucket, now: number, owner: string | null = null): Promise<void> {
  const UNUSED = `stored_at < ?1 AND (?2 IS NULL OR owner = ?2) AND NOT EXISTS (SELECT 1 FROM table_uses WHERE table_uses.owner = tables.owner AND table_uses.hash = tables.hash)`
  const { results } = await db.prepare(`DELETE FROM tables WHERE (owner, hash) IN (SELECT owner, hash FROM tables WHERE ${UNUSED} LIMIT ${MOST_CLEANED}) RETURNING owner, hash`)
    .bind(now - WAITS_MS, owner).all<{ owner: string; hash: string }>()
  if (results.length > 0) await bucket.delete(results.map(one => nameOf(one.owner, one.hash)))
}

/** All data of an account. */
export async function removeAllTables(db: D1Database, bucket: R2Bucket, owner: string): Promise<void> {
  await removeFolder(bucket, `data/${owner}/`)
  await db.prepare('DELETE FROM tables WHERE owner = ?').bind(owner).run()
}
