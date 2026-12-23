import { useEffect, useRef, useCallback } from 'react'
import { worldToScreen } from '../utils/coordinates'
import { frameToScreen, parentToFrame } from '../utils/frameTransforms'
import { drawGrid, drawAxes } from '../utils/canvasDrawing'
import { drawCoordinateFrame } from '../components/CoordinateFrame'
import { setFormulaRedrawCallback } from '../utils/formulaDrawing'
import type { ViewportState, CoordinateFrame, Point2D } from '../types'

interface UseCanvasRenderingProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  containerRef: React.RefObject<HTMLDivElement | null>
  viewport: ViewportState
  width?: number
  height?: number
  topLevelFrames: CoordinateFrame[]
  frames: CoordinateFrame[]
  selectedFrameId: string | null
  drawingRect: {
    start: Point2D | null
    end: Point2D | null
    parentFrame: CoordinateFrame | null
  } | null
  hideMainGrid: boolean
}

export function useCanvasRendering({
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
}: UseCanvasRenderingProps) {
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) {
      return
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }

    // Get actual container dimensions
    const rect = container.getBoundingClientRect()
    const canvasWidth = width || rect.width || 800
    const canvasHeight = height || rect.height || 600

    // Skip if dimensions are invalid
    if (canvasWidth <= 0 || canvasHeight <= 0) {
      return
    }

    // Set canvas internal size (for high DPI displays)
    const dpr = window.devicePixelRatio || 1
    canvas.width = canvasWidth * dpr
    canvas.height = canvasHeight * dpr
    ctx.scale(dpr, dpr)
    
    // Enable crisp rendering by aligning to pixel boundaries
    ctx.imageSmoothingEnabled = false

    // Clear canvas
    ctx.clearRect(0, 0, canvasWidth, canvasHeight)

    // Draw grid first (so axes appear on top) - skip if hideMainGrid is true
    if (!hideMainGrid) {
      drawGrid(ctx, viewport, canvasWidth, canvasHeight)
      // Draw axes on top
      drawAxes(ctx, viewport, canvasWidth, canvasHeight)
    }

    // Draw existing frames (only top-level frames, children are drawn recursively)
    topLevelFrames.forEach((frame) => {
      drawCoordinateFrame(ctx, frame, viewport, canvasWidth, canvasHeight, frames, selectedFrameId, 0)
    })

    // Draw rectangle being created
    if (drawingRect && drawingRect.start && drawingRect.end) {
      const [x1, y1] = drawingRect.start
      const [x2, y2] = drawingRect.end

      // Calculate bounds
      const minX = Math.min(x1, x2)
      const maxX = Math.max(x1, x2)
      const minY = Math.min(y1, y2)
      const maxY = Math.max(y1, y2)

      // Convert corners to screen coordinates
      let topLeft: Point2D
      let bottomRight: Point2D
      
      // Look up parent frame from current frames array to get latest base vectors
      const parentFrame = drawingRect && drawingRect.parentFrame 
        ? frames.find(f => f.id === drawingRect.parentFrame!.id) || drawingRect.parentFrame
        : null
      
      if (parentFrame) {
        // For nested frames, start and end are in parent world coordinates
        // But they represent a rectangle in parent frame coordinates
        // So we need to:
        // 1. Convert start and end to frame coordinates
        // 2. Create rectangle in frame coordinates
        // 3. Convert all 4 corners to world coordinates
        // 4. Transform to screen
        
        const startFrame = drawingRect ? parentToFrame(drawingRect.start, parentFrame) : null
        const endFrame = drawingRect ? parentToFrame(drawingRect.end, parentFrame) : null
        
        if (!startFrame || !endFrame) return
        
        // Create rectangle in frame coordinates
        const [u1, v1] = startFrame
        const [u2, v2] = endFrame
        const minU = Math.min(u1, u2)
        const maxU = Math.max(u1, u2)
        const minV = Math.min(v1, v2)
        const maxV = Math.max(v1, v2)
        
        // Transform each corner: frame coordinates -> apply viewport -> screen
        const cornersScreen: Point2D[] = [
          frameToScreen([minU, maxV], parentFrame, viewport, canvasWidth, canvasHeight), // top-left
          frameToScreen([maxU, maxV], parentFrame, viewport, canvasWidth, canvasHeight), // top-right
          frameToScreen([maxU, minV], parentFrame, viewport, canvasWidth, canvasHeight), // bottom-right
          frameToScreen([minU, minV], parentFrame, viewport, canvasWidth, canvasHeight), // bottom-left
        ]
        
        // Draw parallelogram outline using all 4 corners
        ctx.strokeStyle = '#3b82f6' // primary color
        ctx.lineWidth = 2
        ctx.setLineDash([5, 5]) // Dashed line for drawing state
        ctx.beginPath()
        ctx.moveTo(Math.round(cornersScreen[0][0]) + 0.5, Math.round(cornersScreen[0][1]) + 0.5)
        for (let i = 1; i < cornersScreen.length; i++) {
          ctx.lineTo(Math.round(cornersScreen[i][0]) + 0.5, Math.round(cornersScreen[i][1]) + 0.5)
        }
        ctx.closePath()
        ctx.stroke()
        ctx.setLineDash([]) // Reset line dash
      } else {
        topLeft = worldToScreen(minX, maxY, viewport, canvasWidth, canvasHeight)
        bottomRight = worldToScreen(maxX, minY, viewport, canvasWidth, canvasHeight)
        
        const screenWidth = bottomRight[0] - topLeft[0]
        const screenHeight = bottomRight[1] - topLeft[1]

        // Draw rectangle outline
        ctx.strokeStyle = '#3b82f6' // primary color
        ctx.lineWidth = 2
        ctx.setLineDash([5, 5]) // Dashed line for drawing state
        ctx.beginPath()
        ctx.rect(
          Math.round(topLeft[0]) + 0.5,
          Math.round(topLeft[1]) + 0.5,
          screenWidth,
          screenHeight
        )
        ctx.stroke()
        ctx.setLineDash([]) // Reset line dash
      }
    }
  }, [viewport, width, height, topLevelFrames, frames, selectedFrameId, drawingRect, hideMainGrid, canvasRef, containerRef])

  // Throttle redraws to once per frame for smoother performance
  const pendingRedrawRef = useRef<number | null>(null)
  const scheduleRedraw = useCallback(() => {
    if (pendingRedrawRef.current === null) {
      pendingRedrawRef.current = requestAnimationFrame(() => {
        draw()
        pendingRedrawRef.current = null
      })
    }
  }, [draw])

  useEffect(() => {
    // Schedule redraw when dependencies change
    scheduleRedraw()
    return () => {
      if (pendingRedrawRef.current !== null) {
        cancelAnimationFrame(pendingRedrawRef.current)
        pendingRedrawRef.current = null
      }
    }
  }, [scheduleRedraw, viewport, width, height, topLevelFrames, frames, selectedFrameId, drawingRect])

  // Set up formula redraw callback
  useEffect(() => {
    setFormulaRedrawCallback(() => {
      scheduleRedraw()
    })
    return () => {
      setFormulaRedrawCallback(null)
    }
  }, [scheduleRedraw])

  // Also redraw on window resize
  useEffect(() => {
    const handleResize = () => {
      draw()
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [draw])

  // Handle canvas resize
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const resizeObserver = new ResizeObserver(() => {
      // Force re-render by updating viewport (triggers drawing effect)
      // This is a workaround to trigger the drawing effect when container resizes
      const canvas = canvasRef.current
      if (canvas) {
        // Trigger a re-render by dispatching a resize event
        window.dispatchEvent(new Event('resize'))
      }
    })

    resizeObserver.observe(container)

    return () => resizeObserver.disconnect()
  }, [canvasRef, containerRef])
}

