import type { D1Database } from '@cloudflare/workers-types'
import { LIMITS } from '../../src/core/board/limits'
import type { Identity } from '../token'

/** The table of the accounts. Every query names the Firebase user that the token proved. */

export interface User {
  id: string
  email: string | null
  name: string
  picture: string | null
  adultConfirmedAt: number
  maxBoards: number
  createdAt: number
  blockedAt: number | null
}

export const USER_COLUMNS = `id, email, name, picture, adult_confirmed_at AS adultConfirmedAt, max_boards AS maxBoards,
  created_at AS createdAt, blocked_at AS blockedAt`

export const findUser = (db: D1Database, uid: string) =>
  db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE firebase_uid = ?`).bind(uid).first<User>()

/** Two tabs can do this at the same time. Then both get the account of the first one. */
export async function createUser(db: D1Database, { uid, email, picture }: Identity, name: string, now: number): Promise<User> {
  await db.prepare(`INSERT INTO users (id, firebase_uid, email, name, picture, adult_confirmed_at, created_at, max_boards)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (firebase_uid) DO NOTHING`)
    .bind(crypto.randomUUID(), uid, email, name, picture, now, now, LIMITS.accountBoards).run()
  return (await findUser(db, uid))!
}

export const renameUser = (db: D1Database, uid: string, name: string) =>
  db.prepare(`UPDATE users SET name = ? WHERE firebase_uid = ? RETURNING ${USER_COLUMNS}`).bind(name, uid).first<User>()

/** The address and the picture belong to the way of signing in, so they follow it. */
export const refreshUser = (db: D1Database, { uid, email, picture }: Identity) =>
  db.prepare(`UPDATE users SET email = ?, picture = ? WHERE firebase_uid = ? RETURNING ${USER_COLUMNS}`).bind(email, picture, uid).first<User>()

/** See the column in `migrations`. It is made once, also when two devices ask at the same moment. */
export async function keySecretOf(db: D1Database, uid: string): Promise<string> {
  const known = await db.prepare('SELECT key_secret FROM users WHERE firebase_uid = ?').bind(uid).first<string>('key_secret')
  if (known !== null) return known
  const made = [...crypto.getRandomValues(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2, '0')).join('')
  return (await db.prepare('UPDATE users SET key_secret = COALESCE(key_secret, ?) WHERE firebase_uid = ? RETURNING key_secret').bind(made, uid).first<string>('key_secret'))!
}

/** Removes everything that we have about a user. The boards, their versions and their copies for others name the user, so they go too. */
export const deleteUser = (db: D1Database, uid: string) => db.prepare('DELETE FROM users WHERE firebase_uid = ?').bind(uid).run()

/** The same for somebody who is blocked, except that the block stays. Else a new account would end it. */
export const emptyUser = (db: D1Database, uid: string) => db.batch([
  db.prepare('DELETE FROM boards WHERE owner = (SELECT id FROM users WHERE firebase_uid = ?)').bind(uid),
  db.prepare('DELETE FROM connections WHERE owner = (SELECT id FROM users WHERE firebase_uid = ?)').bind(uid),
  db.prepare('DELETE FROM tables WHERE owner = (SELECT id FROM users WHERE firebase_uid = ?)').bind(uid),
  db.prepare('DELETE FROM token_counts WHERE owner = (SELECT id FROM users WHERE firebase_uid = ?)').bind(uid),
  db.prepare("UPDATE users SET email = NULL, name = '', picture = NULL, key_secret = NULL WHERE firebase_uid = ?").bind(uid),
])

export const answers = async (db: D1Database) => (await db.prepare('SELECT 1 AS one').first<number>('one')) === 1
