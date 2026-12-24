import { useEffect, useId } from 'react'
import BoardCanvas from '../../render2d/BoardCanvas'
import { loadPython } from '../../runtime/python'
import { useSignedIn } from '../../store/signedIn'
import { useApp } from '../../store/state'
import { useUi } from '../../store/ui'
import Dock, { ZoomButtons } from './Dock'
import FrameButtons from './FrameButtons'
import { useKeys } from './keys'
import LessonCard, { useHasLesson } from './LessonCard'
import { Announcer, BoardText, CloudNews, EmptyBoard, MaximizedHeader, PythonState, RunNews } from './Overlays'
import SidePanel from './panel/SidePanel'
import { runShown } from './running'
import Sliders, { useHasSliders } from './Sliders'
import TopBar from './TopBar'
import { useOpenTool } from './tools'

/** The board with everything around it. The panels take room of their own, so nothing but the dock lies above a picture. */
export default function BoardPage() {
  const description = useId()
  const isOpen = useApp(state => state.isOpen)
  const isPanelOpen = useUi(state => state.isPanelOpen)
  const hasForm = useOpenTool() !== null
  const isSignedIn = useSignedIn(state => state.accountId !== null)
  const hasSliders = useHasSliders()
  const hasLesson = useHasLesson()
  const hasPanel = isPanelOpen || hasForm
  useKeys({ run: runShown, canEdit: true })

  // The board is there first. Two pictures later the browser has shown it
  useEffect(() => {
    let request = requestAnimationFrame(() => { request = requestAnimationFrame(() => loadPython()) })
    return () => cancelAnimationFrame(request)
  }, [])

  // Its window has to open without a connection too
  useEffect(() => { if (isSignedIn) void import('../dialogs/CloudState').catch(() => {}) }, [isSignedIn])

  if (!isOpen) return <p role="status" className="h-full flex items-center justify-center text-text-secondary">Opening the board…</p>
  return (
    <div className="board-page glow" data-panel={isPanelOpen || undefined} data-form={hasForm || undefined} data-lesson={hasLesson || undefined}>
      <TopBar />
      <main className="board-area relative min-w-0 min-h-0 overflow-hidden select-none" tabIndex={-1} aria-label="Board">
        {/* The canvas takes the focus, and then a field does not get the keys any more */}
        <BoardCanvas describedBy={description}><FrameButtons /></BoardCanvas>
        <BoardText id={description} />
        <EmptyBoard />
        <MaximizedHeader />
        <div className="board-news">
          <CloudNews />
          <RunNews />
          <PythonState />
        </div>
        <ZoomButtons />
        <Dock />
      </main>
      {(hasLesson || hasSliders || hasPanel) && (
        <div className="board-side" data-both={(hasSliders && isPanelOpen && !hasForm) || undefined}>
          <LessonCard />
          <Sliders />
          {hasPanel && <aside id="panel" aria-label="Panel" className="board-panel"><SidePanel /></aside>}
        </div>
      )}
      <Announcer />
    </div>
  )
}
