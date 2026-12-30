import type { D1Database, R2Bucket } from '@cloudflare/workers-types'
import { LIMITS } from '../../src/core/board/limits'
import type { Board } from '../../src/core/board/schema'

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

const folderOf = (owner: string) => `data/${owner}/`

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
async function roomOf(db: D1Database, owner: string): Promise<number> {
  const used = await db.prepare('SELECT SUM(size) AS used FROM tables WHERE owner = ?').bind(owner).first<number>('used')
  return Math.max(0, MOST_DATA - (used ?? 0))
}

/** The same for a board that needs these tables. When they do not fit, what no board uses any more makes room first. */
export async function roomFor(db: D1Database, bucket: R2Bucket, owner: string, { data = [] }: Board, hashes: readonly string[], now: number): Promise<number> {
  const room = await roomOf(db, owner)
  if (data.reduce((sum, { hash, bytes }) => sum + (hashes.includes(hash) ? bytes : 0), 0) <= room) return room
  await cleanTables(db, bucket, now, owner)
  return roomOf(db, owner)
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
  const file = `${folderOf(owner)}${crypto.randomUUID()}`
  try {
    await bucket.put(file, bytes, { sha256: hash, httpMetadata: { contentType: 'application/octet-stream' } })
  } catch (error) {
    if (error instanceof Error && error.message.includes(WRONG_HASH)) return 'wrong-hash'
    throw error
  }
  // It asks for the room again, because another device can have stored something meanwhile, perhaps the same table
  const adding = db.prepare(`INSERT INTO tables (owner, hash, file, size, stored_at) SELECT ?1, ?2, ?3, ?4, ?5
    WHERE (SELECT COALESCE(SUM(size), 0) FROM tables WHERE owner = ?1) + ?4 <= ${MOST_DATA} ON CONFLICT DO NOTHING`).bind(owner, hash, file, bytes.byteLength, now)
  let meta
  try {
    ;({ meta } = await adding.run())
  } catch (error) {
    // The account can be gone meanwhile. When the row was written and only its answer got lost, it has to keep its file
    const isUsed = await db.prepare('SELECT 1 AS one FROM tables WHERE owner = ? AND hash = ? AND file = ?').bind(owner, hash, file).first('one').then(one => one !== null, () => true)
    if (!isUsed) await bucket.delete(file)
    throw error
  }
  if (meta.changes > 0) return 'stored'
  await bucket.delete(file)
  return await isThere() ? 'stored' : 'no-room'
}

export async function readTable(db: D1Database, bucket: R2Bucket, owner: string, hash: string): Promise<ArrayBuffer | null> {
  const file = await db.prepare('SELECT file FROM tables WHERE owner = ? AND hash = ?').bind(owner, hash).first<string>('file')
  return file === null ? null : await (await bucket.get(file))?.arrayBuffer() ?? null
}

/** Removes the tables that no version of a board uses any more, of one account or of all. */
export async function cleanTables(db: D1Database, bucket: R2Bucket, now: number, owner: string | null = null): Promise<void> {
  // The owner comes first in the key, so this does not read the rows of the others
  const unused = `${owner === null ? '' : 'owner = ?2 AND '}stored_at < ?1 AND NOT EXISTS (SELECT 1 FROM table_uses WHERE table_uses.owner = tables.owner AND table_uses.hash = tables.hash)`
  const { results } = await db.prepare(`DELETE FROM tables WHERE (owner, hash) IN (SELECT owner, hash FROM tables WHERE ${unused} LIMIT ${MOST_CLEANED}) RETURNING file`)
    .bind(now - WAITS_MS, ...owner === null ? [] : [owner]).all<{ file: string }>()
  if (results.length > 0) await bucket.delete(results.map(({ file }) => file))
}
