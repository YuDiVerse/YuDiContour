import { columnsOf, COPIED } from '../worker/backup.ts'

/** Turns the files of a backup into SQL, see worker/backup.ts. */

/** D1 allows 100 KB for one statement. */
const LONGEST = 90_000

const text = (value: string) => `'${value.replaceAll("'", "''")}'`
const plain = (value: unknown): string => {
  if (value === null) return 'NULL'
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  // A line break ends a statement for some tools, and SQLite cannot read the character 0 in a text
  if (typeof value === 'string') return value.split(/([\n\r\0])/).map((part, index) => (index % 2 ? `char(${part.charCodeAt(0)})` : text(part))).filter(part => part !== "''").join('||') || "''"
  throw new Error(`Not a value of the database: ${JSON.stringify(value)}`)
}

/** The statements for one file. A value that is too long for one statement follows in pieces. */
export function statementsOf(table: string, lines: string): string[] {
  if (!(table in COPIED)) throw new Error(`Unknown table ${table}`)
  const all = columnsOf(table)
  const { key } = COPIED[table]!
  return lines.split('\n').filter(Boolean).flatMap(line => {
    const row = JSON.parse(line) as unknown[]
    // The copy can be from before the last columns were added. The database has a value for them, or refuses the row
    if (row.length < key || row.length > all.length) throw new Error(`A row of ${table} has ${row.length} values and not ${all.length}`)
    const columns = all.slice(0, row.length)
    const later: string[] = []
    const where = columns.slice(0, key).map(({ name }, index) => `${name} = ${plain(row[index])}`).join(' AND ')
    const values = row.map((value, index) => {
      const { name, isBytes } = columns[index]!
      if (!isBytes) return plain(value)
      if (typeof value !== 'string' || !/^([0-9A-F]{2})*$/.test(value)) throw new Error(`The bytes of ${table} are damaged`)
      const parts = value.match(new RegExp(`.{1,${LONGEST}}`, 'g')) ?? ['']
      later.push(...parts.slice(1).map(part => `UPDATE ${table} SET ${name} = CAST(${name} || X'${part}' AS BLOB) WHERE ${where};`))
      return `X'${parts[0]}'`
    })
    return [`INSERT INTO ${table} (${columns.map(({ name }) => name).join(', ')}) VALUES (${values.join(', ')});`, ...later]
  })
}

/**
 * The rules that refuse a row belong to the work of the app. A copy is taken as it is, or one account with too much would
 * keep all others from getting their data back.
 */
export function rulesOf(migrations: readonly string[]): { off: string[]; on: string[] } {
  const rules = migrations.flatMap(text => [...text.matchAll(/CREATE TRIGGER (\w+)[\s\S]*?END;/g)])
  return { off: rules.map(([, name]) => `DROP TRIGGER ${name};`), on: rules.map(([text]) => text) }
}

/** Those that others refer to come first. */
export const ORDER = Object.keys(COPIED).reverse()

/**
 * A copy takes some minutes, and people go on working meanwhile. So a few rows can belong to something that is not in it,
 * and the present version of a board can be a newer or an older one than its row says.
 */
export const REPAIRS = [
  'DELETE FROM boards WHERE owner NOT IN (SELECT id FROM users);',
  'DELETE FROM connections WHERE owner NOT IN (SELECT id FROM users);',
  'DELETE FROM tables WHERE owner NOT IN (SELECT id FROM users);',
  'DELETE FROM board_content WHERE NOT EXISTS (SELECT 1 FROM boards WHERE boards.owner = board_content.owner AND boards.id = board_content.board);',
  'DELETE FROM boards WHERE NOT EXISTS (SELECT 1 FROM board_content WHERE board_content.owner = boards.owner AND board_content.board = boards.id);',
  `UPDATE boards SET content_version = (SELECT MAX(version) FROM board_content WHERE board_content.owner = boards.owner AND board_content.board = boards.id)
    WHERE NOT EXISTS (SELECT 1 FROM board_content WHERE board_content.owner = boards.owner AND board_content.board = boards.id AND board_content.version = boards.content_version);`.replace(/\s+/g, ' '),
  'UPDATE boards SET version = content_version WHERE version < content_version;',
  'DELETE FROM shares WHERE NOT EXISTS (SELECT 1 FROM boards WHERE boards.owner = shares.owner AND boards.id = shares.board);',
  'DELETE FROM reports WHERE NOT EXISTS (SELECT 1 FROM boards WHERE boards.owner = reports.owner AND boards.id = reports.board);',
  'DELETE FROM table_uses WHERE NOT EXISTS (SELECT 1 FROM board_content WHERE board_content.owner = table_uses.owner AND board_content.board = table_uses.board AND board_content.version = table_uses.version);',
]
