import type { D1Database } from '@cloudflare/workers-types'
import type { Review, Visibility } from './shares'

/** What administrators ask the database. These are the only questions about the boards of everybody. */

export interface ReviewRow {
  link: string
  title: string
  about: string
  subject: string
  visibility: Visibility
  review: Review
  /** Names the copy that the administrator looked at, see `decide`. */
  files: string
  sharedAt: number
  owner: string
  ownerName: string
  isOwnerBlocked: boolean
  reports: { reason: string; text: string; reportedAt: number }[]
}

const MOST = 50

/** What waits for a decision comes first: reports, then new public boards, then what is hidden. */
export async function listForReview(db: D1Database): Promise<ReviewRow[]> {
  const { results } = await db.prepare(`SELECT link, title, about, subject, visibility, review, files, shared_at AS sharedAt, shares.owner, users.name AS ownerName,
      users.blocked_at IS NOT NULL AS isOwnerBlocked,
      (SELECT json_group_array(json_object('reason', reason, 'text', text, 'reportedAt', reported_at)) FROM reports WHERE reports.owner = shares.owner AND reports.board = shares.board) AS reports
    FROM shares JOIN users ON users.id = shares.owner
    WHERE (visibility = 'public' AND review = 'waiting') OR review = 'hidden' OR EXISTS (SELECT 1 FROM reports WHERE reports.owner = shares.owner AND reports.board = shares.board)
    ORDER BY review = 'hidden', reports = '[]', shared_at LIMIT ${MOST}`).all<Omit<ReviewRow, 'reports' | 'isOwnerBlocked'> & { reports: string; isOwnerBlocked: number }>()
  return results.map(row => ({ ...row, isOwnerBlocked: row.isOwnerBlocked === 1, reports: JSON.parse(row.reports) as ReviewRow['reports'] }))
}

export const listBlocked = async (db: D1Database) =>
  (await db.prepare(`SELECT id, name, blocked_at AS blockedAt FROM users WHERE blocked_at IS NOT NULL ORDER BY blocked_at DESC LIMIT ${MOST}`).all<{ id: string; name: string; blockedAt: number }>()).results

/** False when the owner has changed it since the administrator looked at it. Hiding always works, because the board of the link is the problem then. */
export const decide = async (db: D1Database, link: string, review: Review, files: string) =>
  (await db.prepare(`UPDATE shares SET review = ?2 WHERE link = ?1 AND (?2 = 'hidden' OR files = ?3) RETURNING link`).bind(link, review, files).first('link')) !== null

export const dropReports = (db: D1Database, link: string) =>
  db.prepare('DELETE FROM reports WHERE (owner, board) = (SELECT owner, board FROM shares WHERE link = ?)').bind(link).run()

export const block = async (db: D1Database, id: string, since: number | null) =>
  (await db.prepare('UPDATE users SET blocked_at = CASE WHEN ?2 IS NULL THEN NULL ELSE COALESCE(blocked_at, ?2) END WHERE id = ?1 RETURNING id').bind(id, since).first('id')) !== null

export const isPublicOff = async (db: D1Database) => (await db.prepare("SELECT since FROM switches WHERE name = 'public-off'").first('since')) !== null

export const turnPublicOff = (db: D1Database, isOff: boolean, now: number) => (isOff
  ? db.prepare("INSERT INTO switches (name, since) VALUES ('public-off', ?) ON CONFLICT DO NOTHING").bind(now)
  : db.prepare("DELETE FROM switches WHERE name = 'public-off'")).run()
