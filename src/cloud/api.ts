import type { ProblemCode } from '../../worker/errors'

/** Asks our API. It never throws anything but an `ApiProblem`, also when nobody answers. */

export interface Account { id: string; name: string; email: string | null; createdAt: number; maxBoards: number }

/** `offline`: no answer, or one that is not from our API. */
export type ApiProblemCode = ProblemCode | 'offline'

const TEXTS: Partial<Record<ApiProblemCode, string>> = {
  offline: 'The server cannot be reached. Your boards work without it. Check your connection, or try again later.',
  'too-many': 'That were too many requests. Wait a minute and try again.',
  'bad-request': 'The server did not accept this. A name has 1 to 60 characters.',
  'signed-out': 'You are not signed in any more. Sign in again.',
  'not-adult': 'An account is only for people who are 18 or older.',
  unavailable: 'The server could not reach the sign-in service. Try again in a moment.',
}

export class ApiProblem extends Error {
  readonly code: ApiProblemCode
  constructor(code: ApiProblemCode) {
    super(TEXTS[code] ?? 'Something went wrong on the server. Try again later.')
    this.code = code
  }
}

const TIMEOUT_MS = 15_000

async function ask<T>(method: string, path: string, token: string, body?: object): Promise<T> {
  let answer: Response
  let data: unknown
  try {
    answer = await fetch(`/api${path}`, {
      method, signal: AbortSignal.timeout(TIMEOUT_MS), body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${token}`, ...body && { 'Content-Type': 'application/json' } },
    })
    data = await answer.json()
  } catch {
    throw new ApiProblem('offline')
  }
  if (answer.ok) return data as T
  throw new ApiProblem((data as { error?: { code?: ProblemCode } } | null)?.error?.code ?? 'offline')
}

export const getAccount = (token: string) => ask<Account>('GET', '/account', token)
export const createAccount = (token: string, name: string, isAdult: boolean) => ask<Account>('POST', '/account', token, { name, isAdult })
export const renameAccount = (token: string, name: string) => ask<Account>('PATCH', '/account', token, { name })
export const getAccountData = (token: string) => ask<object>('GET', '/account/data', token)
export const deleteAccount = (token: string) => ask<object>('DELETE', '/account', token)
