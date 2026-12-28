import type { Board } from './schema'
import { nameOfFrame } from '../code/describe'

/** Looks for what should not become public by mistake: keys for services, and tables of data. */

/** The beginnings that the services use themselves. */
const KEYS: readonly RegExp[] = [
  // OpenAI, Anthropic, OpenRouter, Stripe
  /\b(?:sk|rk|pk)[-_](?:[A-Za-z]+[-_])*[A-Za-z0-9_-]{16,}/,
  // Google
  /\bAIza[\w-]{30,}/, /\bya29\.[\w-]{20,}/, /\bGOCSPX-[\w-]{20,}/,
  // GitHub, GitLab, Slack, Hugging Face, Groq, xAI, npm
  /\bgh[opsur]_\w{30,}/, /\bgithub_pat_\w{30,}/, /\bglpat-[\w-]{18,}/, /\bxox[abeoprs]-[\w-]{10,}/, /\bhf_\w{20,}/, /\bgsk_\w{20,}/, /\bxai-\w{20,}/, /\bnpm_\w{30,}/,
  // Amazon, a private key with all of its lines, also when its end is missing, and the token of a sign-in
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/, /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[^]*?-----END [A-Z ]*PRIVATE KEY-----|[^]*)/, /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/,
]
/** A name that says it, with a long value that nobody writes by hand. */
const NAMED = /(?:api[_-]?key|secret|token|passw(?:or)?d|credential)\w*["']?\s*[:=]\s*(["'])(?=[^"']*\d)(?=[^"']*[A-Za-z])[^"'\s]{12,}\1/i

const NUMBER = /(?<![\w.])\d+(?:\.\d+)?(?:e[+-]?\d+)?(?![\w.])/gi
/** More numbers in one frame than somebody writes by hand. */
export const MANY_NUMBERS = 200

const looksLikeKey = (text: string) => NAMED.test(text) || KEYS.some(key => key.test(text))

/** What stands in the place of a key. Code with it does not work any more, so it must not get back onto a board. */
export const HIDDEN_KEY = '[hidden, because it looks like a key]'
/** So much of a known key is enough to know it again, when a title or a message shows only its beginning. */
const KNOWN_START = 16

const asPattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * For a text that goes to an AI provider. `known`: keys that we know, whatever they look like. Use it before the text is cut or
 * becomes JSON, because half of a key and one between \" look different.
 */
export function hideKeys(text: string, known: readonly string[] = []): string {
  const exact = known.filter(Boolean).reduce((rest, key) => {
    const whole = rest.replaceAll(key, HIDDEN_KEY)
    return key.length > KNOWN_START ? whole.replace(new RegExp(`${asPattern(key.slice(0, KNOWN_START))}[\\w-]*`, 'g'), HIDDEN_KEY) : whole
  }, text)
  return [...KEYS, NAMED].reduce((rest, pattern) => rest.replace(new RegExp(pattern.source, `${pattern.flags}g`), HIDDEN_KEY), exact)
}

/** What the user should look at before others see the board, in whole sentences. Empty when nothing was found. */
export function warningsOf(board: Board): string[] {
  const warnings: string[] = []
  const look = (text: string, where: string) => {
    const line = text.split('\n').findIndex(looksLikeKey)
    if (line >= 0) warnings.push(`${where}${text.includes('\n') ? `, line ${line + 1},` : ''} has text that looks like a key or a password.`)
  }
  look(board.settings.name, 'The name of the board')
  board.lesson?.steps.forEach(({ title, text }, index) => look(`${title}\n${text}`, `Step ${index + 1} of the lesson`))
  for (const frame of board.frames) {
    const name = `“${nameOfFrame(frame)}”`
    look(frame.name ?? '', `The name of ${name}`)
    look(frame.code, name)
    if (frame.coordinates?.type === 'own') look([frame.coordinates.x, frame.coordinates.y, frame.coordinates.z ?? ''].join(' '), `The mapping of ${name}`)
    const numbers = frame.code.match(NUMBER)?.length ?? 0
    if (numbers >= MANY_NUMBERS) warnings.push(`${name} has ${numbers.toLocaleString('en')} numbers in its code. Everybody who opens the board can copy them.`)
  }
  return warnings
}
