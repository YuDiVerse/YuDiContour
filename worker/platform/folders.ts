import type { R2Bucket } from '@cloudflare/workers-types'

/** Every file of an account: the pictures of its boards, what it shares, and its data. All their names begin with one of these. */
export async function removeAllFiles(bucket: R2Bucket, owner: string): Promise<void> {
  for (const kind of ['boards', 'shared', 'data']) await removeFolder(bucket, `${kind}/${owner}/`)
}

/** Removes every file whose name begins like this. */
export async function removeFolder(bucket: R2Bucket, prefix: string): Promise<void> {
  for (let isDone = false; !isDone;) {
    const { objects, truncated } = await bucket.list({ prefix })
    if (objects.length > 0) await bucket.delete(objects.map(({ key }) => key))
    isDone = !truncated
  }
}
