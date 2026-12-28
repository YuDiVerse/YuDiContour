import { Suspense, useEffect, useId, useRef, type CSSProperties } from 'react'
import BoardCanvas from '../../render2d/BoardCanvas'
import { loadPython } from '../../runtime/python'
import { useBuilding } from '../../store/building'
import { usePreferences } from '../../store/preferences'
import { WIDE } from '../../store/screen'
import { useSignedIn } from '../../store/signedIn'
import { useApp } from '../../store/state'
import { useUi } from '../../store/ui'
import { lazyPart } from '../../ui/lazyPart'
import Dock, { ZoomButtons } from './Dock'
import FrameButtons from './FrameButtons'
import { useKeys } from './keys'
import { Announcer, BoardText, CloudNews, EmptyBoard, HandNews, MaximizedHeader, PythonState, RunNews } from './Overlays'
import PanelGrip from './panel/PanelGrip'
import SidePanel from './panel/SidePanel'
import PlayerPlace from './PlayerPlace'
import { runShown } from './running'
import { useHasSliders } from './hasSliders'
import TopBar from './TopBar'
import { useOpenTool } from './tools'
import { useMedia } from './useMedia'
import { useSeenHeight } from './useSeenHeight'

const LessonCard = lazyPart('lesson', () => import('./LessonCard'))
const Sliders = lazyPart('sliders', () => import('./Sliders'))

/** The first pictures of the board come before the code of the forms. */
const CALM_MS = 1000

/** The board with everything around it. The panels take room of their own, so nothing but the dock lies above a picture. */
export default function BoardPage() {
  const description = useId()
  const isOpen = useApp(state => state.isOpen)
  const isPanelOpen = useUi(state => state.isPanelOpen)
  const hasForm = useOpenTool() !== null
  const isAsking = useUi(state => state.isAsking)
  const isPlacing = useBuilding(({ building }) => Boolean(building?.placing)) || isAsking
  const isSignedIn = useSignedIn(state => state.accountId !== null)
  const hasSliders = useHasSliders()
  const hasLesson = useApp(state => state.history.board.lesson !== undefined)
  const hasPanel = isPanelOpen || hasForm
  // A form needs the picture beside it, because that shows what the form makes
  const isLarge = useUi(state => state.isLarge) && isPanelOpen && !hasForm
  const isCovered = !useMedia(WIDE, true) && isLarge
  const width = usePreferences(state => state.panelWidth)
  const height = usePreferences(state => state.panelHeight)
  const page = useRef<HTMLDivElement>(null)
  useKeys({ run: runShown, canEdit: true })
  useSeenHeight(page)

  // The board is there first. Two pictures later the browser has shown it
  useEffect(() => {
    let request = requestAnimationFrame(() => { request = requestAnimationFrame(() => loadPython()) })
    // So that a form is there at once when somebody has drawn a frame, and the code when they choose it
    const timer = setTimeout(() => {
      for (const load of [() => import('./panel/ToolForm'), () => import('./panel/CodeTab')]) void load().catch(() => {})
    }, CALM_MS)
    return () => {
      cancelAnimationFrame(request)
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => () => useUi.setState({ isLarge: false }), [])

  // Its window has to open without a connection too
  useEffect(() => { if (isSignedIn) void import('../dialogs/CloudState').catch(() => {}) }, [isSignedIn])

  if (!isOpen) return <p role="status" className="h-full flex items-center justify-center text-text-secondary">Opening the board…</p>
  return (
    <div
      ref={page} className="board-page glow" data-panel={isPanelOpen || undefined} data-form={hasForm || undefined} data-placing={isPlacing || undefined} data-lesson={hasLesson || undefined} data-large={isLarge || undefined}
      style={{ '--panel-width': width, '--panel-height': height } as CSSProperties}
    >
      <TopBar isCovered={isCovered} />
      <main className="board-area relative min-w-0 min-h-0 overflow-hidden select-none" tabIndex={-1} aria-label="Board" inert={isCovered}>
        {/* The canvas takes the focus, and then a field does not get the keys any more */}
        <BoardCanvas describedBy={description}><FrameButtons /></BoardCanvas>
        <BoardText id={description} />
        <EmptyBoard />
        <MaximizedHeader />
        <div className="board-news">
          <HandNews />
          <CloudNews />
          <RunNews />
          <PythonState />
        </div>
        <ZoomButtons />
        <Dock />
      </main>
      <PlayerPlace />
      {(hasLesson || hasSliders || hasPanel) && (
        <div className="board-side" data-both={(hasSliders && isPanelOpen && !hasForm) || undefined}>
          {hasPanel && !isCovered && <PanelGrip />}
          {hasLesson && <Suspense fallback={null}><LessonCard /></Suspense>}
          {hasSliders && <Suspense fallback={null}><Sliders /></Suspense>}
          {hasPanel && <aside id="panel" aria-label="Panel" className="board-panel"><SidePanel /></aside>}
        </div>
      )}
      <Announcer />
    </div>
  )
}
