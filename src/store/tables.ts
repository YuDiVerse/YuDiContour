import { ApiProblem } from '../cloud/api'
import { storeAgain } from './cloud'
import type { Board, TableAbout } from '../core/board/schema'
import { packTable, unpackTable, type Bytes, type Tables } from '../core/data/packed'
import type { Table } from '../core/data/table'
import { loadTable, storeTable, type PackedTables } from '../storage/boards'
import { downloadBoard } from '../storage/files'
import { loadSync } from './cloud'
import { accountIdNow } from './signedIn'

/**
 * The data of the boards. A board only names its tables by their hashes. Their bytes are in the database of this browser, and
 * in the account. They are stored with the board that names them, so a board never names data that nobody has.
 */

/**
 * What this page has added or read. Undo can bring back a board that uses it, after another tab has cleaned the database.
 * So every save looks whether all of it is still there.
 */
const known = new Map<string, Bytes>()

/** Where a table is that this browser does not have. Null: it is not there either. */
type Source = (hash: string) => Promise<Bytes | null>
const fromAccount: Source = async hash => (accountIdNow() === null ? null : (await loadSync()).tableOf(hash))
let source = fromAccount
let isOwnBoard = true
/** For the page of a shared board, whose data belongs to somebody else and is not stored. */
export function readTablesFrom(other: Source): void {
  source = other
  isOwnBoard = false
}

/** Takes the table of a preview for a board. Null when it is too large. */
export async function addTable(name: string, table: Table): Promise<TableAbout | null> {
  const packed = await packTable(name, table)
  if (!packed) return null
  known.set(packed.about.hash, packed.bytes)
  return packed.about
}

/** Tables from a file or from the page of a shared board. The others are left out, and then the board says that they are missing. */
export async function addPacked(tables: Tables): Promise<void> {
  for (const [hash, bytes] of tables) if (await unpackTable(bytes, hash) !== null) known.set(hash, bytes)
}

/** Only from this browser. */
export async function bytesHere(hash: string): Promise<Bytes | null> {
  const bytes = known.get(hash) ?? (isOwnBoard ? await loadTable(hash) : null)
  if (bytes) known.set(hash, bytes)
  return bytes ?? null
}

/** From wherever it is. Null when nobody has it. Throws an `ApiProblem` when that is not known. */
async function bytesOf(hash: string): Promise<Bytes | null> {
  const here = await bytesHere(hash)
  if (here) return here
  const bytes = await source(hash)
  if (!bytes || await unpackTable(bytes, hash) === null) return null
  known.set(hash, bytes)
  // For the next visit. When there is no room, it comes from the account again
  if (isOwnBoard) await storeTable(hash, bytes).catch(error => console.error('[tables]', error))
  return bytes
}

/** The CSV of a table, or in words for the user why it is not there. */
export async function textOf(hash: string): Promise<{ text: string } | { why: string }> {
  try {
    const bytes = await bytesOf(hash)
    const text = bytes && await unpackTable(bytes, hash)
    if (text) return { text }
  } catch (error) {
    if (!(error instanceof ApiProblem)) console.error('[tables]', error)
    return { why: error instanceof ApiProblem ? error.message : 'This browser could not read it.' }
  }
  return { why: isOwnBoard ? 'It is neither in this browser nor in your account. Add it again under the same name.' : 'It could not be loaded.' }
}

/** Somebody adds a table that the open board names already, perhaps because it was nowhere any more. Then it is stored again. */
export async function bringBack(board: Board, hash: string): Promise<void> {
  if (!await loadTable(hash)) await storeAgain(board.id, [[hash, known.get(hash)!]])
}

/** Saves a board as a file, with its data. Tables that cannot be had now are missing in it, and then this returns their names. */
export async function exportBoard(board: Board): Promise<string[]> {
  const tables = await tablesOf(board)
  downloadBoard(board, tables)
  return namesWithout(board, tables)
}

/** The names of the data of a board that is not in `tables`. */
export const namesWithout = ({ data = [] }: Board, tables: Tables): string[] =>
  data.filter(({ hash }) => !tables.has(hash)).map(({ name }) => name)

/** What this page knows of the data of a board, to store it with the board. */
export const knownTablesOf = ({ data = [] }: Board): PackedTables =>
  data.flatMap(({ hash }) => (known.has(hash) ? [[hash, known.get(hash)!] as const] : []))

/**
 * The tables of a board that can be had, for a file or for others. This page keeps them, so it is also for the moment before a
 * board loses them: undo can bring them back when they are nowhere else any more. `isSure`: throws when the account does not answer.
 */
export async function tablesOf({ data = [] }: Board, isSure = false): Promise<Map<string, Bytes>> {
  const found = new Map<string, Bytes>()
  for (const { hash } of data) {
    const bytes = await bytesOf(hash).catch((error: unknown) => {
      if (isSure && error instanceof ApiProblem) throw error
      return null
    })
    if (bytes) found.set(hash, bytes)
  }
  return found
}
