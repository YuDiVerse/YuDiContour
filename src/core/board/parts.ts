/** Several files as one: the length of each but the last in four bytes, and then all of them. */

export function joinParts(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const heads = parts.length - 1
  const joined = new Uint8Array(4 * heads + parts.reduce((sum, { length }) => sum + length, 0))
  const view = new DataView(joined.buffer)
  let at = 4 * heads
  parts.forEach((part, index) => {
    if (index < heads) view.setUint32(4 * index, part.length)
    joined.set(part, at)
    at += part.length
  })
  return joined
}

/** The same `count` parts without a copy, or null when these are not so many. */
export function splitParts(joined: Uint8Array<ArrayBuffer>, count: number): Uint8Array<ArrayBuffer>[] | null {
  const heads = count - 1
  if (joined.length < 4 * heads) return null
  const view = new DataView(joined.buffer, joined.byteOffset, joined.byteLength)
  const parts: Uint8Array<ArrayBuffer>[] = []
  let at = 4 * heads
  for (let index = 0; index < heads; index++) {
    const end = at + view.getUint32(4 * index)
    if (end > joined.length) return null
    parts.push(joined.subarray(at, end))
    at = end
  }
  return [...parts, joined.subarray(at)]
}
