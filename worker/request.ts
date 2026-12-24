import type { Context } from 'hono'
import { Problem } from './errors'

/** Reads what a request says. */

const LONGEST_NAME = 60
/** Signs that cannot be seen, and those that turn the direction of the text around. */
const HIDDEN_SIGNS = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu

export async function bodyOf(context: Context): Promise<Record<string, unknown>> {
  const body: unknown = await context.req.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Problem('bad-request')
  return body as Record<string, unknown>
}

/** One line of text. */
export function textOf(value: unknown, longest: number, canBeEmpty = false): string {
  const text = typeof value === 'string' ? value.replace(HIDDEN_SIGNS, '').trim() : null
  if (text === null || (text === '' && !canBeEmpty) || text.length > longest) throw new Problem('bad-request')
  return text
}

/** A name of a person or of a folder. */
export const nameOf = (value: unknown): string => textOf(value, LONGEST_NAME)
