import { useEffect, useRef, useState } from 'react'
import type { Frame } from '../core/board/schema'
import type { CoordinateFrame, ViewportState } from '../types'
import CanvasRenderer from './CanvasRenderer'
import LazyCanvas3D from './LazyCanvas3D'
import { basisOnBoard } from '../utils/frameSpace'

interface MaximizedFrameViewProps {
  frame: CoordinateFrame
  allFrames: CoordinateFrame[]
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  onMinimize: () => void
  onFrameSelected?: (frameId: string | null) => void
  selectedFrameId?: string | null
  isDrawing?: boolean
  onDrawingModeChange?: (isDrawing: boolean) => void
  onFrameCreated?: (frame: Frame) => void
}

/** A 2D frame lies in the middle of a board with one pixel per unit, and only its own view pans and zooms. */
const BOARD: ViewportState = { x: 0, y: 0, zoom: 1, gridStep: 1, mode: '2d' }

/**
 * MaximizedFrameView - Full-screen windowed view for a maximized frame
 */
function MaximizedFrameView({
  frame,
  allFrames,
  onFrameViewportChange,
  onMinimize,
  onFrameSelected,
  selectedFrameId = null,
  isDrawing = false,
  onDrawingModeChange,
  onFrameCreated,
}: MaximizedFrameViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasAreaRef = useRef<HTMLDivElement>(null)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })

  // Prevent body scroll when maximized
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // Update canvas size when container resizes
  useEffect(() => {
    if (!canvasAreaRef.current) return

    const updateSize = () => {
      if (canvasAreaRef.current) {
        const rect = canvasAreaRef.current.getBoundingClientRect()
        setCanvasSize({ width: rect.width, height: rect.height })
      }
    }

    updateSize()
    const resizeObserver = new ResizeObserver(updateSize)
    resizeObserver.observe(canvasAreaRef.current)

    return () => {
      resizeObserver.disconnect()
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

  const frameType = frame.frameType
  const frameTypeLabel = frameType === '3d-viewport' ? '3D Viewport' : frameType === '3d' ? '3D' : '2D'

  // The maximized view has its own zoom, which is the number of pixels per unit
  const frameViewport = frame.maximizedViewport || frame.viewport


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop overlay */}
      <div 
        className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity duration-300"
        onClick={onMinimize}
      />
      
      {/* Window container */}
      <div
        ref={containerRef}
        className="relative w-full h-full bg-bg-primary border-2 border-border rounded-lg shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in duration-300"
        style={{
          maxWidth: '95vw',
          maxHeight: '95vh',
          pointerEvents: 'auto',
        }}
        onMouseDown={(e) => {
          // Only stop propagation if clicking directly on the container (not children)
          if (e.target === e.currentTarget) {
            e.stopPropagation()
          }
        }}
      >
        {/* Title bar */}
        <div className="flex items-center justify-between px-4 py-2 bg-panel-bg border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-text-primary">
              {frameTypeLabel} Frame
            </span>
            <span className="text-xs px-2 py-0.5 rounded-sm bg-primary/20 text-primary">
              {frameType}
            </span>
          </div>
          <button
            onClick={onMinimize}
            className="px-3 py-1 text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded-sm transition-colors"
            title="Minimize (F11 or Esc)"
          >
            Minimize
          </button>
        </div>

        {/* Canvas area */}
        <div 
          ref={canvasAreaRef} 
          className="flex-1 relative overflow-hidden" 
          style={{ pointerEvents: 'auto' }}
        >
          {frameType === '3d-viewport' ? (
            // For 3D viewport frames, render using Canvas3D directly
            <LazyCanvas3D
              viewport={frameViewport}
              onViewportChange={(newViewport: ViewportState) => {
                // Update frame viewport when maximized
                if (onFrameViewportChange) {
                  onFrameViewportChange(frame.id, newViewport)
                }
              }}
              width={canvasSize.width || undefined}
              height={canvasSize.height || undefined}
              frames={(() => {
                // Helper function to recursively find all descendant 3D frames
                const getDescendant3DFrames = (parentId: string, framesList: CoordinateFrame[]): CoordinateFrame[] => {
                  const descendants: CoordinateFrame[] = []
                  const directChildren = framesList.filter((f: CoordinateFrame) => f.parentFrameId === parentId && (f.frameType === '3d' || f.mode === '3d'))
                  
                  for (const child of directChildren) {
                    descendants.push(child)
                    // Recursively get nested children
                    const nested = getDescendant3DFrames(child.id, framesList)
                    descendants.push(...nested)
                  }
                  
                  return descendants
                }
                
                return getDescendant3DFrames(frame.id, allFrames)
              })()}
              selectedFrameId={(() => {
                // If a child frame is selected, use that; otherwise, if the viewport frame is selected, use null (so child frames can be selected)
                // But we need to show the viewport frame as selected if it's the selected frame
                if (selectedFrameId === frame.id) {
                  // Viewport frame is selected - pass null so child frames can still be selected, but we'll handle selection in onFrameSelected
                  return null
                }
                // A child frame is selected
                return selectedFrameId
              })()}
              onFrameSelected={(frameId) => {
                // When clicking on background (null), select the viewport frame itself
                // When clicking on a child frame, select that child frame
                if (onFrameSelected) {
                  if (frameId === null) {
                    // Clicked on background in 3D viewport - select the viewport frame itself
                    onFrameSelected(frame.id)
                  } else {
                    // Child frame selected
                    onFrameSelected(frameId)
                  }
                }
              }}
              onFrameViewportChange={(_frameId: string, newViewport: ViewportState) => {
                // Update frame viewport when maximized
                if (onFrameViewportChange) {
                  onFrameViewportChange(frame.id, newViewport)
                }
              }}
              isDrawing={isDrawing}
              onDrawingModeChange={onDrawingModeChange}
              onFrameCreated={onFrameCreated}
              defaultParentFrameId={frame.id}
              allFrames={allFrames}
            />
          ) : (
            // For 2D frames, use CanvasRenderer
            <CanvasRenderer
              viewport={BOARD}
              width={canvasSize.width || undefined}
              height={canvasSize.height || undefined}
              frames={(() => {
                // Helper function to recursively find all descendant 2D frames
                const getDescendant2DFrames = (parentId: string, framesList: CoordinateFrame[]): CoordinateFrame[] => {
                  const descendants: CoordinateFrame[] = []
                  // Find direct children that are 2D frames (not 3D or 3D viewport)
                  const directChildren = framesList.filter(f => 
                    f.parentFrameId === parentId && 
                    f.frameType !== '3d' && 
                    f.frameType !== '3d-viewport' &&
                    (f.mode === '2d' || !f.mode) // Include 2D frames or frames without explicit mode
                  )
                  
                  for (const child of directChildren) {
                    descendants.push(child)
                    // Recursively get nested children
                    const nested = getDescendant2DFrames(child.id, framesList)
                    descendants.push(...nested)
                  }
                  
                  return descendants
                }
                
                // Get all nested 2D frames
                const nestedFrames = getDescendant2DFrames(frame.id, allFrames)
                
                const canvasWidth = canvasSize.width || 800
                const canvasHeight = canvasSize.height || 600
                // The frames around it are not shown, but their base vectors give the frame its shape
                const [baseI, baseJ] = basisOnBoard(frame, allFrames)
                const rootFrame: CoordinateFrame = {
                  ...frame,
                  origin: [0, 0],
                  baseI,
                  baseJ,
                  // The frame fills the view
                  bounds: {
                    x: -canvasWidth / 2,
                    y: -canvasHeight / 2,
                    width: canvasWidth,
                    height: canvasHeight,
                  },
                  parentFrameId: null, // Treat as root frame in maximized view
                  isMaximized: true, // Mark as maximized to skip background/border drawing
                  viewport: frameViewport,
                }
                
                return [rootFrame, ...nestedFrames]
              })()}
              // The wheel zooms the selected frame, or the maximized one when nothing is selected
              selectedFrameId={selectedFrameId ?? frame.id}
              onFrameSelected={onFrameSelected}
              onFrameViewportChange={onFrameViewportChange}
              isDrawing={isDrawing}
              onDrawingModeChange={onDrawingModeChange}
              onFrameCreated={onFrameCreated}
              hideMainGrid={true} // Hide main grid when showing maximized frame
            />
          )}
        </div>
      </div>
    </div>
  )
}

export default MaximizedFrameView
