import { useMemo } from 'react'
import type { ViewportState, CoordinateFrame } from '../types'
import { getDefaultCameraState } from '../utils/renderer3D'
import Canvas from './Canvas'
import Canvas3D from './Canvas3D'

interface CanvasRendererProps {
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
}

/**
 * CanvasRenderer - Wrapper component that conditionally renders 2D or 3D canvas
 * based on the current mode. Supports temporary 3D mode access via URL parameter.
 */
function CanvasRenderer(props: CanvasRendererProps) {
  // Determine if 3D mode should be enabled
  // Check URL parameter for temporary 3D mode access
  const is3DMode = useMemo(() => {
    // Check URL parameter ?mode=3d (temporary access method)
    const urlParams = new URLSearchParams(window.location.search)
    const modeParam = urlParams.get('mode')
    
    // If URL has ?mode=2d, force 2D mode
    if (modeParam === '2d') {
      return false
    }
    
    // If URL has ?mode=3d, enable 3D mode
    if (modeParam === '3d') {
      console.log('[CanvasRenderer] 3D mode enabled via URL parameter')
      return true
    }
    
    // Otherwise, check viewport mode
    return props.viewport.mode === '3d'
  }, [props.viewport.mode])

  // Ensure viewport has camera3D in 3D mode
  const viewportWithCamera = useMemo(() => {
    if (is3DMode && !props.viewport.camera3D) {
      return {
        ...props.viewport,
        mode: '3d' as const,
        camera3D: getDefaultCameraState(),
      }
    }
    return props.viewport
  }, [is3DMode, props.viewport])

  if (is3DMode) {
    return (
      <Canvas3D
        viewport={viewportWithCamera}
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
      />
    )
  }

  // 2D mode - use existing Canvas component
  return (
    <Canvas
      viewport={props.viewport}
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
    />
  )
}

export default CanvasRenderer

