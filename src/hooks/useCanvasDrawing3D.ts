import { useState, useCallback, useEffect } from 'react'
import { newFrame, newId } from '../core/board/create'
import type { Frame } from '../core/board/schema'
import type { ViewportState, CoordinateFrame, Point2D, Point3D } from '../types'
import { reverse } from '../core/math/affine'
import { projectToLine, projectToPlane } from '../utils/drawingProjection'
import { childrenToWorld } from '../utils/frameSpace'
import { selectFrame3D } from '../utils/frameSelection3D'

interface UseCanvasDrawing3DProps {
  isDrawing: boolean
  viewport: ViewportState
  frames: CoordinateFrame[]
  onFrameCreated?: (frame: Frame) => void
  defaultParentFrameId?: string | null
  allFrames?: CoordinateFrame[]
}

type DrawingState = 
  | 'idle'
  | 'selectingOrigin'
  | 'definingBaseVector'

interface DrawingStateData {
  state: DrawingState
  origin: Point3D | null
  originScreen: Point2D | null
  currentPoint: Point3D | null
  currentPointScreen: Point2D | null
  parentFrame: CoordinateFrame | null
}

export function useCanvasDrawing3D({
  isDrawing,
  viewport,
  frames,
  onFrameCreated,
  defaultParentFrameId = null,
  allFrames = frames,
}: UseCanvasDrawing3DProps) {
  const [drawingState, setDrawingState] = useState<DrawingStateData>({
    state: 'idle',
    origin: null,
    originScreen: null,
    currentPoint: null,
    currentPointScreen: null,
    parentFrame: null,
  })

  // Reset drawing state when drawing mode is activated
  useEffect(() => {
    if (isDrawing) {
      setDrawingState({
        state: 'idle',
        origin: null,
        originScreen: null,
        currentPoint: null,
        currentPointScreen: null,
        parentFrame: null,
      })
    } else {
      setDrawingState({
        state: 'idle',
        origin: null,
        originScreen: null,
        currentPoint: null,
        currentPointScreen: null,
        parentFrame: null,
      })
    }
  }, [isDrawing])

  const planePointAt = useCallback((
    screenX: number,
    screenY: number,
    parentFrame: CoordinateFrame | null,
    canvasWidth: number,
    canvasHeight: number
  ): Point3D | null => viewport.camera3D
    ? projectToPlane([screenX, screenY], parentFrame, allFrames, viewport.camera3D, canvasWidth, canvasHeight)
    : null, [viewport.camera3D, allFrames])

  const findParentFrame = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ): CoordinateFrame | null => {
    let parentFrame: CoordinateFrame | null = null

    if (viewport.camera3D) {
      const selectedId = selectFrame3D(screenX, screenY, frames, viewport.camera3D, canvasWidth, canvasHeight)
      if (selectedId) {
        parentFrame = frames.find(f => f.id === selectedId) || null
      } else {
        if (defaultParentFrameId) {
          parentFrame = allFrames.find(f => f.id === defaultParentFrameId) || null
        }
      }
    }

    return parentFrame
  }, [frames, viewport, defaultParentFrameId, allFrames])

  const handleMouseDown = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    const parentFrame = findParentFrame(screenX, screenY, canvasWidth, canvasHeight)
    
    if (drawingState.state === 'idle') {
      const origin = planePointAt(screenX, screenY, parentFrame, canvasWidth, canvasHeight)
      if (!origin) return
      setDrawingState({
        state: 'selectingOrigin',
        origin,
        originScreen: [screenX, screenY],
        currentPoint: null,
        currentPointScreen: null,
        parentFrame,
      })
    }
  }, [isDrawing, drawingState.state, planePointAt, findParentFrame])

  const handleMouseMove = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (drawingState.state === 'selectingOrigin') {
      const newOrigin = planePointAt(screenX, screenY, drawingState.parentFrame, canvasWidth, canvasHeight)
      if (!newOrigin) return
      setDrawingState(prev => ({
        ...prev,
        origin: newOrigin,
        originScreen: [screenX, screenY],
        currentPoint: newOrigin,
        currentPointScreen: [screenX, screenY],
      }))
    } else if (drawingState.state === 'definingBaseVector') {
      if (!drawingState.origin || !viewport.camera3D) return
      
      const { basis: [, baseJ] } = childrenToWorld(drawingState.parentFrame, allFrames)
      const currentPoint = projectToLine(
        [screenX, screenY],
        drawingState.origin,
        baseJ,
        viewport.camera3D,
        canvasWidth,
        canvasHeight
      )
      setDrawingState(prev => ({
        ...prev,
        currentPoint,
        currentPointScreen: [screenX, screenY],
      }))
    }
  }, [isDrawing, drawingState, viewport.camera3D, planePointAt, allFrames])

  const handleMouseUp = useCallback((
    screenX: number,
    screenY: number,
    _canvasWidth: number,
    _canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (drawingState.state === 'selectingOrigin') {
      setDrawingState(prev => ({
        ...prev,
        state: 'definingBaseVector',
        currentPoint: prev.origin,
        currentPointScreen: [screenX, screenY],
      }))
    } else if (drawingState.state === 'definingBaseVector') {
      const frame = frameFromDrawing(drawingState, allFrames, defaultParentFrameId)
      if (frame) onFrameCreated?.(frame)
      
      setDrawingState({
        state: 'idle',
        origin: null,
        originScreen: null,
        currentPoint: null,
        currentPointScreen: null,
        parentFrame: null,
      })
    }
  }, [isDrawing, drawingState, onFrameCreated, allFrames, defaultParentFrameId])

  const handleCancel = useCallback(() => {
    setDrawingState({
      state: 'idle',
      origin: null,
      originScreen: null,
      currentPoint: null,
      currentPointScreen: null,
      parentFrame: null,
    })
  }, [])

  return {
    drawingState,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleCancel,
  }
}

/** The frame that the two clicks describe, or null when they give no place for it. */
function frameFromDrawing(
  { origin, currentPoint, parentFrame }: DrawingStateData,
  allFrames: CoordinateFrame[],
  defaultParentId: string | null
): Frame | null {
  if (!origin || !currentPoint) return null
  // The drawing is in the space of the 3D view, and the frame lies in the coordinates of its parent
  const place = reverse(childrenToWorld(parentFrame, allFrames))?.point(currentPoint)
  return place ? newFrame({
    id: newId(),
    parentId: parentFrame?.id ?? defaultParentId,
    mode: '3d',
    origin: place,
    bounds: { x: place[0] - 5, y: place[1] - 5, width: 10, height: 10 },
  }) : null
}
