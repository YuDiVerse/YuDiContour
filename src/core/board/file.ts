import { byteLength, LIMITS } from './limits'
import { describeIssues, structureProblems } from './problems'
import { BOARD_FORMAT, BOARD_VERSION, boardSchema, type Board, type Frame } from './schema'

export type ReadResult = { ok: true; board: Board } | { ok: false; problems: string[] }

const failed = (...problems: string[]): ReadResult => ({ ok: false, problems })

export const writeBoard = (board: Board): string => JSON.stringify(board)

/** For others. The link of the board that this one was copied from is not meant for everybody. */
export const withoutSource = ({ source: _, ...board }: Board): Board => board

export const tooLarge = (bytes: number) =>
  `The board has ${Math.ceil(bytes / 1024).toLocaleString('en')} KB. The limit is ${LIMITS.boardBytes / 1024} KB.`

/** Reads a board that may come from anywhere. Nothing in it is trusted, and nothing in it is run. */
export function readBoard(text: string): ReadResult {
  const bytes = byteLength(text)
  if (bytes > LIMITS.boardBytes) return failed(tooLarge(bytes))
  let data: unknown
  try {
    // Editors on Windows can put an invisible mark at the start of a file
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    // V8 puts a part of the text into the message, and only the place is useful
    const position = /position \d+(?: \(line \d+ column \d+\))?/.exec(String(error))?.[0]
    return failed(`The file is not complete JSON${position ? `. The problem is at ${position}` : ''}.`)
  }
  return checkBoard(data)
}

/** Checks a board that is already an object, for example one from the browser's database. */
export function checkBoard(data: unknown): ReadResult {
  const { format, version } = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>
  if (format !== BOARD_FORMAT) return failed('This is not a Contour board.')
  if (typeof version === 'number' && version > BOARD_VERSION) {
    return failed('This board was made with a newer version of Contour. Reload the page to get the newest version.')
  }
  if (typeof version === 'number' && version >= 1 && version < BOARD_VERSION) {
    return failed('This board was made with an older version of Contour, which cannot be read any more.')
  }
  const result = boardSchema.safeParse(data)
  if (!result.success) return failed(...describeIssues(result.error.issues))
  const problems = structureProblems(result.data.frames)
  return problems.length > 0 ? failed(...problems) : { ok: true, board: result.data }
}

/** The same frames with new ids. A frame whose parent is not in the list gets `parentId` around it. */
export function renewFrames(frames: readonly Frame[], newId: () => string, parentId: string | null = null): Frame[] {
  const ids = new Map(frames.map(frame => [frame.id, newId()]))
  return frames.map(frame => ({
    ...frame,
    id: ids.get(frame.id)!,
    parentId: (frame.parentId !== null && ids.get(frame.parentId)) || parentId,
  }))
}

export const renewBoard = (board: Board, newId: () => string): Board =>
  ({ ...board, id: newId(), frames: renewFrames(board.frames, newId) })
