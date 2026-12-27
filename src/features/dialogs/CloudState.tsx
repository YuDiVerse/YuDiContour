import { useEffect, useState, type ReactNode } from 'react'
import { compareBoards } from '../../core/board/compare'
import { LIMITS } from '../../core/board/limits'
import type { CloudRecord } from '../../storage/boards'
import { loadSync, useCanSeeVersions, useCloud, type CloudState as State } from '../../store/cloud'
import { useOpenRecord, useSaveStatus } from '../../store/saveStatus'
import { keepOutOfTrash, saveAsFile, settleConflict, type Choice } from '../../store/session'
import { useApp } from '../../store/state'
import type { Theirs } from '../../store/sync'
import { openDialog } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/Icon'
import Link from '../../ui/Link'
import Logo from '../../ui/Logo'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'
import { usePicture } from '../home/usePicture'

const close = () => openDialog(null)
const Problem = ({ text }: { text: string | null }) => (text === null ? null : <p role="alert" className="message tone-error mb-4">{text}</p>)

const listText = (names: readonly string[]) => {
  const shown = names.slice(0, 4).map(name => `“${name}”`).join(', ')
  return names.length > 4 ? `${shown} and ${names.length - 4} more` : shown
}

function Version({ title, when, url, children }: { title: string; when: string; url: string | null | undefined; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl bg-raised overflow-hidden">
      <div className="relative aspect-3/2 bg-board">
        {url ? <img src={url} alt="" className="absolute inset-0 w-full h-full object-cover" />
          : <span className="absolute inset-0 flex items-center justify-center text-line"><Logo className="w-14 h-14" /></span>}
      </div>
      <div className="p-4 space-y-1.5 text-sm">
        <h3 className="text-base">{title}</h3>
        <p className="text-text-secondary">{when}</p>
        {children}
      </div>
    </section>
  )
}

/** Both versions are safe until the user has chosen, and after "Keep both" as well. */
function Conflict({ id }: { id: string }) {
  const mine = useApp(state => state.history.board)
  const mineAt = useApp(state => state.boards.find(board => board.id === id)?.updatedAt ?? 0)
  const picturedAt = useCloud(state => state.records[id]?.picturedAt ?? null)
  const version = useCloud(state => state.records[id]?.version)
  const [theirs, setTheirs] = useState<Theirs | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const { isBusy, problem, run } = useTask()
  const [attempt, setAttempt] = useState(0)
  const [loadingProblem, setLoadingProblem] = useState<string | null>(null)
  const minePicture = usePicture({ id, from: 'browser' })
  const theirPicture = usePicture({ id, from: 'theirs', picturedAt })

  // Again when somebody saved once more, because the user has to see what is replaced
  useEffect(() => {
    let isOver = false
    loadSync().then(sync => sync.download(id)).then(found => {
      if (isOver) return
      setTheirs(found)
      setNow(Date.now())
      setLoadingProblem(null)
    }, (error: unknown) => {
      if (!isOver) setLoadingProblem(error instanceof Error ? error.message : 'The other version could not be loaded.')
    })
    return () => { isOver = true }
  }, [id, version, attempt])

  const choose = (choice: Choice) => async () => { if (await run(() => settleConflict(id, theirs!, choice))) close() }
  const difference = theirs && compareBoards(mine, theirs.content.board)
  const isReady = theirs !== null && !isBusy
  return (
    <Dialog
      title="Which version do you want?" onClose={close}
      actions={(
        <>
          <button className="key" disabled={!isReady} onClick={choose('theirs')}>Keep the other one</button>
          <button className="key" disabled={!isReady} onClick={choose('mine')}>Keep mine</button>
          <button className="key key-main" disabled={!isReady} onClick={choose('both')}>Keep both</button>
        </>
      )}
    >
      <Problem text={problem} />
      {loadingProblem !== null && (
        <div className="message tone-error mb-4 flex flex-wrap items-center gap-3" role="alert">
          <p className="flex-1 min-w-48">{loadingProblem}</p>
          <button className="key" onClick={() => setAttempt(attempt + 1)}>Try again</button>
        </div>
      )}
      <p className="mb-4 text-text-secondary">This board was changed here and on another device. Both versions are safe until you choose.</p>
      <div className="grid grid-cols-2 gap-3">
        <Version title="Mine" when={`Changed here ${timeText(mineAt, now)}`} url={minePicture}>
          {difference?.hasOtherName && <p className="break-words">Name: “{mine.settings.name}”</p>}
          {difference && difference.onlyMine.length > 0 && <p>Only here: {listText(difference.onlyMine)}</p>}
        </Version>
        <Version title="The other one" when={theirs ? `Saved ${timeText(theirs.updatedAt, now)}` : loadingProblem === null ? 'Loading…' : 'Not loaded'} url={theirPicture}>
          {difference?.hasOtherName && <p className="break-words">Name: “{theirs!.content.board.settings.name}”</p>}
          {difference && difference.onlyTheirs.length > 0 && <p>Only there: {listText(difference.onlyTheirs)}</p>}
        </Version>
      </div>
      {difference && (difference.changed.length > 0 || difference.hasOtherGrid || difference.hasOtherData) && (
        <p className="mt-3 text-sm">{difference.changed.length > 0 && <>Different in both: {listText(difference.changed)}. </>}{difference.hasOtherGrid && 'The grid of the board is different. '}{difference.hasOtherData && 'The data is different.'}</p>
      )}
      <ul className="mt-4 space-y-1 text-sm text-text-secondary">
        <li><b className="text-text-primary">Keep both</b> makes a new board with your version. This board gets the other one.</li>
        <li><b className="text-text-primary">Keep mine</b> puts yours into the account. The other one is still there under older versions.</li>
        <li><b className="text-text-primary">Keep the other one</b> takes the place of yours. Undo brings yours back, but only until you leave this board.</li>
      </ul>
    </Dialog>
  )
}

