import { useState, useRef, useCallback, useEffect } from 'react'
import type { ViewportState, CoordinateFrame, Point2D, Point3D, FrameBounds } from '../types'
import { screenToWorld, snapPointToGrid, worldToScreen } from '../utils/coordinates'
import { screenToFrame, parentToFrame, nestedFrameToScreen, frameCoordsToParentWorld } from '../utils/frameTransforms'
import { projectToPlane, projectToBaseJLine } from '../utils/drawingProjection'
import { subtract3D, normalize3D, dot3D, magnitude3D } from '../utils/vector3D'
import { getBaseVectors3D } from '../utils/modeCompatibility'
import { generateCode } from '../utils/codeGenerator'
import { point3DTo2D } from '../utils/modeCompatibility'
import { selectFrame3D } from '../utils/frameSelection3D'
import { determineFrameTypeForCreation } from '../utils/frameTypeUtils'

interface UseCanvasDrawingProps {
  isDrawing: boolean
  viewport: ViewportState
  frames: CoordinateFrame[]
  width?: number
  height?: number
  onFrameCreated?: (frame: CoordinateFrame, parentFrameId: string | null) => void
  defaultParentFrameId?: string | null  // Default parent frame when drawing (e.g., 3D viewport frame)
  allFrames?: CoordinateFrame[]  // All frames including the default parent (for finding defaultParentFrameId)
}

// 3D two-step drawing state (for 3D frames)
type DrawingState = 
  | 'idle'
  | 'selectingOrigin'
  | 'definingBaseVector'

interface DrawingStateData {
  state: DrawingState
  origin: Point3D | null  // In parent frame or root coordinates (3D)
  originScreen: Point2D | null  // Screen coordinates for visual feedback
  currentPoint: Point3D | null  // Current mouse position in same space as origin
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
  // 2D rectangle drawing state (for 2D frames)
  const [drawingRect, setDrawingRect] = useState<{
    start: Point2D | null
    end: Point2D | null
    parentFrame: CoordinateFrame | null
  }>({ start: null, end: null, parentFrame: null })

  const drawingRectEndRef = useRef<Point2D | null>(null)
  const drawingRectStartRef = useRef<Point2D | null>(null)
  const drawingRectParentFrameRef = useRef<CoordinateFrame | null>(null)

  // 3D two-step drawing state (for 3D frames)
  const [drawingState, setDrawingState] = useState<DrawingStateData>({
    state: 'idle',
    origin: null,
    originScreen: null,
    currentPoint: null,
    currentPointScreen: null,
    parentFrame: null,
  })

  // Determine if we should use 2D rectangle drawing or 3D two-step
  const is3DMode = viewport.camera3D !== undefined

