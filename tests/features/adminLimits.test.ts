import { expect, it } from 'vitest'
import type { Status } from '../../src/cloud/api'
import { isCopyOld, levelsOf } from '../../src/features/admin/limits'

const counts: Status['counts'] = { users: 3, newUsers: 1, activeUsers: 2, boards: 9, shared: 1, connections: 0, tables: 0, atTheirLimit: 0, databaseBytes: 262_144_000 }

it('says how near each limit is, the nearest first', () => {
  const levels = levelsOf({ counts, used: [{ name: 'requests', used: 80_000 }, { name: 'rowsRead', used: 1_234_567 }, { name: 'fileBytes', used: 2_000 * 1024 * 1024 }], copy: null })
  expect(levels.map(({ key, used, most, tone }) => [key, used, most, tone])).toEqual([
    ['requests', '80,000', '100,000', 'error'], ['databaseBytes', '250 MB', '500 MB', 'warning'], ['rowsRead', '1,234,567', '5,000,000', 'good'], ['fileBytes', '2.0 GB', '10.0 GB', 'good'],
  ])
  // Without the numbers of Cloudflare our own is still there
  expect(levelsOf({ counts, used: null, copy: null }).map(({ key }) => key)).toEqual(['databaseBytes'])
})

it('warns when a Sunday went by without a copy', () => {
  const now = Date.UTC(2027, 0, 20)
  const madeAt = (days: number): Status => ({ counts, used: null, copy: { date: '', rows: 1, finishedAt: now - days * 24 * 3600_000 } })
  expect([isCopyOld(madeAt(1), now), isCopyOld(madeAt(7.5), now), isCopyOld(madeAt(8.5), now), isCopyOld({ ...madeAt(1), copy: null }, now)]).toEqual([false, false, true, true])
})