function InTrash({ id }: { id: string }) {
  const { isBusy, problem, run } = useTask()
  const doIt = (work: () => Promise<unknown>) => async () => { if (await run(work)) close() }
  return (
    <Dialog
      title="This board is in the trash" onClose={close}
      actions={(
        <>
          <button className="key" disabled={isBusy} onClick={doIt(keepOutOfTrash)}>Save mine as a new board</button>
          <button className="key key-main" disabled={isBusy} onClick={doIt(async () => (await loadSync()).outOfTrash(id))}>Take it out of the trash</button>
        </>
      )}
    >
      <Problem text={problem} />
      <p>It was put there on another device while you changed it here. Your changes are safe in this browser, and they are not in your account yet.</p>
    </Dialog>
  )
}

type Told = { title: string; text: ReactNode; action?: ReactNode }

const Export = () => <button className="key" onClick={() => void saveAsFile()}>Save as a file</button>

const PROBLEMS: Record<'full' | 'too-large' | 'refused', Told> = {
  full: {
    title: 'There is no room in your account', action: <Link to={{ page: 'boards' }} onClick={close} className="key key-main">My boards</Link>,
    text: 'This board is saved in this browser only. Put a board that you do not need into the trash, and this one is sent by itself. If that does not help, your boards together are too large: delete some of them for ever, from the trash.',
  },
  'too-large': {
    title: 'This board is too large for your account', action: <Export />,
    text: `An account takes boards of up to ${LIMITS.boardBytes / 1024} KB. This one is saved in this browser only. Move some of its frames to a new board.`,
  },
  refused: {
    title: 'The server did not accept this board', action: <Export />,
    text: 'It is saved in this browser only. Save it as a file too, so that you do not lose it. The next change tries again.',
  },
}

const LACKING: Told = {
  title: 'There is no room for the data', action: <button className="key key-main" onClick={() => openDialog('data')}>Data of this board</button>,
  text: `The board is in your account, and some of its data is only in this browser. An account has room for ${LIMITS.accountData / 1024 / 1024} MB of data with all boards and their older versions. Delete a board with data that you do not need, also from the trash. The next change of this board tries again.`,
}

const STATES: Partial<Record<State, Told>> = {
  offline: {
    title: 'The server cannot be reached',
    text: 'Go on working. Everything is saved in this browser and goes to your account as soon as there is a connection. Until then, do not delete the data of this browser.',
  },
  locked: {
    title: 'The login in front of this page has ended', action: <button className="key key-main" onClick={() => location.reload()}>Reload the page</button>,
    text: 'Your changes are saved in this browser. Reload the page and log in again, and they are sent to your account.',
  },
  resting: {
    title: 'The server is done for today',
    text: 'So many people used Contour today that the server has reached its limit, or your account has saved more than one account can in a day. Go on working. Everything is saved in this browser and goes to your account by itself after midnight UTC. Until then, do not delete the data of this browser.',
  },
  'signed-out': {
    title: 'You are signed out', action: <Link to={{ page: 'account' }} onClick={close} className="key key-main">Sign in</Link>,
    text: 'Your changes are saved in this browser. They are sent to your account when you sign in again.',
  },
  blocked: { title: 'Your account is blocked', action: <Export />, text: 'Your changes are saved in this browser only.' },
}

/** What the state in the top bar means, and what the user can do. */
export default function CloudState() {
  const record: CloudRecord | undefined = useOpenRecord()
  const state = useCloud(cloud => cloud.state)
  const { isBusy, run } = useTask()
  const { hasMore } = useSaveStatus()
  const canSeeVersions = useCanSeeVersions()
  if (record?.problem === 'conflict') return <Conflict id={record.id} />
  if (record?.problem === 'in-trash') return <InTrash id={record.id} />
  const isLacking = hasMore && record !== undefined && !record.problem && record.lacking.length > 0
  const { title, text, action } = (hasMore ? record?.problem ? PROBLEMS[record.problem] : STATES[state] : null) ?? (isLacking ? LACKING : null)
    ?? {
      title: 'Everything is saved', action: canSeeVersions && <button className="key" onClick={() => openDialog('versions')}><Icon name="clock" className="w-4 h-4" />Older versions</button>,
      text: 'This board is in this browser and in your account, so you have it on every device where you sign in. Your account also keeps how it was before each time that you worked on it.',
    }
  return (
    <Dialog
      title={title} onClose={close}
      actions={<>{action}{(state === 'offline' || state === 'resting') && hasMore && !record?.problem && <button className="key key-main" disabled={isBusy} onClick={() => void run(async () => (await loadSync()).syncNow())}>Try now</button>}</>}
    >
      <p>{text}</p>
    </Dialog>
  )
}