  // Reset drawing state when drawing mode is activated
  useEffect(() => {
    if (isDrawing) {
      // Reset all drawing state when drawing mode is turned on
      setDrawingRect({ start: null, end: null, parentFrame: null })
      drawingRectStartRef.current = null
      drawingRectEndRef.current = null
      drawingRectParentFrameRef.current = null
      setDrawingState({
        state: 'idle',
        origin: null,
        originScreen: null,
        currentPoint: null,
        currentPointScreen: null,
        parentFrame: null,
      })
    } else {
      // Reset when drawing mode is turned off
      setDrawingRect({ start: null, end: null, parentFrame: null })
      drawingRectStartRef.current = null
      drawingRectEndRef.current = null
      drawingRectParentFrameRef.current = null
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

  const findParentFrame = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ): CoordinateFrame | null => {
    let parentFrame: CoordinateFrame | null = null
    let smallestArea = Infinity

    if (!is3DMode) {
      // 2D mode: use original frame finding logic from master
      for (const frame of frames) {
        let frameTopLeft: Point2D
        let frameBottomRight: Point2D

        if (frame.parentFrameId) {
          const parentFrameForCheck = frames.find(f => f.id === frame.parentFrameId)
          if (parentFrameForCheck) {
            const bounds = frame.bounds
            const topLeftWorld: Point2D = [bounds.x, bounds.y + bounds.height]
            const bottomRightWorld: Point2D = [bounds.x + bounds.width, bounds.y]
            const topLeftFrame = parentToFrame(topLeftWorld, parentFrameForCheck)
            const bottomRightFrame = parentToFrame(bottomRightWorld, parentFrameForCheck)
            frameTopLeft = nestedFrameToScreen(topLeftFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight)
            frameBottomRight = nestedFrameToScreen(bottomRightFrame, parentFrameForCheck, frames, viewport, canvasWidth, canvasHeight)
          } else {
            continue
          }
        } else {
          frameTopLeft = worldToScreen(frame.bounds.x, frame.bounds.y + frame.bounds.height, viewport, canvasWidth, canvasHeight)
          frameBottomRight = worldToScreen(frame.bounds.x + frame.bounds.width, frame.bounds.y, viewport, canvasWidth, canvasHeight)
        }

        const screenPoint: Point2D = [screenX, screenY]
        const minX = Math.min(frameTopLeft[0], frameBottomRight[0])
        const maxX = Math.max(frameTopLeft[0], frameBottomRight[0])
        const minY = Math.min(frameTopLeft[1], frameBottomRight[1])
        const maxY = Math.max(frameTopLeft[1], frameBottomRight[1])

        if (
          screenPoint[0] >= minX &&
          screenPoint[0] <= maxX &&
          screenPoint[1] >= minY &&
          screenPoint[1] <= maxY
        ) {
          const frameArea = (maxX - minX) * (maxY - minY)
          if (frameArea < smallestArea) {
            smallestArea = frameArea
            parentFrame = frame
          }
        }
      }
    } else {
      // 3D mode: use ray casting
      if (viewport.camera3D) {
        const selectedId = selectFrame3D(screenX, screenY, frames, viewport.camera3D, canvasWidth, canvasHeight)
        if (selectedId) {
          parentFrame = frames.find(f => f.id === selectedId) || null
        } else {
          // No child frame selected - use default parent (e.g., 3D viewport frame)
          // The default parent might not be in the frames array (it's the 3D viewport frame itself)
          // So we need to find it in allFrames
          if (defaultParentFrameId) {
            parentFrame = allFrames.find(f => f.id === defaultParentFrameId) || null
          }
        }
      }
    }

    return parentFrame
  }, [frames, viewport, is3DMode, defaultParentFrameId, allFrames])

  const handleMouseDown = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    const parentFrame = findParentFrame(screenX, screenY, canvasWidth, canvasHeight)

    if (is3DMode) {
      // 3D mode: use two-step approach
      // Clear any 2D drawing state when starting 3D drawing
      setDrawingRect({ start: null, end: null, parentFrame: null })
      drawingRectStartRef.current = null
      drawingRectEndRef.current = null
      drawingRectParentFrameRef.current = null
      
      if (drawingState.state === 'idle') {
        const origin = projectToPlane(screenX, screenY, parentFrame, viewport, canvasWidth, canvasHeight)
        setDrawingState({
          state: 'selectingOrigin',
          origin,
          originScreen: [screenX, screenY],
          currentPoint: null,
          currentPointScreen: null,
          parentFrame,
        })
      }
    } else {
      // 2D mode: use rectangle drawing (from master branch)
      let snappedPoint: Point2D

      if (parentFrame) {
        // Convert screen to frame coordinates (screenToFrame already returns raw frame coordinates, viewport is undone)
        const rawFramePoint = screenToFrame([screenX, screenY], parentFrame, viewport, canvasWidth, canvasHeight)
        // Snap to grid in frame coordinates (integer intervals)
        const snappedRawFramePoint = snapPointToGrid(rawFramePoint, 1.0)
        // Convert back to parent world coordinates WITHOUT viewport
        // Bounds should represent the rectangle in parent frame coordinates, not accounting for viewport
        // Use frameCoordsToParentWorld which does NOT apply viewport
        snappedPoint = frameCoordsToParentWorld(snappedRawFramePoint, parentFrame)
      } else {
        const worldPoint = screenToWorld(screenX, screenY, viewport, canvasWidth, canvasHeight)
        snappedPoint = snapPointToGrid(worldPoint, viewport.gridStep)
      }

      drawingRectStartRef.current = snappedPoint
      drawingRectEndRef.current = snappedPoint
      drawingRectParentFrameRef.current = parentFrame
      setDrawingRect({ start: snappedPoint, end: snappedPoint, parentFrame })
    }
  }, [isDrawing, is3DMode, drawingState.state, viewport, findParentFrame])

  const handleMouseMove = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (is3DMode) {
      // 3D mode: handle two-step drawing
      if (drawingState.state === 'selectingOrigin') {
        // Update origin as user drags (allows repositioning before mouse up)
        const newOrigin = projectToPlane(
          screenX,
          screenY,
          drawingState.parentFrame,
          viewport,
          canvasWidth,
          canvasHeight
        )
        setDrawingState(prev => ({
          ...prev,
          origin: newOrigin,  // Update origin during drag
          originScreen: [screenX, screenY],
          currentPoint: newOrigin,  // Also update currentPoint for visual feedback
          currentPointScreen: [screenX, screenY],
        }))
      } else if (drawingState.state === 'definingBaseVector') {
        // Update base vector preview - constrain to baseJ direction (y coordinate)
        if (!drawingState.origin) return
        
        // Get baseJ from parent frame or root
        let baseJ: Point3D
        if (drawingState.parentFrame) {
          const { j: parentBaseJ } = getBaseVectors3D(drawingState.parentFrame)
          baseJ = parentBaseJ
        } else {
          // Root space: baseJ is [0, 1, 0] (Y-axis)
          baseJ = [0, 1, 0]
        }
        
        // Project screen point to baseJ line (constrains movement to y direction)
        const currentPoint = projectToBaseJLine(
          [screenX, screenY],
          drawingState.origin,
          baseJ,
          drawingState.parentFrame,
          viewport.camera3D!,
          canvasWidth,
          canvasHeight
        )
        setDrawingState(prev => ({
          ...prev,
          currentPoint,
          currentPointScreen: [screenX, screenY],
        }))
      }
    } else {
      // 2D mode: handle rectangle drawing
      if (!drawingRect.start) return

      // Look up parent frame from current frames array to ensure we have latest base vectors
      const parentFrameRef = drawingRect.parentFrame
      const parentFrame = parentFrameRef 
        ? frames.find(f => f.id === parentFrameRef.id) || parentFrameRef
        : null

      let snappedPoint: Point2D

      if (parentFrame) {
        // Convert screen to frame coordinates (screenToFrame already returns raw frame coordinates, viewport is undone)
        const rawFramePoint = screenToFrame([screenX, screenY], parentFrame, viewport, canvasWidth, canvasHeight)
        // Snap to grid in frame coordinates (integer intervals)
        const snappedRawFramePoint = snapPointToGrid(rawFramePoint, 1.0)
        // Convert back to parent world coordinates WITHOUT viewport
        // Bounds should represent the rectangle in parent frame coordinates, not accounting for viewport
        // Use frameCoordsToParentWorld which does NOT apply viewport
        snappedPoint = frameCoordsToParentWorld(snappedRawFramePoint, parentFrame)
      } else {
        const worldPoint = screenToWorld(screenX, screenY, viewport, canvasWidth, canvasHeight)
        snappedPoint = snapPointToGrid(worldPoint, viewport.gridStep)
      }

      setDrawingRect((prev) => {
        drawingRectEndRef.current = snappedPoint
        return { ...prev, end: snappedPoint }
      })
    }
  }, [isDrawing, is3DMode, drawingState, drawingRect, viewport, frames])

  const handleMouseUp = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (is3DMode) {
      // 3D mode: handle two-step drawing
      if (drawingState.state === 'selectingOrigin') {
        // Lock origin, move to base vector definition
        const currentPoint = projectToPlane(
          screenX,
          screenY,
          drawingState.parentFrame,
          viewport,
          canvasWidth,
          canvasHeight
        )
        setDrawingState(prev => ({
          ...prev,
          state: 'definingBaseVector',
          currentPoint,
          currentPointScreen: [screenX, screenY],
        }))
      } else if (drawingState.state === 'definingBaseVector') {
        // Complete frame creation
        if (drawingState.origin && drawingState.currentPoint && onFrameCreated) {
          createFrameFromDrawing(drawingState, viewport, allFrames, onFrameCreated, defaultParentFrameId)
        }
        
        // Reset drawing state (both 3D and 2D)
        setDrawingState({
          state: 'idle',
          origin: null,
          originScreen: null,
          currentPoint: null,
          currentPointScreen: null,
          parentFrame: null,
        })
        // Also clear 2D drawing state to prevent 2D frame from appearing
        setDrawingRect({ start: null, end: null, parentFrame: null })
        drawingRectStartRef.current = null
        drawingRectEndRef.current = null
        drawingRectParentFrameRef.current = null
      }
    } else {
      // 2D mode: handle rectangle drawing (from master branch)
      // IMPORTANT: Only create 2D frames if we're actually in 2D mode (not 3D mode)
      // This prevents 2D frames from being created when drawing in 3D viewport frames
      if (is3DMode) {
        // In 3D mode, don't create 2D frames - clear state and return
        setDrawingRect({ start: null, end: null, parentFrame: null })
        drawingRectStartRef.current = null
        drawingRectEndRef.current = null
        drawingRectParentFrameRef.current = null
        return
      }
      if (!drawingRectStartRef.current || !onFrameCreated) return

      let startPoint: Point2D = drawingRectStartRef.current
      // Look up parent frame from current frames array to ensure we have latest base vectors
      const parentFrameRef = drawingRectParentFrameRef.current
      const parentFrame = parentFrameRef 
        ? frames.find(f => f.id === parentFrameRef.id) || parentFrameRef
        : null

      let newBounds: FrameBounds
      let snappedRawFramePointStart: Point2D | null = null
      let snappedRawFramePointEnd: Point2D | null = null

      if (parentFrame) {
        // Convert screen to frame coordinates for end point (screenToFrame already returns raw frame coordinates)
        const rawFramePointEnd = screenToFrame([screenX, screenY], parentFrame, viewport, canvasWidth, canvasHeight)
        // Snap to grid in frame coordinates (integer intervals)
        snappedRawFramePointEnd = snapPointToGrid(rawFramePointEnd, 1.0)
        
        // Convert start point from parent world to frame coordinates (raw, no viewport)
        const rawFramePointStart = parentToFrame(startPoint, parentFrame)
        // Snap to grid in frame coordinates
        snappedRawFramePointStart = snapPointToGrid(rawFramePointStart, 1.0)
        
        // Create rectangle in frame coordinates (this is the actual rectangle we want)
        const [u1, v1] = snappedRawFramePointStart
        const [u2, v2] = snappedRawFramePointEnd
        const minU = Math.min(u1, u2)
        const maxU = Math.max(u1, u2)
        const minV = Math.min(v1, v2)
        const maxV = Math.max(v1, v2)
        
        // Convert all 4 corners of the rectangle (in frame coordinates) to world coordinates
        // With non-orthogonal base vectors, this rectangle becomes a parallelogram in world space
        const topLeftWorld = frameCoordsToParentWorld([minU, maxV], parentFrame)
        const topRightWorld = frameCoordsToParentWorld([maxU, maxV], parentFrame)
        const bottomRightWorld = frameCoordsToParentWorld([maxU, minV], parentFrame)
        const bottomLeftWorld = frameCoordsToParentWorld([minU, minV], parentFrame)
        
        // Take bounding box of the 4 corners in world coordinates
        const allWorldX = [topLeftWorld[0], topRightWorld[0], bottomRightWorld[0], bottomLeftWorld[0]]
        const allWorldY = [topLeftWorld[1], topRightWorld[1], bottomRightWorld[1], bottomLeftWorld[1]]
        const minX = Math.min(...allWorldX)
        const maxX = Math.max(...allWorldX)
        const minY = Math.min(...allWorldY)
        const maxY = Math.max(...allWorldY)
        
        const frameWidth = maxX - minX
        const frameHeight = maxY - minY
        
        if (frameWidth > 0.1 && frameHeight > 0.1) {
          newBounds = {
            x: minX,
            y: minY,
            width: frameWidth,
            height: frameHeight,
            frameCoords: {
              minU,
              maxU,
              minV,
              maxV,
            },
          }
        } else {
          // Clear drawing state
          setDrawingRect({ start: null, end: null, parentFrame: null })
          drawingRectStartRef.current = null
          drawingRectEndRef.current = null
          drawingRectParentFrameRef.current = null
          return
        }
      } else {
        const worldPoint = screenToWorld(screenX, screenY, viewport, canvasWidth, canvasHeight)
        const snappedWorldPoint = snapPointToGrid(worldPoint, viewport.gridStep)
        
        const [x1, y1] = startPoint
        const [x2, y2] = snappedWorldPoint

        const minX = Math.min(x1, x2)
        const maxX = Math.max(x1, x2)
        const minY = Math.min(y1, y2)
        const maxY = Math.max(y1, y2)

        const frameWidth = maxX - minX
        const frameHeight = maxY - minY

        if (frameWidth > 0.1 && frameHeight > 0.1) {
          newBounds = {
            x: minX,
            y: minY,
            width: frameWidth,
            height: frameHeight,
          }
        } else {
          // Clear drawing state
          setDrawingRect({ start: null, end: null, parentFrame: null })
          drawingRectStartRef.current = null
          drawingRectEndRef.current = null
          drawingRectParentFrameRef.current = null
          return
        }
      }

      if (newBounds) {
        const frameId = `frame-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

        const parentFrameId = parentFrame?.id || null
        // For nested frames, calculate origin in frame coordinates, then convert to world
        let originX: number
        let originY: number
        
        if (parentFrame && snappedRawFramePointStart && snappedRawFramePointEnd) {
          // Calculate origin in frame coordinates (center of rectangle)
          const [u1, v1] = snappedRawFramePointStart
          const [u2, v2] = snappedRawFramePointEnd
          const centerU = (Math.min(u1, u2) + Math.max(u1, u2)) / 2
          const centerV = (Math.min(v1, v2) + Math.max(v1, v2)) / 2
          // Convert to world coordinates
          const originWorld = frameCoordsToParentWorld([centerU, centerV], parentFrame)
          originX = originWorld[0]
          originY = originWorld[1]
        } else {
          originX = newBounds.x + newBounds.width / 2
          originY = newBounds.y + newBounds.height / 2
        }

        let baseI: Point2D = [1, 0]
        let baseJ: Point2D = [0, 1]

        if (parentFrame) {
          baseI = [...parentFrame.baseI]
          baseJ = [...parentFrame.baseJ]
        }

        // Determine frame type (should be '2d' for 2D frames)
        const frameType = determineFrameTypeForCreation(false, parentFrameId, frames)

        const newFrame: CoordinateFrame = {
          id: frameId,
          frameType,
          isMaximized: false,
          origin: [originX, originY],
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
          code: '', // Will be generated below
          parentFrameId: parentFrameId,
          childFrameIds: [],
        }
        
        // Generate initial code for the frame
        newFrame.code = generateCode(newFrame)

        onFrameCreated(newFrame, parentFrameId)
      }

      // Clear drawing state
      setDrawingRect({ start: null, end: null, parentFrame: null })
      drawingRectStartRef.current = null
      drawingRectEndRef.current = null
      drawingRectParentFrameRef.current = null
    }
  }, [isDrawing, is3DMode, drawingState, viewport, onFrameCreated, frames])

  const handleCancel = useCallback(() => {
    setDrawingRect({ start: null, end: null, parentFrame: null })
    drawingRectStartRef.current = null
    drawingRectEndRef.current = null
    drawingRectParentFrameRef.current = null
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
    // Return both states for compatibility
    drawingRect: is3DMode ? null : drawingRect,
    drawingState: is3DMode ? drawingState : { state: 'idle' as const, origin: null, originScreen: null, currentPoint: null, currentPointScreen: null, parentFrame: null },
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleCancel,
  }
}

/**
 * Create frame from 3D two-step drawing state
 */
function createFrameFromDrawing(
  drawingState: DrawingStateData,
  viewport: ViewportState,
  allFrames: CoordinateFrame[],
  onFrameCreated: (frame: CoordinateFrame, parentFrameId: string | null) => void,
  defaultParentFrameId: string | null = null
) {
  if (!drawingState.origin || !drawingState.currentPoint) return
  
  // Debug: Log what we're working with
  console.log('[createFrameFromDrawing] Debug:', {
    parentFrameFromState: drawingState.parentFrame ? { id: drawingState.parentFrame.id, frameType: drawingState.parentFrame.frameType, mode: drawingState.parentFrame.mode } : null,
    defaultParentFrameId,
    allFramesCount: allFrames.length,
    allFramesInfo: allFrames.map(f => ({ id: f.id, frameType: f.frameType, mode: f.mode })),
    viewportHasCamera3D: !!viewport.camera3D
  })
  
  // Use defaultParentFrameId if parentFrame is not set in drawing state
  const effectiveParentFrameId = drawingState.parentFrame?.id || defaultParentFrameId

  // The second step sets the y coordinate by moving along baseJ
  // So currentPoint - origin gives us the y offset along baseJ
  const yOffsetVector = subtract3D(drawingState.currentPoint, drawingState.origin)
  
  // Get baseJ from parent to calculate the y coordinate
  let parentBaseJ: Point3D
  if (drawingState.parentFrame) {
    const { j } = getBaseVectors3D(drawingState.parentFrame)
    parentBaseJ = j
  } else {
    parentBaseJ = [0, 1, 0]  // Root baseJ
  }
  
  // Calculate y offset magnitude along baseJ direction
  const baseJNormalized = normalize3D(parentBaseJ)
  const yOffset = dot3D(yOffsetVector, baseJNormalized)
  
  // Update origin with the y coordinate from second step
  const finalOrigin: Point3D = [
    drawingState.origin[0] + yOffset * baseJNormalized[0],
    drawingState.origin[1] + yOffset * baseJNormalized[1],
    drawingState.origin[2] + yOffset * baseJNormalized[2]
  ]

  // Inherit ALL base vectors from parent frame or root
  let baseI: Point3D
  let baseJ: Point3D
  let baseK: Point3D

  if (drawingState.parentFrame) {
    // Inherit all base vectors directly from parent
    const { i, j, k } = getBaseVectors3D(drawingState.parentFrame)
    baseI = i
    baseJ = j
    baseK = k
  } else {
    // Root space: use default orthogonal base vectors
    baseI = [1, 0, 0]
    baseJ = [0, 1, 0]
    baseK = [0, 0, 1]
  }

  // Convert origin to appropriate coordinate system
  let origin2D: Point2D
  let origin3D: Point3D | undefined
  
  if (viewport.camera3D) {
    origin3D = finalOrigin  // Use the final origin with y coordinate set
    origin2D = point3DTo2D(origin3D)
  } else {
    origin2D = point3DTo2D(finalOrigin)
    origin3D = undefined
  }

  // Convert base vectors to 2D for frame storage
  const baseI2D: Point2D = [baseI[0], baseI[1]]
  const baseJ2D: Point2D = [baseJ[0], baseJ[1]]

  // Create frame bounds (will be calculated from base vectors)
  // Use a default size based on baseI magnitude
  const baseIMagnitude = magnitude3D(baseI)
  const frameSize = baseIMagnitude * 5  // 5 units in each direction
  const bounds: FrameBounds = {
    x: -frameSize,
    y: -frameSize,
    width: frameSize * 2,
    height: frameSize * 2,
  }

  // Generate frame ID
  const frameId = `frame-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  // Use parent frame from drawing state, or fall back to default parent (e.g., 3D viewport frame)
  const parentFrameId = effectiveParentFrameId
  
  // Find parent frame to check its type
  const parentFrame = parentFrameId ? allFrames.find(f => f.id === parentFrameId) : null
  // Get parent type - check frameType first, then infer from mode
  let parentType: '2d' | '3d' | '3d-viewport' | null = null
  if (parentFrame) {
    if (parentFrame.frameType) {
      parentType = parentFrame.frameType
    } else if (parentFrame.mode === '3d') {
      parentType = '3d'
    } else {
      parentType = '2d'
    }
  }
  
  // Determine frame mode and type
  // If parent is 3D viewport or 3D frame, this MUST be a 3D frame
  // Also, if we're using 3D drawing (viewport has camera3D), it's 3D
  const is3DMode = viewport.camera3D !== undefined || parentType === '3d-viewport' || parentType === '3d'
  
  // Determine frame type based on context
  // Force 3D type if parent is 3D viewport or 3D frame
  let frameType = determineFrameTypeForCreation(is3DMode, parentFrameId, allFrames)
  if (parentType === '3d-viewport' || parentType === '3d') {
    frameType = '3d'
  }

  const newFrame: CoordinateFrame = {
    id: frameId,
    frameType,
    isMaximized: false,
    origin: origin2D,
    origin3D: is3DMode ? origin3D : undefined,
    baseI: baseI2D,
    baseJ: baseJ2D,
    baseI3D: is3DMode ? baseI : undefined,
    baseJ3D: is3DMode ? baseJ : undefined,
    baseK: is3DMode ? baseK : undefined,
    mode: (is3DMode || frameType === '3d' || parentType === '3d-viewport' || parentType === '3d') ? '3d' : '2d',
    bounds,
    viewport: {
      x: 0,
      y: 0,
      zoom: 1,
      gridStep: 1,
    },
    parametricPlots: [],
    implicitPlots: [],
    surfacePlots: [],
    implicitSurfaces3D: [],
    determinantFills: [],
    formulas: [],
    vectors: [],
    functions: [],
    code: '',
    parentFrameId: parentFrameId,
    childFrameIds: [],
  }
  
  // Generate initial code for the frame
  newFrame.code = generateCode(newFrame)

  // Debug: Log the created frame
  console.log('[createFrameFromDrawing] Created frame:', {
    id: newFrame.id,
    frameType: newFrame.frameType,
    mode: newFrame.mode,
    parentFrameId,
    hasOrigin3D: !!newFrame.origin3D,
    hasBaseI3D: !!newFrame.baseI3D,
    hasBaseJ3D: !!newFrame.baseJ3D,
    hasBaseK: !!newFrame.baseK
  })

  onFrameCreated(newFrame, parentFrameId)
}
