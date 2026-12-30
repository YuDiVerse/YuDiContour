import { Suspense, useEffect, useId, useState } from 'react'
import Notices from '../../app/Notices'
import BoardCanvas from '../../render2d/BoardCanvas'
import { nameOfFrame } from '../../core/code/describe'
import { maximize } from '../../store/looking'
import type { Room } from '../../store/room'
import { findFrame, useApp } from '../../store/state'
import { copyShared, isEmbedded, openShared, runShared, sharedLink, useHasCode, useIsWorking, useViewer, type ViewerStep } from '../../store/viewer'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/Icon'
import { lazyPart } from '../../ui/lazyPart'
import Logo from '../../ui/Logo'
import ThemeButton from '../../ui/ThemeButton'
import { useTask } from '../../ui/useTask'
import { ZoomButtons } from '../board/Dock'
import { useKeys } from '../board/keys'
import LessonCard from '../board/LessonCard'
import { Announcer, BoardText, HandNews, MaximizedHeader, PythonState, RunNews } from '../board/Overlays'
import PlayerPlace from '../board/PlayerPlace'
import { useHasSliders } from '../board/hasSliders'
import Sliders from '../board/Sliders'

const Report = lazyPart('window for a report', () => import('./Report'))

/** Inside another page, everything opens in a tab of its own. */
const OUTSIDE = isEmbedded ? { target: '_blank', rel: 'noopener' } : {}

/** The picture that came with the page goes when the board is drawn, or when there is none. */
function useFirstPicture(step: ViewerStep) {
  useEffect(() => {
    if (step === 'loading') return
    let request = 0
    const look = () => {
      if (step !== 'ready' || document.querySelector('.board-canvas[data-drawn]')) document.querySelector('.share-first')?.remove()
      else request = requestAnimationFrame(look)
    }
    look()
    return () => cancelAnimationFrame(request)
  }, [step])
}

/** Every reason for not seeing a board has the same words, so that nobody learns which one it is. */
function Nothing({ step }: { step: Exclude<ViewerStep, 'loading' | 'ready'> }) {
  const [title, text] = {
    missing: ['There is nothing here', 'The link may have a mistake, or the board is not shared any more.'],
    offline: ['The board could not be loaded', 'Check your connection and try again.'],
    damaged: ['This board cannot be shown', 'Something in it is not as it should be. Whoever shared it can share it again.'],
  }[step]
  return (
    <main className="glow h-full flex items-center justify-center p-6 text-center">
      <div className="max-w-md">
        <h1 className="text-4xl max-sm:text-3xl">{title}</h1>
        <p role="alert" className="mt-4 text-text-secondary">{text}</p>
        <div className="flex flex-wrap justify-center gap-3 mt-7">
          {step === 'offline' && <button className="key key-main" onClick={() => void openShared(false)}>Try again</button>}
          <a href="/" {...OUTSIDE} className="key"><Logo />Contour</a>
        </div>
      </div>
    </main>
  )
}

/** The visitor makes room on another page, and this board stays here as it is. */
function NoRoom({ room: { isGuest, used, most }, onClose }: { room: Room; onClose: () => void }) {
  const outside = { target: '_blank', rel: 'noopener' }
  return (
    <Dialog
      title={isGuest ? `You have ${used === 1 ? '1 board' : `${used} boards`} already` : 'Your account is full'} onClose={onClose}
      actions={<><a href="/boards" {...outside} className={`key ${isGuest ? '' : 'key-main'}`}>My boards</a>{isGuest && <a href="/account" {...outside} className="key key-main">Sign in</a>}</>}
    >
      <p>{isGuest ? `Without an account this browser keeps ${most} boards. Sign in to have more, or delete one of yours.` : `It has room for ${most} boards, and as many again in the trash. Put one that you do not need into the trash, or empty the trash.`} Then come back to this page, and copy the board.</p>
    </Dialog>
  )
}

