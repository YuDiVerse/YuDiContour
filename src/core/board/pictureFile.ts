import { joinParts, splitParts } from './parts'

/** The pictures of a board. */

/** Usually both have 50 KB together. Safari makes PNG, which is larger. */
export const LARGEST_PICTURE = 1024 * 1024

const starts = (bytes: Uint8Array, at: number, text: string) => [...text].every((letter, index) => bytes[at + index] === letter.charCodeAt(0))

/** The kinds that browsers make for us. Safari has no WebP. */
export function kindOf(bytes: Uint8Array): 'image/webp' | 'image/png' | null {
  if (starts(bytes, 0, 'RIFF') && starts(bytes, 8, 'WEBP')) return 'image/webp'
  return bytes[0] === 0x89 && starts(bytes, 1, 'PNG\r\n') ? 'image/png' : null
}

export interface ImageSize { type: 'image/webp' | 'image/png' | 'image/jpeg'; width: number; height: number }

/**
 * What the beginning of a picture says about it, without reading the picture itself. Null for everything else, and for
 * pictures that move, which nobody makes here.
 */
export function sizeOf(bytes: Uint8Array): ImageSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const type = kindOf(bytes)
  try {
    if (type === 'image/png') return starts(bytes, 12, 'IHDR') && !isMovingPng(bytes, view) ? { type, width: view.getUint32(16), height: view.getUint32(20) } : null
    if (type === 'image/webp') return sizeOfWebp(bytes, view)
    return bytes[0] === 0xff && bytes[1] === 0xd8 ? sizeOfJpeg(view) : null
  } catch {
    // It ends before that
    return null
  }
}

/** A PNG is a row of parts, and one before the picture itself says that it moves. Throws when no picture comes. */
function isMovingPng(bytes: Uint8Array, view: DataView): boolean {
  for (let at = 8; ; at += 12 + view.getUint32(at)) {
    if (starts(bytes, at + 4, 'acTL')) return true
    if (starts(bytes, at + 4, 'IDAT')) return false
  }
}

function sizeOfWebp(bytes: Uint8Array, view: DataView): ImageSize | null {
  const type = 'image/webp'
  if (starts(bytes, 12, 'VP8X')) {
    const isMoving = (view.getUint8(20) & 2) !== 0
    const side = (at: number) => 1 + view.getUint16(at, true) + 65536 * view.getUint8(at + 2)
    return isMoving ? null : { type, width: side(24), height: side(27) }
  }
  if (starts(bytes, 12, 'VP8L')) {
    const bits = view.getUint32(21, true)
    return view.getUint8(20) === 0x2f ? { type, width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) } : null
  }
  const isPicture = starts(bytes, 12, 'VP8 ') && starts(bytes, 23, '\x9d\x01\x2a')
  return isPicture ? { type, width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff } : null
}

/** A JPEG is a row of parts, and one of them has the size. */
function sizeOfJpeg(view: DataView): ImageSize | null {
  for (let at = 2; view.getUint8(at) === 0xff; at += 2 + view.getUint16(at + 2)) {
    const part = view.getUint8(at + 1)
    if (part >= 0xc0 && part <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(part)) return { type: 'image/jpeg', width: view.getUint16(at + 7), height: view.getUint16(at + 5) }
    // The picture itself begins
    if (part === 0xda) return null
  }
  return null
}

export const joinPictures = (light: Uint8Array, dark: Uint8Array): Uint8Array<ArrayBuffer> => joinParts([light, dark])

/** Null when it is not a file of ours. */
export function splitPictures(joined: Uint8Array<ArrayBuffer>): { light: Uint8Array<ArrayBuffer>; dark: Uint8Array<ArrayBuffer> } | null {
  const parts = joined.length > LARGEST_PICTURE ? null : splitParts(joined, 2)
  if (!parts) return null
  const [light, dark] = parts
  return kindOf(light) && kindOf(dark) ? { light, dark } : null
}
