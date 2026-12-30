import type { D1Database } from '@cloudflare/workers-types'
import { Problem } from '../errors'

/** The tables of the boards. Every query names the owner, and `cleanTrash` is the only one that does not. */

/** What the list shows. The names are those of the answer. */
export interface BoardRow {
  id: string
  title: string
  folder: string
  version: number
  createdAt: number
  updatedAt: number
  picturedAt: number | null
  deletedAt: number | null
}
export interface Present extends BoardRow { session: string; contentVersion: number }

const COLUMNS = `id, title, folder, version, created_at AS createdAt, updated_at AS updatedAt, pictured_at AS picturedAt, deleted_at AS deletedAt`

const PAGE = 100
/** Beside the present one. */
export const OLD_VERSIONS = 10
export const TRASH_MS = 30 * 24 * 3600 * 1000

/** One page of the list, in the order of the ids. The browser sorts, because it has all of them. */
export async function listBoards(db: D1Database, owner: string, after: string): Promise<{ boards: BoardRow[]; next: string | null }> {
  const { results } = await db.prepare(`SELECT ${COLUMNS} FROM boards WHERE owner = ? AND id > ? ORDER BY id LIMIT ${PAGE + 1}`).bind(owner, after).all<BoardRow>()
  const boards = results.slice(0, PAGE)
  return { boards, next: results.length > PAGE ? boards[PAGE - 1].id : null }
}

export const findBoard = (db: D1Database, owner: string, id: string) =>
  db.prepare(`SELECT ${COLUMNS}, session, content_version AS contentVersion FROM boards WHERE owner = ? AND id = ?`).bind(owner, id).first<Present>()

/** The present content with its version, in one question, so that they always belong together. */
export async function openBoard(db: D1Database, owner: string, id: string): Promise<{ row: Present; content: Uint8Array<ArrayBuffer> } | null> {
  const found = await db.prepare(`SELECT ${COLUMNS}, session, content_version AS contentVersion, (SELECT content FROM board_content WHERE owner = ?1 AND board = ?2 AND version = boards.content_version) AS content
    FROM boards WHERE owner = ?1 AND id = ?2`).bind(owner, id).first<Present & { content: ArrayBuffer | number[] | null }>()
  if (!found?.content) return null
  const { content, ...row } = found
  return { row, content: new Uint8Array(content) }
}

export async function readContent(db: D1Database, owner: string, id: string, version: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const found = await db.prepare('SELECT content FROM board_content WHERE owner = ? AND board = ? AND version = ?').bind(owner, id, version).first<ArrayBuffer | number[]>('content')
  return found && new Uint8Array(found)
}

/** The newest comes first. The present one is not in it. */
export const listVersions = async (db: D1Database, owner: string, id: string, present: number) =>
  (await db.prepare(`SELECT version, saved_at AS savedAt FROM board_content WHERE owner = ? AND board = ? AND version < ? ORDER BY version DESC`)
    .bind(owner, id, present).all<{ version: number; savedAt: number }>()).results

/**
 * The first version of a board that is made now: the seconds since 2026. Somebody can delete a board for ever and add it
 * again from another device. Its versions then go on above the old ones, because nobody saves once a second, and a
 * device that has the old board sees that there is something newer.
 */
const firstVersion = (now: number) => Math.floor((now - Date.UTC(2026, 0)) / 1000)

/** Of all boards of an account with their older versions and those in the trash. The triggers in 0006_limits.sql refuse more. */
export const ACCOUNT_BYTES = 20 * 1024 * 1024

/** A trigger has ended the save, and nothing of it was kept. */
function noRoom(error: unknown): never {
  if (error instanceof Error && error.message.includes('no room for boards')) throw new Problem('full')
  throw error
}

export interface Save { id: string; title: string; session: string; content: Uint8Array<ArrayBuffer>; /** The hashes of the tables that the board uses, see `tables.ts`. */ data: readonly string[]; now: number }

/**
 * Makes a board, unless there is no room or the id is taken. The trash counts too, with as much room again,
 * so that making and deleting boards cannot fill the database.
 */
export async function createBoard(db: D1Database, owner: string, maxBoards: number, { id, title, session, content, data, now }: Save): Promise<BoardRow | null> {
  const version = firstVersion(now)
  const [made] = await db.batch<BoardRow>([
    db.prepare(`INSERT INTO boards (owner, id, title, version, content_version, session, created_at, updated_at, bytes)
      SELECT ?1, ?2, ?3, ?7, ?7, ?4, ?5, ?5, ?8
      WHERE (SELECT COUNT(*) FROM boards WHERE owner = ?1 AND deleted_at IS NULL) < ?6 AND (SELECT COUNT(*) FROM boards WHERE owner = ?1) < 2 * ?6
      ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`).bind(owner, id, title, session, now, maxBoards, version, content.length),
    // Only when the row above is new. An id that is taken keeps its content
    db.prepare(`INSERT INTO board_content (owner, board, version, saved_at, content)
      SELECT owner, id, version, ?3, ?4 FROM boards WHERE owner = ?1 AND id = ?2 AND version = ?5 AND content_version = ?5
      ON CONFLICT DO NOTHING`).bind(owner, id, now, content, version),
    ...data.map(hash => db.prepare(`INSERT INTO table_uses (owner, hash, board, version)
      SELECT owner, ?4, board, version FROM board_content WHERE owner = ?1 AND board = ?2 AND version = ?3 ON CONFLICT DO NOTHING`).bind(owner, id, version, hash)),
  ]).catch(noRoom)
  return made.results[0] ?? null
}

