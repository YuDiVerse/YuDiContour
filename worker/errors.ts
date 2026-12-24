/** Everything that can go wrong for the browser. The app has a text for each, see `src/cloud/api.ts`. */
export type ProblemCode =
  | 'not-found' | 'signed-out' | 'no-account' | 'not-adult' | 'blocked' | 'sign-in-again'
  | 'bad-request' | 'too-large' | 'too-many' | 'unavailable' | 'internal'
  | 'conflict' | 'in-trash' | 'full' | 'too-many-shared' | 'hidden'
  | 'app-unknown' | 'app-mistake' | 'too-many-connections' | 'foreign-page'

const ANSWERS: Record<ProblemCode, readonly [status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503, message: string]> = {
  'not-found': [404, 'There is nothing here'],
  'signed-out': [401, 'Sign in first'],
  'no-account': [404, 'There is no account yet'],
  'not-adult': [403, 'An account needs the confirmation of being 18 or older'],
  blocked: [403, 'This account is blocked'],
  'sign-in-again': [403, 'Sign in once more to do this'],
  'bad-request': [400, 'The request is not valid'],
  'too-large': [413, 'The request is too large'],
  'too-many': [429, 'Too many requests. Wait a minute'],
  unavailable: [503, 'A service that we need does not answer'],
  internal: [500, 'Something went wrong on our side'],
  conflict: [409, 'Another version was saved meanwhile'],
  'in-trash': [409, 'This board is in the trash'],
  full: [409, 'There is no room for another board'],
  'too-many-shared': [409, 'There is no room for another shared board'],
  hidden: [403, 'An administrator has hidden this board'],
  'app-unknown': [400, 'The app does not say who it is'],
  'app-mistake': [400, 'The app did not ask in the right way'],
  'too-many-connections': [429, 'Too many connections today'],
  'foreign-page': [403, 'Another page cannot ask here'],
}

/** Ends a request with an answer that says what is wrong, and nothing about how the server works. */
export class Problem extends Error {
  readonly code: ProblemCode
  /** What the browser needs to go on. It goes into the answer. */
  readonly present?: { version: number; session: string }
  /** Where the user can go back to the app that asked for a connection. */
  readonly back?: string
  constructor(code: ProblemCode, options?: ErrorOptions & Pick<Problem, 'present' | 'back'>) {
    super(ANSWERS[code][1], options)
    this.code = code
    this.present = options?.present
    this.back = options?.back
  }
}

export const answerOf = (code: ProblemCode, { present, back }: Pick<Problem, 'present' | 'back'> = {}) =>
  ({ status: ANSWERS[code][0], body: { error: { code, message: ANSWERS[code][1], ...present && { present }, ...back !== undefined && { back } } } })
