import { useMemo } from 'react'
import type { Frame } from '../core/board/schema'
import type { ViewportState, CoordinateFrame } from '../types'
import Canvas from './Canvas'

interface CanvasRendererProps {
  viewport: ViewportState
  onViewportChange?: (viewport: ViewportState) => void
  width?: number
  height?: number
  frames?: CoordinateFrame[]
  isDrawing?: boolean
  onDrawingModeChange?: (isDrawing: boolean) => void
  onFrameCreated?: (frame: Frame) => void
  selectedFrameId?: string | null
  onFrameSelected?: (frameId: string | null) => void
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  hideMainGrid?: boolean // If true, skip drawing the main grid and axes (for maximized frames)
}

/**
 * CanvasRenderer - Wrapper component that renders 2D canvas as root.
 * Root coordinate system is always 2D. 3D content is rendered inside 3D viewport frames.
 */
function CanvasRenderer(props: CanvasRendererProps) {
  // Root coordinate system is always 2D
  // Ensure viewport mode is 2D for root
  const rootViewport = useMemo(() => {
    const viewport = { ...props.viewport }
    // Force root viewport to 2D mode
    if (viewport.mode === '3d') {
      viewport.mode = '2d'
      // Remove camera3D from root viewport (3D content is in frames)
      delete viewport.camera3D
    }
    return viewport
  }, [props.viewport])

  // Always render 2D canvas as root
  // 3D viewport frames will render their 3D content inside the 2D canvas
  return (
    <Canvas
      viewport={rootViewport}
      onViewportChange={props.onViewportChange}
      width={props.width}
      height={props.height}
      frames={props.frames}
      isDrawing={props.isDrawing}
      onDrawingModeChange={props.onDrawingModeChange}
      onFrameCreated={props.onFrameCreated}
      selectedFrameId={props.selectedFrameId}
      onFrameSelected={props.onFrameSelected}
      onFrameViewportChange={props.onFrameViewportChange}
      hideMainGrid={props.hideMainGrid}
    />
  )
}

export default CanvasRenderer

