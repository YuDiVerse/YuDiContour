import { useEffect, useState } from 'react'
import PageShell from '../../app/PageShell'
import { useBoardList, type ListedBoard } from '../../store/boardList'
import { askCloud, loadSync, useCloud } from '../../store/cloud'
import { prefer, usePreferences } from '../../store/preferences'
import { useApp } from '../../store/state'
import { Choice } from '../../ui/fields'
import Icon, { type IconName } from '../../ui/Icon'
import Link from '../../ui/Link'
import Logo from '../../ui/Logo'
import { useTask } from '../../ui/useTask'
import OpenFile from '../dialogs/OpenFile'
import BoardMenu from './BoardMenu'
import BoardTile from './BoardTile'
import TrashList from './TrashList'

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
const TRASH = Symbol('trash')

const boardsText = (count: number) => (count === 1 ? '1 board' : `${count} boards`)

/** What is not as usual about the account. Nothing when everything is in order. */
function AccountNews({ boards, hidden }: { boards: readonly ListedBoard[]; hidden: number }) {
  const state = useCloud(cloud => cloud.state)
  const maxBoards = useCloud(cloud => cloud.maxBoards)
  const [isLater, setIsLater] = useState(false)
  const { isBusy, problem, run } = useTask()
  const count = boards.filter(({ isInAccount }) => isInAccount).length
  const apart = boards.filter(({ isOfAccount }) => !isOfAccount)
  const signIn = <Link to={{ page: 'account' }} className="key">Sign in</Link>
  return (
    <div className="space-y-2.5 mb-5 empty:hidden">
      {state === 'offline' && <p role="status" className="message tone-warning">The server cannot be reached. You see what this browser knows. What you change is sent later.</p>}
      {state === 'resting' && <p role="status" className="message tone-warning">The server does no more today, and goes on after midnight UTC. You see what this browser knows. What you change is sent then.</p>}
      {state === 'locked' && (
        <div role="alert" className="message tone-error flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-48">The login in front of this page has ended. Your changes are safe in this browser. Reload the page and log in again to send them.</p>
          <button className="key" onClick={() => location.reload()}>Reload the page</button>
        </div>
      )}
      {state === 'signed-out' && <div role="alert" className="message tone-error flex flex-wrap items-center gap-3"><p className="flex-1 min-w-48">You are signed out, so nothing is sent to your account. Your changes are safe in this browser.</p>{signIn}</div>}
      {state === 'blocked' && <p role="alert" className="message tone-error">Your account is blocked. You can open its boards, and what you change stays in this browser.</p>}
      {hidden > 0 && (
        <div role="status" className="message flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-48">{boardsText(hidden)} in this browser {hidden === 1 ? 'belongs' : 'belong'} to {state === 'off' ? 'an account' : 'another account'}. Sign in there to see {hidden === 1 ? 'it' : 'them'}.</p>
          {state === 'off' && signIn}
        </div>
      )}
      {state === 'off' && apart.length > 0 && (
        <div className="message flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-48">{apart.length === 1 ? 'This board is' : 'These boards are'} only in this browser, and {apart.length === 1 ? 'goes' : 'go'} away when you delete its data. With an account you have {apart.length === 1 ? 'it' : 'them'} on every device.</p>
          {hidden === 0 && signIn}
        </div>
      )}
      {maxBoards !== null && count >= 0.8 * maxBoards && (
        <p role="status" className="message tone-warning">
          Your account has {count} of {maxBoards} boards. {count >= maxBoards ? 'New boards stay in this browser only, until you put one into the trash.' : 'After that, new boards stay in this browser only.'}
        </p>
      )}
      {state !== 'off' && maxBoards !== null && apart.length > 0 && !isLater && (
        <div role="status" className="message flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-48">{boardsText(apart.length)} {apart.length === 1 ? 'is' : 'are'} only in this browser. Add {apart.length === 1 ? 'it' : 'them'} to your account to have {apart.length === 1 ? 'it' : 'them'} on every device.</p>
          <button className="key" onClick={() => setIsLater(true)}>Not now</button>
          <button className="key key-main" disabled={isBusy} onClick={() => void run(async () => (await loadSync()).addToAccount(apart.map(({ id }) => id)))}>Add to my account</button>
        </div>
      )}
      {problem !== null && <p role="alert" className="message tone-error">{problem}</p>}
    </div>
  )
}

