import type { D1Database } from '@cloudflare/workers-types'

/** How much is there and how much was used today, for the administrators. */

const DAY_MS = 24 * 3600_000

export interface Counts {
  users: number
  newUsers: number
  activeUsers: number
  boards: number
  shared: number
  connections: number
  tables: number
  /** Accounts that reached what one of them may write today, see worker/budget.ts. */
  atTheirLimit: number
}

/** This reads every account, board and shared board once. Only administrators can ask. */
export async function countAll(db: D1Database, now: number, mostWork: number): Promise<Counts> {
  const { results } = await db.prepare(`SELECT (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS newUsers,
    (SELECT COUNT(DISTINCT owner) FROM boards WHERE updated_at > ?2) AS activeUsers,
    (SELECT COUNT(*) FROM boards) AS boards, (SELECT COUNT(*) FROM shares) AS shared,
    (SELECT COUNT(*) FROM connections) AS connections, (SELECT COUNT(*) FROM tables) AS tables,
    (SELECT COUNT(*) FROM day_counts WHERE day = ?3 AND work >= ?4) AS atTheirLimit`)
    .bind(now - 7 * DAY_MS, now - 30 * DAY_MS, Math.floor(now / DAY_MS), mostWork).all<Counts>()
  return results[0]!
}

/** How much one account keeps. The small pictures in its list of boards are not in it. `uid`: finds the person in the console of Firebase. */
export interface Kept { id: string; uid: string; name: string; database: number; files: number }

/** The page shows them all at once, so there is an end. */
export const MOST_ACCOUNTS = 1000

/**
 * All accounts, first those that use most of the free 500 MB or of the free 10 GB, and how large the database is.
 * This reads one row for each board, table and shared board, and two for each account.
 */
export async function listKept(db: D1Database, most = MOST_ACCOUNTS): Promise<{ databaseBytes: number; accounts: Kept[]; hasMore: boolean }> {
  const { results, meta } = await db.prepare(`SELECT id, firebase_uid AS uid, name, COALESCE(kept, 0) AS database, COALESCE(filed, 0) AS files FROM users LEFT JOIN (
      SELECT owner, SUM(kept) AS kept, SUM(filed) AS filed FROM (
        SELECT owner, SUM(bytes) AS kept, 0 AS filed FROM boards GROUP BY owner
        UNION ALL SELECT owner, 0, SUM(size) FROM tables GROUP BY owner
        UNION ALL SELECT owner, 0, SUM(bytes) FROM shares GROUP BY owner
      ) GROUP BY owner
    ) AS uses ON uses.owner = users.id ORDER BY MAX(20 * COALESCE(kept, 0), COALESCE(filed, 0)) DESC, created_at DESC, id LIMIT ?`).bind(most + 1).all<Kept>()
  return { databaseBytes: meta.size_after ?? 0, accounts: results.slice(0, most), hasMore: results.length > most }
}

/** The limits belong to the whole Cloudflare account, so these numbers do too. */
export interface Used { name: UsedName; used: number }
export type UsedName = 'requests' | 'rowsRead' | 'rowsWritten' | 'tokenWrites' | 'uploads'

type Sums = readonly { sum?: Record<string, number>; max?: Record<string, number> }[]
interface Question<Name extends string = UsedName> { name: Name; query: string; read(rows: Sums): number }

const sumOf = (field: string) => (rows: Sums) => rows.reduce((sum, row) => sum + (row.sum?.[field] ?? 0), 0)

/** https://developers.cloudflare.com/analytics/graphql-api/. Each one is asked alone, so that one that fails does not hide the others. */
function questionsFor(now: number): Question[] {
  const day = new Date(now).toISOString().slice(0, 10)
  const month = `${day.slice(0, 7)}-01`
  const [from, to] = [`${day}T00:00:00Z`, new Date(now).toISOString()]
  return [
    { name: 'requests', query: `workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: "${from}", datetime_leq: "${to}" }) { sum { requests } }`, read: sumOf('requests') },
    { name: 'rowsRead', query: `d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: "${day}", date_leq: "${day}" }) { sum { rowsRead } }`, read: sumOf('rowsRead') },
    { name: 'rowsWritten', query: `d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: "${day}", date_leq: "${day}" }) { sum { rowsWritten } }`, read: sumOf('rowsWritten') },
    { name: 'tokenWrites', query: `kvOperationsAdaptiveGroups(limit: 1000, filter: { date_geq: "${day}", date_leq: "${day}", actionType: "write" }) { sum { requests } }`, read: sumOf('requests') },
    {
      name: 'uploads', query: `r2OperationsAdaptiveGroups(limit: 1000, filter: { datetime_geq: "${month}T00:00:00Z", datetime_leq: "${to}", actionType_in: ["PutObject", "ListObjects", "CopyObject", "CreateMultipartUpload", "UploadPart", "CompleteMultipartUpload"] }) { sum { requests } }`,
      read: sumOf('requests'),
    },
  ]
}

const API = 'https://api.cloudflare.com/client/v4/graphql'

/** `token` may only read the analytics. Null when it did not work, and the log says why. */
async function ask<Name extends string>(account: string, token: string, { name, query, read }: Question<Name>): Promise<{ name: Name; used: number } | null> {
  try {
    const answer = await fetch(API, {
      method: 'POST', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `query ($account: string!) { viewer { accounts(filter: { accountTag: $account }) { rows: ${query} } } }`, variables: { account } }),
    })
    const { data, errors } = await answer.json() as { data?: { viewer?: { accounts?: { rows?: Sums }[] } } | null; errors?: { message: string }[] | null }
    const rows = data?.viewer?.accounts?.[0]?.rows
    if (!rows) throw new Error(errors?.map(({ message }) => message).join('; ') || `Status ${answer.status}`)
    return { name, used: read(rows) }
  } catch (error) {
    console.error('usage', name, error instanceof Error ? error.message : '')
    return null
  }
}

/** What Cloudflare counted. Names that are missing in the answer did not work. */
export const usedToday = async (account: string, token: string, now: number): Promise<Used[]> =>
  (await Promise.all(questionsFor(now).map(question => ask(account, token, question)))).filter(one => one !== null)

/** All files of the whole Cloudflare account. It measures them some times a day, so the newest upload can be missing. */
export async function fileBytes(account: string, token: string, now: number): Promise<number | null> {
  const [from, to] = [new Date(now - DAY_MS).toISOString(), new Date(now).toISOString()]
  const answer = await ask(account, token, {
    name: 'fileBytes', query: `r2StorageAdaptiveGroups(limit: 1000, filter: { datetime_geq: "${from}", datetime_leq: "${to}" }) { max { payloadSize metadataSize } dimensions { bucketName } }`,
    read: rows => rows.reduce((sum, { max }) => sum + (max?.payloadSize ?? 0) + (max?.metadataSize ?? 0), 0),
  })
  return answer && answer.used
}
