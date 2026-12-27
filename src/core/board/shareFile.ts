import { LARGEST_CONTENT } from './content'
import { joinParts, splitParts } from './parts'
import { sizeOf } from './pictureFile'
import { SHARED } from './snapshot'

/** What the browser of the owner sends to share a board. The browser and the Worker use the same code, so both check the same. */

export const SUBJECTS = ['Algebra', 'Linear algebra', 'Functions', 'Calculus', 'Geometry', 'Statistics', 'Physics', 'AI', 'Other'] as const
export type Subject = typeof SUBJECTS[number]
export const LONGEST_ABOUT = 300
/** What messengers and search engines show when the owner wrote nothing. */
export const NO_ABOUT = 'An interactive board for maths. Move it, turn it, and change its numbers.'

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
  /** The tables of the board, in its order, see `joinParts`. Null when the owner does not share them, and then the board does not name them. */
  data: Bytes | null
}

/** Of all tables of a shared board together, compressed. */
export const LARGEST_SHARED_DATA = 5 * 1024 * 1024
export const LARGEST_IMAGE = 700 * 1024
/** Of each side in pixels. A small file can be a picture that fills the memory of a phone. */
const LONGEST_SIDE = 2000
export const CARD_SIZE = { width: 1200, height: 630 } as const

/** Text for a page. Everything that comes from a board goes through this. */
export const inHtml = (text: string) => text.replace(/[&<>"'`]/g, sign => `&#${sign.charCodeAt(0)};`)

/** How large a board is in the page of somebody else, when that page does not say it. */
export const EMBED_SIZE = { width: 800, height: 480 } as const

/** What shows a shared board in the page of somebody else. WordPress keeps the attributes and removes styles, so the border is one of them. */
export const embedCode = (origin: string, link: string, title: string, { width, height }: { width: number | '100%'; height: number }) =>
  `<iframe src="${origin}/embed/${link}" title="${inHtml(title)}" width="${width}" height="${height}" frameborder="0" loading="lazy" allowfullscreen></iframe>`

export const LARGEST_SHARE = 20 + LARGEST_CONTENT + SHARED.bytes + 3 * LARGEST_IMAGE + LARGEST_SHARED_DATA

function isImage(bytes: Bytes): boolean {
  const size = sizeOf(bytes)
  return size !== null && bytes.length <= LARGEST_IMAGE && Math.min(size.width, size.height) > 0 && Math.max(size.width, size.height) <= LONGEST_SIDE
}

export const joinShare = ({ content, light, dark, card, scenes, data }: ShareFile): Bytes => joinParts([content, light, dark, card, scenes, data ?? new Uint8Array()])

/** Checks the pictures. The content is checked by `unpackContent`, and the scenes by `unpackScenes` in the browser of the visitor. */
export function splitShare(bytes: Bytes): ShareFile | null {
  const parts = splitParts(bytes, 6)
  if (!parts) return null
  const [content, light, dark, card, scenes, data] = parts
  const isGood = isImage(light) && isImage(dark) && isImage(card) && sizeOf(card)!.type === 'image/jpeg' && content.length <= LARGEST_CONTENT && scenes.length <= SHARED.bytes && data.length <= LARGEST_SHARED_DATA
  return isGood ? { content, light, dark, card, scenes, data: data.length > 0 ? data : null } : null
}

/** The file that a visitor gets. */
export const joinShown = (content: Bytes, scenes: Bytes): Bytes => joinParts([content, scenes])
export function splitShown(bytes: Bytes): { content: Bytes; scenes: Bytes } | null {
  const parts = splitParts(bytes, 2)
  return parts && { content: parts[0], scenes: parts[1] }
}
