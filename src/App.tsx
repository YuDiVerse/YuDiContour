import { useCallback, useState } from 'react'
import Board from './components/Board'
import BoardMenu from './components/BoardMenu'
import BoardTools from './components/BoardTools'
import DrawingGuide from './components/DrawingGuide'
import ErrorBoundary from './components/ErrorBoundary'
import FrameEditorPanel from './components/FrameEditorPanel'
import LoadingOverlay from './components/LoadingOverlay'
import MaximizedFrameView from './components/MaximizedFrameView'
import Notices from './components/Notices'
import { useShortcuts } from './hooks/useShortcuts'

export default function App() {
  const [isDrawing, setIsDrawing] = useState(false)
  const endDrawing = useCallback(() => setIsDrawing(false), [])
  useShortcuts()
  return (
    <ErrorBoundary>
      <div className="h-full bg-bg-primary text-text-primary relative overflow-hidden">
        <LoadingOverlay />
        {/* The canvas does not take the focus by itself, and then a field would still get the keys */}
        <div className="contents" onPointerDownCapture={() => (document.activeElement as HTMLElement | null)?.blur()}>
          <Board shown="board" isDrawing={isDrawing} onDrawingEnd={endDrawing} />
          <MaximizedFrameView isDrawing={isDrawing} onDrawingEnd={endDrawing} />
        </div>
        <BoardMenu />
        <BoardTools isDrawing={isDrawing} onDrawingToggle={() => setIsDrawing(!isDrawing)} />
        <FrameEditorPanel />
        {isDrawing && <DrawingGuide onDrawingEnd={endDrawing} />}
        <Notices />
      </div>
    </ErrorBoundary>
  )
}
