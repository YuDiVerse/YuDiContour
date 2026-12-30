import type { D1Database } from '@cloudflare/workers-types'
import { LIMITS } from '../../src/core/board/limits'
import { LINK } from '../../src/core/board/schema'

/** The table of the shared boards, for their owners and for visitors. `admin.ts` has the questions of the administrators. */

export type Visibility = 'link' | 'public'
export type Review = 'waiting' | 'approved' | 'hidden'

/** What the owner sees. The names are those of the answer. */
export interface ShareRow {
  board: string
  link: string
  visibility: Visibility
  review: Review
  /** The name that the board had when it was shared. */
  title: string
  about: string
  subject: string
  mark: string
  sharedAt: number
  /** 1: others get the tables of the board too. */
  hasData: number
}
const COLUMNS = 'board, link, visibility, review, title, about, subject, mark, shared_at AS sharedAt, has_data AS hasData'

/** Of one account, in R2. One copy can have 23 MB, so three boards never reach this. It counts again when an account can share more. */
export const MOST_SHARED_BYTES = 200 * 1024 * 1024

/** Capital letters and accents make no difference to somebody who searches. */
const searchable = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** 144 random bits. */
function newLink(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_')
}
export const isLink = (text: string) => LINK.test(text)

export const sharesOf = async (db: D1Database, owner: string) =>
  (await db.prepare(`SELECT ${COLUMNS} FROM shares WHERE owner = ?`).bind(owner).all<ShareRow>()).results

/** Whether an account has no room for a copy with so many bytes, beside those of its other boards. What is shared already can always get an update, also above the number. */
export async function isSharedFull(db: D1Database, owner: string, board: string, bytes: number): Promise<boolean> {
  const { results } = await db.prepare('SELECT board, bytes FROM shares WHERE owner = ?').bind(owner).all<{ board: string; bytes: number }>()
  const others = results.filter(one => one.board !== board)
  const isShared = others.length < results.length
  return (!isShared && others.length >= LIMITS.sharedBoards) || others.reduce((sum, one) => sum + one.bytes, bytes) > MOST_SHARED_BYTES
}

export const findShare = (db: D1Database, owner: string, board: string) =>
  db.prepare(`SELECT ${COLUMNS}, files FROM shares WHERE owner = ? AND board = ?`).bind(owner, board).first<ShareRow & { files: string }>()

export interface Share { visibility: Visibility; title: string; about: string; subject: string; mark: string; files: string; hasData: boolean; bytes: number; now: number }

/**
 * Shares a board, or puts a new copy in place of the one that is shared. Its link stays. An administrator has to look at the
 * new copy. Null when the board is not there or in the trash, when there are too many or too large ones, when it is hidden, or when another copy
 * is there than `before`. That one belongs to somebody who was faster.
 */
export const putShare = (db: D1Database, owner: string, board: string, { visibility, title, about, subject, mark, files, hasData, bytes, now }: Share, before: string | null) =>
  db.prepare(`INSERT INTO shares (owner, board, link, visibility, title, search, about, subject, mark, files, shared_at, has_data, bytes)
    SELECT owner, id, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?14 FROM boards WHERE owner = ?1 AND id = ?2 AND deleted_at IS NULL
      AND (SELECT (COUNT(*) < ${LIMITS.sharedBoards} OR EXISTS (SELECT 1 FROM shares WHERE owner = ?1 AND board = ?2)) AND COALESCE(SUM(bytes), 0) + ?14 <= ${MOST_SHARED_BYTES}
        FROM shares WHERE owner = ?1 AND board <> ?2)
    ON CONFLICT (owner, board) DO UPDATE SET visibility = ?4, review = 'waiting', title = ?5, search = ?6, about = ?7, subject = ?8, mark = ?9, files = ?10, shared_at = ?11, has_data = ?12, bytes = ?14
      WHERE review <> 'hidden' AND files = ?13
    RETURNING ${COLUMNS}`).bind(owner, board, newLink(), visibility, title, searchable(title), about, subject, mark, files, now, hasData ? 1 : 0, before, bytes).first<ShareRow>()

