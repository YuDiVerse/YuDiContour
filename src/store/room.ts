import { useMemo } from 'react'
import { create } from 'zustand'
import { LIMITS } from '../core/board/limits'
import { loadAllStored, loadRecords, type StoredBoard } from '../storage/boards'
import { listOf, useBoardList, type BoardList } from './boardList'
import { useCloud } from './cloud'
import { accountIdNow, useSignedIn } from './signedIn'
import { openDialog } from './ui'

/**
 * How many boards somebody can have, and the question when there is no room for one more. It comes before a new board
 * opens and never after somebody has worked on it. What is there stays: a board above the limit can be opened,
 * changed and saved. For an account the server decides, and this only asks earlier.
 */

export interface Room {
  isGuest: boolean
  used: number
  most: number
  isFull: boolean
  /** The trash counts too, so putting something into it would not help */
  isTrashFull: boolean
}

function roomOf({ boards, trash }: Pick<BoardList, 'boards' | 'trash'>, accountId: string | null, maxBoards: number | null): Room {
  const isGuest = accountId === null
  const most = isGuest ? LIMITS.guestBoards : maxBoards ?? LIMITS.accountBoards
  // A board that is only in this browser takes no room in the account
  const used = isGuest ? boards.length : boards.filter(({ isOfAccount }) => isOfAccount).length
  const isTrashFull = !isGuest && used + trash.length >= 2 * most
  return { isGuest, used, most, isFull: used >= most || isTrashFull, isTrashFull }
}

export function useRoom(): Room {
  const list = useBoardList()
  const accountId = useSignedIn(state => state.accountId)
  const maxBoards = useCloud(state => state.maxBoards)
  return useMemo(() => roomOf(list, accountId, maxBoards), [list, accountId, maxBoards])
}

/** As it is in the database now, because another tab can have made a board. Without a database there is nothing to count. */
export async function readRoom(): Promise<Room> {
  const [stored, records] = await Promise.all([loadAllStored() as Promise<StoredBoard[]>, loadRecords()]).catch(() => [[], []])
  const list = listOf(stored.map(({ id, updatedAt }) => ({ id, updatedAt, name: '' })), Object.fromEntries(records.map(record => [record.id, record])), accountIdNow())
  return roomOf(list, accountIdNow(), useCloud.getState().maxBoards)
}

const LIST_WAIT_MS = 4000

/** A browser that has never seen the boards of the account does not know whether it is full. Then it waits for the first list, but not for long. */
export async function accountIsKnown(): Promise<void> {
  const owner = accountIdNow()
  if (owner === null) return
  const isOver = () => {
    const { state, maxBoards, records } = useCloud.getState()
    return maxBoards !== null || (state !== 'idle' && state !== 'working') || Object.values(records).some(record => record.owner === owner)
  }
  if (isOver()) return
  await new Promise<void>(resolve => {
    const end = () => { clearTimeout(timer); stop(); resolve() }
    const timer = setTimeout(end, LIST_WAIT_MS)
    const stop = useCloud.subscribe(() => { if (isOver()) end() })
  })
}

/** What the user wanted when there was no room. It goes on as soon as there is some. */
export const useWanted = create<{ goOn: (() => void) | null }>(() => ({ goOn: null }))

/** Asks the user to make room. */
function askForRoom(goOn: () => void): void {
  useWanted.setState({ goOn })
  openDialog('room')
}

/** Whether one more board can be made now. If not, the user is asked, and `goOn` happens after there is room. */
export async function hasRoom(goOn: () => void): Promise<boolean> {
  await accountIsKnown()
  if (!(await readRoom()).isFull) return true
  askForRoom(goOn)
  return false
}
