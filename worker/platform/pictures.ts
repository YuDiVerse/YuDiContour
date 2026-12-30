import type { R2Bucket } from '@cloudflare/workers-types'

/** The pictures of the boards. One file has both themes, because writing a file costs and its size hardly does. */

const nameOf = (owner: string, board: string) => `boards/${owner}/${board}`

export const storePicture = (bucket: R2Bucket, owner: string, board: string, bytes: ArrayBuffer) =>
  bucket.put(nameOf(owner, board), bytes, { httpMetadata: { contentType: 'application/octet-stream' } })

export const readPicture = async (bucket: R2Bucket, owner: string, board: string) => (await bucket.get(nameOf(owner, board)))?.arrayBuffer() ?? null

/** Deleting costs nothing. Cloudflare takes up to 1,000 names at once, and an account has fewer boards. */
export async function removePictures(bucket: R2Bucket, boards: readonly { owner: string; id: string }[]): Promise<void> {
  if (boards.length > 0) await bucket.delete(boards.map(({ owner, id }) => nameOf(owner, id)))
}
