import { Problem } from './errors'

/** The two things that we ask Firebase, with the token of the user. So the server needs no secret of its own. */

export const FIREBASE = 'https://identitytoolkit.googleapis.com'

async function ask(base: string, action: 'lookup' | 'delete', apiKey: string, token: string): Promise<Record<string, unknown>> {
  let answer: Response
  try {
    answer = await fetch(`${base}/v1/accounts:${action}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(8000),
    })
  } catch (cause) {
    throw new Problem('unavailable', { cause })
  }
  const body = await answer.json().catch(() => ({})) as { error?: { message?: string } }
  if (answer.ok) return body as Record<string, unknown>
  const reason = body.error?.message ?? ''
  if (/^(USER_NOT_FOUND|TOKEN_EXPIRED|INVALID_ID_TOKEN|USER_DISABLED)/.test(reason)) throw new Problem('signed-out')
  if (reason.startsWith('CREDENTIAL_TOO_OLD_LOGIN_AGAIN')) throw new Problem('sign-in-again')
  throw new Problem('unavailable', { cause: `Firebase answered ${answer.status} ${reason}` })
}

/** A token stays valid for an hour after its user was deleted. This finds out whether the user is still there. */
export const checkUserExists = async (base: string, apiKey: string, token: string) => { await ask(base, 'lookup', apiKey, token) }

/** Deletes the user at Firebase. It is fine when somebody has done that before. */
export async function deleteFirebaseUser(base: string, apiKey: string, token: string): Promise<void> {
  try {
    await ask(base, 'delete', apiKey, token)
  } catch (error) {
    if (!(error instanceof Problem) || error.code !== 'signed-out') throw error
  }
}
