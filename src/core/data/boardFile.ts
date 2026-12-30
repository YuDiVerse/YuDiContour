import { readBoard, withoutSource, writeBoard, type ReadResult } from '../board/file'
import { LIMITS } from '../board/limits'
import type { Board } from '../board/schema'
import { unpackTable, type Tables } from './packed'

/** A board in a file, together with its tables of data. Without data it is only the board. */

/** The tables are in it as text, which takes a third more. */
export const LARGEST_FILE = LIMITS.boardBytes + Math.ceil(1.34 * LIMITS.tables * LIMITS.dataBytes)

const PART = 0x8000
function toBase64(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += PART) text += String.fromCharCode(...bytes.subarray(at, at + PART))
  return btoa(text)
}

function fromBase64(text: unknown): Uint8Array<ArrayBuffer> | null {
  try {
    return typeof text === 'string' ? Uint8Array.from(atob(text), sign => sign.charCodeAt(0)) : null
  } catch {
    return null
  }
}

/** Tables that are not there are left out, and the board still names them. */
export function writeBoardFile(board: Board, tables: Tables): string {
  const text = writeBoard(withoutSource(board))
  return tables.size === 0 ? text : `${text.slice(0, -1)},"tables":${JSON.stringify(Object.fromEntries([...tables].map(([hash, bytes]) => [hash, toBase64(bytes)])))}}`
}

export type FileResult = Extract<ReadResult, { ok: false }> | { ok: true; board: Board; tables: Tables }

/** Reads a file that may come from anywhere. A damaged table is an error, because the user would miss it only later. */
export async function readBoardFile(text: string): Promise<FileResult> {
  let boardText = text
  let list: unknown
  // The data stands at the end, so a file without it is read once
  if (text.includes('"tables":')) {
    try {
      const { tables, ...board } = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, unknown>
      if (tables !== undefined) [list, boardText] = [tables, JSON.stringify(board)]
    } catch {
      // `readBoard` says what is wrong
    }
  }
  const result = readBoard(boardText)
  if (!result.ok) return result
  const tables = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const { name, hash } of result.board.data ?? []) {
    if (typeof list !== 'object' || list === null || !Object.hasOwn(list, hash)) continue
    const bytes = fromBase64((list as Record<string, unknown>)[hash])
    if (!bytes || await unpackTable(bytes, hash) === null) return { ok: false, problems: [`The data “${name}” in this file is damaged.`] }
    tables.set(hash, bytes)
  }
  return { ok: true, board: result.board, tables }
}
