import { useRef, useState } from 'react'
import type { FileResult } from '../../core/data/boardFile'
import { addFramesOf } from '../../store/actions'
import { addPacked } from '../../store/tables'
import { openImported } from '../../store/session'
import { openDialog } from '../../store/ui'
import { readBoardFile } from '../../storage/files'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/Icon'

const MOST_PROBLEMS = 5

/** Opens a board from a file. `canAdd`: there is an open board that can take the frames. */
export default function OpenFile({ canAdd = false, className = 'key' }: { canAdd?: boolean; className?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [read, setRead] = useState<FileResult | null>(null)
  const close = () => setRead(null)
  const finish = (action: () => void) => () => {
    close()
    openDialog(null)
    action()
  }
  return (
    <>
      <button className={className} onClick={() => input.current?.click()}><Icon name="open" />Open a file</button>
      <input
        ref={input} type="file" accept=".json,application/json" aria-label="Board file" hidden
        onChange={async ({ target }) => {
          const file = target.files?.[0]
          if (file) setRead(await readBoardFile(file))
          // The same file can be chosen again
          target.value = ''
        }}
      />
      {read?.ok === false && (
        <Dialog title="This file cannot be opened" onClose={close} actions={<button className="key key-main" onClick={close}>OK</button>}>
          <p>Nothing of yours has changed.</p>
          <ul className="mt-3 pl-5 list-disc space-y-1 text-sm break-words">
            {read.problems.slice(0, MOST_PROBLEMS).map(problem => <li key={problem}>{problem}</li>)}
            {read.problems.length > MOST_PROBLEMS && <li>and {read.problems.length - MOST_PROBLEMS} more</li>}
          </ul>
        </Dialog>
      )}
      {read?.ok && (
        <Dialog
          title="Open this board?" onClose={close}
          actions={(
            <>
              <button className="key" onClick={close}>Cancel</button>
              {canAdd && <button className="key" onClick={finish(() => void addPacked(read.tables).then(() => addFramesOf(read.board)))}>Add to this board</button>}
              <button className="key key-main" onClick={finish(() => void openImported(read.board, read.tables))}>Open as a new board</button>
            </>
          )}
        >
          <p><b>{read.board.settings.name}</b> has {read.board.frames.length === 1 ? '1 frame' : `${read.board.frames.length} frames`}.</p>
          {(read.board.data ?? []).length > 0 && <p className="mt-2 text-sm">It brings data: {read.board.data!.map(({ name, rows }) => `${name} with ${rows.toLocaleString('en')} rows`).join(', ')}.</p>}
          <p className="mt-2 text-sm text-text-secondary">Its code does not run before you press Run, so you can look at it first.</p>
        </Dialog>
      )}
    </>
  )
}
