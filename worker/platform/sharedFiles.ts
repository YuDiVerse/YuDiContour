import type { R2Bucket } from '@cloudflare/workers-types'
import { removeFolder } from './folders'

/**
 * The copies of the shared boards. Each copy has a random name of its own and never changes, so a cache can keep it.
 * Only the database knows which copy belongs to a link, and it is asked every time. So a link that is off is off at once.
 */

/** `card`: for messengers. `board`: the board and what its frames draw. `data`: its tables, when the owner shares them too. */
const PARTS = ['light', 'dark', 'card', 'board', 'data'] as const
export type Part = typeof PARTS[number]
export interface Place { owner: string; board: string; files: string }

const nameOf = ({ owner, board, files }: Place, part: Part) => `shared/${owner}/${board}/${files}/${part}`

export const storeShared = (bucket: R2Bucket, place: Place, parts: Record<Exclude<Part, 'data'>, Uint8Array<ArrayBuffer>> & { data: Uint8Array<ArrayBuffer> | null }) =>
  Promise.all(PARTS.map(part => parts[part] && bucket.put(nameOf(place, part), parts[part], { httpMetadata: { contentType: 'application/octet-stream' } })))

export const removeShared = (bucket: R2Bucket, place: Place) => bucket.delete(PARTS.map(part => nameOf(place, part)))

/** All copies of one board, or of a whole account, also those that an interrupted request has left. */
export const removeAllShared = (bucket: R2Bucket, owner: string, board?: string): Promise<void> =>
  removeFolder(bucket, `shared/${owner}/${board === undefined ? '' : `${board}/`}`)

/** How long a data centre keeps a copy that nobody can ask for any more. */
const CACHE_SECONDS = 24 * 3600

/**
 * Opens a part, from the data centre of the visitor when it is there. `later` does something after the answer. The answer is a
 * stream, because one copy can have 16 MB, and all requests of one moment share 128 MB of memory.
 */
export async function openShared(bucket: R2Bucket, place: Place, part: Part, later: (work: Promise<unknown>) => void): Promise<Response | null> {
  // Not everywhere, for example not in the tests
  const cache = typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default
  const key = `https://shared.contour.invalid/${place.files}/${part}`
  const kept = await cache?.match(key).catch(() => undefined)
  if (kept) return kept
  const found = await bucket.get(nameOf(place, part))
  if (!found) return null
  const answer = new Response(found.body as unknown as ReadableStream, { headers: { 'Cache-Control': `max-age=${CACHE_SECONDS}` } })
  if (cache) later(cache.put(key, answer.clone()).catch(error => console.error('cache', error)))
  return answer
}
