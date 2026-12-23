import { useRef, useCallback } from 'react'
import { screenToWorld } from '../utils/coordinates'
import { reverse } from '../core/math/affine'
import { frameToScreen } from '../utils/frameSpace'
import type { ViewportState, CoordinateFrame, Point2D } from '../types'

interface UseCanvasPanningProps {
  viewport: ViewportState
  frames: CoordinateFrame[]
  width?: number
  height?: number
  onViewportChange?: (viewport: ViewportState) => void
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  containerRef: React.RefObject<HTMLDivElement | null>
}

export function useCanvasPanning({
  viewport,
  frames,
  onViewportChange,
  onFrameViewportChange,
}: UseCanvasPanningProps) {
  const isPanningRef = useRef(false)
  const lastPanPointRef = useRef<{ x: number; y: number } | null>(null)
  const panningFrameRef = useRef<string | null>(null)
  const startWorldPointRef = useRef<Point2D | null>(null)
  const startFramePointRef = useRef<Point2D | null>(null)

  const startPanning = useCallback((
    screenX: number,
    screenY: number,
    clickedFrame: CoordinateFrame | null,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    // Panning inside a frame moves what the frame shows, and panning beside it moves the board
    const panningFrame = onFrameViewportChange ? clickedFrame : null
    panningFrameRef.current = panningFrame?.id ?? null
    isPanningRef.current = true
    lastPanPointRef.current = { x: screenX, y: screenY }
    
    // Store the world/frame point under cursor when panning starts (before viewport changes)
    if (panningFrame) {
      // A frame with its base vectors on one line has no point under the cursor, so it does not pan
      const toFrame = reverse(frameToScreen(panningFrame, frames, viewport, canvasWidth, canvasHeight))
      startFramePointRef.current = toFrame?.point([screenX, screenY]) ?? null
      startWorldPointRef.current = null
    } else {
      startWorldPointRef.current = screenToWorld(screenX, screenY, viewport, canvasWidth, canvasHeight)
      startFramePointRef.current = null
    }
  }, [viewport, frames, onFrameViewportChange])

  const updatePanning = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isPanningRef.current || !lastPanPointRef.current) return

    const currentPoint = { x: screenX, y: screenY }
    
    if (panningFrameRef.current && onFrameViewportChange && startFramePointRef.current) {
      // Panning inside a frame - update frame viewport
      const frame = frames.find(f => f.id === panningFrameRef.current)
      const toFrame = frame && reverse(frameToScreen(frame, frames, viewport, canvasWidth, canvasHeight))
      if (frame && toFrame) {
        // Use the stored frame point from when panning started (before any viewport changes)
        const startFramePoint = startFramePointRef.current
        
        // Get the frame point that is currently under the cursor (with current viewport)
        const currentFramePoint = toFrame.point([currentPoint.x, currentPoint.y])
        
        // To make startFramePoint appear at the current cursor position, adjust viewport
        const deltaX = startFramePoint[0] - currentFramePoint[0]
        const deltaY = startFramePoint[1] - currentFramePoint[1]
        
        // Update frame viewport to keep the point under the cursor
        onFrameViewportChange(frame.id, {
          ...frame.viewport,
          x: frame.viewport.x + deltaX,
          y: frame.viewport.y + deltaY,
        })
      }
    } else if (onViewportChange && startWorldPointRef.current) {
      // Panning background - make the world point under the cursor follow the cursor
      // Use the stored world point from when panning started (before any viewport changes)
      const startWorld = startWorldPointRef.current
      
      // Get the world point that is currently under the cursor (with current viewport)
      const currentWorld = screenToWorld(
        currentPoint.x,
        currentPoint.y,
        viewport,
        canvasWidth,
        canvasHeight
      )
      
      // To make startWorld appear at the current cursor position, adjust viewport
      const deltaX = startWorld[0] - currentWorld[0]
      const deltaY = startWorld[1] - currentWorld[1]

      // Update viewport to keep the point under the cursor
      onViewportChange({
        ...viewport,
        x: viewport.x + deltaX,
        y: viewport.y + deltaY,
      })
    }

    lastPanPointRef.current = currentPoint
  }, [viewport, frames, onViewportChange, onFrameViewportChange])

  const stopPanning = useCallback(() => {
    isPanningRef.current = false
    lastPanPointRef.current = null
    panningFrameRef.current = null
    startWorldPointRef.current = null
    startFramePointRef.current = null
  }, [])

  const getIsPanning = useCallback(() => isPanningRef.current, [])

  return {
    startPanning,
    updatePanning,
    stopPanning,
    getIsPanning,
  }
}

