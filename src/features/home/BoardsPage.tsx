import { useEffect, useState, type ReactNode } from 'react'
import PageShell from '../../app/PageShell'
import { loadPicture } from '../../storage/boards'
import { themeName, usePreferences } from '../../store/preferences'
import { usePictures } from '../../store/pictures'
import { deleteBoard } from '../../store/session'
import { useApp } from '../../store/state'
import Dialog from '../../ui/Dialog'
import Icon, { type IconName } from '../../ui/Icon'
import Link from '../../ui/Link'
import Logo from '../../ui/Logo'
import OpenFile from '../dialogs/OpenFile'
import { timeText } from './timeText'

type Listed = ReturnType<typeof useApp.getState>['boards'][number]

/** The address of the stored picture, null when there is none, and undefined until that is known. */
function usePicture(id: string): string | null | undefined {
  const theme = usePreferences(() => themeName())
  const version = usePictures(taken => taken[id])
  const [url, setUrl] = useState<string | null>()
  useEffect(() => {
    let made: string | undefined
    let isOver = false
    loadPicture(id).then(picture => {
      if (isOver) return
      const blob = picture?.[theme]
      made = blob instanceof Blob ? URL.createObjectURL(blob) : undefined
      setUrl(made ?? null)
    }, () => { if (!isOver) setUrl(null) })
    return () => {
      isOver = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [id, theme, version])
  return url
}

function Tile({ board: { id, name, updatedAt }, now, isLarge, onDelete }: { board: Listed; now: number; isLarge?: boolean; onDelete: () => void }) {
  const url = usePicture(id)
  return (
    <li className={`tile group ${isLarge ? 'tile-large' : ''}`}>
      <Link to={{ page: 'board', id }} className="flex flex-col h-full">
        <span className="relative flex-1 min-h-0 overflow-hidden">
          {url && <img src={url} alt="" className="tile-picture absolute inset-0 w-full h-full object-cover" />}
          {url === null && <span className="absolute inset-0 flex items-center justify-center text-line"><Logo className="w-16 h-16" /></span>}
        </span>
        <span className="tile-foot">
          <span className="min-w-0">
            <strong className="tile-name">{name}</strong>
            <span className="tile-time">{timeText(updatedAt, now)}</span>
          </span>
          {isLarge && <span className="key key-main shrink-0" aria-hidden="true">Continue</span>}
        </span>
      </Link>
      <button className="tile-delete key key-icon" onClick={onDelete} aria-label={`Delete ${name}`} title="Delete"><Icon name="trash" className="w-4.5 h-4.5" /></button>
    </li>
  )
}

const STARTS: readonly { text: string; icon: IconName; tool?: 'function' | 'surface' }[] = [
  { text: 'Empty board', icon: 'frame' },
  { text: 'A function', icon: 'function', tool: 'function' },
  { text: 'A surface in 3D', icon: 'cube', tool: 'surface' },
]

function NewBoard() {
  return (
    <li className="tile-new">
      <h2 className="sr-only">New board</h2>
      {STARTS.map(({ text, icon, tool }) => <Link key={text} to={{ page: 'board', id: null, tool }}><Icon name={icon} />{text}</Link>)}
      <OpenFile className="" />
    </li>
  )
}

const ORDERS = { changed: 'Last changed', name: 'Name' }

export default function BoardsPage() {
  const boards = useApp(state => state.boards)
  const isKnown = useApp(state => state.areBoardsKnown)
  const [order, setOrder] = useState<keyof typeof ORDERS>('changed')
  const [deleting, setDeleting] = useState<Listed | null>(null)
  const [now] = useState(() => Date.now())
  const sorted = order === 'name' ? [...boards].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : boards
  const tile = (board: Listed, isLarge?: boolean): ReactNode => <Tile key={board.id} board={board} now={now} isLarge={isLarge} onDelete={() => setDeleting(board)} />
  const [first, ...rest] = sorted
  return (
    <PageShell>
      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 pb-6">
        <h1 className="text-5xl max-sm:text-4xl">My boards</h1>
        {boards.length > 1 && (
          <span className="relative">
            <select className="key appearance-none pr-10! bg-panel! shadow-[0_0_0_1px_var(--ring)]" aria-label="Order of the boards" value={order} onChange={({ target }) => setOrder(target.value as keyof typeof ORDERS)}>
              {Object.entries(ORDERS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
            <Icon name="down" className="absolute right-3 top-1/2 -translate-y-1/2 w-4.5 h-4.5 pointer-events-none" />
          </span>
        )}
      </div>
      {isKnown && (
        <ul className="tiles">
          {first ? tile(first, true) : (
            <li className="tile tile-large flex! flex-col items-center justify-center gap-4 p-6 text-center">
              <Logo className="w-20 h-20" />
              <p className="max-w-sm text-text-secondary">Your boards will be here. They save themselves in this browser as you work.</p>
              <Link to={{ page: 'examples' }} className="key">Start with an example</Link>
            </li>
          )}
          <NewBoard />
          {rest.map(board => tile(board))}
        </ul>
      )}
      {deleting && (
        <Dialog
          title="Delete this board?" onClose={() => setDeleting(null)}
          actions={(
            <>
              <button className="key" onClick={() => setDeleting(null)}>Keep it</button>
              <button className="key key-danger" onClick={() => { void deleteBoard(deleting.id); setDeleting(null) }}>Delete for ever</button>
            </>
          )}
        >
          <p><b>{deleting.name}</b> goes away with all its frames and its code. This cannot be undone.</p>
        </Dialog>
      )}
    </PageShell>
  )
}
