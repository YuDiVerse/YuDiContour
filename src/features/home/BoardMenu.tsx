import { useState } from 'react'
import { LIMITS } from '../../core/board/limits'
import type { ListedBoard } from '../../store/boardList'
import { loadSync, useCanSeeVersions, useCloud } from '../../store/cloud'
import { navigate } from '../../store/route'
import { seenBy } from '../../store/saveStatus'
import { deleteBoard, duplicateBoard, renameBoard, trashBoard } from '../../store/session'
import { openDialog } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/Icon'
import { useTask } from '../../ui/useTask'

interface MenuProps {
  board: ListedBoard
  /** The names of all folders */
  folders: readonly string[]
  onClose: () => void
}

/** What somebody can do with a board without opening it. */
export default function BoardMenu({ board: { id, name, folder, isInAccount, isOfAccount, problem, share }, folders, onClose }: MenuProps) {
  const [newName, setNewName] = useState(name)
  const [newFolder, setNewFolder] = useState(folder)
  const [isDeleting, setIsDeleting] = useState(false)
  const isSignedIn = useCloud(({ state }) => state !== 'off')
  const canSeeVersions = useCanSeeVersions()
  const { isBusy, problem: failure, run } = useTask()
  const doIt = (work: () => Promise<unknown>) => async () => { if (await run(work)) onClose() }

  if (isDeleting) return (
    <Dialog
      title="Delete this board?" onClose={onClose}
      actions={(
        <>
          <button className="key" onClick={onClose}>Keep it</button>
          <button className="key key-danger" disabled={isBusy} onClick={doIt(() => deleteBoard(id))}>Delete for ever</button>
        </>
      )}
    >
      <p><b>{name}</b> is only in this browser. It goes away with all its frames and its code. This cannot be undone.</p>
    </Dialog>
  )
  return (
    <Dialog title={name} onClose={onClose}>
      {failure !== null && <p role="alert" className="message tone-error mb-4">{failure}</p>}
      <div className="space-y-5">
        <form className="flex items-end gap-2.5" onSubmit={event => { event.preventDefault(); void doIt(() => renameBoard(id, newName.trim()))() }}>
          <label className="flex-1 min-w-0 text-sm font-medium">
            Name
            <input className="field mt-1 font-normal" required maxLength={LIMITS.nameLength} value={newName} onChange={({ target }) => setNewName(target.value)} />
          </label>
          <button className="key" disabled={isBusy || !newName.trim() || newName.trim() === name}>Rename</button>
        </form>
        {isOfAccount && (
          <form className="flex items-end gap-2.5" onSubmit={event => { event.preventDefault(); void doIt(async () => (await loadSync()).moveTo(id, newFolder.trim()))() }}>
            <label className="flex-1 min-w-0 text-sm font-medium">
              Folder
              <input className="field mt-1 font-normal" list="folders" maxLength={60} placeholder="No folder" value={newFolder} onChange={({ target }) => setNewFolder(target.value)} />
            </label>
            <datalist id="folders">{folders.map(one => <option key={one} value={one} />)}</datalist>
            <button className="key" disabled={isBusy || newFolder.trim() === folder}>Move</button>
          </form>
        )}
        <div className="flex flex-wrap gap-2.5">
          <button className="key" disabled={isBusy} onClick={doIt(() => duplicateBoard(id))}><Icon name="copy" className="w-4 h-4" />Duplicate</button>
          {isInAccount && <button className="key" onClick={() => { onClose(); navigate({ page: 'board', id }); openDialog('share') }}><Icon name={seenBy(share).icon} className="w-4 h-4" />Seen by: {seenBy(share).text.toLowerCase()}</button>}
          {share && share.review !== 'hidden' && <button className="key" disabled={isBusy} onClick={doIt(async () => (await loadSync()).makePrivate(id))}><Icon name="lock" className="w-4 h-4" />Make it private</button>}
          {isInAccount && canSeeVersions && <button className="key" onClick={() => { onClose(); navigate({ page: 'board', id }); openDialog('versions') }}><Icon name="clock" className="w-4 h-4" />Older versions</button>}
          {isSignedIn && !isOfAccount && <button className="key" disabled={isBusy} onClick={doIt(async () => (await loadSync()).addToAccount([id]))}><Icon name="user" className="w-4 h-4" />Add to my account</button>}
          {isInAccount
            ? <button className="key key-danger" disabled={isBusy} onClick={doIt(() => trashBoard(id))}><Icon name="trash" className="w-4 h-4" />Move to the trash</button>
            : <button className="key key-danger" disabled={isBusy} onClick={() => setIsDeleting(true)}><Icon name="trash" className="w-4 h-4" />Delete</button>}
        </div>
        {problem === 'conflict' && <p className="text-sm text-text-secondary">This board was changed on two devices. Open it to choose a version.</p>}
      </div>
    </Dialog>
  )
}
