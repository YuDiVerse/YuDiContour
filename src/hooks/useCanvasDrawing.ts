import { useState, useCallback, useEffect } from 'react'
import type { ViewportState, CoordinateFrame, Point2D, Point3D, FrameBounds } from '../types'
import { projectToPlane, projectToBaseJLine } from '../utils/drawingProjection'
import { subtract3D, normalize3D, dot3D, magnitude3D } from '../utils/vector3D'
import { getBaseVectors3D } from '../utils/modeCompatibility'
import { generateCode } from '../utils/codeGenerator'
import { point3DTo2D } from '../utils/modeCompatibility'
import { frameToScreen } from '../utils/frameTransforms'
import { isPointInPolygon } from '../utils/coordinates'
import { selectFrame3D } from '../utils/frameSelection3D'
import { determineFrameTypeForCreation } from '../utils/frameTypeUtils'

interface UseCanvasDrawingProps {
  isDrawing: boolean
  viewport: ViewportState
  frames: CoordinateFrame[]
  width?: number
  height?: number
  onFrameCreated?: (frame: CoordinateFrame, parentFrameId: string | null) => void
}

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
}: UseCanvasDrawingProps) {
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
      // Reset when drawing mode is turned off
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

    if (!viewport.camera3D) {
      // 2D mode: use existing frame finding logic
      for (const frame of frames) {
        if (frame.mode === '2d') {
          // Get frame bounds corners
          const minX = 'minX' in frame.bounds ? frame.bounds.minX : frame.bounds.x
          const maxX = 'maxX' in frame.bounds ? frame.bounds.maxX : frame.bounds.x + (frame.bounds as any).width
          const minY = 'minY' in frame.bounds ? frame.bounds.minY : frame.bounds.y
          const maxY = 'maxY' in frame.bounds ? frame.bounds.maxY : frame.bounds.y + (frame.bounds as any).height
          
          const corners: Point2D[] = [
            [minX, maxY],
            [maxX, maxY],
            [maxX, minY],
            [minX, minY],
          ]
          
          const cornersScreen = corners.map(corner => 
            frameToScreen(corner, frame, viewport, canvasWidth, canvasHeight)
          )

          const screenPoint: Point2D = [screenX, screenY]
          if (isPointInPolygon(screenPoint, cornersScreen)) {
            const frameMinX = Math.min(...cornersScreen.map(c => c[0]))
            const frameMaxX = Math.max(...cornersScreen.map(c => c[0]))
            const frameMinY = Math.min(...cornersScreen.map(c => c[1]))
            const frameMaxY = Math.max(...cornersScreen.map(c => c[1]))
            const frameArea = (frameMaxX - frameMinX) * (frameMaxY - frameMinY)
            
            if (frameArea < smallestArea) {
              smallestArea = frameArea
              parentFrame = frame
            }
          }
        }
      }
    } else {
      // 3D mode: use ray casting
      const selectedId = selectFrame3D(screenX, screenY, frames, viewport.camera3D, canvasWidth, canvasHeight)
      if (selectedId) {
        parentFrame = frames.find(f => f.id === selectedId) || null
      }
    }

    return parentFrame
  }, [frames, viewport])

  const handleMouseDown = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (drawingState.state === 'idle') {
      // Step 1: Start origin selection
      const parentFrame = findParentFrame(screenX, screenY, canvasWidth, canvasHeight)
      const origin = projectToPlane(screenX, screenY, parentFrame, viewport, canvasWidth, canvasHeight)
      
      setDrawingState({
        state: 'selectingOrigin',
        origin,
        originScreen: [screenX, screenY],
        currentPoint: null,
        currentPointScreen: null,
        parentFrame,
      })
    } else if (drawingState.state === 'selectingOrigin') {
      // Transition to base vector definition (on mouse up, not down)
      // This will be handled in handleMouseUp
    }
  }, [isDrawing, drawingState.state, viewport, findParentFrame])

  const handleMouseMove = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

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
      // This allows selecting the y coordinate by moving along baseJ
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
  }, [isDrawing, drawingState, viewport])

  const handleMouseUp = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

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
        createFrameFromDrawing(drawingState, viewport, frames, onFrameCreated)
      }
      
      // Reset drawing state
      setDrawingState({
        state: 'idle',
        origin: null,
        originScreen: null,
        currentPoint: null,
        currentPointScreen: null,
        parentFrame: null,
      })
    }
  }, [isDrawing, drawingState, viewport, onFrameCreated])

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

/**
 * Create frame from drawing state
 */
function createFrameFromDrawing(
  drawingState: DrawingStateData,
  viewport: ViewportState,
  allFrames: CoordinateFrame[],
  onFrameCreated: (frame: CoordinateFrame, parentFrameId: string | null) => void
) {
  if (!drawingState.origin || !drawingState.currentPoint) return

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
  const parentFrameId = drawingState.parentFrame?.id || null

  // Determine frame mode and type
  const modeParam = new URLSearchParams(window.location.search).get('mode')
  const is3DMode = modeParam === '3d' || viewport.camera3D !== undefined
  
  // Determine frame type based on context
  const frameType = determineFrameTypeForCreation(is3DMode, parentFrameId, allFrames)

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
    mode: is3DMode ? '3d' : '2d',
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

  onFrameCreated(newFrame, parentFrameId)
}
