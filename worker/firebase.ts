import { Problem } from './errors'

/** The two things that we ask Firebase, with the token of the user. So the server needs no secret of its own. */

export const FIREBASE = 'https://identitytoolkit.googleapis.com'

/** Null when it worked, otherwise the reason of Firebase, such as USER_NOT_FOUND. */
async function ask(base: string, action: 'lookup' | 'delete', apiKey: string, token: string): Promise<string | null> {
  let answer: Response
  try {
    answer = await fetch(`${base}/v1/accounts:${action}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(8000),
    })
  } catch (cause) {
    throw new Problem('unavailable', { cause })
  }
  if (answer.ok) return null
  const body = await answer.json().catch(() => null) as { error?: { message?: string } } | null
  return /^[A-Z_]+/.exec(body?.error?.message ?? '')?.[0] ?? `STATUS_${answer.status}`
}

function refuse(reason: string): never {
  if (['USER_NOT_FOUND', 'TOKEN_EXPIRED', 'INVALID_ID_TOKEN'].includes(reason)) throw new Problem('signed-out')
  if (reason === 'USER_DISABLED') throw new Problem('blocked')
  if (reason === 'CREDENTIAL_TOO_OLD_LOGIN_AGAIN') throw new Problem('sign-in-again')
  throw new Problem('unavailable', { cause: `Firebase answered ${reason}` })
}

/** A token stays valid for an hour after its user was deleted. This finds out whether the user is still there. */
export async function checkUserExists(base: string, apiKey: string, token: string): Promise<void> {
  const reason = await ask(base, 'lookup', apiKey, token)
  if (reason !== null) refuse(reason)
}

/** Deletes the user at Firebase. It is fine when somebody has done that before, and nothing else is. */
export async function deleteFirebaseUser(base: string, apiKey: string, token: string): Promise<void> {
  const reason = await ask(base, 'delete', apiKey, token)
  if (reason !== null && reason !== 'USER_NOT_FOUND') refuse(reason)
}
