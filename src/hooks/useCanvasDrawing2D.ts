import { useState, useRef, useCallback, useEffect } from 'react'
import type { ViewportState, CoordinateFrame, Point2D, FrameBounds } from '../types'
import { reverse } from '../core/math/affine'
import { screenToWorld, snapPointToGrid } from '../utils/coordinates'
import { frameAt, frameToScreen, parentOf, placeInFrame } from '../utils/frameSpace'
import { generateCode } from '../utils/codeGenerator'
import { determineFrameTypeForCreation } from '../utils/frameTypeUtils'

interface UseCanvasDrawing2DProps {
  isDrawing: boolean
  viewport: ViewportState
  frames: CoordinateFrame[]
  onFrameCreated?: (frame: CoordinateFrame, parentFrameId: string | null) => void
}

export function useCanvasDrawing2D({
  isDrawing,
  viewport,
  frames,
  onFrameCreated,
}: UseCanvasDrawing2DProps) {
  // The points are in the coordinates of the parent frame, or of the board when there is none
  const [drawingRect, setDrawingRect] = useState<{
    start: Point2D | null
    end: Point2D | null
    parentFrame: CoordinateFrame | null
  }>({ start: null, end: null, parentFrame: null })

  const drawingRectEndRef = useRef<Point2D | null>(null)
  const drawingRectStartRef = useRef<Point2D | null>(null)
  const drawingRectParentFrameRef = useRef<CoordinateFrame | null>(null)

  // Reset drawing state when drawing mode is activated
  useEffect(() => {
    if (isDrawing) {
      setDrawingRect({ start: null, end: null, parentFrame: null })
      drawingRectStartRef.current = null
      drawingRectEndRef.current = null
      drawingRectParentFrameRef.current = null
    } else {
      setDrawingRect({ start: null, end: null, parentFrame: null })
      drawingRectStartRef.current = null
      drawingRectEndRef.current = null
      drawingRectParentFrameRef.current = null
    }
  }, [isDrawing])

  const findParentFrame = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ): CoordinateFrame | null => {
    let parent = frameAt([screenX, screenY], ['2d'], frames, viewport, canvasWidth, canvasHeight)
    // Base vectors on one line give no coordinates to draw with, so the frame around it is used
    while (parent && !reverse(frameToScreen(parent, frames, viewport, canvasWidth, canvasHeight))) {
      parent = parentOf(parent, frames)
    }
    return parent
  }, [frames, viewport])

  /** The nearest grid point, in the coordinates of the parent frame or of the board. */
  const snappedPointAt = useCallback((
    screenX: number,
    screenY: number,
    parentFrame: CoordinateFrame | null,
    canvasWidth: number,
    canvasHeight: number
  ): Point2D | null => {
    if (!parentFrame) {
      return snapPointToGrid(screenToWorld(screenX, screenY, viewport, canvasWidth, canvasHeight), viewport.gridStep)
    }
    const toFrame = reverse(frameToScreen(parentFrame, frames, viewport, canvasWidth, canvasHeight))
    return toFrame && snapPointToGrid(toFrame.point([screenX, screenY]), 1.0)
  }, [frames, viewport])

  const handleMouseDown = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    const parentFrame = findParentFrame(screenX, screenY, canvasWidth, canvasHeight)

    const snappedPoint = snappedPointAt(screenX, screenY, parentFrame, canvasWidth, canvasHeight)
    if (!snappedPoint) return

    drawingRectStartRef.current = snappedPoint
    drawingRectEndRef.current = snappedPoint
    drawingRectParentFrameRef.current = parentFrame
    setDrawingRect({ start: snappedPoint, end: snappedPoint, parentFrame })
  }, [isDrawing, findParentFrame, snappedPointAt])

  const handleMouseMove = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return
    if (!drawingRect.start) return

    const parentFrameRef = drawingRect.parentFrame
    const parentFrame = parentFrameRef 
      ? frames.find(f => f.id === parentFrameRef.id) || parentFrameRef
      : null

    const snappedPoint = snappedPointAt(screenX, screenY, parentFrame, canvasWidth, canvasHeight)
    if (!snappedPoint) return

    setDrawingRect((prev) => {
      drawingRectEndRef.current = snappedPoint
      return { ...prev, end: snappedPoint }
    })
  }, [isDrawing, drawingRect, frames, snappedPointAt])

  const handleMouseUp = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return
    if (!drawingRectStartRef.current || !onFrameCreated) return

    const startPoint: Point2D = drawingRectStartRef.current
    const parentFrameRef = drawingRectParentFrameRef.current
    const parentFrame = parentFrameRef 
      ? frames.find(f => f.id === parentFrameRef.id) || parentFrameRef
      : null

    const endPoint = snappedPointAt(screenX, screenY, parentFrame, canvasWidth, canvasHeight) ?? startPoint
    const minU = Math.min(startPoint[0], endPoint[0])
    const maxU = Math.max(startPoint[0], endPoint[0])
    const minV = Math.min(startPoint[1], endPoint[1])
    const maxV = Math.max(startPoint[1], endPoint[1])

    if (maxU - minU > 0.1 && maxV - minV > 0.1) {
      const frameId = `frame-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
      const parentFrameId = parentFrame?.id || null

      // Frames are stored in the same space as their parent, before the parent's pan and zoom
      const place = (point: Point2D) => (parentFrame ? placeInFrame(point, parentFrame) : point)
      const corners = [place([minU, minV]), place([maxU, minV]), place([maxU, maxV]), place([minU, maxV])]
      const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)]
      const [x, y] = [Math.min(...xs), Math.min(...ys)]
      const newBounds: FrameBounds = {
        x,
        y,
        width: Math.max(...xs) - x,
        height: Math.max(...ys) - y,
        ...(parentFrame && { frameCoords: { minU, maxU, minV, maxV } }),
      }

      let baseI: Point2D = [1, 0]
      let baseJ: Point2D = [0, 1]

      if (parentFrame) {
        baseI = [...parentFrame.baseI]
        baseJ = [...parentFrame.baseJ]
      }

      const frameType = determineFrameTypeForCreation(false, parentFrameId, frames)

      const newFrame: CoordinateFrame = {
        id: frameId,
        frameType,
        isMaximized: false,
        origin: place([(minU + maxU) / 2, (minV + maxV) / 2]),
        origin3D: undefined,
        baseI,
        baseJ,
        baseI3D: undefined,
        baseJ3D: undefined,
        baseK: undefined,
        parametricPlots: [],
        implicitPlots: [],
        surfacePlots: [],
        implicitSurfaces3D: [],
        determinantFills: [],
        formulas: [],
        bounds: newBounds,
        viewport: {
          x: 0,
          y: 0,
          zoom: 1,
          gridStep: 1,
        },
        mode: '2d',
        vectors: [],
        functions: [],
        code: '',
        parentFrameId: parentFrameId,
        childFrameIds: [],
      }
      
      newFrame.code = generateCode(newFrame)
      onFrameCreated(newFrame, parentFrameId)
    }

    setDrawingRect({ start: null, end: null, parentFrame: null })
    drawingRectStartRef.current = null
    drawingRectEndRef.current = null
    drawingRectParentFrameRef.current = null
  }, [isDrawing, onFrameCreated, frames, snappedPointAt])

  const handleCancel = useCallback(() => {
    setDrawingRect({ start: null, end: null, parentFrame: null })
    drawingRectStartRef.current = null
    drawingRectEndRef.current = null
    drawingRectParentFrameRef.current = null
  }, [])

  return {
    drawingRect,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleCancel,
  }
}

