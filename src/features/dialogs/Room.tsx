import { useState } from 'react'
import { LIMITS } from '../../core/board/limits'
import { useBoardList, type ListedBoard } from '../../store/boardList'
import { useRoom, useWanted, type Room as RoomNow } from '../../store/room'
import { isBoardPage, useRoute } from '../../store/route'
import { deleteBoard, saveBoardAsFile, trashBoard } from '../../store/session'
import { useApp } from '../../store/state'
import { openDialog, useUi } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import Link from '../../ui/Link'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'

function close() {
  openDialog(null)
  useWanted.setState({ goOn: null })
}

function BoardRow({ board: { id, name, updatedAt, isInAccount }, now, isBusy, run }: { board: ListedBoard; now: number } & Pick<ReturnType<typeof useTask>, 'isBusy' | 'run'>) {
  const [isSure, setIsSure] = useState(false)
  // The page would have nothing to show
  const isOpenNow = useRoute(({ route }) => isBoardPage(route.page)) && id === useApp.getState().history.board.id
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
      <span className="flex-1 min-w-40 max-sm:basis-full"><b className="block truncate font-medium">{name}</b><span className="text-sm text-text-secondary">{isOpenNow ? 'Open now' : timeText(updatedAt, now)}</span></span>
      <button className="key" disabled={isBusy} aria-label={`Save as a file: ${name}`} onClick={() => void run(() => saveBoardAsFile(id))}>Save as a file</button>
      {!isOpenNow && (isInAccount
        ? <button className="key" disabled={isBusy} aria-label={`To the trash: ${name}`} onClick={() => void run(() => trashBoard(id))}>To the trash</button>
        // Nothing brings it back
        : <button className="key key-danger" disabled={isBusy} aria-label={`${isSure ? 'Delete for ever?' : 'Delete'} ${name}`} onClick={() => (isSure ? void run(() => deleteBoard(id)) : setIsSure(true))}>{isSure ? 'Delete for ever?' : 'Delete'}</button>)}
    </li>
  )
}

const titleOf = ({ isGuest, used }: RoomNow) => (isGuest ? `You have ${used === 1 ? '1 board' : `${used} boards`} already` : 'Your account is full')

function Why({ room: { isGuest, most, used, isTrashFull } }: { room: RoomNow }) {
  if (isGuest) return <p>Without an account this browser keeps {most} boards. With one, which is free, you have {LIMITS.accountBoards} and see them on every device. Or delete a board here. If you want to keep it, save it as a file first: you can open that again later.</p>
  if (isTrashFull) return <p>Your boards and your trash together have {2 * most}, and there is no room for more. Delete boards for ever from the trash of <Link to={{ page: 'boards' }} onClick={close} className="link">My boards</Link>.</p>
  return <p>It has {used} of {most} boards. Put one that you do not need into the trash. It stays there for 30 days, and you can take it out as soon as there is room. Everything that you have still works, also when it is too much.</p>
}

/** For somebody without an account a lesson can always be read and never be changed, so there is no room to make. */
function SignInToChange() {
  const isLesson = useApp(state => state.history.board.lesson !== undefined)
  return (
    <Dialog
      title={`Sign in to change this ${isLesson ? 'lesson' : 'example'}`} onClose={close}
      actions={<><button className="key" onClick={close}>Not now</button><Link to={{ page: 'account' }} onClick={close} className="key key-main">Sign in</Link></>}
    >
      <p>{isLesson ? 'You can go through its steps, move its sliders and read its code.' : 'You can move it, turn it, change its sliders and read its code.'} With an account, which is free, your first change makes a board of your own from it.</p>
      <p className="mt-3 text-text-secondary">Without one you can have {LIMITS.guestBoards} boards that start empty. You find them under <Link to={{ page: 'boards' }} onClick={close} className="link">My boards</Link>.</p>
    </Dialog>
  )
}

/** The question before a board that would be too many. Nothing was made yet, so nothing can get lost. */
export default function Room() {
  const room = useRoom()
  const { boards } = useBoardList()
  const goOn = useWanted(state => state.goOn)
  const said = useApp(state => state.notices.find(({ key }) => key === 'file')?.text)
  const { isBusy, problem, run } = useTask()
  const [now] = useState(() => Date.now())
  const isViewer = useUi(state => state.isViewer)
  const counted = boards.filter(({ isOfAccount }) => room.isGuest || isOfAccount)

  if (room.isGuest && isViewer && goOn === null) return <SignInToChange />
  if (!room.isFull) return (
    <Dialog
      title="There is room now" onClose={close}
      actions={goOn ? <><button className="key" onClick={close}>Not now</button><button data-first className="key key-main" onClick={() => { close(); goOn() }}>Go on</button></> : <button data-first className="key key-main" onClick={close}>OK</button>}
    >
      <p role="status">{goOn ? 'You can go on with what you wanted to do.' : 'You can change this board now.'}</p>
    </Dialog>
  )
  return (
    <Dialog
      title={titleOf(room)} onClose={close}
      actions={<><button className="key" onClick={close}>Not now</button>{room.isGuest && <Link to={{ page: 'account' }} onClick={close} className="key key-main">Sign in</Link>}</>}
    >
      <Why room={room} />
      {(problem ?? said) && <p role="alert" className="message tone-error mt-4">{problem ?? said}</p>}
      {!room.isTrashFull && <ul aria-label="Your boards" className="mt-4 divide-y divide-line">{counted.map(board => <BoardRow key={board.id} board={board} now={now} isBusy={isBusy} run={run} />)}</ul>}
    </Dialog>
  )
}
