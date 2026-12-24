import type { Context, MiddlewareHandler } from 'hono'
import type { Env } from './app'
import { Problem } from './errors'
import { findUser } from './platform/users'

/** Reads what a request says. */

const LONGEST_NAME = 60
/** Signs that cannot be seen, and those that turn the direction of the text around. */
const HIDDEN_SIGNS = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu

export async function bodyOf(context: Context): Promise<Record<string, unknown>> {
  const body: unknown = await context.req.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Problem('bad-request')
  return body as Record<string, unknown>
}

/** For what needs an account, and not only somebody who is signed in. */
export const withAccount: MiddlewareHandler<Env> = async (context, next) => {
  const user = await findUser(context.env.DB, context.get('identity').uid)
  if (!user) throw new Problem('no-account')
  // Reading still works, because the boards belong to the user
  if (user.blockedAt !== null && context.req.method !== 'GET') throw new Problem('blocked')
  context.set('user', user)
  await next()
}

/** A name that somebody else made up, without what does not belong into one line. */
export const cleanName = (name: string, longest: number): string => name.replace(HIDDEN_SIGNS, '').trim().slice(0, longest)

/** One line of text. */
export function textOf(value: unknown, longest: number, canBeEmpty = false): string {
  const text = typeof value === 'string' ? value.replace(HIDDEN_SIGNS, '').trim() : null
  if (text === null || (text === '' && !canBeEmpty) || text.length > longest) throw new Problem('bad-request')
  return text
}

/** A name of a person or of a folder. */
export const nameOf = (value: unknown): string => textOf(value, LONGEST_NAME)
