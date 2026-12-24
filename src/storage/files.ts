import { readBoard, tooLarge, withoutSource, writeBoard, type ReadResult } from '../core/board/file'
import { LIMITS } from '../core/board/limits'
import type { Board } from '../core/board/schema'

/** A name that every system accepts. */
export const fileName = (name: string, ending: string) =>
  // eslint-disable-next-line no-control-regex
  `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[. ]+|[. ]+$/g, '') || 'board'}.${ending}`

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Some browsers start the download a little later
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const downloadBoard = (board: Board) =>
  download(new Blob([writeBoard(withoutSource(board))], { type: 'application/json' }), fileName(board.settings.name, 'json'))

/** The size is checked first, so that a huge file is not read into memory. */
export async function readBoardFile(file: File): Promise<ReadResult> {
  if (file.size > LIMITS.boardBytes) return { ok: false, problems: [tooLarge(file.size)] }
  try {
    return readBoard(await file.text())
  } catch {
    return { ok: false, problems: ['The browser could not read this file.'] }
  }
}
