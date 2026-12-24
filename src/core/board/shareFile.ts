import { LARGEST_CONTENT } from './content'
import { joinParts, splitParts } from './parts'
import { sizeOf } from './pictureFile'
import { SHARED } from './snapshot'

/** What the browser of the owner sends to share a board. The browser and the Worker use the same code, so both check the same. */

export const SUBJECTS = ['Algebra', 'Linear algebra', 'Functions', 'Calculus', 'Geometry', 'Statistics', 'Physics', 'AI', 'Other'] as const
export type Subject = typeof SUBJECTS[number]
export const LONGEST_ABOUT = 300

/** What a visitor can report, and what it is called on the pages. */
export const REASONS = {
  offensive: 'It is offensive or hateful', private: 'It shows private data of somebody', copyright: 'It is the work of somebody else', deceptive: 'It pretends to be something else', other: 'Something else',
} as const
export type Reason = keyof typeof REASONS
export const LONGEST_REPORT = 500

type Bytes = Uint8Array<ArrayBuffer>

export interface ShareFile {
  /** See `packContent`. */
  content: Bytes
  /** See `packScenes`. */
  scenes: Bytes
  light: Bytes
  dark: Bytes
  /** For messengers and search engines, which cannot show every kind. */
  card: Bytes
}

export const LARGEST_IMAGE = 700 * 1024
/** Of each side in pixels. A small file can be a picture that fills the memory of a phone. */
const LONGEST_SIDE = 2000
export const CARD_SIZE = { width: 1200, height: 630 } as const

export const LARGEST_SHARE = 16 + LARGEST_CONTENT + SHARED.bytes + 3 * LARGEST_IMAGE

function isImage(bytes: Bytes): boolean {
  const size = sizeOf(bytes)
  return size !== null && bytes.length <= LARGEST_IMAGE && Math.min(size.width, size.height) > 0 && Math.max(size.width, size.height) <= LONGEST_SIDE
}

export const joinShare = ({ content, light, dark, card, scenes }: ShareFile): Bytes => joinParts([content, light, dark, card, scenes])

/** Checks the pictures. The content is checked by `unpackContent`, and the scenes by `unpackScenes` in the browser of the visitor. */
export function splitShare(bytes: Bytes): ShareFile | null {
  const parts = splitParts(bytes, 5)
  if (!parts) return null
  const [content, light, dark, card, scenes] = parts
  const isGood = isImage(light) && isImage(dark) && isImage(card) && sizeOf(card)!.type === 'image/jpeg' && content.length <= LARGEST_CONTENT && scenes.length <= SHARED.bytes
  return isGood ? { content, light, dark, card, scenes } : null
}

/** The file that a visitor gets. */
export const joinShown = (content: Bytes, scenes: Bytes): Bytes => joinParts([content, scenes])
export function splitShown(bytes: Bytes): { content: Bytes; scenes: Bytes } | null {
  const parts = splitParts(bytes, 2)
  return parts && { content: parts[0], scenes: parts[1] }
}
