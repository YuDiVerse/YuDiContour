import { useMemo } from 'react'
import type { CloudRecord } from '../storage/boards'
import { isBehind, isUnsent, useCloud, type CloudState } from './cloud'
import { useSignedIn } from './signedIn'
import { useApp, type AppState } from './state'

/** The boards of this browser and those of the account, as one list. */

export interface ListedBoard {
  id: string
  name: string
  /** When somebody worked on it last */
  updatedAt: number
  folder: string
  picturedAt: number | null
  deletedAt: number | null
  /** The account has the board, perhaps in an older version */
  isInAccount: boolean
  /** The account has it, or will get it */
  isOfAccount: boolean
  isInBrowser: boolean
  /** The account has something that this browser does not have: the board, or a newer version */
  isNewerInAccount: boolean
  /** It has work that the account does not have */
  isUnsent: boolean
  problem: CloudRecord['problem']
  /** Null: nobody else can see it */
  share: CloudRecord['share']
}

export interface BoardList {
  /** Last changed first */
  boards: ListedBoard[]
  /** Last deleted first */
  trash: ListedBoard[]
  /** How many are in this browser and belong to an account that is not signed in */
  hidden: number
}

export function listOf(stored: AppState['boards'], records: Readonly<Record<string, CloudRecord>>, accountId: string | null): BoardList {
  const here = new Map(stored.map(board => [board.id, board]))
  const all: ListedBoard[] = []
  let hidden = 0
  for (const { id, name, updatedAt } of stored) {
    if (records[id] && records[id].owner !== accountId) hidden++
    else if (!records[id]) {
      all.push({ id, name, updatedAt, folder: '', picturedAt: null, deletedAt: null, isInAccount: false, isOfAccount: false, isInBrowser: true, isNewerInAccount: false, isUnsent: false, problem: null, share: null })
    }
  }
  for (const record of Object.values(records)) {
    if (record.owner !== accountId) continue
    const board = here.get(record.id)
    const isNewer = board !== undefined && isUnsent(record, board.updatedAt)
    all.push({
      id: record.id, folder: record.folder, picturedAt: record.picturedAt, deletedAt: record.deletedAt, problem: record.problem,
      // Looking around changes the time in the browser too, and that is no work
      name: isNewer ? board.name : record.title, updatedAt: isNewer ? board.updatedAt : record.updatedAt,
      isInAccount: record.version > 0, isOfAccount: true, isInBrowser: board !== undefined, isNewerInAccount: isBehind(record), isUnsent: isNewer, share: record.share ?? null,
    })
  }
  return {
    boards: all.filter(({ deletedAt }) => deletedAt === null).sort((a, b) => b.updatedAt - a.updatedAt),
    trash: all.filter(({ deletedAt }) => deletedAt !== null).sort((a, b) => b.deletedAt! - a.deletedAt!),
    hidden,
  }
}

export function useBoardList(): BoardList {
  const stored = useApp(state => state.boards)
  const records = useCloud(state => state.records)
  const accountId = useSignedIn(state => state.accountId)
  return useMemo(() => listOf(stored, records, accountId), [stored, records, accountId])
}

/** The one thing that the user should know about a board in the list. */
export function markOfBoard({ isInAccount, isOfAccount, isInBrowser, isUnsent, problem }: ListedBoard, state: CloudState): { text: string; isProblem: boolean } | null {
  if (problem === 'conflict') return { text: 'Conflict', isProblem: true }
  if (problem === 'full') return { text: 'No room in the account', isProblem: true }
  if (problem === 'too-large') return { text: 'Too large for the account', isProblem: true }
  if (problem === 'refused') return { text: 'Not in the account', isProblem: true }
  if (!isOfAccount || state === 'off') return state === 'off' ? null : { text: 'Only in this browser', isProblem: false }
  if (state === 'idle' || state === 'working') return null
  if (isUnsent) return { text: isInAccount ? 'Changes not sent yet' : 'Not sent yet', isProblem: false }
  return isInBrowser ? null : { text: 'Not on this device', isProblem: false }
}
