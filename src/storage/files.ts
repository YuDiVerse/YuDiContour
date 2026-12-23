import { readBoard, tooLarge, writeBoard, type ReadResult } from '../core/board/file'
import { LIMITS } from '../core/board/limits'
import type { Board } from '../core/board/schema'

/** A name that every system accepts. */
export const fileName = (board: Board) =>
  // eslint-disable-next-line no-control-regex
  `${board.settings.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[. ]+|[. ]+$/g, '') || 'board'}.json`

export function downloadBoard(board: Board): void {
  const url = URL.createObjectURL(new Blob([writeBoard(board)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName(board)
  link.click()
  // Some browsers start the download a little later
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** The size is checked first, so that a huge file is not read into memory. */
export async function readBoardFile(file: File): Promise<ReadResult> {
  if (file.size > LIMITS.boardBytes) return { ok: false, problems: [tooLarge(file.size)] }
  try {
    return readBoard(await file.text())
  } catch {
    return { ok: false, problems: ['The browser could not read this file.'] }
  }
}
