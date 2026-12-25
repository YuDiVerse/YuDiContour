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
  databaseBytes: number
}

/** This reads every account, board and shared board once. Only administrators can ask. */
export async function countAll(db: D1Database, now: number, mostWork: number): Promise<Counts> {
  const { results, meta } = await db.prepare(`SELECT (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS newUsers,
    (SELECT COUNT(DISTINCT owner) FROM boards WHERE updated_at > ?2) AS activeUsers,
    (SELECT COUNT(*) FROM boards) AS boards, (SELECT COUNT(*) FROM shares) AS shared,
    (SELECT COUNT(*) FROM connections) AS connections, (SELECT COUNT(*) FROM tables) AS tables,
    (SELECT COUNT(*) FROM day_counts WHERE day = ?3 AND work >= ?4) AS atTheirLimit`)
    .bind(now - 7 * DAY_MS, now - 30 * DAY_MS, Math.floor(now / DAY_MS), mostWork).all<Omit<Counts, 'databaseBytes'>>()
  return { ...results[0]!, databaseBytes: meta.size_after ?? 0 }
}

/** The limits belong to the whole Cloudflare account, so these numbers do too. */
export interface Used { name: UsedName; used: number }
export type UsedName = 'requests' | 'rowsRead' | 'rowsWritten' | 'tokenWrites' | 'fileBytes' | 'uploads'

type Sums = readonly { sum?: Record<string, number>; max?: Record<string, number> }[]
interface Question { name: UsedName; query: string; read(rows: Sums): number }

const sumOf = (field: string) => (rows: Sums) => rows.reduce((sum, row) => sum + (row.sum?.[field] ?? 0), 0)

/** https://developers.cloudflare.com/analytics/graphql-api/. Each one is asked alone, so that one that fails does not hide the others. */
function questionsFor(now: number): Question[] {
  const day = new Date(now).toISOString().slice(0, 10)
  const month = `${day.slice(0, 7)}-01`
  const [from, to] = [`${day}T00:00:00Z`, new Date(now).toISOString()]
  // Cloudflare measures the storage some times a day
  const recent = new Date(now - DAY_MS).toISOString()
  return [
    { name: 'requests', query: `workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: "${from}", datetime_leq: "${to}" }) { sum { requests } }`, read: sumOf('requests') },
    { name: 'rowsRead', query: `d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: "${day}", date_leq: "${day}" }) { sum { rowsRead } }`, read: sumOf('rowsRead') },
    { name: 'rowsWritten', query: `d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: "${day}", date_leq: "${day}" }) { sum { rowsWritten } }`, read: sumOf('rowsWritten') },
    { name: 'tokenWrites', query: `kvOperationsAdaptiveGroups(limit: 1000, filter: { date_geq: "${day}", date_leq: "${day}", actionType: "write" }) { sum { requests } }`, read: sumOf('requests') },
    {
      name: 'fileBytes', query: `r2StorageAdaptiveGroups(limit: 1000, filter: { datetime_geq: "${recent}", datetime_leq: "${to}" }) { max { payloadSize metadataSize } dimensions { bucketName } }`,
      read: rows => rows.reduce((sum, { max }) => sum + (max?.payloadSize ?? 0) + (max?.metadataSize ?? 0), 0),
    },
    {
      name: 'uploads', query: `r2OperationsAdaptiveGroups(limit: 1000, filter: { datetime_geq: "${month}T00:00:00Z", datetime_leq: "${to}", actionType_in: ["PutObject", "ListObjects", "CopyObject", "CreateMultipartUpload", "UploadPart", "CompleteMultipartUpload"] }) { sum { requests } }`,
      read: sumOf('requests'),
    },
  ]
}

const API = 'https://api.cloudflare.com/client/v4/graphql'

/** What Cloudflare counted. `token` may only read the analytics. Names that are missing in the answer did not work, and the log says why. */
export async function usedToday(account: string, token: string, now: number): Promise<Used[]> {
  const ask = async ({ name, query, read }: Question): Promise<Used | null> => {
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
  return (await Promise.all(questionsFor(now).map(ask))).filter(one => one !== null)
}
