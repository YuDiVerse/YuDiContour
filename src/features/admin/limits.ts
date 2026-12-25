import type { Status, UsedName } from '../../cloud/api'

/** What the free plans give, see docs/costs.md. */

const MB = 1024 * 1024
const FREE: Record<UsedName | 'databaseBytes', { name: string; most: number; per: 'today' | 'this month' | 'in total'; isBytes?: true; /** What happens at the limit. */ after: string }> = {
  requests: { name: 'Requests', most: 100_000, per: 'today', after: 'the accounts and all shared boards stop until midnight UTC' },
  rowsRead: { name: 'Rows read', most: 5_000_000, per: 'today', after: 'the accounts and all shared boards stop until midnight UTC' },
  rowsWritten: { name: 'Rows written', most: 100_000, per: 'today', after: 'nobody can save to an account until midnight UTC' },
  tokenWrites: { name: 'Writes for connected apps', most: 1000, per: 'today', after: 'no app can connect or get a new token until midnight UTC' },
  databaseBytes: { name: 'Database', most: 500 * MB, per: 'in total', isBytes: true, after: 'nobody can save to an account until there is room' },
  fileBytes: { name: 'Pictures, shared boards, data and copies', most: 10_000 * MB, per: 'in total', isBytes: true, after: 'each more GB costs about two cents a month' },
  uploads: { name: 'Uploads', most: 1_000_000, per: 'this month', after: 'each more million costs $4.50' },
}

export interface Level { key: string; name: string; per: string; used: string; most: string; part: number; tone: 'good' | 'warning' | 'error'; after: string }

const numberText = (value: number) => value.toLocaleString('en')
const bytesText = (value: number) => (value < 10 * MB ? `${(value / MB).toFixed(1)} MB` : value < 1000 * MB ? `${Math.round(value / MB)} MB` : `${(value / MB / 1000).toFixed(1)} GB`)

/** How near each limit is. From half of it on it is time to do something, because busy days have three times the average. */
export function levelsOf({ counts, used }: Status): Level[] {
  return [{ name: 'databaseBytes' as const, used: counts.databaseBytes }, ...used ?? []].map(({ name, used: value }) => {
    const { most, isBytes, ...rest } = FREE[name]
    const text = isBytes ? bytesText : numberText
    const part = value / most
    return { key: name, ...rest, used: text(value), most: text(most), part, tone: part >= 0.8 ? 'error' as const : part >= 0.5 ? 'warning' as const : 'good' as const }
  }).sort((a, b) => b.part - a.part)
}

const WEEK_MS = 7 * 24 * 3600_000
/** A copy is made every Sunday morning, so with a day to spare. */
export const isCopyOld = ({ copy }: Status, now: number) => copy === null || now - copy.finishedAt > WEEK_MS + WEEK_MS / 7
