import type { Context } from 'hono'
import { Problem } from './errors'

/** Reads what a request says. */

const LONGEST_NAME = 60

export async function bodyOf(context: Context): Promise<Record<string, unknown>> {
  const body: unknown = await context.req.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Problem('bad-request')
  return body as Record<string, unknown>
}

/** A name of a person or of a folder. */
export function nameOf(value: unknown): string {
  // Signs that cannot be seen, and those that turn the direction of the text around
  const name = typeof value === 'string' ? value.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, '').trim() : ''
  if (name === '' || name.length > LONGEST_NAME) throw new Problem('bad-request')
  return name
}