export default function BoardsPage() {
  const { boards, trash, hidden } = useBoardList()
  const isKnown = useApp(state => state.areBoardsKnown)
  const isAsking = useCloud(({ state, maxBoards }) => (state === 'idle' || state === 'working') && maxBoards === null)
  const { boardsAs: as, boardOrder: order } = usePreferences()
  const [text, setText] = useState('')
  const [chosen, setChosen] = useState<string | typeof TRASH | null>(null)
  const [moreId, setMoreId] = useState<string | null>(null)
  const [now] = useState(() => Date.now())
  useEffect(askCloud, [])

  const folders = [...new Set(boards.map(({ folder }) => folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  // Its last board can leave a folder, and then the folder is gone
  const place = typeof chosen === 'string' && !folders.includes(chosen) ? null : chosen
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const found = boards.filter(({ name, folder }) => (place === null || folder === place) && words.every(word => name.toLowerCase().includes(word)))
  if (order === 'name') found.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const isAll = place === null && words.length === 0
  const more = boards.find(({ id }) => id === moreId)
  const chip = (value: typeof chosen, name: string, count: number) => (
    <button key={String(value)} className="key" aria-pressed={place === value} onClick={() => setChosen(value)}>{name}<span className="text-sm opacity-70">{count}</span></button>
  )
  const tileOf = (board: ListedBoard, isLarge?: boolean) => <BoardTile key={board.id} board={board} now={now} as={as} isLarge={isLarge} onMore={() => setMoreId(board.id)} />

  return (
    <PageShell>
      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 pb-6">
        <h1 className="text-5xl max-sm:text-4xl">My boards</h1>
        {place !== TRASH && boards.length > 1 && (
          <div className="flex flex-wrap items-center gap-2.5 max-sm:w-full">
            <input type="search" className="field w-56! max-sm:w-full!" aria-label="Search by name" placeholder="Search by name" value={text} onChange={({ target }) => setText(target.value)} />
            <span className="relative max-sm:flex-1">
              <select className="key appearance-none w-full pr-10! bg-panel! shadow-[0_0_0_1px_var(--ring)]" aria-label="Order of the boards" value={order} onChange={({ target }) => prefer({ boardOrder: target.value as keyof typeof ORDERS })}>
                {Object.entries(ORDERS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
              <Icon name="down" className="absolute right-3 top-1/2 -translate-y-1/2 w-4.5 h-4.5 pointer-events-none" />
            </span>
            <Choice label="Show as" isLabelHidden value={as} onChange={boardsAs => prefer({ boardsAs })} options={[{ value: 'grid', text: 'Pictures' }, { value: 'list', text: 'List' }]} />
          </div>
        )}
      </div>
      <AccountNews boards={boards} hidden={hidden} />
      {(folders.length > 0 || trash.length > 0 || place === TRASH) && (
        <div role="group" aria-label="Folders" className="chips mb-5">
          {chip(null, 'All boards', boards.length)}
          {folders.map(name => chip(name, name, boards.filter(({ folder }) => folder === name).length))}
          {(trash.length > 0 || place === TRASH) && chip(TRASH, 'Trash', trash.length)}
        </div>
      )}
      {isKnown && place === TRASH && <TrashList boards={trash} now={now} />}
      {isKnown && place !== TRASH && (
        <>
          {isAsking && <p role="status" className="mb-4 text-text-secondary">Looking into your account…</p>}
          {as === 'grid' ? (
            <ul className="tiles">
              {isAll && (found.length > 0 ? tileOf(found[0], true) : (
                <li className="tile tile-large flex! flex-col items-center justify-center gap-4 p-6 text-center">
                  <Logo className="w-20 h-20" />
                  <p className="max-w-sm text-text-secondary">Your boards will be here. They save themselves as you work.</p>
                  <Link to={{ page: 'examples' }} className="key">Start with an example</Link>
                </li>
              ))}
              {isAll && <NewBoard />}
              {found.slice(isAll ? 1 : 0).map(board => tileOf(board))}
            </ul>
          ) : (
            <>
              {isAll && <ul className="tiles-start"><NewBoard /></ul>}
              <ul className="board-rows">{found.map(board => tileOf(board))}</ul>
            </>
          )}
          {!isAll && found.length === 0 && <p role="status" className="py-10 text-center text-text-secondary">No board has “{text.trim()}” in its name.</p>}
        </>
      )}
      {more && <BoardMenu board={more} folders={folders} onClose={() => setMoreId(null)} />}
    </PageShell>
  )
}
