import { useState, useCallback, useEffect } from 'react'
import type { ViewportState, CoordinateFrame, Point2D, Point3D } from '../types'
import { reverse } from '../core/math/affine'
import { length } from '../core/math/vec'
import { projectToLine, projectToPlane } from '../utils/drawingProjection'
import { childrenToWorld } from '../utils/frameSpace'
import { getBaseVectors3D } from '../utils/modeCompatibility'
import { point3DTo2D } from '../utils/modeCompatibility'
import { selectFrame3D } from '../utils/frameSelection3D'
import { determineFrameTypeForCreation } from '../utils/frameTypeUtils'
import { generateCode } from '../utils/codeGenerator'

interface UseCanvasDrawing3DProps {
  isDrawing: boolean
  viewport: ViewportState
  frames: CoordinateFrame[]
  onFrameCreated?: (frame: CoordinateFrame, parentFrameId: string | null) => void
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
      
      let baseJ: Point3D
      if (drawingState.parentFrame) {
        const { j: parentBaseJ } = getBaseVectors3D(drawingState.parentFrame)
        baseJ = parentBaseJ
      } else {
        baseJ = [0, 1, 0]
      }
      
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
  }, [isDrawing, drawingState, viewport.camera3D, planePointAt])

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
      if (drawingState.origin && drawingState.currentPoint && onFrameCreated) {
        createFrameFromDrawing(drawingState, viewport, allFrames, onFrameCreated, defaultParentFrameId)
      }
      
      setDrawingState({
        state: 'idle',
        origin: null,
        originScreen: null,
        currentPoint: null,
        currentPointScreen: null,
        parentFrame: null,
      })
    }
  }, [isDrawing, drawingState, viewport, onFrameCreated, allFrames, defaultParentFrameId])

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
  
  const effectiveParentFrameId = drawingState.parentFrame?.id || defaultParentFrameId

  // The drawing is in the space of the 3D view. The frame is stored before the pan and zoom of its parents
  const toParentSpace = reverse(childrenToWorld(drawingState.parentFrame, allFrames))
  if (!toParentSpace) return
  const finalOrigin = toParentSpace.point(drawingState.currentPoint)

  let baseI: Point3D
  let baseJ: Point3D
  let baseK: Point3D

  if (drawingState.parentFrame) {
    const { i, j, k } = getBaseVectors3D(drawingState.parentFrame)
    baseI = i
    baseJ = j
    baseK = k
  } else {
    baseI = [1, 0, 0]
    baseJ = [0, 1, 0]
    baseK = [0, 0, 1]
  }

  let origin2D: Point2D
  let origin3D: Point3D | undefined
  
  if (viewport.camera3D) {
    origin3D = finalOrigin
    origin2D = point3DTo2D(origin3D)
  } else {
    origin2D = point3DTo2D(finalOrigin)
    origin3D = undefined
  }

  const baseI2D: Point2D = [baseI[0], baseI[1]]
  const baseJ2D: Point2D = [baseJ[0], baseJ[1]]

  const baseIMagnitude = length(baseI)
  const frameSize = baseIMagnitude * 5
  const bounds = {
    x: -frameSize,
    y: -frameSize,
    width: frameSize * 2,
    height: frameSize * 2,
  }

  const frameId = `frame-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  const parentFrameId = effectiveParentFrameId
  
  const parentFrame = parentFrameId ? allFrames.find(f => f.id === parentFrameId) : null
  const parentType = parentFrame?.frameType ?? null
  
  const is3DMode = viewport.camera3D !== undefined || parentType === '3d-viewport' || parentType === '3d'
  
  let frameType = determineFrameTypeForCreation(is3DMode, parentFrameId, allFrames)
  if (parentType === '3d-viewport' || parentType === '3d') {
    frameType = '3d'
  }

  const newFrame: CoordinateFrame = {
    id: frameId,
    frameType,
    isMaximized: false,
    origin: origin2D,
    origin3D,
    baseI: baseI2D,
    baseJ: baseJ2D,
    baseI3D: baseI,
    baseJ3D: baseJ,
    baseK,
    parametricPlots: [],
    implicitPlots: [],
    surfacePlots: [],
    implicitSurfaces3D: [],
    determinantFills: [],
    formulas: [],
    bounds,
    viewport: {
      x: 0,
      y: 0,
      zoom: 1,
      gridStep: 1,
    },
    mode: '3d',
    vectors: [],
    functions: [],
    code: '',
    parentFrameId: parentFrameId,
    childFrameIds: [],
  }
  
  newFrame.code = generateCode(newFrame)
  onFrameCreated(newFrame, parentFrameId)
}

