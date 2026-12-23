import { useMemo, useState } from 'react'
import BoardMenu from './components/BoardMenu'
import BoardTools from './components/BoardTools'
import CanvasRenderer from './components/CanvasRenderer'
import ErrorBoundary from './components/ErrorBoundary'
import FrameEditorPanel from './components/FrameEditorPanel'
import LoadingOverlay from './components/LoadingOverlay'
import MaximizedFrameView from './components/MaximizedFrameView'
import Notices from './components/Notices'
import type { Frame } from './core/board/schema'
import { useShortcuts } from './hooks/useShortcuts'
import { addFrame, minimize, select, setBoardView, setFrameView } from './store/actions'
import { coordinateFrames } from './store/coordinateFrames'
import { useApp } from './store/state'
import type { ViewportState } from './types'

const viewOf = ({ x, y, zoom }: ViewportState) => ({ x, y, zoom })
const showBoardAt = (viewport: ViewportState) => setBoardView(viewOf(viewport))
const showFrameAt = (id: string, viewport: ViewportState) => {
  const { camera3D } = viewport
  setFrameView(id, viewOf(viewport), camera3D && { position: camera3D.position, target: camera3D.target })
}

interface DrawingProps {
  isDrawing: boolean
  onDrawingModeChange: (isDrawing: boolean) => void
}

/** The board, and the frame that fills the window. Only this part follows every change of every frame. */
function BoardView({ isDrawing, onDrawingModeChange }: DrawingProps) {
  const frames = useApp(coordinateFrames)
  const view = useApp(state => state.history.board.view)
  const gridStep = useApp(state => state.history.board.settings.gridStep)
  const selectedFrameId = useApp(state => state.selectedId)
  const maximizedId = useApp(state => state.maximized?.id)
  const viewport = useMemo((): ViewportState => ({ ...view, gridStep, mode: '2d' }), [view, gridStep])
  const maximized = frames.find(({ id }) => id === maximizedId)

  const shared = {
    isDrawing,
    onDrawingModeChange,
    onFrameCreated: (frame: Frame) => {
      addFrame(frame)
      onDrawingModeChange(false)
    },
    selectedFrameId,
    onFrameSelected: select,
    onFrameViewportChange: showFrameAt,
  }
  return (
    <>
      <CanvasRenderer viewport={viewport} onViewportChange={showBoardAt} frames={frames} {...shared} />
      {maximized && <MaximizedFrameView frame={maximized} allFrames={frames} onMinimize={minimize} {...shared} />}
    </>
  )
}

export default function App() {
  const [isDrawing, setIsDrawing] = useState(false)
  useShortcuts()
  return (
    <ErrorBoundary>
      <div className="h-full bg-bg-primary text-text-primary relative overflow-hidden">
        <LoadingOverlay />
        {/* The canvas does not take the focus by itself, and then a field would still get the keys */}
        <div className="contents" onPointerDownCapture={() => (document.activeElement as HTMLElement | null)?.blur()}>
          <BoardView isDrawing={isDrawing} onDrawingModeChange={setIsDrawing} />
        </div>
        <BoardMenu />
        <BoardTools isDrawing={isDrawing} onDrawingToggle={() => setIsDrawing(!isDrawing)} />
        <FrameEditorPanel />
        <Notices />
      </div>
    </ErrorBoundary>
  )
}
