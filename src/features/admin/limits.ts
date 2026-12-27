import type { Status, Storage, UsedName } from '../../cloud/api'

/** What the free plans give, see docs/costs.md. */

const MB = 1024 * 1024
type Name = UsedName | 'databaseBytes' | 'fileBytes'
const FREE: Record<Name, { name: string; most: number; per: 'today' | 'this month' | 'in total'; isBytes?: true; /** What happens at the limit. */ after: string }> = {
  requests: { name: 'Requests', most: 100_000, per: 'today', after: 'the accounts and all shared boards stop until midnight UTC' },
  rowsRead: { name: 'Rows read', most: 5_000_000, per: 'today', after: 'the accounts and all shared boards stop until midnight UTC' },
  rowsWritten: { name: 'Rows written', most: 100_000, per: 'today', after: 'nobody can save to an account until midnight UTC' },
  tokenWrites: { name: 'Writes for connected apps', most: 1000, per: 'today', after: 'no app can connect or get a new token until midnight UTC' },
  databaseBytes: { name: 'Database', most: 500 * MB, per: 'in total', isBytes: true, after: 'nobody can save to an account until there is room' },
  fileBytes: { name: 'Files', most: 10_000 * MB, per: 'in total', isBytes: true, after: 'each more GB costs about two cents a month' },
  uploads: { name: 'Uploads', most: 1_000_000, per: 'this month', after: 'each more million costs $4.50' },
}

export interface Level { key: Name; name: string; per: string; used: string; most: string; free: string; part: number; tone: 'success' | 'warning' | 'error'; after: string }

const numberText = (value: number) => value.toLocaleString('en')
export const bytesText = (value: number) => (value < 10 * MB ? `${(value / MB).toFixed(1)} MB` : value < 1000 * MB ? `${Math.round(value / MB)} MB` : `${(value / MB / 1000).toFixed(1)} GB`)

/** How near a limit is. From half of it on it is time to do something, because busy days have three times the average. */
function levelOf(key: Name, value: number): Level {
  const { most, isBytes, ...rest } = FREE[key]
  const text = isBytes ? bytesText : numberText
  const part = value / most
  return { key, ...rest, used: text(value), most: text(most), free: text(Math.max(0, most - value)), part, tone: part >= 0.8 ? 'error' : part >= 0.5 ? 'warning' : 'success' }
}

/** What was used today, the nearest limit first. */
export const levelsOf = ({ used }: Pick<Status, 'used'>): Level[] => (used ?? []).map(({ name, used: value }) => levelOf(name, value)).sort((a, b) => b.part - a.part)

/** The two places that can get full. Nobody knows how large the files are when that is no number. */
export const roomOf = ({ databaseBytes, fileBytes }: Pick<Storage, 'databaseBytes' | 'fileBytes'>) =>
  ({ database: levelOf('databaseBytes', databaseBytes), files: typeof fileBytes === 'number' ? levelOf('fileBytes', fileBytes) : null })

const WEEK_MS = 7 * 24 * 3600_000
/** A copy is made every Sunday morning, so with a day to spare. */
export const isCopyOld = ({ copy }: Status, now: number) => copy === null || now - copy.finishedAt > WEEK_MS + WEEK_MS / 7
