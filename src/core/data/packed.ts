import { hashOf, pack, unpack } from '../board/gzip'
import { byteLength, LIMITS } from '../board/limits'
import type { TableAbout } from '../board/schema'
import type { Table } from './table'
import { writeTable } from './writeTable'

/**
 * A table of a board as it is stored and sent: CSV, compressed. Its name is the hash of these bytes, so it never changes, two
 * boards with the same data share it, and everybody who gets it can check it. The board itself only has a `TableAbout`.
 */

export type Bytes = Uint8Array<ArrayBuffer>
/** By their hashes. */
export type Tables = ReadonlyMap<string, Bytes>

/** Numbers can get a little longer when they are written in the kept form. */
const LARGEST_TEXT = 2 * LIMITS.dataBytes

/** Null when it is too large, also when it is compressed. */
export async function packTable(name: string, table: Table): Promise<{ about: TableAbout; bytes: Bytes } | null> {
  const text = writeTable(table)
  if (byteLength(text) > LARGEST_TEXT) return null
  const bytes = await pack(text)
  if (bytes.length > LIMITS.dataBytes) return null
  const columns = table.columns.map(one => ({ name: one.name, kind: one.kind }))
  return { about: { name, hash: await hashOf(bytes), columns, rows: table.rows, bytes: bytes.length }, bytes }
}

/** The text of a table, or null when these are not the bytes that the hash belongs to. */
export async function unpackTable(bytes: Bytes, hash: string): Promise<string | null> {
  if (bytes.length > LIMITS.dataBytes || await hashOf(bytes) !== hash) return null
  const text = await unpack(bytes, LARGEST_TEXT)
  return text && new TextDecoder().decode(text)
}
