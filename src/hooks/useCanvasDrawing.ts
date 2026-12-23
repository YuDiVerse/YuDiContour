import { useMemo } from 'react'
import type { Frame } from '../core/board/schema'
import type { ViewportState, CoordinateFrame, Point2D, Point3D } from '../types'
import { useCanvasDrawing2D } from './useCanvasDrawing2D'
import { useCanvasDrawing3D } from './useCanvasDrawing3D'

interface UseCanvasDrawingProps {
  isDrawing: boolean
  viewport: ViewportState
  frames: CoordinateFrame[]
  onFrameCreated?: (frame: Frame) => void
  defaultParentFrameId?: string | null
  allFrames?: CoordinateFrame[]
}

interface DrawingStateData {
  state: 'idle' | 'selectingOrigin' | 'definingBaseVector'
  origin: Point3D | null
  originScreen: Point2D | null
  currentPoint: Point3D | null
  currentPointScreen: Point2D | null
  parentFrame: CoordinateFrame | null
}

export function useCanvasDrawing({
  isDrawing,
  viewport,
  frames,
  onFrameCreated,
  defaultParentFrameId = null,
  allFrames = frames,
}: UseCanvasDrawingProps) {
  // Determine if we should use 2D rectangle drawing or 3D two-step
  const is3DMode = useMemo(() => viewport.camera3D !== undefined, [viewport.camera3D])

  // Use 2D drawing hook
  const drawing2D = useCanvasDrawing2D({
    isDrawing: isDrawing && !is3DMode,
    viewport,
    frames,
    onFrameCreated,
  })

  // Use 3D drawing hook
  const drawing3D = useCanvasDrawing3D({
    isDrawing: isDrawing && is3DMode,
    viewport,
    frames,
    onFrameCreated,
    defaultParentFrameId,
    allFrames,
  })

  // Return unified interface
  return {
    drawingRect: is3DMode ? null : drawing2D.drawingRect,
    drawingState: is3DMode ? drawing3D.drawingState : { 
      state: 'idle' as const, 
          origin: null,
          originScreen: null,
          currentPoint: null,
          currentPointScreen: null,
      parentFrame: null 
    },
    handleMouseDown: is3DMode ? drawing3D.handleMouseDown : drawing2D.handleMouseDown,
    handleMouseMove: is3DMode ? drawing3D.handleMouseMove : drawing2D.handleMouseMove,
    handleMouseUp: is3DMode ? drawing3D.handleMouseUp : drawing2D.handleMouseUp,
    handleCancel: is3DMode ? drawing3D.handleCancel : drawing2D.handleCancel,
  }
}

// Export the DrawingStateData type for use in other files
export type { DrawingStateData }
