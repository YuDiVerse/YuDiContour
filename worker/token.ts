/**
 * Checks the ID tokens of Firebase with Web Crypto. The rules are those of
 * https://firebase.google.com/docs/auth/admin/verify-id-tokens for other libraries.
 */

/** What we use of a token that was checked. */
export interface Identity {
  uid: string
  email: string | null
  name: string | null
  picture: string | null
  /** When the user last signed in, in seconds. */
  signedInAt: number
}

/** Gives the public key with this id, or null when Google has none. */
export type FindKey = (id: string) => Promise<CryptoKey | null>

/** Two clocks are never the same. */
const CLOCK_SECONDS = 30
/** Ours have about 1,000 characters. */
const LONGEST = 4096

function decode(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytesOf(part)))
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch {
    return null
  }
}

function bytesOf(part: string): Uint8Array<ArrayBuffer> {
  if (!/^[\w-]+$/.test(part)) throw new Error('This is not base64url')
  return Uint8Array.from(atob(part.replaceAll('-', '+').replaceAll('_', '/')), letter => letter.charCodeAt(0))
}

const textOr = (value: unknown, longest: number) => (typeof value === 'string' && value !== '' ? value.slice(0, longest) : null)
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Checks everything about a token except its signature. */
export function readClaims(payload: string, project: string, now: number): Identity | null {
  const claims = decode(payload)
  if (!claims) return null
  const { aud, iss, sub, exp, iat, auth_time: signedInAt } = claims
  if (aud !== project || iss !== `https://securetoken.google.com/${project}`) return null
  if (typeof sub !== 'string' || sub === '' || sub.length > 128) return null
  if (!isTime(exp) || exp <= now) return null
  if (!isTime(iat) || iat > now + CLOCK_SECONDS) return null
  if (!isTime(signedInAt) || signedInAt > now + CLOCK_SECONDS) return null
  return { uid: sub, email: textOr(claims.email, 320), name: textOr(claims.name, 100), picture: textOr(claims.picture, 500), signedInAt }
}

/** Null for every token that Google did not sign for this project, or that is not valid now. */
export async function checkToken(token: string, project: string, findKey: FindKey, now = Date.now() / 1000): Promise<Identity | null> {
  const [header = '', payload = '', signature = '', ...more] = token.length > LONGEST ? [] : token.split('.')
  if (more.length > 0) return null
  const head = decode(header)
  // The algorithm is ours to choose and never the one that the token asks for
  if (head?.alg !== 'RS256' || typeof head.kid !== 'string' || head.kid === '') return null
  // Before the signature, because this costs nothing
  const identity = readClaims(payload, project, now)
  if (!identity) return null
  const key = await findKey(head.kid)
  if (!key) return null
  try {
    const signed = new TextEncoder().encode(`${header}.${payload}`)
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytesOf(signature), signed) ? identity : null
  } catch {
    return null
  }
}
