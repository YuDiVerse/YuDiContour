import { describe, expect, it } from 'vitest'
import { daysLeft } from '../../src/features/home/TrashList'
import type { CloudRecord } from '../../src/storage/boards'
import { listOf, markOfBoard } from '../../src/store/boardList'
import { newRecord } from '../../src/store/cloud'
import { statusOf } from '../../src/store/saveStatus'

/** The server has version 3 of it, and so has this browser. */
const record = (id: string, changes: Partial<CloudRecord> = {}): CloudRecord =>
  ({ ...newRecord(id, 'ada', `${id} at the server`, 100), version: 3, base: { version: 3, mark: 'm', runs: '' }, sameAt: 500, ...changes })
const list = (stored: [id: string, updatedAt: number][], records: CloudRecord[], accountId: string | null = 'ada') =>
  listOf(stored.map(([id, updatedAt]) => ({ id, name: `${id} here`, updatedAt })), Object.fromEntries(records.map(one => [one.id, one])), accountId)

describe('the list of the boards', () => {
  it('has the boards of this browser and of the account once each, last changed first', () => {
    const { boards, trash, hidden } = list([['both', 500], ['alone', 50]], [record('both'), record('away', { base: null, sameAt: 0, updatedAt: 200 })])
    expect(boards.map(({ id, isInBrowser, isInAccount }) => [id, isInBrowser, isInAccount])).toEqual([['away', false, true], ['both', true, true], ['alone', true, false]])
    expect([trash, hidden]).toEqual([[], 0])
  })

  it('shows the name and the time of whoever has the newest work', () => {
    expect(list([['a', 500]], [record('a')]).boards[0]).toMatchObject({ name: 'a at the server', updatedAt: 100, isUnsent: false })
    expect(list([['a', 501]], [record('a')]).boards[0]).toMatchObject({ name: 'a here', updatedAt: 501, isUnsent: true })
    expect(list([['a', 500]], [record('a', { isUnsure: true })]).boards[0]).toMatchObject({ name: 'a here', isUnsent: true })
  })

  it('shows nothing of another account, and says how many there are', () => {
    const records = [record('hers', { owner: 'eve' }), record('hers-away', { owner: 'eve' })]
    expect(list([['hers', 1], ['mine', 2]], records)).toMatchObject({ hidden: 1, boards: [{ id: 'mine' }] })
    expect(list([['hers', 1]], records, null)).toEqual({ hidden: 1, boards: [], trash: [] })
  })

  it('knows what would get lost with the account', () => {
    const { boards } = list([['same', 500], ['older', 500], ['alone', 50]], [record('same'), record('older', { version: 4 }), record('away', { base: null, sameAt: 0 })])
    expect(boards.filter(({ isNewerInAccount }) => isNewerInAccount).map(({ id }) => id).sort()).toEqual(['away', 'older'])
  })

  it('has the trash apart, last deleted first, and counts its days', () => {
    const { boards, trash } = list([['a', 500]], [record('a', { deletedAt: 5 }), record('b', { deletedAt: 9 }), record('c')])
    expect([boards.map(({ id }) => id), trash.map(({ id }) => id)]).toEqual([['c'], ['b', 'a']])
    const day = 24 * 3600 * 1000
    expect([daysLeft(5, 0), daysLeft(0, 1), daysLeft(0, 29 * day), daysLeft(0, 29.5 * day), daysLeft(0, 31 * day)]).toEqual([30, 30, 1, 1, 0])
  })

  it('marks only what the user should know', () => {
    const { boards: [synced] } = list([['a', 500]], [record('a')])
    const [away, unsent, alone] = [{ ...synced, isInBrowser: false }, { ...synced, isUnsent: true }, { ...synced, isOfAccount: false, isInAccount: false }]
    expect([synced, away, unsent].map(board => markOfBoard(board, 'idle'))).toEqual([null, null, null])
    expect([synced, away, unsent].map(board => markOfBoard(board, 'offline')?.text)).toEqual([undefined, 'Not on this device', 'Changes not sent yet'])
    expect([markOfBoard(alone, 'off'), markOfBoard(alone, 'idle')?.text]).toEqual([null, 'Only in this browser'])
    expect(markOfBoard({ ...synced, problem: 'conflict' }, 'offline')).toEqual({ text: 'Conflict', isProblem: true })
  })
})

describe('the state in the top bar', () => {
  it.each([
    ['failed', 500, record('a'), 'idle', 'Not saved'],
    ['off', 500, record('a', { problem: 'conflict' }), 'idle', 'Not saved'],
    ['saved', null, undefined, 'off', 'New'],
    ['pending', 500, record('a'), 'offline', 'Saving…'],
    ['saved', 500, undefined, 'off', 'Saved in this browser'],
    ['saved', 500, undefined, 'offline', 'Saved in this browser'],
    ['saved', 500, record('a'), 'idle', 'Saved in your account'],
    // It is there, whatever happens to the connection after that
    ['saved', 500, record('a'), 'offline', 'Saved in your account'],
    ['saved', 501, record('a'), 'idle', 'Saving…'],
    ['saved', 500, record('a', { isUnsure: true }), 'working', 'Saving…'],
    ['saved', 501, record('a'), 'offline', 'Offline, saved in this browser'],
    ['saved', 501, record('a'), 'locked', 'Login ended, saved in this browser'],
    ['saved', 501, record('a'), 'signed-out', 'Signed out, saved in this browser'],
    ['saved', 500, record('a', { lacking: ['0'] }), 'idle', 'Data only here, the board is in your account'],
    ['saved', 501, record('a', { lacking: ['0'] }), 'idle', 'Saving…'],
    ['pending', 501, record('a', { problem: 'conflict' }), 'idle', 'Conflict with another device'],
    ['saved', 501, record('a', { problem: 'full' }), 'idle', 'No room in your account'],
  ] as const)('says what is true, for %s at %s with %o, the server being %s: %s', (saving, updatedAt, one, state, expected) => {
    const { text, detail = '' } = statusOf(saving, updatedAt, one, state)
    expect(text + detail).toBe(expected)
  })
})