/**
 * Saves on top of the version that `present` has, or does nothing when somebody else was faster. All of it is
 * one transaction. The first save of a session keeps the content from before it as an older version.
 */
export async function saveBoard(db: D1Database, owner: string, present: Present, { id, title, session, content, data, now }: Save): Promise<BoardRow | null> {
  const { version } = present
  const isSameSession = present.session === session
  const IS_PRESENT = 'FROM boards WHERE owner = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL'
  const kept = isSameSession ? present.contentVersion : version + 1
  const before = [
    isSameSession
      ? db.prepare(`UPDATE board_content SET content = ?4, saved_at = ?5 WHERE owner = ?1 AND board = ?2 AND version = (SELECT content_version ${IS_PRESENT})`).bind(owner, id, version, content, now)
      : db.prepare(`INSERT INTO board_content (owner, board, version, saved_at, content) SELECT owner, id, version + 1, ?4, ?5 ${IS_PRESENT}`).bind(owner, id, version, now, content),
    // Only what is different, because most saves change nothing here. Without data this reads one row of an index
    ...isSameSession ? [db.prepare(`DELETE FROM table_uses WHERE owner = ?1 AND board = ?2 AND version = ?4 AND EXISTS (SELECT 1 ${IS_PRESENT})
      ${data.length > 0 ? `AND hash NOT IN (${data.map((_, index) => `?${index + 5}`).join(', ')})` : ''}`).bind(owner, id, version, kept, ...data)] : [],
    ...data.map(hash => db.prepare(`INSERT INTO table_uses (owner, hash, board, version) SELECT owner, ?5, id, ?4 ${IS_PRESENT} ON CONFLICT DO NOTHING`).bind(owner, id, version, kept, hash)),
  ]
  // Without a new version there are never too many
  if (!isSameSession) {
    before.push(db.prepare(`DELETE FROM board_content WHERE owner = ?1 AND board = ?2 AND version <= (
      SELECT version FROM board_content WHERE owner = ?1 AND board = ?2 ORDER BY version DESC LIMIT 1 OFFSET ${OLD_VERSIONS + 1})`).bind(owner, id))
  }
  const results = await db.batch<BoardRow>([
    ...before,
    db.prepare(`UPDATE boards SET title = ?4, version = version + 1, content_version = ?5, session = ?6, updated_at = ?7,
        bytes = (SELECT SUM(length(content)) FROM board_content WHERE owner = ?1 AND board = ?2)
      WHERE owner = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL RETURNING ${COLUMNS}`)
      .bind(owner, id, version, title, kept, session, now),
  ]).catch(noRoom)
  return results[before.length].results[0] ?? null
}

export const moveBoard = (db: D1Database, owner: string, id: string, folder: string) =>
  db.prepare(`UPDATE boards SET folder = ?3 WHERE owner = ?1 AND id = ?2 RETURNING ${COLUMNS}`).bind(owner, id, folder).first<BoardRow>()

/** The time stays the one of the first time, so nobody gets more than 30 days by mistake, or fewer. */
export const trashBoard = (db: D1Database, owner: string, id: string, now: number) =>
  db.prepare(`UPDATE boards SET deleted_at = COALESCE(deleted_at, ?3) WHERE owner = ?1 AND id = ?2 RETURNING ${COLUMNS}`).bind(owner, id, now).first<BoardRow>()

/** Null when there is no such board, or no room for it. */
export const restoreBoard = (db: D1Database, owner: string, id: string, maxBoards: number) =>
  db.prepare(`UPDATE boards SET deleted_at = NULL WHERE owner = ?1 AND id = ?2
    AND (SELECT COUNT(*) FROM boards WHERE owner = ?1 AND deleted_at IS NULL AND id <> ?2) < ?3 RETURNING ${COLUMNS}`).bind(owner, id, maxBoards).first<BoardRow>()

/** Only from the trash. Its versions go with it. */
export const removeBoard = async (db: D1Database, owner: string, id: string) =>
  (await db.prepare('DELETE FROM boards WHERE owner = ? AND id = ? AND deleted_at IS NOT NULL RETURNING id').bind(owner, id).first('id')) !== null

export const markPicture = (db: D1Database, owner: string, id: string, now: number) =>
  db.prepare(`UPDATE boards SET pictured_at = ?3 WHERE owner = ?1 AND id = ?2 RETURNING ${COLUMNS}`).bind(owner, id, now).first<BoardRow>()

/** Boards that were in the trash for 30 days, of all accounts. */
export const oldTrash = async (db: D1Database, now: number, most: number) =>
  (await db.prepare(`SELECT owner, id, EXISTS (SELECT 1 FROM shares WHERE shares.owner = boards.owner AND shares.board = boards.id) AS isShared
    FROM boards WHERE deleted_at < ? ORDER BY deleted_at LIMIT ?`).bind(now - TRASH_MS, most).all<{ owner: string; id: string; isShared: number }>()).results

/** Looks at the time again, because somebody can have taken a board out of the trash meanwhile. */
export const cleanTrash = (db: D1Database, now: number, boards: readonly { owner: string; id: string }[]) =>
  db.batch(boards.map(({ owner, id }) => db.prepare('DELETE FROM boards WHERE owner = ? AND id = ? AND deleted_at < ?').bind(owner, id, now - TRASH_MS)))
