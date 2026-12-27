import { expect, it } from 'vitest'
import type { Status } from '../../src/cloud/api'
import { isCopyOld, levelsOf, roomOf } from '../../src/features/admin/limits'

const counts: Status['counts'] = { users: 3, newUsers: 1, activeUsers: 2, boards: 9, shared: 1, connections: 0, tables: 0, atTheirLimit: 0 }

it('says how near each limit of the day is, the nearest first', () => {
  const levels = levelsOf({ used: [{ name: 'rowsRead', used: 1_234_567 }, { name: 'requests', used: 80_000 }, { name: 'rowsWritten', used: 50_000 }] })
  expect(levels.map(({ key, used, most, tone }) => [key, used, most, tone])).toEqual([
    ['requests', '80,000', '100,000', 'error'], ['rowsWritten', '50,000', '100,000', 'warning'], ['rowsRead', '1,234,567', '5,000,000', 'success'],
  ])
  expect(levelsOf({ used: null })).toEqual([])
})

it('says how much room is left', () => {
  const MB = 1024 * 1024
  const { database, files } = roomOf({ databaseBytes: 250 * MB, fileBytes: 2000 * MB })
  expect(database).toMatchObject({ used: '250 MB', most: '500 MB', free: '250 MB', part: 0.5, tone: 'warning' })
  expect(files).toMatchObject({ used: '2.0 GB', most: '10.0 GB', free: '8.0 GB', part: 0.2, tone: 'success' })
  // R2 goes on above its free amount, and costs money there
  expect(roomOf({ databaseBytes: 0, fileBytes: 12_000 * MB }).files).toMatchObject({ used: '12.0 GB', free: '0.0 MB', tone: 'error' })
  expect(roomOf({ databaseBytes: 0, fileBytes: 'no-token' }).files).toBeNull()
})

it('warns when a Sunday went by without a copy', () => {
  const now = Date.UTC(2027, 0, 20)
  const madeAt = (days: number): Status => ({ counts, used: null, copy: { date: '', rows: 1, finishedAt: now - days * 24 * 3600_000 } })
  expect([isCopyOld(madeAt(1), now), isCopyOld(madeAt(7.5), now), isCopyOld(madeAt(8.5), now), isCopyOld({ ...madeAt(1), copy: null }, now)]).toEqual([false, false, true, true])
})
