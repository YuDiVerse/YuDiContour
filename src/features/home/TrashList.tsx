import { useState } from 'react'
import type { ListedBoard } from '../../store/boardList'
import { loadSync } from '../../store/cloud'
import Dialog from '../../ui/Dialog'
import { useTask } from '../../ui/useTask'
import { BoardPicture } from './BoardTile'

/** The server empties it after this time, see `TRASH_MS` in worker/platform/boards.ts. */
const TRASH_DAYS = 30

/** `now` can be a little earlier, because it is the time when the page opened. */
export const daysLeft = (deletedAt: number, now: number) => Math.min(TRASH_DAYS, Math.max(0, Math.ceil(TRASH_DAYS - (now - deletedAt) / (24 * 3600 * 1000))))
const leftText = (days: number) => (days === 0 ? 'Goes away today' : `Goes away in ${days} ${days === 1 ? 'day' : 'days'}`)

export default function TrashList({ boards, now }: { boards: readonly ListedBoard[]; now: number }) {
  const [deleting, setDeleting] = useState<readonly ListedBoard[] | null>(null)
  const { isBusy, problem, run } = useTask()
  const remove = (list: readonly ListedBoard[]) => run(async () => {
    const sync = await loadSync()
    for (const { id } of list) await sync.deleteForEver(id)
  })
  if (boards.length === 0) return <p className="py-10 text-center text-text-secondary">The trash is empty.</p>
  return (
    <>
      {problem !== null && <p role="alert" className="message tone-error mb-4">{problem}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <p className="text-text-secondary">A board stays here for {TRASH_DAYS} days. Then it goes away for ever.</p>
        <button className="key key-danger" disabled={isBusy} onClick={() => setDeleting(boards)}>Empty the trash</button>
      </div>
      <ul className="board-rows">
        {boards.map(board => (
          <li key={board.id} className="board-row flex-wrap">
            <BoardPicture board={board} className="shrink-0 w-18 h-12 rounded-lg bg-board" />
            <span className="flex-1 min-w-40">
              <strong className="block truncate font-medium">{board.name}</strong>
              <span className="text-sm text-text-secondary">{leftText(daysLeft(board.deletedAt!, now))}{board.problem === 'in-trash' && '. This browser has changes that are not in it'}</span>
            </span>
            <button className="key" disabled={isBusy} aria-label={`Restore ${board.name}`} onClick={() => void run(async () => (await loadSync()).outOfTrash(board.id))}>Restore</button>
            <button className="key key-danger" disabled={isBusy} aria-label={`Delete ${board.name} for ever`} onClick={() => setDeleting([board])}>Delete</button>
          </li>
        ))}
      </ul>
      {deleting && (
        <Dialog
          title={deleting.length === 1 ? 'Delete this board for ever?' : `Delete ${deleting.length} boards for ever?`} onClose={() => setDeleting(null)}
          actions={(
            <>
              <button className="key" onClick={() => setDeleting(null)}>Keep {deleting.length === 1 ? 'it' : 'them'}</button>
              <button className="key key-danger" onClick={() => { void remove(deleting); setDeleting(null) }}>Delete for ever</button>
            </>
          )}
        >
          <p><b>{deleting.slice(0, 5).map(({ name }) => name).join(', ')}{deleting.length > 5 && ` and ${deleting.length - 5} more`}</b> {deleting.length === 1 ? 'goes' : 'go'} away on every device, with all older versions. This cannot be undone.</p>
        </Dialog>
      )}
    </>
  )
}
