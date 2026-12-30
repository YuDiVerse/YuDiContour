import { useEffect, useState } from 'react'
import type { Version } from '../../cloud/api'
import { loadSync, useCanSeeVersions } from '../../store/cloud'
import { isBoardPage, useRoute } from '../../store/route'
import { goBackTo } from '../../store/session'
import { useApp } from '../../store/state'
import { openDialog } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'

const exact = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })

/** The older versions of the open board. Going back to one is a change like every other one, so undo takes it back. */
export default function Versions() {
  const isOpen = useApp(state => state.isOpen)
  const id = useApp(state => state.history.board.id)
  const canSee = useCanSeeVersions()
  const isHere = useRoute(({ route }) => isBoardPage(route.page))
  const [last, setLast] = useState<{ id: string } & ({ versions: Version[]; now: number } | { problem: string }) | null>(null)
  // While another board opens, the list of the last one can still be there
  const found = isOpen && last?.id === id ? last : null
  const { isBusy, problem, run } = useTask()

  useEffect(() => {
    if (!isOpen || !canSee) return
    let isOver = false
    loadSync().then(sync => sync.versionsOf(id)).then(
      versions => { if (!isOver) setLast({ id, versions, now: Date.now() }) },
      (error: unknown) => { if (!isOver) setLast({ id, problem: error instanceof Error ? error.message : 'The versions could not be loaded.' }) },
    )
    return () => { isOver = true }
  }, [id, isOpen, canSee])

  const close = () => openDialog(null)
  // The board could not open, and the list of the boards says why. Or the sign-in has ended, and the top bar says so
  useEffect(() => { if (!isHere || !canSee) close() }, [isHere, canSee])
  const said = problem ?? (found && 'problem' in found ? found.problem : null)
  if (!canSee) return null
  return (
    <Dialog title="Older versions" onClose={close}>
      {said !== null && <p role="alert" className="message tone-error mb-4">{said}</p>}
      {found === null && <p role="status" className="text-text-secondary">Loading…</p>}
      {found && 'versions' in found && (found.versions.length === 0
        ? <p className="text-text-secondary">There are none yet. Your account keeps the board as it was before each new time that you work on it, up to ten of them.</p>
        : (
          <>
            <p className="mb-3 text-text-secondary">Look at one of them. Undo brings back what you have now.</p>
            <ul className="divide-y divide-line">
              {found.versions.map(({ version, savedAt }) => (
                <li key={version} className="flex items-center gap-3 py-2">
                  <span className="flex-1 min-w-0"><b className="font-medium">{exact.format(savedAt)}</b> <span className="text-sm text-text-secondary">{timeText(savedAt, found.now)}</span></span>
                  <button className="key" disabled={isBusy} aria-label={`Go back to the version of ${exact.format(savedAt)}`} onClick={async () => { if (await run(() => goBackTo(id, version))) close() }}>Go back to it</button>
                </li>
              ))}
            </ul>
          </>
        ))}
    </Dialog>
  )
}
