import type { Board } from '../core/board/schema'
import { LIMITS } from '../core/board/limits'
import { LARGEST_FILE, readBoardFile as read, writeBoardFile, type FileResult } from '../core/data/boardFile'
import type { Tables } from '../core/data/packed'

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

export const downloadBoard = (board: Board, tables: Tables) =>
  download(new Blob([writeBoardFile(board, tables)], { type: 'application/json' }), fileName(board.settings.name, 'json'))

/** The size is checked first, so that a huge file is not read into memory. */
export const DATA_FILES = '.csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain'

/** The text of a table. A spreadsheet writes it in one of these three ways. Throws when it is too large. */
export async function readDataFile(file: File): Promise<string> {
  if (file.size > LIMITS.dataBytes) throw new Error(`This file has ${(file.size / 1024 / 1024).toFixed(1)} MB. Up to ${LIMITS.dataBytes / 1024 / 1024} MB are possible, so leave out rows or columns that you do not need.`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const mark = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null
  if (mark) return new TextDecoder(mark).decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export async function readBoardFile(file: File): Promise<FileResult> {
  if (file.size > LARGEST_FILE) return { ok: false, problems: ['The file is too large for a board.'] }
  try {
    return await read(await file.text())
  } catch {
    return { ok: false, problems: ['The browser could not read this file.'] }
  }
}
