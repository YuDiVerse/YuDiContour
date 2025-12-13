import { useEffect, useRef, useState, useMemo } from 'react'
import type { CoordinateFrame, ViewportState } from '../types'
import { getFrameType } from '../utils/frameTypeUtils'
import { screenToWorld } from '../utils/coordinates'
import CanvasRenderer from './CanvasRenderer'
import Canvas3D from './Canvas3D'

interface MaximizedFrameViewProps {
  frame: CoordinateFrame
  allFrames: CoordinateFrame[]
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  onMinimize: () => void
  onFrameSelected?: (frameId: string | null) => void
  selectedFrameId?: string | null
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

  const frameType = getFrameType(frame, allFrames)
  const frameTypeLabel = frameType === '3d-viewport' ? '3D Viewport' : frameType === '3d' ? '3D' : '2D'

  // Get frame viewport (use maximized viewport if available, otherwise use frame viewport)
  // For 2D frames, when maximized, we want to show the frame's content using its own viewport
  // The frame's viewport controls what's visible inside the frame (pan/zoom within the frame)
  const frameViewport = frame.maximizedViewport || frame.viewport
  
  // For 2D frames, when maximized, we use the frame's viewport directly (just like 3D viewport frames)
  // The frame's viewport (frameViewport) controls what's visible inside the frame
  // When we treat the frame as root at (0,0), we use its viewport as the root viewport
  const maximizedRootViewport = useMemo(() => {
    // Use the frame's viewport directly for both 2D and 3D viewport frames
    // This preserves the current pan/zoom state exactly as the user had it
    return {
      ...frameViewport,
      mode: frameType === '3d-viewport' ? '3d' as const : '2d' as const,
    }
  }, [frameType, frameViewport])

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
        <div 
          ref={canvasAreaRef} 
          className="flex-1 relative overflow-hidden" 
          style={{ pointerEvents: 'auto' }}
          onMouseDown={(e) => {
            console.log('[MaximizedFrameView] Canvas area mousedown', {
              target: e.target,
              currentTarget: e.currentTarget,
            })
          }}
        >
          {frameType === '3d-viewport' ? (
            // For 3D viewport frames, render using Canvas3D directly
            <Canvas3D
              viewport={frameViewport}
              onViewportChange={(newViewport: ViewportState) => {
                // Update frame viewport when maximized
                console.log('[MaximizedFrameView] onViewportChange called', { frameId: frame.id, newViewport, hasCallback: !!onFrameViewportChange })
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
            // When maximized, we show the frame's internal coordinate system
            // The frame's viewport controls what's visible inside the frame (pan/zoom within the frame)
            // We use the frame's own viewport, and the frame is drawn as a root frame at origin
            <CanvasRenderer
              viewport={maximizedRootViewport}
              onViewportChange={(newViewport) => {
                // Update frame viewport when maximized
                // In maximized view, the frame IS the root, so zoom/pan should update the root viewport
                // which is the frame's viewport
                if (onFrameViewportChange) {
                  onFrameViewportChange(frame.id, newViewport)
                }
              }}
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
                
                // Create the root frame (maximized frame, modified to be root)
                const canvasWidth = canvasSize.width || 800
                const canvasHeight = canvasSize.height || 600
                
                // Convert screen corners to world coordinates
                const topLeftWorld = screenToWorld(0, 0, frameViewport, canvasWidth, canvasHeight)
                const bottomRightWorld = screenToWorld(canvasWidth, canvasHeight, frameViewport, canvasWidth, canvasHeight)
                
                const worldWidth = Math.abs(bottomRightWorld[0] - topLeftWorld[0])
                const worldHeight = Math.abs(topLeftWorld[1] - bottomRightWorld[1])
                
                const rootFrame: CoordinateFrame = {
                  ...frame,
                  origin: [0, 0], // Set origin to (0, 0) when treating as root
                  bounds: {
                    x: Math.min(topLeftWorld[0], bottomRightWorld[0]),
                    y: Math.min(topLeftWorld[1], bottomRightWorld[1]),
                    width: worldWidth,
                    height: worldHeight,
                  },
                  parentFrameId: null, // Treat as root frame in maximized view
                  isMaximized: true, // Mark as maximized to skip background/border drawing
                  // Use the frame's actual viewport - this controls what's visible inside the frame
                  // For root frames, frameToScreen applies frame viewport then root viewport
                  // Since root viewport = frameViewport, we'd get double application
                  // But we want the frame's zoom to be preserved, so we use it directly
                  // The frame's content will be drawn with the correct zoom via frameToScreen
                  viewport: frameViewport,
                }
                
                // Nested frames: their origin is in parent frame coordinates (u, v), which is correct
                // Their bounds are in parent world coordinates
                // When parent is maximized, its origin becomes [0, 0]
                // The nested frame's origin (in parent frame coords) doesn't need adjustment
                // But the bounds (in parent world coords) need to be adjusted to be relative to [0, 0]
                // However, if the nested frame has frameCoords, those are already in parent frame coords
                // and will be used directly, so bounds adjustment might not be needed
                // 
                // Actually, the real issue is that parentToFrame uses frame.origin, which is now [0, 0]
                // So when we convert nested frame bounds from world to frame coords, it should work correctly
                // But we still need to adjust the bounds to account for the parent's origin change
                const originalParentOrigin = frame.origin
                
                const adjustedNestedFrames = nestedFrames.map(nestedFrame => {
                  // Nested frame bounds are in parent world coordinates
                  // Parent's original origin was at originalParentOrigin
                  // Parent's new origin is at [0, 0]
                  // So we need to adjust nested frame bounds by subtracting the original parent origin
                  // This ensures that when parentToFrame converts bounds to parent frame coords,
                  // it uses the correct origin [0, 0]
                  const adjustedBounds = {
                    ...nestedFrame.bounds,
                    x: nestedFrame.bounds.x - originalParentOrigin[0],
                    y: nestedFrame.bounds.y - originalParentOrigin[1],
                  }
                  
                  // IMPORTANT: The nested frame's origin is in parent frame coordinates (u, v)
                  // This is relative to the parent's coordinate system, not world coordinates
                  // So it doesn't need adjustment - it's already correct
                  // The bounds adjustment ensures that when we convert bounds from world to frame coords,
                  // we get the correct frame coordinates
                  
                  return {
                    ...nestedFrame,
                    bounds: adjustedBounds,
                    // Keep parentFrameId pointing to the maximized frame (by ID)
                    // This ensures nestedFrameToScreen can find the parent correctly
                    // The nested frame's origin is already in parent frame coords, so it's correct
                  }
                })
                
                // Return root frame + all adjusted nested frames
                return [rootFrame, ...adjustedNestedFrames]
              })()}
              selectedFrameId={selectedFrameId}
              // Allow nested frames to be selected and zoomed
              // If the maximized frame itself is selected, zoom/pan will work on the root viewport
              // If a nested frame is selected, zoom/pan will work on that nested frame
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
