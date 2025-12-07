import { useEffect, useRef } from 'react'
import type { CoordinateFrame, ViewportState } from '../types'
import { getFrameType } from '../utils/frameTypeUtils'
import CanvasRenderer from './CanvasRenderer'

interface MaximizedFrameViewProps {
  frame: CoordinateFrame
  allFrames: CoordinateFrame[]
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  onMinimize: () => void
  onFrameSelected?: (frameId: string | null) => void
  isDrawing?: boolean
  onDrawingModeChange?: (isDrawing: boolean) => void
  onFrameCreated?: (frame: CoordinateFrame, parentFrameId: string | null) => void
}

/**
 * MaximizedFrameView - Full-screen windowed view for a maximized frame
 */
function MaximizedFrameView({
  frame,
  allFrames,
  onFrameViewportChange,
  onMinimize,
  onFrameSelected,
  isDrawing = false,
  onDrawingModeChange,
  onFrameCreated,
}: MaximizedFrameViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  // Prevent body scroll when maximized
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // F11 or Escape to minimize
      if (e.key === 'F11' || e.key === 'Escape') {
        e.preventDefault()
        onMinimize()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onMinimize])

  const frameType = getFrameType(frame, allFrames)
  const frameTypeLabel = frameType === '3d-viewport' ? '3D Viewport' : frameType === '3d' ? '3D' : '2D'

  // Get frame viewport (use maximized viewport if available, otherwise use frame viewport)
  const frameViewport = frame.maximizedViewport || frame.viewport

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop overlay */}
      <div 
        className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-300"
        onClick={onMinimize}
      />
      
      {/* Window container */}
      <div
        ref={containerRef}
        className="relative w-full h-full bg-bg-primary border-2 border-border rounded-lg shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in duration-300"
        style={{
          maxWidth: '95vw',
          maxHeight: '95vh',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title bar */}
        <div className="flex items-center justify-between px-4 py-2 bg-panel-bg border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-text-primary">
              {frameTypeLabel} Frame
            </span>
            <span className="text-xs px-2 py-0.5 rounded bg-primary/20 text-primary">
              {frameType}
            </span>
          </div>
          <button
            onClick={onMinimize}
            className="px-3 py-1 text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded transition-colors"
            title="Minimize (F11 or Esc)"
          >
            Minimize
          </button>
        </div>

        {/* Canvas area */}
        <div className="flex-1 relative overflow-hidden">
          <CanvasRenderer
            viewport={frameViewport}
            onViewportChange={(newViewport) => {
              // Update frame viewport when maximized
              if (onFrameViewportChange) {
                onFrameViewportChange(frame.id, newViewport)
              }
            }}
            frames={[frame]} // Only render this frame
            selectedFrameId={frame.id}
            onFrameSelected={onFrameSelected}
            onFrameViewportChange={onFrameViewportChange}
            isDrawing={isDrawing}
            onDrawingModeChange={onDrawingModeChange}
            onFrameCreated={onFrameCreated}
          />
        </div>
      </div>
    </div>
  )
}

export default MaximizedFrameView
