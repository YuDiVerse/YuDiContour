import type { FindKey } from './token'

const ADDRESS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
/** A token with an unknown key makes us ask again, but not more often than this. */
const PAUSE_MS = 60_000

interface Known { keys: Map<string, CryptoKey>; goodUntil: number; askedAt: number }

const maxAge = (header: string | null) => Number(/max-age=(\d+)/.exec(header ?? '')?.[1] ?? 0) * 1000

async function load(ask: typeof fetch, now: number): Promise<Known> {
  const answer = await ask(ADDRESS)
  if (!answer.ok) throw new Error(`The keys of Google answered ${answer.status}`)
  const { keys } = await answer.json() as { keys: (JsonWebKey & { kid: string })[] }
  const made = await Promise.all(keys.map(async ({ kid, kty, n, e }) =>
    [kid, await crypto.subtle.importKey('jwk', { kty, n, e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])] as const))
  return { keys: new Map(made), goodUntil: now + maxAge(answer.headers.get('Cache-Control')), askedAt: now }
}

/** Finds the public keys of Google and keeps them for as long as Google allows. */
export function googleKeys(ask: typeof fetch = (...request) => fetch(...request), clock = Date.now): FindKey {
  let known: Known | null = null
  return async id => {
    const now = clock()
    const mayAsk = !known || now >= known.goodUntil || (!known.keys.has(id) && now >= known.askedAt + PAUSE_MS)
    if (mayAsk) known = await load(ask, now)
    return known!.keys.get(id) ?? null
  }
}