/** A board that becomes public has to wait for an administrator, also when it was public before. */
export const showTo = (db: D1Database, owner: string, board: string, visibility: Visibility) =>
  db.prepare(`UPDATE shares SET visibility = ?3, review = CASE WHEN visibility = ?3 THEN review ELSE 'waiting' END
    WHERE owner = ?1 AND board = ?2 AND review <> 'hidden' RETURNING ${COLUMNS}`).bind(owner, board, visibility).first<ShareRow>()

/** The old link leads nowhere from now on. */
export const replaceLink = (db: D1Database, owner: string, board: string) =>
  db.prepare(`UPDATE shares SET link = ?3 WHERE owner = ?1 AND board = ?2 AND review <> 'hidden' RETURNING ${COLUMNS}`).bind(owner, board, newLink()).first<ShareRow>()

/** A hidden one stays, so that nobody can undo that by sharing the board again. */
export const endShare = (db: D1Database, owner: string, board: string) =>
  db.prepare(`DELETE FROM shares WHERE owner = ? AND board = ? AND review <> 'hidden'`).bind(owner, board).run()

// For visitors

/** Every question of a visitor has this, so that all reasons for not seeing a board give the same answer. */
const IS_OPEN = `shares.review <> 'hidden'
  AND EXISTS (SELECT 1 FROM boards WHERE boards.owner = shares.owner AND boards.id = shares.board AND boards.deleted_at IS NULL)
  AND EXISTS (SELECT 1 FROM users WHERE users.id = shares.owner AND users.blocked_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM switches WHERE name = 'public-off')`

export interface Shown { owner: string; board: string; title: string; about: string; files: string; isInGallery: boolean }

/** What a visitor can open with this link, or null. */
export async function openShare(db: D1Database, link: string): Promise<Shown | null> {
  if (!isLink(link)) return null
  const found = await db.prepare(`SELECT owner, board, title, about, files, visibility = 'public' AND review = 'approved' AS isInGallery
    FROM shares WHERE link = ? AND ${IS_OPEN}`).bind(link).first<Omit<Shown, 'isInGallery'> & { isInGallery: number }>()
  return found && { ...found, isInGallery: found.isInGallery === 1 }
}

export interface GalleryRow { link: string; title: string; about: string; subject: string; sharedAt: number }
const GALLERY_PAGE = 24

export interface Search { subject: string | null; words: string; /** The time and the link of the last one that the visitor has. */ after: { at: number; link: string } | null }

/** The approved public boards, the newest first. */
export async function listGallery(db: D1Database, { subject, words, after }: Search): Promise<{ boards: GalleryRow[]; hasMore: boolean }> {
  const { results } = await db.prepare(`SELECT link, title, about, subject, shared_at AS sharedAt FROM shares
    WHERE visibility = 'public' AND review = 'approved' AND (?1 IS NULL OR subject = ?1) AND (?2 = '' OR instr(search, ?2) > 0)
      AND shared_at <= ?3 AND (shared_at < ?3 OR link < ?4) AND ${IS_OPEN}
    ORDER BY shared_at DESC, link DESC LIMIT ${GALLERY_PAGE + 1}`)
    .bind(subject, searchable(words), after?.at ?? Number.MAX_SAFE_INTEGER, after?.link ?? '').all<GalleryRow>()
  return { boards: results.slice(0, GALLERY_PAGE), hasMore: results.length > GALLERY_PAGE }
}

/** Of one board. Then an administrator knows enough. */
const MOST_REPORTS = 20

export const report = (db: D1Database, { owner, board }: Shown, reason: string, text: string, now: number) =>
  db.prepare(`INSERT INTO reports (owner, board, id, reported_at, reason, text) SELECT owner, board, ?3, ?4, ?5, ?6 FROM shares
    WHERE owner = ?1 AND board = ?2 AND (SELECT COUNT(*) FROM reports WHERE owner = ?1 AND board = ?2) < ${MOST_REPORTS}`)
    .bind(owner, board, crypto.randomUUID(), now, reason, text).run()
