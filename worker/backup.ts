import type { D1Database, R2Bucket } from '@cloudflare/workers-types'

/**
 * Once a week a copy of the database goes to a bucket of its own, so that the accounts and their boards survive the
 * loss of the database. For a mistake of the last 7 days the Time Travel of D1 is better, see docs/operations.md.
 * `scripts/restore.ts` makes a database of such a copy.
 *
 * The free plan gives 10 ms of the processor for each run. So SQLite writes the text, the Worker only carries it, and
 * each run does a few files and leaves a note where the next one goes on.
 */

type Row = readonly [rows: number, last: string | null, text: string | null]
interface Table {
  /** The first ones are the key, in its order. `*` marks bytes, which JSON cannot have. A new one goes to the end, because the copies from before it have to work too. */
  columns: string
  key: number
  /** What a row takes in the file, beside a little. In SQL. */
  size: string
}

/** Those that others refer to come later, so that nearly everything in the copy has what it belongs to. */
export const COPIED: Record<string, Table> = {
  table_uses: { columns: 'owner hash board version', key: 4, size: '0' },
  tables: { columns: 'owner hash file size stored_at', key: 2, size: '0' },
  reports: { columns: 'owner board id reported_at reason text', key: 3, size: 'length(text)' },
  shares: { columns: 'owner board link visibility review title search about subject mark files shared_at has_data bytes', key: 2, size: 'length(about)' },
  board_content: { columns: 'owner board version saved_at content*', key: 3, size: '2 * length(content)' },
  boards: { columns: 'owner id title folder version content_version session created_at updated_at pictured_at deleted_at bytes', key: 2, size: '0' },
  connections: { columns: 'owner id client name can_write created_at used_at', key: 2, size: '0' },
  users: { columns: 'id firebase_uid email name picture adult_confirmed_at max_boards created_at blocked_at key_secret', key: 1, size: '0' },
  switches: { columns: 'name since', key: 1, size: '0' },
}
/** They only count for one day. */
export const NOT_COPIED = ['token_counts', 'day_counts']

export const columnsOf = (table: string) => COPIED[table]!.columns.split(' ').map(name => ({ name: name.replace('*', ''), isBytes: name.endsWith('*') }))

export interface CopiedFile { name: string; table: string; rows: number }
/** What `about.json` in the folder of a copy says. */
export interface Copy {
  date: string
  startedAt: number
  files: CopiedFile[]
  /** Null when everything is there. */
  next: { table: string; after: (string | number)[] | null } | null
  finishedAt: number | null
}

const DAY_MS = 24 * 3600_000
/** Four copies are there at any time. What somebody deletes is gone from all of them after this. */
export const KEPT_DAYS = 34
/** Characters in one file. D1 allows 2 MB for one text, and the largest board has 1.1 million as text. */
const FILE_SIZE = 400_000
const FILE_ROWS = 500
/** In one run. */
const RUN_SIZE = 800_000
const RUN_FILES = 8

export const folderOf = (date: string) => `d1/${date}`
export const NEWEST = 'd1/newest.json'

/** The next rows after a key, as many as fit into one file, and at least one. */
async function read(db: D1Database, table: string, after: readonly (string | number)[] | null): Promise<Row> {
  const { key, size } = COPIED[table]!
  const columns = columnsOf(table)
  const keys = columns.slice(0, key).map(({ name }) => name).join(', ')
  const [row] = (await db.prepare(`WITH some AS (SELECT * FROM ${table} ${after ? `WHERE (${keys}) > (${after.map(() => '?').join(', ')})` : ''} ORDER BY ${keys} LIMIT ${FILE_ROWS}),
    sized AS (SELECT *, ROW_NUMBER() OVER (ORDER BY ${keys}) AS place_, SUM(${size} + 400) OVER (ORDER BY ${keys}) AS size_ FROM some),
    fitting AS (SELECT * FROM sized WHERE place_ = 1 OR size_ <= ${FILE_SIZE})
    SELECT COUNT(*) AS count, (SELECT json_array(${keys}) FROM fitting ORDER BY place_ DESC LIMIT 1) AS last,
      group_concat(json_array(${columns.map(({ name, isBytes }) => (isBytes ? `hex(${name})` : name)).join(', ')}), char(10)) AS text FROM fitting`)
    .bind(...after ?? []).all<{ count: number; last: string | null; text: string | null }>()).results
  return [row!.count, row!.last, row!.text]
}

const dateOf = (now: number) => new Date(now).toISOString().slice(0, 10)

/** One run. True when the copy of today is complete. */
export async function backUp(db: D1Database, bucket: R2Bucket, now: number): Promise<boolean> {
  const date = dateOf(now)
  const folder = folderOf(date)
  const about = `${folder}/about.json`
  const names = Object.keys(COPIED)
  const copy: Copy = await (await bucket.get(about))?.json<Copy>() ?? { date, startedAt: now, files: [], next: { table: names[0]!, after: null }, finishedAt: null }
  if (!copy.next) return true
  let size = 0
  for (let done = 0; copy.next && done < RUN_FILES && size < RUN_SIZE; done++) {
    const { table, after }: NonNullable<Copy['next']> = copy.next
    const [rows, last, text] = await read(db, table, after)
    if (rows > 0) {
      const name = `${table}-${String(copy.files.length + 1).padStart(5, '0')}.jsonl`
      await bucket.put(`${folder}/${name}`, text!)
      copy.files.push({ name, table, rows })
      size += text!.length
      copy.next = { table, after: JSON.parse(last!) as (string | number)[] }
    } else {
      const following = names[names.indexOf(table) + 1]
      copy.next = following === undefined ? null : { table: following, after: null }
    }
  }
  if (!copy.next) copy.finishedAt = now
  await bucket.put(about, JSON.stringify(copy))
  if (copy.next) return false
  await bucket.put(NEWEST, JSON.stringify({ date, finishedAt: now, rows: copy.files.reduce((sum, file) => sum + file.rows, 0) }))
  return true
}

/** Every day, also when no new copy gets complete. Only the names say how old a copy is, so nothing else can keep one. */
export async function removeOldCopies(bucket: R2Bucket, now: number): Promise<void> {
  const oldest = folderOf(dateOf(now - KEPT_DAYS * DAY_MS))
  const { objects } = await bucket.list({ prefix: 'd1/2', limit: 1000 })
  const old = objects.map(({ key }) => key).filter(key => key < oldest)
  if (old.length > 0) await bucket.delete(old)
}

export interface Newest { date: string; finishedAt: number; rows: number }
export const newestCopy = async (bucket: R2Bucket): Promise<Newest | null> => await (await bucket.get(NEWEST))?.json<Newest>() ?? null
