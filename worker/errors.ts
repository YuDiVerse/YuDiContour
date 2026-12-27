/** Everything that can go wrong for the browser. The app has a text for each, see `src/cloud/api.ts`. */
export type ProblemCode =
  | 'not-found' | 'signed-out' | 'no-account' | 'not-adult' | 'blocked' | 'sign-in-again'
  | 'bad-request' | 'too-large' | 'too-many' | 'resting' | 'unavailable' | 'internal'
  | 'conflict' | 'in-trash' | 'full' | 'too-many-shared' | 'hidden' | 'data-missing' | 'no-room'
  | 'app-unknown' | 'app-mistake' | 'too-many-connections' | 'foreign-page' | 'only-json'

const ANSWERS: Record<ProblemCode, readonly [status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 501 | 503, message: string]> = {
  'not-found': [404, 'There is nothing here'],
  'signed-out': [401, 'Sign in first'],
  'no-account': [404, 'There is no account yet'],
  'not-adult': [403, 'An account needs the confirmation of being 18 or older'],
  blocked: [403, 'This account is blocked'],
  'sign-in-again': [403, 'Sign in once more to do this'],
  'bad-request': [400, 'The request is not valid'],
  'too-large': [413, 'The request is too large'],
  'too-many': [429, 'Too many requests. Wait a minute'],
  resting: [503, 'What the server may do in one day is used up. It goes on after midnight UTC'],
  unavailable: [503, 'A service that we need does not answer'],
  internal: [500, 'Something went wrong on our side'],
  conflict: [409, 'Another version was saved meanwhile'],
  'in-trash': [409, 'This board is in the trash'],
  full: [409, 'There is no room for another board'],
  'too-many-shared': [409, 'The account shares 50 boards or 200 MB already'],
  hidden: [403, 'An administrator has hidden this board'],
  'data-missing': [409, 'The board uses data that is not here yet'],
  'no-room': [409, 'There is no room for this data'],
  'app-unknown': [400, 'The app does not say who it is'],
  'app-mistake': [400, 'The app did not ask in the right way'],
  'too-many-connections': [429, 'Too many connections today'],
  'foreign-page': [403, 'Another page cannot ask here'],
  'only-json': [501, 'The answer is only there as JSON'],
}

/** Ends a request with an answer that says what is wrong, and nothing about how the server works. */
export class Problem extends Error {
  readonly code: ProblemCode
  /** What the browser needs to go on. It goes into the answer. */
  readonly present?: { version: number; session: string }
  /** The hashes of the tables that have to come first, and how many bytes there is room for. */
  readonly missing?: { hashes: string[]; room: number }
  /** Where the user can go back to the app that asked for a connection. */
  readonly back?: string
  constructor(code: ProblemCode, options?: ErrorOptions & Pick<Problem, 'present' | 'missing' | 'back'>) {
    super(ANSWERS[code][1], options)
    this.code = code
    this.present = options?.present
    this.missing = options?.missing
    this.back = options?.back
  }
}

/**
 * The free plans of Cloudflare end at midnight UTC, and until then every question to the database or the tokens is an
 * error. See docs/costs.md. The words are those of D1 and of KV.
 */
const USED_UP = /exceeded D1's free tier daily|limit exceeded for the day/i
export function isUsedUp(error: unknown): boolean {
  for (let one = error, deep = 0; one instanceof Error && deep < 5; one = one.cause, deep++) if (USED_UP.test(one.message)) return true
  return false
}

export const answerOf = (code: ProblemCode, { present, missing, back }: Pick<Problem, 'present' | 'missing' | 'back'> = {}) =>
  ({ status: ANSWERS[code][0], body: { error: { code, message: ANSWERS[code][1], ...present && { present }, ...missing && { missing }, ...back !== undefined && { back } } } })
