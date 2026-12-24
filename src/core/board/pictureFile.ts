/** The two pictures of a board as one file: the length of the first one in four bytes, and then both. */

/** Usually both have 50 KB together. Safari makes PNG, which is larger. */
export const LARGEST_PICTURE = 1024 * 1024

const starts = (bytes: Uint8Array, at: number, text: string) => [...text].every((letter, index) => bytes[at + index] === letter.charCodeAt(0))

/** The kinds that browsers make for us. Safari has no WebP. */
export function kindOf(bytes: Uint8Array): 'image/webp' | 'image/png' | null {
  if (starts(bytes, 0, 'RIFF') && starts(bytes, 8, 'WEBP')) return 'image/webp'
  return bytes[0] === 0x89 && starts(bytes, 1, 'PNG\r\n') ? 'image/png' : null
}

export function joinPictures(light: Uint8Array, dark: Uint8Array): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(4 + light.length + dark.length)
  new DataView(joined.buffer).setUint32(0, light.length)
  joined.set(light, 4)
  joined.set(dark, 4 + light.length)
  return joined
}

/** Null when it is not a file of ours. */
export function splitPictures(joined: Uint8Array<ArrayBuffer>): { light: Uint8Array<ArrayBuffer>; dark: Uint8Array<ArrayBuffer> } | null {
  if (joined.length < 4 || joined.length > LARGEST_PICTURE) return null
  const middle = 4 + new DataView(joined.buffer, joined.byteOffset).getUint32(0)
  if (middle > joined.length) return null
  const [light, dark] = [joined.slice(4, middle), joined.slice(middle)]
  return kindOf(light) && kindOf(dark) ? { light, dark } : null
}
