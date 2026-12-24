import { useEffect, useId } from 'react'
import BoardCanvas from '../../render2d/BoardCanvas'
import { loadPython } from '../../runtime/python'
import { useApp } from '../../store/state'
import { useUi } from '../../store/ui'
import FrameButtons from './FrameButtons'
import Hotbar, { ZoomButtons } from './Hotbar'
import { useKeys } from './keys'
import { Announcer, BoardText, EmptyBoard, MaximizedHeader, PythonState, RunNews } from './Overlays'
import SidePanel from './panel/SidePanel'
import Sliders from './Sliders'
import TopBar from './TopBar'
import { useOpenTool } from './tools'

/** The board with everything around it. The panels take room of their own, so nothing covers a picture. */
export default function BoardPage() {
  const description = useId()
  const isOpen = useApp(state => state.isOpen)
  const isPanelOpen = useUi(state => state.isPanelOpen)
  const hasForm = useOpenTool() !== null
  useKeys()

  // The board is there first. Two pictures later the browser has shown it
  useEffect(() => {
    let request = requestAnimationFrame(() => { request = requestAnimationFrame(() => loadPython()) })
    return () => cancelAnimationFrame(request)
  }, [])

  if (!isOpen) return <p role="status" className="h-full flex items-center justify-center text-text-secondary">Opening the board…</p>
  return (
    <div className="board-page" data-panel={isPanelOpen || undefined} data-form={hasForm || undefined}>
      <TopBar />
      <main className="board-area relative min-w-0 min-h-0 overflow-hidden select-none" tabIndex={-1} aria-label="Board">
        {/* The canvas takes the focus, and then a field does not get the keys any more */}
        <BoardCanvas describedBy={description}><FrameButtons /></BoardCanvas>
        <BoardText id={description} />
        <EmptyBoard />
        <MaximizedHeader />
        <div className="absolute left-3 right-3 bottom-3 flex flex-wrap-reverse items-end justify-between gap-2 pointer-events-none *:pointer-events-auto">
          <div className="max-w-md max-sm:max-w-full space-y-2">
            <RunNews />
            <PythonState />
          </div>
          <ZoomButtons />
        </div>
      </main>
      <div className="board-sliders min-w-0"><Sliders /></div>
      <div className="board-belt min-w-0"><Hotbar /></div>
      {(isPanelOpen || hasForm) && <aside id="panel" aria-label="Panel" className="board-panel min-h-0 min-w-0 overflow-hidden bg-panel"><SidePanel /></aside>}
      <Announcer />
    </div>
  )
}
