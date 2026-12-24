/** Everything that can go wrong for the browser. The app has a text for each, see `src/cloud/api.ts`. */
export type ProblemCode =
  | 'not-found' | 'signed-out' | 'no-account' | 'not-adult' | 'blocked' | 'sign-in-again'
  | 'bad-request' | 'too-large' | 'too-many' | 'unavailable' | 'internal'

const ANSWERS: Record<ProblemCode, readonly [status: 400 | 401 | 403 | 404 | 413 | 429 | 500 | 503, message: string]> = {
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
}

/** Ends a request with an answer that says what is wrong, and nothing about how the server works. */
export class Problem extends Error {
  readonly code: ProblemCode
  constructor(code: ProblemCode, options?: ErrorOptions) {
    super(ANSWERS[code][1], options)
    this.code = code
  }
}

export const answerOf = (code: ProblemCode) => ({ status: ANSWERS[code][0], body: { error: { code, message: ANSWERS[code][1] } } })
