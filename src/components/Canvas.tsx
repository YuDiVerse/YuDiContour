import { useEffect, useLayoutEffect, useRef, useCallback, useState, useSyncExternalStore, memo, useMemo } from 'react'
import type { ViewportState, CoordinateFrame, Point2D } from '../types'
import { worldToScreen, screenToWorld, isPointInPolygon } from '../utils/coordinates'
import { parentToFrame, nestedFrameToScreen } from './CoordinateFrame'
import { frameToScreen, screenToFrame, screenToNestedFrame } from '../utils/frameTransforms'
import { useCanvasZoom } from '../hooks/useCanvasZoom'
import { useCanvasDrawing } from '../hooks/useCanvasDrawing'
import { useCanvasPanning } from '../hooks/useCanvasPanning'
import { useCanvasRendering } from '../hooks/useCanvasRendering'
import { MIN_ZOOM, MAX_ZOOM, FRAME_MIN_ZOOM, FRAME_MAX_ZOOM } from '../utils/constants'
import { isPagePinched, onPagePinchChange } from '../utils/pageZoom'
import LazyCanvas3D from './LazyCanvas3D'

interface CanvasProps {
  viewport: ViewportState
  onViewportChange?: (viewport: ViewportState) => void
  width?: number
  height?: number
  frames?: CoordinateFrame[]
  isDrawing?: boolean
  onDrawingModeChange?: (isDrawing: boolean) => void
  onFrameCreated?: (frame: CoordinateFrame, parentFrameId: string | null) => void
  selectedFrameId?: string | null
  onFrameSelected?: (frameId: string | null) => void
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  hideMainGrid?: boolean // If true, skip drawing the main grid and axes (for maximized frames)
}