function TopBar() {
  const name = useApp(state => state.history.board.settings.name)
  const [isWorking, hasCode] = [useIsWorking(), useHasCode()]
  const [isReporting, setIsReporting] = useState(false)
  const { isBusy, problem, run } = useTask()
  const [noRoom, setNoRoom] = useState<Room | null>(null)
  return (
    <header className="flex items-center gap-1 px-3 max-sm:px-1.5 h-16 max-sm:h-14 short:h-13">
      <a href={isEmbedded ? `/s/${sharedLink}` : '/'} {...OUTSIDE} className="key key-flat key-icon" title={isEmbedded ? 'Open in Contour' : 'Contour'}><Logo /><span className="sr-only">{isEmbedded ? 'Open in Contour' : 'Contour'}</span></a>
      <div className="flex-1 min-w-0 px-1">
        <h1 className="truncate text-base! leading-6! tracking-normal! font-sans! font-semibold">{name}</h1>
        {!isEmbedded && <p className="truncate text-xs text-text-secondary short:hidden">Shared by a user of Contour</p>}
      </div>
      {problem && <p role="alert" className="text-sm text-error truncate max-w-1/3">{problem}</p>}
      {!isEmbedded && (
        <>
          <button className="key key-flat key-icon" onClick={() => setIsReporting(true)} aria-label="Report this board" title="Report this board"><Icon name="flag" /></button>
          <span className="contents max-md:hidden"><ThemeButton /></span>
        </>
      )}
      {hasCode && (
        <button className="key max-sm:px-0 max-sm:min-w-10" onClick={runShared} title={isWorking ? 'Stop the code' : 'Run the code of the board. It reaches nothing else on your computer'} aria-label={isWorking ? 'Stop' : 'Run'}>
          <Icon name={isWorking ? 'stop' : 'run'} className="w-4 h-4" /><span className="max-sm:hidden">{isWorking ? 'Stop' : 'Run'}</span>
        </button>
      )}
      {!isEmbedded && (
        <button className="key key-solid max-sm:px-0 max-sm:min-w-10 ml-1.5" disabled={isBusy} onClick={() => void run(async () => setNoRoom(await copyShared()))} aria-label="Copy to my boards" title="Copy to my boards">
          <Icon name="copy" className="w-4.5 h-4.5" /><span className="max-sm:hidden">Copy to my boards</span>
        </button>
      )}
      {noRoom && <NoRoom room={noRoom} onClose={() => setNoRoom(null)} />}
      {isReporting && <Suspense fallback={null}><Report onClose={() => setIsReporting(false)} /></Suspense>}
    </header>
  )
}

/** At the selected frame. The only thing that a visitor does with a frame is to look at it. */
function LargerButton() {
  const frame = useApp(state => findFrame(state, state.selectedId))
  if (!frame) return null
  return (
    <div className="frame-buttons card flex p-1 rounded-[17px]!">
      <button className="key key-flat key-icon" onClick={() => maximize(frame.id)} aria-label={`Fill the board with ${nameOfFrame(frame)}`} title="Fill the board (M)"><Icon name="larger" className="w-4.5 h-4.5" /></button>
    </div>
  )
}

/** The wheel and a finger scroll the page around the board, until the reader wants to move the board. */
function Cover() {
  const [isOff, setIsOff] = useState(false)
  useEffect(() => {
    const cover = () => setIsOff(false)
    window.addEventListener('blur', cover)
    return () => window.removeEventListener('blur', cover)
  }, [])
  if (isOff) return null
  return (
    <button className="absolute inset-0 w-full flex items-end justify-center pb-3" onClick={() => { setIsOff(true); document.querySelector<HTMLElement>('.board-canvas')?.focus() }}>
      <span className="card px-4 py-2 rounded-full! text-xs text-text-secondary">Press to move the board</span>
    </button>
  )
}

function SharedBoard() {
  const description = useId()
  const [hasSliders, hasLesson] = [useHasSliders(), useApp(state => state.history.board.lesson !== undefined)]
  const isRunning = useViewer(state => state.isRunning)
  const isSingle = useApp(state => state.history.board.frames.length === 1)
  useKeys({ run: runShared, canEdit: false })
  return (
    <div className="board-page glow" data-lesson={hasLesson || undefined}>
      <TopBar />
      <main className="board-area relative min-w-0 min-h-0 overflow-hidden select-none" tabIndex={-1} aria-label="Board">
        <BoardCanvas describedBy={description}><LargerButton /></BoardCanvas>
        <BoardText id={description} />
        {isEmbedded && <Cover />}
        {!isSingle && <MaximizedHeader />}
        <div className="board-news">
          <HandNews />
          <RunNews />
          {isRunning && <PythonState />}
        </div>
        <ZoomButtons />
      </main>
      <PlayerPlace />
      {(hasLesson || hasSliders) && <div className="board-side"><LessonCard /><Sliders /></div>}
      <Announcer />
      <Notices />
    </div>
  )
}

export default function SharePage() {
  const step = useViewer(state => state.step)
  useFirstPicture(step)
  if (step === 'ready') return <SharedBoard />
  if (step !== 'loading') return <Nothing step={step} />
  return <p role="status" className="sr-only">Loading the board…</p>
}
