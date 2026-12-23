import { useEffect } from 'react'
import type { ViewportState, CoordinateFrame } from '../types'
import { ZOOM_SENSITIVITY, FRAME_ZOOM_SENSITIVITY } from '../utils/constants'
import { zoomBoard, zoomFrame } from '../utils/viewZoom'
import { isPagePinched } from '../utils/pageZoom'

interface UseCanvasZoomProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  containerRef: React.RefObject<HTMLDivElement | null>
  viewport: ViewportState
  frames: CoordinateFrame[]
  selectedFrameId: string | null
  width?: number
  height?: number
  onViewportChange?: (viewport: ViewportState) => void
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
}

export function useCanvasZoom({
  canvasRef,
  containerRef,
  viewport,
  frames,
  selectedFrameId,
  width,
  height,
  onViewportChange,
  onFrameViewportChange,
}: UseCanvasZoomProps) {
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const wheelHandler = (e: WheelEvent) => {
      if (isPagePinched()) return

      e.preventDefault()
      e.stopPropagation()

      const rect = container.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600

      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top

      // Use selected frame for zooming instead of hovered frame
      const zoomingFrame = selectedFrameId 
        ? frames.find(f => f.id === selectedFrameId) || null
        : null

      if (zoomingFrame && onFrameViewportChange) {
        // More granular zoom when CTRL is pressed (reduce sensitivity by 3x)
        const sensitivity = e.ctrlKey ? FRAME_ZOOM_SENSITIVITY / 3 : FRAME_ZOOM_SENSITIVITY
        const zoomFactor = Math.exp(-e.deltaY * sensitivity)
        const newViewport = zoomFrame([mouseX, mouseY], zoomFactor, zoomingFrame, frames, viewport, canvasWidth, canvasHeight)
        if (newViewport) onFrameViewportChange(zoomingFrame.id, newViewport)
      } else if (onViewportChange) {
        // Zooming background
        // More granular zoom when CTRL is pressed (reduce sensitivity by 3x)
        const sensitivity = e.ctrlKey ? ZOOM_SENSITIVITY / 3 : ZOOM_SENSITIVITY
        const newZoom = viewport.zoom - e.deltaY * sensitivity
        const newViewport = zoomBoard([mouseX, mouseY], newZoom, viewport, canvasWidth, canvasHeight)
        if (newViewport) onViewportChange(newViewport)
      }
    }

    canvas.addEventListener('wheel', wheelHandler, { passive: false, capture: true })
    
    return () => {
      canvas.removeEventListener('wheel', wheelHandler, { capture: true } as EventListenerOptions)
    }
  }, [canvasRef, containerRef, viewport, onViewportChange, onFrameViewportChange, frames, selectedFrameId, width, height])
}