function Canvas({
  viewport,
  onViewportChange,
  width,
  height,
  frames = [],
  isDrawing = false,
  onDrawingModeChange,
  onFrameCreated,
  selectedFrameId = null,
  onFrameSelected,
  onFrameViewportChange,
  hideMainGrid = false,
}: CanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  
  // Use panning hook
  const { startPanning, updatePanning, stopPanning } = useCanvasPanning({
    viewport,
    frames,
    width,
    height,
    onViewportChange,
    onFrameViewportChange,
    containerRef,
  })

  // Use hooks for zoom and drawing
  useCanvasZoom({
    canvasRef,
    containerRef,
    viewport,
    frames,
    selectedFrameId,
    width,
    height,
    onViewportChange,
    onFrameViewportChange,
  })

  // The hook returns drawingRect for 2D rectangle drawing (from master branch)
  const { drawingRect, handleMouseDown: handleDrawingMouseDown, handleMouseMove: handleDrawingMouseMove, handleMouseUp: handleDrawingMouseUp } = useCanvasDrawing({
    isDrawing,
    viewport,
    frames,
    onFrameCreated,
  })

  // Add global mouseup listener when drawing to handle mouseup outside canvas
  useEffect(() => {
    if (!isDrawing) return

    const handleGlobalMouseUp = (e: MouseEvent) => {
      const canvas = canvasRef.current
      const container = containerRef.current
      if (!canvas || !container || !drawingRect?.start) return

      // Check if the mouseup is outside the canvas
      const rect = container.getBoundingClientRect()
      const isOutsideCanvas = 
        e.clientX < rect.left || 
        e.clientX > rect.right || 
        e.clientY < rect.top || 
        e.clientY > rect.bottom

      if (isOutsideCanvas) {
        // Complete drawing with the last known position or edge position
        const canvasWidth = width || rect.width || 800
        const canvasHeight = height || rect.height || 600
        // Clamp to canvas bounds
        const screenX = Math.max(0, Math.min(canvasWidth, e.clientX - rect.left))
        const screenY = Math.max(0, Math.min(canvasHeight, e.clientY - rect.top))
        handleDrawingMouseUp(screenX, screenY, canvasWidth, canvasHeight)
        if (onDrawingModeChange) {
          onDrawingModeChange(false)
        }
      }
    }

    window.addEventListener('mouseup', handleGlobalMouseUp, { capture: true })
    
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp, { capture: true })
    }
  }, [isDrawing, drawingRect, width, height, handleDrawingMouseUp, onDrawingModeChange])

  // Memoize top-level frames to avoid recalculating on every render
  const topLevelFrames = useMemo(
    () => frames.filter(f => f.parentFrameId === null),
    [frames]
  )

  // The size of the board. It changes with the window and with the zoom of the page.
  const [containerSize, setContainerSize] = useState<{ width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const measure = () => {
      const { width, height } = container.getBoundingClientRect()
      setContainerSize(size => size?.width === width && size.height === height ? size : { width, height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  // Calculate screen positions for 3D viewport frames
  const threeDViewportFrames = useMemo(() => {
    if (!containerSize) return []
    
    const canvasWidth = width || containerSize.width || 800
    const canvasHeight = height || containerSize.height || 600
    
    return topLevelFrames
      .filter(frame => frame.frameType === '3d-viewport' && frame.viewport.camera3D)
      .map(frame => {
        // Calculate frame rectangle in screen coordinates
        const topLeft = worldToScreen(frame.bounds.x, frame.bounds.y + frame.bounds.height, viewport, canvasWidth, canvasHeight)
        const bottomRight = worldToScreen(frame.bounds.x + frame.bounds.width, frame.bounds.y, viewport, canvasWidth, canvasHeight)
        
        const left = Math.min(topLeft[0], bottomRight[0])
        const top = Math.min(topLeft[1], bottomRight[1])
        const right = Math.max(topLeft[0], bottomRight[0])
        const bottom = Math.max(topLeft[1], bottomRight[1])
        
        return {
          frame,
          position: {
            left,
            top,
            width: right - left,
            height: bottom - top,
          },
        }
      })
      .filter(({ position }) => position.width > 0 && position.height > 0)
  }, [topLevelFrames, viewport, width, height, containerSize])

  const pagePinched = useSyncExternalStore(onPagePinchChange, isPagePinched)

  // Use rendering hook
  useCanvasRendering({
    canvasRef,
    containerRef,
    viewport,
    width,
    height,
    topLevelFrames,
    frames,
    selectedFrameId,
    drawingRect,
    hideMainGrid,
  })


  // Pan and drawing handlers
  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const rect = container.getBoundingClientRect()
    const canvasWidth = width || rect.width || 800
    const canvasHeight = height || rect.height || 600

    const screenX = e.clientX - rect.left
    const screenY = e.clientY - rect.top

    if (isDrawing) {
      // Check if clicking inside a 3D viewport frame - if so, don't handle drawing here
      // (Canvas3D will handle it)
      const clicked3DViewportFrame = frames.find(f => {
        if (f.frameType !== '3d-viewport') return false
        // Check if click is inside the 3D viewport frame bounds
        const topLeft = worldToScreen(f.bounds.x, f.bounds.y + f.bounds.height, viewport, canvasWidth, canvasHeight)
        const bottomRight = worldToScreen(f.bounds.x + f.bounds.width, f.bounds.y, viewport, canvasWidth, canvasHeight)
        const minX = Math.min(topLeft[0], bottomRight[0])
        const maxX = Math.max(topLeft[0], bottomRight[0])
        const minY = Math.min(topLeft[1], bottomRight[1])
        const maxY = Math.max(topLeft[1], bottomRight[1])
        return screenX >= minX && screenX <= maxX && screenY >= minY && screenY <= maxY
      })
      
      // If clicking inside a 3D viewport frame, don't handle drawing in 2D canvas
      if (clicked3DViewportFrame) {
        return
      }
      
      handleDrawingMouseDown(screenX, screenY, canvasWidth, canvasHeight)
      return
    }

    {
      // Check if clicking on a frame (for selection)
      // We need to check in screen space, accounting for each frame's viewport
      // Skip 3D viewport frames here - they're handled by Canvas3D
      let clickedFrame: CoordinateFrame | null = null
      let smallestArea = Infinity
      
      // Check each frame by converting its bounds to screen coordinates
      // and checking if the click point is inside
      // Exclude 3D viewport frames - they're rendered as Canvas3D and handle their own selection
      for (const frame of frames) {
        // Skip 3D viewport frames - they're handled separately by Canvas3D
        if (frame.frameType === '3d-viewport') {
          continue
        }
        // Get all 4 corners of the frame in screen coordinates
        let cornersScreen: Point2D[]
        
        if (frame.parentFrameId) {
          // Nested frame - use stored frame coordinates if available, otherwise convert from world bounds
          const parentFrameForCheck = frames.find(f => f.id === frame.parentFrameId)
          if (!parentFrameForCheck) {
            continue
          }
          
          const bounds = frame.bounds
          
          if (bounds.frameCoords) {
            // Use stored frame coordinates (the actual rectangle in frame space)
            const { minU, maxU, minV, maxV } = bounds.frameCoords
            cornersScreen = [
              frameToScreen([minU, maxV], parentFrameForCheck, viewport, canvasWidth, canvasHeight), // top-left
              frameToScreen([maxU, maxV], parentFrameForCheck, viewport, canvasWidth, canvasHeight), // top-right
              frameToScreen([maxU, minV], parentFrameForCheck, viewport, canvasWidth, canvasHeight), // bottom-right
              frameToScreen([minU, minV], parentFrameForCheck, viewport, canvasWidth, canvasHeight), // bottom-left
            ]
          } else {
            // Fallback: convert world bounds corners (may not form perfect rectangle)
            const topLeftWorld: Point2D = [bounds.x, bounds.y + bounds.height]
            const topRightWorld: Point2D = [bounds.x + bounds.width, bounds.y + bounds.height]
            const bottomRightWorld: Point2D = [bounds.x + bounds.width, bounds.y]
            const bottomLeftWorld: Point2D = [bounds.x, bounds.y]
            
            const topLeftFrame = parentToFrame(topLeftWorld, parentFrameForCheck)
            const topRightFrame = parentToFrame(topRightWorld, parentFrameForCheck)
            const bottomRightFrame = parentToFrame(bottomRightWorld, parentFrameForCheck)
            const bottomLeftFrame = parentToFrame(bottomLeftWorld, parentFrameForCheck)
            
            cornersScreen = [
              nestedFrameToScreen(topLeftFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
              nestedFrameToScreen(topRightFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
              nestedFrameToScreen(bottomRightFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
              nestedFrameToScreen(bottomLeftFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
            ]
          }
        } else {
          // Top-level frame - rectangular bounds
          const topLeft = worldToScreen(frame.bounds.x, frame.bounds.y + frame.bounds.height, viewport, canvasWidth, canvasHeight)
          const topRight = worldToScreen(frame.bounds.x + frame.bounds.width, frame.bounds.y + frame.bounds.height, viewport, canvasWidth, canvasHeight)
          const bottomRight = worldToScreen(frame.bounds.x + frame.bounds.width, frame.bounds.y, viewport, canvasWidth, canvasHeight)
          const bottomLeft = worldToScreen(frame.bounds.x, frame.bounds.y, viewport, canvasWidth, canvasHeight)
          cornersScreen = [topLeft, topRight, bottomRight, bottomLeft]
        }
        
        // Check if click point is inside the frame using point-in-polygon test
        const screenPoint: Point2D = [screenX, screenY]
        if (isPointInPolygon(screenPoint, cornersScreen)) {
          // Calculate approximate area for selecting smallest frame when overlapping
          const minX = Math.min(...cornersScreen.map(c => c[0]))
          const maxX = Math.max(...cornersScreen.map(c => c[0]))
          const minY = Math.min(...cornersScreen.map(c => c[1]))
          const maxY = Math.max(...cornersScreen.map(c => c[1]))
          const frameArea = (maxX - minX) * (maxY - minY)
          
          if (frameArea < smallestArea) {
            smallestArea = frameArea
            clickedFrame = frame
          }
        }
      }
      
      // Handle frame selection (but don't prevent panning)
      // IMPORTANT: In maximized view, if the maximized frame itself is clicked, we might want to select it
      // But nested frames should also be selectable
      if (clickedFrame && onFrameSelected) {
        // Select the clicked frame (could be maximized frame or nested frame)
        onFrameSelected(clickedFrame.id)
      } else if (onFrameSelected) {
        // Clicked on background, deselect
        onFrameSelected(null)
      }
      
      // Start panning
      startPanning(screenX, screenY, clickedFrame, canvasWidth, canvasHeight)
    }
    e.preventDefault()
  }, [isDrawing, viewport, width, height, frames, onFrameSelected, handleDrawingMouseDown, startPanning])

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const rect = container.getBoundingClientRect()
    const canvasWidth = width || rect.width || 800
    const canvasHeight = height || rect.height || 600

    const screenX = e.clientX - rect.left
    const screenY = e.clientY - rect.top

    if (isDrawing) {
      // Check if mouse is inside a 3D viewport frame - if so, don't handle drawing here
      // (Canvas3D will handle it)
      const clicked3DViewportFrame = frames.find(f => {
        if (f.frameType !== '3d-viewport') return false
        // Check if mouse is inside the 3D viewport frame bounds
        const topLeft = worldToScreen(f.bounds.x, f.bounds.y + f.bounds.height, viewport, canvasWidth, canvasHeight)
        const bottomRight = worldToScreen(f.bounds.x + f.bounds.width, f.bounds.y, viewport, canvasWidth, canvasHeight)
        const minX = Math.min(topLeft[0], bottomRight[0])
        const maxX = Math.max(topLeft[0], bottomRight[0])
        const minY = Math.min(topLeft[1], bottomRight[1])
        const maxY = Math.max(topLeft[1], bottomRight[1])
        return screenX >= minX && screenX <= maxX && screenY >= minY && screenY <= maxY
      })
      
      // If mouse is inside a 3D viewport frame, don't handle drawing in 2D canvas
      if (clicked3DViewportFrame) {
        return
      }
      
      handleDrawingMouseMove(screenX, screenY, canvasWidth, canvasHeight)
      return
    }

    // Update panning
    updatePanning(screenX, screenY, canvasWidth, canvasHeight)
    e.preventDefault()
  }, [isDrawing, viewport, frames, width, height, handleDrawingMouseMove, updatePanning])

  const handleMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    if (isDrawing) {
      const rect = container.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600
      const screenX = e.clientX - rect.left
      const screenY = e.clientY - rect.top
      handleDrawingMouseUp(screenX, screenY, canvasWidth, canvasHeight)
      if (onDrawingModeChange) {
        onDrawingModeChange(false)
      }
    }
    
    stopPanning()
  }, [isDrawing, onDrawingModeChange, width, height, handleDrawingMouseUp, stopPanning])

  const handleMouseLeave = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    // If drawing, complete the drawing when mouse leaves
    if (isDrawing && drawingRect?.start) {
      const canvas = canvasRef.current
      const container = containerRef.current
      if (canvas && container) {
        const rect = container.getBoundingClientRect()
        const canvasWidth = width || rect.width || 800
        const canvasHeight = height || rect.height || 600
        // Use the last known mouse position or the edge of the canvas
        const screenX = Math.max(0, Math.min(canvasWidth, e.clientX - rect.left))
        const screenY = Math.max(0, Math.min(canvasHeight, e.clientY - rect.top))
        handleDrawingMouseUp(screenX, screenY, canvasWidth, canvasHeight)
        if (onDrawingModeChange) {
          onDrawingModeChange(false)
        }
      }
    }
    
    stopPanning()
  }, [isDrawing, drawingRect, width, height, handleDrawingMouseUp, onDrawingModeChange, stopPanning])


  // Touch handlers for mobile support
  const touchStartRef = useRef<{ x: number; y: number; distance: number } | null>(null)

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    if (isDrawing && e.touches.length === 1) {
      // Drawing mode - single touch starts drawing
      const touch = e.touches[0]
      const rect = e.currentTarget.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600
      const screenX = touch.clientX - rect.left
      const screenY = touch.clientY - rect.top
      handleDrawingMouseDown(screenX, screenY, canvasWidth, canvasHeight)
      e.preventDefault()
      return
    }
    
    if (e.touches.length === 1) {
      // Single touch - check if touching inside a frame for frame panning
      const touch = e.touches[0]
      const rect = e.currentTarget.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600
      const screenX = touch.clientX - rect.left
      const screenY = touch.clientY - rect.top

      // Check if touching on a frame (same logic as mouse handler)
      let clickedFrame: CoordinateFrame | null = null
      let smallestArea = Infinity
      
      for (const frame of frames) {
        let cornersScreen: Point2D[]
        
        if (frame.parentFrameId) {
          const parentFrameForCheck = frames.find(f => f.id === frame.parentFrameId)
          if (!parentFrameForCheck) {
            continue
          }
          
          const bounds = frame.bounds
          
          if (bounds.frameCoords) {
            const { minU, maxU, minV, maxV } = bounds.frameCoords
            cornersScreen = [
              frameToScreen([minU, maxV], parentFrameForCheck, viewport, canvasWidth, canvasHeight),
              frameToScreen([maxU, maxV], parentFrameForCheck, viewport, canvasWidth, canvasHeight),
              frameToScreen([maxU, minV], parentFrameForCheck, viewport, canvasWidth, canvasHeight),
              frameToScreen([minU, minV], parentFrameForCheck, viewport, canvasWidth, canvasHeight),
            ]
          } else {
            const topLeftWorld: Point2D = [bounds.x, bounds.y + bounds.height]
            const topRightWorld: Point2D = [bounds.x + bounds.width, bounds.y + bounds.height]
            const bottomRightWorld: Point2D = [bounds.x + bounds.width, bounds.y]
            const bottomLeftWorld: Point2D = [bounds.x, bounds.y]
            
            const topLeftFrame = parentToFrame(topLeftWorld, parentFrameForCheck)
            const topRightFrame = parentToFrame(topRightWorld, parentFrameForCheck)
            const bottomRightFrame = parentToFrame(bottomRightWorld, parentFrameForCheck)
            const bottomLeftFrame = parentToFrame(bottomLeftWorld, parentFrameForCheck)
            
            cornersScreen = [
              nestedFrameToScreen(topLeftFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
              nestedFrameToScreen(topRightFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
              nestedFrameToScreen(bottomRightFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
              nestedFrameToScreen(bottomLeftFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight),
            ]
          }
        } else {
          const topLeft = worldToScreen(frame.bounds.x, frame.bounds.y + frame.bounds.height, viewport, canvasWidth, canvasHeight)
          const topRight = worldToScreen(frame.bounds.x + frame.bounds.width, frame.bounds.y + frame.bounds.height, viewport, canvasWidth, canvasHeight)
          const bottomRight = worldToScreen(frame.bounds.x + frame.bounds.width, frame.bounds.y, viewport, canvasWidth, canvasHeight)
          const bottomLeft = worldToScreen(frame.bounds.x, frame.bounds.y, viewport, canvasWidth, canvasHeight)
          cornersScreen = [topLeft, topRight, bottomRight, bottomLeft]
        }
        
        const screenPoint: Point2D = [screenX, screenY]
        if (isPointInPolygon(screenPoint, cornersScreen)) {
          const minX = Math.min(...cornersScreen.map(c => c[0]))
          const maxX = Math.max(...cornersScreen.map(c => c[0]))
          const minY = Math.min(...cornersScreen.map(c => c[1]))
          const maxY = Math.max(...cornersScreen.map(c => c[1]))
          const frameArea = (maxX - minX) * (maxY - minY)
          
          if (frameArea < smallestArea) {
            smallestArea = frameArea
            clickedFrame = frame
          }
        }
      }
      
      // Handle frame selection
      if (clickedFrame && onFrameSelected) {
        onFrameSelected(clickedFrame.id)
      } else if (onFrameSelected) {
        onFrameSelected(null)
      }
      
      // Start panning
      startPanning(screenX, screenY, clickedFrame, canvasWidth, canvasHeight)
    } else if (e.touches.length === 2) {
      // Two touches - prepare for pinch zoom
      const touch1 = e.touches[0]
      const touch2 = e.touches[1]
      const distance = Math.hypot(
        touch2.clientX - touch1.clientX,
        touch2.clientY - touch1.clientY
      )
      const rect = e.currentTarget.getBoundingClientRect()
      const centerX = ((touch1.clientX + touch2.clientX) / 2) - rect.left
      const centerY = ((touch1.clientY + touch2.clientY) / 2) - rect.top
      touchStartRef.current = { x: centerX, y: centerY, distance }
      stopPanning()
    }
    e.preventDefault()
  }, [isDrawing, width, height, handleDrawingMouseDown, frames, viewport, onFrameSelected, startPanning, stopPanning])

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const rect = container.getBoundingClientRect()
    const canvasWidth = width || rect.width || 800
    const canvasHeight = height || rect.height || 600

    if (isDrawing && e.touches.length === 1) {
      // Drawing mode - single touch continues drawing
      const touch = e.touches[0]
      const screenX = touch.clientX - rect.left
      const screenY = touch.clientY - rect.top
      handleDrawingMouseMove(screenX, screenY, canvasWidth, canvasHeight)
      e.preventDefault()
      return
    }

    if (!onViewportChange) return

    if (e.touches.length === 1) {
      // Single touch - panning
      const touch = e.touches[0]
      const screenX = touch.clientX - rect.left
      const screenY = touch.clientY - rect.top
      updatePanning(screenX, screenY, canvasWidth, canvasHeight)
    } else if (e.touches.length === 2 && touchStartRef.current) {
      // Two touches - pinch zoom (check if zooming inside a frame)
      const touch1 = e.touches[0]
      const touch2 = e.touches[1]
      const distance = Math.hypot(
        touch2.clientX - touch1.clientX,
        touch2.clientY - touch1.clientY
      )
      const scale = distance / touchStartRef.current.distance

      const centerX = ((touch1.clientX + touch2.clientX) / 2) - rect.left
      const centerY = ((touch1.clientY + touch2.clientY) / 2) - rect.top

      // Check if zooming inside a frame (use selected frame if available, otherwise check touch point)
      const zoomingFrame = selectedFrameId 
        ? frames.find(f => f.id === selectedFrameId) || null
        : null

      if (zoomingFrame && onFrameViewportChange) {
        // Zooming the selected frame
        // Use screenToNestedFrame for nested frames, screenToFrame for top-level frames
        const framePoint = zoomingFrame.parentFrameId
          ? screenToNestedFrame([centerX, centerY], zoomingFrame, frames, viewport, canvasWidth, canvasHeight)
          : screenToFrame([centerX, centerY], zoomingFrame, viewport, canvasWidth, canvasHeight)
        
        const zoomFactor = scale
        const newZoom = Math.max(FRAME_MIN_ZOOM, Math.min(FRAME_MAX_ZOOM, zoomingFrame.viewport.zoom * zoomFactor))
        
        if (Math.abs(newZoom - zoomingFrame.viewport.zoom) < 0.001) {
          touchStartRef.current.distance = distance
          e.preventDefault()
          return
        }
        
        const oldZoom = zoomingFrame.viewport.zoom
        const oldPanX = zoomingFrame.viewport.x
        const oldPanY = zoomingFrame.viewport.y
        
        const newPanX = framePoint[0] - (framePoint[0] - oldPanX) * (oldZoom / newZoom)
        const newPanY = framePoint[1] - (framePoint[1] - oldPanY) * (oldZoom / newZoom)
        
        onFrameViewportChange(zoomingFrame.id, {
          ...zoomingFrame.viewport,
          zoom: newZoom,
          x: newPanX,
          y: newPanY,
        })
      } else if (onViewportChange) {
        // Zooming background
        const worldBefore = screenToWorld(centerX, centerY, viewport, canvasWidth, canvasHeight)

        const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, viewport.zoom * scale))

        if (newZoom !== viewport.zoom) {
          const newViewport: ViewportState = {
            ...viewport,
            zoom: newZoom,
          }

          const worldAfter = screenToWorld(centerX, centerY, newViewport, canvasWidth, canvasHeight)

          onViewportChange({
            ...newViewport,
            x: viewport.x + (worldBefore[0] - worldAfter[0]),
            y: viewport.y + (worldBefore[1] - worldAfter[1]),
          })
        }
      }

      touchStartRef.current.distance = distance
    }

    e.preventDefault()
  }, [isDrawing, viewport, onViewportChange, onFrameViewportChange, frames, selectedFrameId, width, height, handleDrawingMouseMove, updatePanning])

  const handleTouchEnd = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    const container = containerRef.current
    
    if (isDrawing && e.touches.length === 0 && container) {
      // Drawing mode - touch ended, finish drawing
      const rect = container.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600
      
      // Use the last touch point from changedTouches (the touch that just ended)
      if (e.changedTouches.length > 0) {
        const touch = e.changedTouches[0]
        const screenX = touch.clientX - rect.left
        const screenY = touch.clientY - rect.top
        handleDrawingMouseUp(screenX, screenY, canvasWidth, canvasHeight)
        if (onDrawingModeChange) {
          onDrawingModeChange(false)
        }
      }
    }
    
    stopPanning()
    touchStartRef.current = null
  }, [isDrawing, width, height, handleDrawingMouseUp, onDrawingModeChange, stopPanning])

  return (
    <div
      ref={containerRef}
      data-canvas-container
      className="w-full h-full bg-bg-primary relative overflow-hidden"
      style={{ minHeight: '400px' }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onTouchStart={pagePinched ? undefined : handleTouchStart}
        onTouchMove={pagePinched ? undefined : handleTouchMove}
        onTouchEnd={pagePinched ? undefined : handleTouchEnd}
        style={{ touchAction: pagePinched ? 'auto' : 'none' }}
      />
      {/* Render 3D viewport frames as Canvas3D components */}
      {threeDViewportFrames.map(({ frame, position }) => {
        // Check if this 3D viewport frame is selected
        const isFrameSelected = selectedFrameId === frame.id
        
        return (
          <div
            key={frame.id}
            className="absolute"
            style={{
              left: `${position.left}px`,
              top: `${position.top}px`,
              width: `${position.width}px`,
              height: `${position.height}px`,
              zIndex: 1,
            }}
          >
            <LazyCanvas3D
              viewport={frame.viewport}
              onViewportChange={(newViewport) => {
                if (onFrameViewportChange) {
                  onFrameViewportChange(frame.id, newViewport)
                }
              }}
              width={position.width}
              height={position.height}
              frames={(() => {
                // Helper function to recursively find all descendant 3D frames
                const getDescendant3DFrames = (parentId: string, allFrames: typeof frames): typeof frames => {
                  const descendants: typeof frames = []
                  const directChildren = allFrames.filter(f => f.parentFrameId === parentId && (f.frameType === '3d' || f.mode === '3d'))
                  
                  for (const child of directChildren) {
                    descendants.push(child)
                    // Recursively get nested children
                    const nested = getDescendant3DFrames(child.id, allFrames)
                    descendants.push(...nested)
                  }
                  
                  return descendants
                }
                
                const filtered = getDescendant3DFrames(frame.id, frames)
                return filtered
              })()}
              selectedFrameId={isFrameSelected ? null : selectedFrameId}
              onFrameSelected={(frameId) => {
                // When a child frame is selected inside Canvas3D, pass it through
                // If clicking on background (null), select the 3D viewport frame instead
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
              onFrameViewportChange={onFrameViewportChange}
              isDrawing={isDrawing && (isFrameSelected || (selectedFrameId ? frames.some(f => f.id === selectedFrameId && f.parentFrameId === frame.id) : false))}
              onDrawingModeChange={onDrawingModeChange}
              defaultParentFrameId={(() => {
                // If a child 3D frame is selected, use it as the parent for new frames
                // Otherwise, use the viewport frame
                const selectedChildFrame = frames.find(f => f.id === selectedFrameId && f.parentFrameId === frame.id && f.frameType === '3d')
                return selectedChildFrame ? selectedChildFrame.id : frame.id
              })()}
              allFrames={frames}
              onFrameCreated={(newFrame, parentFrameId) => {
                // When creating a frame inside 3D viewport, ensure parentFrameId is set correctly
                if (onFrameCreated) {
                  // If parentFrameId is null, it should be the 3D viewport frame
                  onFrameCreated(newFrame, parentFrameId || frame.id)
                }
              }}
            />
          </div>
        )
      })}
    </div>
  )
}

export default memo(Canvas)


/**
 * Draw an existing frame on the canvas
 */

