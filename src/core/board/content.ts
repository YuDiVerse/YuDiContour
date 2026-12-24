import { checkBoard, tooLarge } from './file'
import { byteLength, LIMITS } from './limits'
import type { Board } from './schema'

/** What the cloud keeps of a board: compressed JSON. The browser and the Worker use the same code, so both check the same. */

export interface Content {
  board: Board
  /** Frames whose code has finished. They run again when the board opens */
  finished: string[]
  /** Frames from a file that the user did not run yet. Another device must not run them either */
  foreign: string[]
}

export type ContentResult = { ok: true; content: Content } | { ok: false; problems: string[] }

/** The ids of the frames, beside a board of the largest size. */
const BESIDE_BYTES = 20 * 1024
/** JSON never gets larger by compressing it, except for a few bytes. */
export const LARGEST_CONTENT = LIMITS.boardBytes + BESIDE_BYTES + 1024

const failed = (...problems: string[]): ContentResult => ({ ok: false, problems })

export async function packContent({ board, finished, foreign }: Content): Promise<Uint8Array<ArrayBuffer>> {
  const text = JSON.stringify({ board, finished, foreign })
  return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
}

/** The text, or null when it is damaged or gets too large. A small file can become a huge one, so it stops at the limit. */
async function unpack(bytes: Uint8Array<ArrayBuffer>, limit: number): Promise<string | null> {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let [size, text] = [0, '']
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      size += value.byteLength
      if (size > limit) {
        void reader.cancel().catch(() => {})
        return null
      }
      text += decoder.decode(value, { stream: true })
    }
  } catch {
    return null
  }
}

/** Reads what the other side sent. Nothing in it is trusted. */
export async function unpackContent(bytes: Uint8Array<ArrayBuffer>): Promise<ContentResult> {
  const text = await unpack(bytes, LIMITS.boardBytes + BESIDE_BYTES)
  if (text === null) return failed('The content is damaged or too large.')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return failed('The content is not complete JSON.')
  }
  if (typeof data !== 'object' || data === null) return failed('The content is not a board.')
  const { board, finished, foreign, ...others } = data as Record<string, unknown>
  if (Object.keys(others).length > 0) return failed('The content has parts that are not known.')
  const result = checkBoard(board)
  if (!result.ok) return result
  const bytesOfBoard = byteLength(JSON.stringify(result.board))
  if (bytesOfBoard > LIMITS.boardBytes) return failed(tooLarge(bytesOfBoard))
  const ids = new Set(result.board.frames.map(({ id }) => id))
  const areFrames = (list: unknown): list is string[] => Array.isArray(list) && list.length <= ids.size && list.every(id => ids.has(id as string))
  if (!areFrames(finished) || !areFrames(foreign)) return failed('The content names frames that it does not have.')
  return { ok: true, content: { board: result.board, finished, foreign } }
}

/**
 * What the user made, without where they look. Panning and zooming are no work, so two versions that differ
 * only in that are the same, and nobody has to choose between them.
 */
function workOf({ id: _, view: __, frames, ...rest }: Board): string {
  return JSON.stringify({ ...rest, frames: frames.map(({ view: ___, camera: ____, ...frame }) => frame) })
}

/** Two boards with the same mark have the same work in them. */
export async function markOf(board: Board): Promise<string> {
  // Order of the keys: an object that was checked or changed can have another one
  const text = JSON.stringify(sorted(JSON.parse(workOf(board))))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
}

/** What a board has beside its work. It differs without a change by the user, so it is apart from the mark. */
export const runsOf = ({ finished, foreign }: Pick<Content, 'finished' | 'foreign'>) => JSON.stringify([[...finished].sort(), [...foreign].sort()])

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, one]) => [key, sorted(one)]))
}
