import type { R2Bucket } from '@cloudflare/workers-types'

/**
 * The copies of the shared boards. Each copy has a random name of its own and never changes, so a cache can keep it.
 * Only the database knows which copy belongs to a link, and it is asked every time. So a link that is off is off at once.
 */

/** `card`: for messengers. `board`: the board and what its frames draw. */
const PARTS = ['light', 'dark', 'card', 'board'] as const
export type Part = typeof PARTS[number]
export interface Place { owner: string; board: string; files: string }

const nameOf = ({ owner, board, files }: Place, part: Part) => `shared/${owner}/${board}/${files}/${part}`

export const storeShared = (bucket: R2Bucket, place: Place, parts: Record<Part, Uint8Array<ArrayBuffer>>) =>
  Promise.all(PARTS.map(part => bucket.put(nameOf(place, part), parts[part], { httpMetadata: { contentType: 'application/octet-stream' } })))

export const removeShared = (bucket: R2Bucket, place: Place) => bucket.delete(PARTS.map(part => nameOf(place, part)))

/** All copies of one board, or of a whole account, also those that an interrupted request has left. */
export async function removeAllShared(bucket: R2Bucket, owner: string, board?: string): Promise<void> {
  const prefix = `shared/${owner}/${board === undefined ? '' : `${board}/`}`
  for (let isDone = false; !isDone;) {
    const { objects, truncated } = await bucket.list({ prefix })
    if (objects.length > 0) await bucket.delete(objects.map(({ key }) => key))
    isDone = !truncated
  }
}

/** How long a data centre keeps a copy that nobody can ask for any more. */
const CACHE_SECONDS = 24 * 3600

/** Reads a part, from the data centre of the visitor when it is there. `later` does something after the answer. */
export async function readShared(bucket: R2Bucket, place: Place, part: Part, later: (work: Promise<unknown>) => void): Promise<ArrayBuffer | null> {
  // Not everywhere, for example not in the tests
  const cache = typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default
  const key = `https://shared.contour.invalid/${place.files}/${part}`
  const kept = await cache?.match(key).catch(() => undefined)
  if (kept) return kept.arrayBuffer()
  const bytes = await (await bucket.get(nameOf(place, part)))?.arrayBuffer() ?? null
  if (bytes && cache) later(cache.put(key, new Response(bytes, { headers: { 'Cache-Control': `max-age=${CACHE_SECONDS}` } })).catch(error => console.error('cache', error)))
  return bytes
}
