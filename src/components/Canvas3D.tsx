import { useEffect, useRef, useCallback, useState } from 'react'
import * as THREE from 'three'
import type { ViewportState, CoordinateFrame } from '../types'
import {
  createRenderer3D,
  createScene3D,
  createCamera3D,
  updateCameraFromState,
  getDefaultCameraState,
} from '../utils/renderer3D'
import { createGrid3D, updateGridPosition } from '../utils/grid3D'
import { createDetailedAxes3D } from '../utils/axes3D'
import { createFrameGrid3D } from '../utils/grid3DFrame'
import { drawFrameAxes3D } from '../utils/axes3DFrame'
import { drawFrameVectors3D } from '../utils/vectorDrawing3D'
import { drawFrameDeterminantFills3D } from '../utils/determinantDrawing3D'
import { drawFrameSurfaces3D } from '../utils/surfaceDrawing3D'
import { drawFrameImplicitSurfaces3D } from '../utils/implicitDrawing3D'
import { drawFrameParametricCurves3D } from '../utils/parametricDrawing3D'
import { selectFrame3D } from '../utils/frameSelection3D'
import { useCanvasDrawing } from '../hooks/useCanvasDrawing'
import { rotateCameraAroundPoint, zoomCameraDistance, panCamera } from '../utils/camera3D'
import type { CameraState } from '../types'
import { subtract3D, normalize3D, magnitude3D } from '../utils/vector3D'
import { createOriginMarker, createBaseVectorPreview } from '../utils/drawingVisualFeedback'
import { getFrameFormulas3D, type Formula3DElement } from '../utils/formulaDrawing3D'
import DrawingCancelOverlay from './DrawingCancelOverlay'
import katex from 'katex'
import 'katex/dist/katex.min.css'

interface Canvas3DProps {
  viewport: ViewportState
  onViewportChange?: (viewport: ViewportState) => void
  width?: number
  height?: number
  frames?: CoordinateFrame[]
  selectedFrameId?: string | null
  onFrameSelected?: (frameId: string | null) => void
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  isDrawing?: boolean
  onDrawingModeChange?: (isDrawing: boolean) => void
  onFrameCreated?: (frame: CoordinateFrame, parentFrameId: string | null) => void
  defaultParentFrameId?: string | null  // Default parent frame when drawing (e.g., 3D viewport frame)
  allFrames?: CoordinateFrame[]  // All frames including the default parent (for finding defaultParentFrameId)
}

function Canvas3D({
  viewport,
  onViewportChange,
  width,
  height,
  frames = [],
  isDrawing = false,
  onDrawingModeChange,
  onFrameCreated,
  selectedFrameId = null,
  onFrameSelected,
  defaultParentFrameId = null,
  allFrames = frames,
}: Canvas3DProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const gridRef = useRef<THREE.Group | null>(null)
  const axesRef = useRef<THREE.Group | null>(null)
  const frameGridsRef = useRef<THREE.Group[]>([])
  const frameAxesRef = useRef<THREE.Group[]>([])
  const frameVectorsRef = useRef<THREE.Group[]>([])
  const frameDeterminantFillsRef = useRef<THREE.Group[]>([])
  const frameSurfacesRef = useRef<THREE.Group[]>([])
  const formulaOverlayRef = useRef<HTMLDivElement>(null)
  const [formulaElements, setFormulaElements] = useState<Formula3DElement[]>([])
  const hoveredFrameIdRef = useRef<string | null>(null)
  const isDraggingRef = useRef<boolean>(false)
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null)
  const initialMousePosRef = useRef<{ x: number; y: number } | null>(null)
  const draggingFrameIdRef = useRef<string | null>(null)
  const isRotatingRef = useRef<boolean>(false)
  const isPanningRef = useRef<boolean>(false)
  const initialCameraStateRef = useRef<CameraState | null>(null)
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null)
  const mouseDownFrameIdRef = useRef<string | null>(null)
  
  // Touch state tracking (from 3d_drawing branch)
  const touchStateRef = useRef<{
    touches: TouchList | null
    initialDistance: number | null
    initialCamera: CameraState | null
  }>({ touches: null, initialDistance: null, initialCamera: null })
  
  // Store all props/state in a ref so handlers can access latest values without re-attaching listeners
  const propsRef = useRef<{
    viewport: ViewportState
    frames: CoordinateFrame[]
    isDrawing: boolean
    onFrameSelected: ((frameId: string | null) => void) | undefined
    onViewportChange: ((viewport: ViewportState) => void) | undefined
    onDrawingModeChange: ((isDrawing: boolean) => void) | undefined
    handleDrawingMouseDown: ((x: number, y: number, width: number, height: number) => void) | undefined
    handleDrawingMouseMove: ((x: number, y: number, width: number, height: number) => void) | undefined
    handleDrawingMouseUp: ((x: number, y: number, width: number, height: number) => void) | undefined
    handleCancel: (() => void) | undefined
    selectedFrameId: string | null
  } | null>(null)
  
  const listenersAttachedRef = useRef(false)

  // Use drawing hook for 3D mode
  const { drawingState, handleMouseDown: handleDrawingMouseDown, handleMouseMove: handleDrawingMouseMove, handleMouseUp: handleDrawingMouseUp, handleCancel } = useCanvasDrawing({
    isDrawing,
    viewport,
    frames,
    width,
    height,
    onFrameCreated,
    defaultParentFrameId,
    allFrames,
  })
  
  // Drawing visual feedback in 3D
  const drawingFeedbackRef = useRef<THREE.Group | null>(null)

  // Initialize Three.js scene, camera, and renderer
  useEffect(() => {
    if (!containerRef.current) return

    // Create canvas if it doesn't exist
    if (!canvasRef.current) {
      const canvas = document.createElement('canvas')
      canvas.style.display = 'block'
      canvas.style.width = '100%'
      canvas.style.height = '100%'
      canvas.style.pointerEvents = 'auto'
      canvas.style.touchAction = 'none'
      containerRef.current.appendChild(canvas)
      canvasRef.current = canvas
      console.log('[Canvas3D] Canvas element created and appended', {
        canvas: canvas,
        parent: containerRef.current,
        pointerEvents: canvas.style.pointerEvents,
        width: canvas.style.width,
        height: canvas.style.height,
      })
      
      // Attach event listeners immediately when canvas is created
      // This ensures listeners are always attached to the current canvas
      if (!listenersAttachedRef.current) {
        console.log('[Canvas3D] Attaching event listeners to newly created canvas')
        
        // Create stable wrapper functions that always read from propsRef
        const wrappedMouseDown = (e: MouseEvent) => {
          const props = propsRef.current
          if (!props) return
          const canvas = canvasRef.current
          if (!canvas || !props.viewport?.camera3D) return
          
          console.log('[Canvas3D] handleMouseDown called', {
            button: e.button,
            clientX: e.clientX,
            clientY: e.clientY,
            target: e.target,
            currentTarget: e.currentTarget,
            hasCamera3D: !!props.viewport.camera3D,
            isDrawing: props.isDrawing,
          })
          
          const rect = canvas.getBoundingClientRect()
          const canvasWidth = canvas.width || rect.width || 800
          const canvasHeight = canvas.height || rect.height || 600
          const x = e.clientX - rect.left
          const y = e.clientY - rect.top
          console.log('[Canvas3D] handleMouseDown - calculated position', { x, y, canvasWidth, canvasHeight, rect })
          
          // Handle drawing mode (only for left button)
          if (props.isDrawing && e.button === 0 && props.handleDrawingMouseDown) {
            console.log('[Canvas3D] handleMouseDown - handling drawing mode')
            props.handleDrawingMouseDown(x, y, canvasWidth, canvasHeight)
            return
          }
          
          // Store mouse down position and frame for later selection on mouseup
          mouseDownPosRef.current = { x, y }
          console.log('[Canvas3D] handleMouseDown - storing mouse down position', { x, y })
          
          if (e.button === 0 && props.onFrameSelected) {
            console.log('[Canvas3D] handleMouseDown - selecting frame at position')
            const selectedId = selectFrame3D(
              x,
              y,
              props.frames,
              props.viewport.camera3D!,
              canvasWidth,
              canvasHeight
            )
            console.log('[Canvas3D] handleMouseDown - selected frame ID', selectedId)
            mouseDownFrameIdRef.current = selectedId
            
            // Check if clicking inside a frame for frame-level navigation
            if (selectedId) {
              draggingFrameIdRef.current = selectedId
              console.log('[Canvas3D] handleMouseDown - setting draggingFrameId', selectedId)
            } else {
              draggingFrameIdRef.current = null
              console.log('[Canvas3D] handleMouseDown - no frame selected, draggingFrameId = null')
            }
          } else {
            mouseDownFrameIdRef.current = null
            console.log('[Canvas3D] handleMouseDown - not button 0 or no onFrameSelected')
          }
          
          // Determine interaction mode based on mouse button
          // Always allow rotation/panning - frame selection happens on mouseup if minimal movement
          if (e.button === 0) {
            // Left button: start rotation immediately (selection happens on mouseup)
            console.log('[Canvas3D] handleMouseDown - left button, starting rotation')
            if (props.viewport.camera3D) {
              initialCameraStateRef.current = { ...props.viewport.camera3D }
              initialMousePosRef.current = { x, y }
              isRotatingRef.current = true
              console.log('[Canvas3D] handleMouseDown - rotation started', {
                isRotating: isRotatingRef.current,
                initialPos: initialMousePosRef.current,
              })
            } else {
              console.log('[Canvas3D] handleMouseDown - no camera3D for rotation')
            }
          } else if (e.button === 1) {
            // Middle button (wheel hold): panning
            console.log('[Canvas3D] handleMouseDown - middle button, starting panning')
            e.preventDefault() // Prevent scrolling
            if (props.viewport.camera3D) {
              initialCameraStateRef.current = { ...props.viewport.camera3D }
              initialMousePosRef.current = { x, y }
              isPanningRef.current = true
              console.log('[Canvas3D] handleMouseDown - panning started')
            }
          }
          
          isDraggingRef.current = true
          lastMousePosRef.current = { x, y }
          console.log('[Canvas3D] handleMouseDown - dragging started', {
            isDragging: isDraggingRef.current,
            isRotating: isRotatingRef.current,
            isPanning: isPanningRef.current,
          })
        }

        const wrappedMouseMove = (e: MouseEvent) => {
          const props = propsRef.current
          if (!props) return
          const canvas = canvasRef.current
          if (!canvas) return
          
          const rect = canvas.getBoundingClientRect()
          const canvasWidth = canvas.width || rect.width || 800
          const canvasHeight = canvas.height || rect.height || 600
          const scaleX = canvas.width / rect.width
          const scaleY = canvas.height / rect.height
          const x = (e.clientX - rect.left) * scaleX
          const y = (e.clientY - rect.top) * scaleY
          
          if (props.isDrawing && props.handleDrawingMouseMove) {
            props.handleDrawingMouseMove(x, y, canvasWidth, canvasHeight)
          }
          
          if (!isDraggingRef.current && !props.isDrawing && props.viewport.camera3D && sceneRef.current) {
            const hoveredId = selectFrame3D(x, y, props.frames, props.viewport.camera3D, canvasWidth, canvasHeight)
            if (hoveredId !== hoveredFrameIdRef.current) {
              hoveredFrameIdRef.current = hoveredId
              renderFrames(sceneRef.current, props.frames, props.selectedFrameId)
            }
          } else if ((isDraggingRef.current || props.isDrawing) && hoveredFrameIdRef.current !== null) {
            hoveredFrameIdRef.current = null
            if (sceneRef.current) {
              renderFrames(sceneRef.current, props.frames, props.selectedFrameId)
            }
          }
          
          if (isRotatingRef.current && isDraggingRef.current && props.viewport.camera3D && props.onViewportChange && initialCameraStateRef.current && initialMousePosRef.current) {
            if (!draggingFrameIdRef.current) {
              const sensitivity = 0.003
              const pixelDx = x - initialMousePosRef.current.x
              const pixelDy = y - initialMousePosRef.current.y
              const angleDx = pixelDx * sensitivity
              const angleDy = pixelDy * sensitivity
              const newCamera = rotateCameraAroundPoint(
                initialCameraStateRef.current,
                initialCameraStateRef.current.target,
                -angleDx,
                -angleDy
              )
              console.log('[Canvas3D] Rotating camera', { newCamera, hasOnViewportChange: !!props.onViewportChange })
              props.onViewportChange({ ...props.viewport, camera3D: newCamera })
            }
          }
          
          if (isPanningRef.current && isDraggingRef.current && props.viewport.camera3D && props.onViewportChange && initialCameraStateRef.current && initialMousePosRef.current) {
            if (!draggingFrameIdRef.current) {
              const panSensitivity = 0.015
              const pixelDx = x - initialMousePosRef.current.x
              const pixelDy = y - initialMousePosRef.current.y
              const panX = -pixelDx * panSensitivity
              const panY = pixelDy * panSensitivity
              const newCamera = panCamera(initialCameraStateRef.current, panX, panY, 0)
              console.log('[Canvas3D] Panning camera', { newCamera, hasOnViewportChange: !!props.onViewportChange })
              props.onViewportChange({ ...props.viewport, camera3D: newCamera })
            }
          }
          
          lastMousePosRef.current = { x, y }
        }

        const wrappedMouseUp = (e: MouseEvent) => {
          const props = propsRef.current
          if (!props) return
          const canvas = canvasRef.current
          if (!canvas) return
          
          const rect = canvas.getBoundingClientRect()
          const canvasWidth = canvas.width || rect.width || 800
          const canvasHeight = canvas.height || rect.height || 600
          const scaleX = canvas.width / rect.width
          const scaleY = canvas.height / rect.height
          const x = (e.clientX - rect.left) * scaleX
          const y = (e.clientY - rect.top) * scaleY
          
          if (props.isDrawing && props.handleDrawingMouseUp) {
            props.handleDrawingMouseUp(x, y, canvasWidth, canvasHeight)
          }
          
          if (e.button === 0 && props.onFrameSelected && mouseDownPosRef.current) {
            const movement = Math.sqrt(
              Math.pow(x - mouseDownPosRef.current.x, 2) + 
              Math.pow(y - mouseDownPosRef.current.y, 2)
            )
            if (movement < 5) {
              props.onFrameSelected(mouseDownFrameIdRef.current)
            }
          }
          
          isDraggingRef.current = false
          isRotatingRef.current = false
          isPanningRef.current = false
          lastMousePosRef.current = null
          initialMousePosRef.current = null
          draggingFrameIdRef.current = null
          initialCameraStateRef.current = null
          // Don't clear zoomDirectionRef - it can persist across wheel events
          mouseDownPosRef.current = null
          mouseDownFrameIdRef.current = null
        }
        
        const wrappedMouseLeave = () => {
          const props = propsRef.current
          if (!props) return
          if (hoveredFrameIdRef.current !== null && sceneRef.current) {
            hoveredFrameIdRef.current = null
            renderFrames(sceneRef.current, props.frames, props.selectedFrameId)
          }
        }
        
        const wrappedKeyDown = (e: KeyboardEvent) => {
          const props = propsRef.current
          if (!props) return
          if (props.isDrawing && e.key === 'Escape' && props.handleCancel) {
            props.handleCancel()
            if (props.onDrawingModeChange) {
              props.onDrawingModeChange(false)
            }
            e.preventDefault()
          }
        }
        
        const wrappedWheel = (e: WheelEvent) => {
          const props = propsRef.current
          if (!props || !props.viewport.camera3D || !props.onViewportChange) return
          
          e.preventDefault()
          
          const hasHorizontalMovement = Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.3
          const hasSignificantMovement = Math.abs(e.deltaX) > 1 || Math.abs(e.deltaY) > 1
          
          if (e.ctrlKey || e.metaKey || (hasHorizontalMovement && hasSignificantMovement)) {
            const panSensitivity = 0.015
            const panX = -e.deltaX * panSensitivity
            const panY = -e.deltaY * panSensitivity
            // Use current camera state from propsRef (which is always up-to-date)
            const currentCamera = props.viewport.camera3D
            const newCamera = panCamera(currentCamera, panX, panY, 0)
            console.log('[Canvas3D] Panning camera (wheel)', { panX, panY, currentCamera, newCamera })
            props.onViewportChange({ ...props.viewport, camera3D: newCamera })
            return
          }
          
          // Calculate zoom direction from current camera state
          const currentCamera = props.viewport.camera3D
          const forward = subtract3D(currentCamera.target, currentCamera.position)
          const forwardDist = magnitude3D(forward)
          let zoomDir: [number, number, number]
          if (forwardDist > 0.001) {
            zoomDir = normalize3D(forward) as [number, number, number]
          } else {
            zoomDir = [0, 0, 1]
          }
          
          const linearZoomSpeed = 0.1
          const delta = -e.deltaY * linearZoomSpeed
          const newCamera = zoomCameraDistance(currentCamera, delta, zoomDir)
          console.log('[Canvas3D] Zooming camera', { 
            delta, 
            currentPosition: currentCamera.position,
            newPosition: newCamera.position,
            currentTarget: currentCamera.target,
            newTarget: newCamera.target,
            hasOnViewportChange: !!props.onViewportChange 
          })
          props.onViewportChange({ ...props.viewport, camera3D: newCamera })
        }
        
        // Touch handlers for mobile support (from 3d_drawing branch)
        const wrappedTouchStart = (e: TouchEvent) => {
          const props = propsRef.current
          if (!props || !props.viewport.camera3D) return

          const touches = e.touches
          const rect = canvas.getBoundingClientRect()
          const canvasWidth = canvas.width || rect.width || 800
          const canvasHeight = canvas.height || rect.height || 600

          // Handle drawing mode (only for single touch)
          if (props.isDrawing && touches.length === 1 && props.handleDrawingMouseDown) {
            const touch = touches[0]
            // Account for canvas scaling (device pixel ratio)
            const scaleX = canvas.width / rect.width
            const scaleY = canvas.height / rect.height
            const x = (touch.clientX - rect.left) * scaleX
            const y = (touch.clientY - rect.top) * scaleY
            props.handleDrawingMouseDown(x, y, canvasWidth, canvasHeight)
            e.preventDefault()
            return
          }

          e.preventDefault()

          if (touches.length === 1) {
            // One finger: rotation around viewport center
            const touch = touches[0]
            // CSS pixel coordinates (for rotation and movement calculation)
            const x = touch.clientX - rect.left
            const y = touch.clientY - rect.top

            // Store touch position for frame selection on touch end (in CSS pixels for movement calculation)
            mouseDownPosRef.current = { x, y }

            // Detect frame at touch position (for selection on touch end)
            // Use scaled coordinates to match canvas pixel dimensions for accurate frame detection
            if (props.onFrameSelected) {
              const scaleX = canvas.width / rect.width
              const scaleY = canvas.height / rect.height
              const scaledX = x * scaleX
              const scaledY = y * scaleY
              const selectedId = selectFrame3D(
                scaledX,
                scaledY,
                props.frames,
                props.viewport.camera3D,
                canvasWidth,
                canvasHeight
              )
              mouseDownFrameIdRef.current = selectedId
            } else {
              mouseDownFrameIdRef.current = null
            }

            // Store unscaled coordinates for rotation (rotation uses pixel deltas, doesn't need scaling)
            initialCameraStateRef.current = { ...props.viewport.camera3D }
            initialMousePosRef.current = { x, y }
            isRotatingRef.current = true
            isDraggingRef.current = true
            touchStateRef.current = { touches, initialDistance: null, initialCamera: props.viewport.camera3D }
          } else if (touches.length === 2) {
            // Two fingers: panning and zoom
            const touch1 = touches[0]
            const touch2 = touches[1]
            const dx = touch2.clientX - touch1.clientX
            const dy = touch2.clientY - touch1.clientY
            const distance = Math.sqrt(dx * dx + dy * dy)

            const midX = (touch1.clientX + touch2.clientX) / 2 - rect.left
            const midY = (touch1.clientY + touch2.clientY) / 2 - rect.top

            // Store touch position for frame selection (though unlikely with two fingers)
            mouseDownPosRef.current = { x: midX, y: midY }
            mouseDownFrameIdRef.current = null  // Don't select frame with two-finger gesture

            initialCameraStateRef.current = { ...props.viewport.camera3D }
            initialMousePosRef.current = { x: midX, y: midY }
            isPanningRef.current = true
            isDraggingRef.current = true
            touchStateRef.current = { touches, initialDistance: distance, initialCamera: props.viewport.camera3D }
          }
        }

        const wrappedTouchMove = (e: TouchEvent) => {
          const props = propsRef.current
          if (!props || !props.viewport.camera3D) return

          const touches = e.touches
          const rect = canvas.getBoundingClientRect()
          const canvasWidth = canvas.width || rect.width || 800
          const canvasHeight = canvas.height || rect.height || 600

          // Handle drawing mode (only for single touch)
          if (props.isDrawing && touches.length === 1 && props.handleDrawingMouseMove) {
            const touch = touches[0]
            // Account for canvas scaling (device pixel ratio)
            const scaleX = canvas.width / rect.width
            const scaleY = canvas.height / rect.height
            const x = (touch.clientX - rect.left) * scaleX
            const y = (touch.clientY - rect.top) * scaleY
            props.handleDrawingMouseMove(x, y, canvasWidth, canvasHeight)
            e.preventDefault()
            return
          }

          // Don't allow rotation/panning during drawing
          if (props.isDrawing) {
            e.preventDefault()
            return
          }

          if (!props.onViewportChange) return

          e.preventDefault()

          if (touches.length === 1 && isRotatingRef.current && initialCameraStateRef.current && initialMousePosRef.current) {
            // One finger: rotation
            const touch = touches[0]
            const x = touch.clientX - rect.left
            const y = touch.clientY - rect.top

            const sensitivity = 0.005
            const pixelDx = x - initialMousePosRef.current.x
            const pixelDy = y - initialMousePosRef.current.y

            const angleDx = pixelDx * sensitivity
            const angleDy = pixelDy * sensitivity

            const newCamera = rotateCameraAroundPoint(
              initialCameraStateRef.current,
              initialCameraStateRef.current.target,
              -angleDx,
              -angleDy
            )

            props.onViewportChange({
              ...props.viewport,
              camera3D: newCamera
            })
          } else if (touches.length === 2 && isPanningRef.current) {
            // Two fingers: panning and zoom
            const touch1 = touches[0]
            const touch2 = touches[1]

            // Calculate pinch distance for zoom
            const dx = touch2.clientX - touch1.clientX
            const dy = touch2.clientY - touch1.clientY
            const distance = Math.sqrt(dx * dx + dy * dy)

            // Calculate midpoint for panning
            const midX = (touch1.clientX + touch2.clientX) / 2 - rect.left
            const midY = (touch1.clientY + touch2.clientY) / 2 - rect.top

            // Distinguish between panning and zooming gestures
            // Calculate relative changes to determine dominant gesture
            let distanceChange = 0
            let midpointMovement = 0

            if (touchStateRef.current.initialDistance && touchStateRef.current.initialDistance > 0) {
              distanceChange = Math.abs(touchStateRef.current.initialDistance - distance)
            }

            if (initialMousePosRef.current) {
              const pixelDx = midX - initialMousePosRef.current.x
              const pixelDy = midY - initialMousePosRef.current.y
              midpointMovement = Math.sqrt(pixelDx * pixelDx + pixelDy * pixelDy)
            }

            // Determine dominant gesture: if distance change is significant relative to movement, it's zoom
            // Use a threshold: if distance change is > 30% of midpoint movement, prioritize zoom
            // Otherwise, prioritize panning
            const isZoomGesture = distanceChange > 0 && midpointMovement > 0 && (distanceChange / midpointMovement) > 0.3
            const isPanGesture = midpointMovement > 5 // Minimum movement threshold for panning (5 pixels)

            // Start with the initial camera state as baseline (prevents accumulation issues)
            let currentCamera = touchStateRef.current.initialCamera || props.viewport.camera3D

            // Handle zoom (pinch) - only if it's the dominant gesture
            if (isZoomGesture && touchStateRef.current.initialDistance && touchStateRef.current.initialDistance > 0) {
              // Linear zoom: convert total pixel distance change to world-space movement
              // Always calculate relative to initial pinch distance for true linear zoom
              // Inverted: pinch in (distance decreases) = zoom in, pinch out (distance increases) = zoom out
              const linearZoomSpeed = 0.1 // World units per pixel - constant linear movement
              const totalPixelDelta = touchStateRef.current.initialDistance - distance
              const zoomDelta = -totalPixelDelta * linearZoomSpeed // Inverted: pinch in = zoom in, pinch out = zoom out

              // Calculate zoom direction from initial camera state to maintain consistency
              const initialForward = subtract3D(currentCamera.target, currentCamera.position)
              const initialForwardDist = magnitude3D(initialForward)
              let zoomDir: [number, number, number]
              if (initialForwardDist > 0.001) {
                zoomDir = normalize3D(initialForward) as [number, number, number]
              } else {
                zoomDir = [0, 0, 1]
              }

              // Apply zoom to initial camera state
              currentCamera = zoomCameraDistance(currentCamera, zoomDelta, zoomDir)
            }

            // Handle panning (two finger drag) - only if it's the dominant gesture or no zoom is happening
            if (isPanGesture && initialMousePosRef.current && initialCameraStateRef.current) {
              const panSensitivity = 0.015 // Reduced from 0.025 to prevent super fast panning
              const pixelDx = midX - initialMousePosRef.current.x
              const pixelDy = midY - initialMousePosRef.current.y

              // Invert directions: drag right = pan left, drag down = pan up
              const panX = -pixelDx * panSensitivity
              const panY = pixelDy * panSensitivity

              // Apply panning to the initial camera state (not zoomed camera) to prevent accumulation
              // Then combine with zoom if zoom was also applied
              const pannedCamera = panCamera(
                initialCameraStateRef.current,
                panX,
                panY,
                0
              )

              // If we also applied zoom, combine them by applying zoom to the panned camera
              if (isZoomGesture && touchStateRef.current.initialDistance && touchStateRef.current.initialDistance > 0) {
                const totalPixelDelta = touchStateRef.current.initialDistance - distance
                const zoomDelta = -totalPixelDelta * 0.1
                const initialForward = subtract3D(pannedCamera.target, pannedCamera.position)
                const initialForwardDist = magnitude3D(initialForward)
                let zoomDir: [number, number, number]
                if (initialForwardDist > 0.001) {
                  zoomDir = normalize3D(initialForward) as [number, number, number]
                } else {
                  zoomDir = [0, 0, 1]
                }
                currentCamera = zoomCameraDistance(pannedCamera, zoomDelta, zoomDir)
              } else {
                currentCamera = pannedCamera
              }
            } else if (isZoomGesture && !isPanGesture) {
              // Only zoom, no panning - use the zoomed camera directly
              // (already calculated above)
            }

            // Update viewport with combined zoom + pan
            props.onViewportChange({
              ...props.viewport,
              camera3D: currentCamera
            })
          }
        }

        const wrappedTouchEnd = (e: TouchEvent) => {
          const props = propsRef.current
          if (!props) return

          const rect = canvas.getBoundingClientRect()
          const canvasWidth = canvas.width || rect.width || 800
          const canvasHeight = canvas.height || rect.height || 600

          // Handle drawing mode
          if (props.isDrawing && props.handleDrawingMouseUp) {
            // Get the last touch position if available
            if (e.changedTouches.length > 0) {
              const touch = e.changedTouches[0]
              // Account for canvas scaling (device pixel ratio)
              const scaleX = canvas.width / rect.width
              const scaleY = canvas.height / rect.height
              const x = (touch.clientX - rect.left) * scaleX
              const y = (touch.clientY - rect.top) * scaleY
              props.handleDrawingMouseUp(x, y, canvasWidth, canvasHeight)
            }
            // Note: drawing mode change is handled by the hook when frame is created
            e.preventDefault()
            return
          }

          // Handle frame selection on touch end (tap, not drag)
          if (e.changedTouches.length === 1 && props.onFrameSelected && mouseDownPosRef.current && props.viewport.camera3D) {
            const touch = e.changedTouches[0]
            const x = touch.clientX - rect.left
            const y = touch.clientY - rect.top

            const movement = Math.sqrt(
              Math.pow(x - mouseDownPosRef.current.x, 2) +
              Math.pow(y - mouseDownPosRef.current.y, 2)
            )
            // If movement is small (< 10 pixels for touch), treat as tap and select frame
            // Match mouse handler behavior exactly: just select the frame detected at touch start
            if (movement < 10) {
              props.onFrameSelected(mouseDownFrameIdRef.current)
            }
          }

          e.preventDefault()
          isDraggingRef.current = false
          isRotatingRef.current = false
          isPanningRef.current = false
          lastMousePosRef.current = null
          initialMousePosRef.current = null
          draggingFrameIdRef.current = null
          initialCameraStateRef.current = null
          touchStateRef.current = { touches: null, initialDistance: null, initialCamera: null }
          mouseDownPosRef.current = null
          mouseDownFrameIdRef.current = null
        }
        
        // Attach listeners to the canvas
        canvas.addEventListener('mousedown', wrappedMouseDown)
        canvas.addEventListener('mousemove', wrappedMouseMove)
        canvas.addEventListener('mouseup', wrappedMouseUp)
        canvas.addEventListener('mouseleave', wrappedMouseLeave)
        canvas.addEventListener('wheel', wrappedWheel, { passive: false })
        canvas.addEventListener('touchstart', wrappedTouchStart, { passive: false })
        canvas.addEventListener('touchmove', wrappedTouchMove, { passive: false })
        canvas.addEventListener('touchend', wrappedTouchEnd, { passive: false })
        canvas.addEventListener('touchcancel', wrappedTouchEnd, { passive: false })
        window.addEventListener('keydown', wrappedKeyDown)
        
        console.log('[Canvas3D] Event listeners attached to canvas', { canvas })
        listenersAttachedRef.current = true
      }
    }

    const canvas = canvasRef.current

    // Create renderer
    const renderer = createRenderer3D(canvas)
    rendererRef.current = renderer

    // Create scene
    const scene = createScene3D()
    sceneRef.current = scene

    // Add grid and axes to scene
    // Grid size based on viewport grid step (scale appropriately)
    // Use larger base size for infinite grid
    const gridSize = Math.max(viewport.gridStep * 50, 100) // Larger for infinite feel
    const gridDivisions = Math.max(Math.floor(gridSize / viewport.gridStep), 50) // More divisions
    // Horizon distance based on camera distance - will be updated dynamically
    const horizonDistance = gridSize * 0.3 // Start fading at 30% of max size
    const grid = createGrid3D(gridSize, gridDivisions, 0x888888, horizonDistance)
    scene.add(grid)
    gridRef.current = grid
    
    // Initialize grid position to follow camera
    if (viewport.camera3D) {
      const cameraPos = new THREE.Vector3(
        viewport.camera3D.position[0],
        viewport.camera3D.position[1],
        viewport.camera3D.position[2]
      )
      updateGridPosition(grid, cameraPos)
    }

    // Add axes (length based on grid step)
    const axesLength = Math.max(viewport.gridStep * 5, 5)
    const axes = createDetailedAxes3D(scene, axesLength)
    axesRef.current = axes

    // Render frames (will be updated when frames change)
    renderFrames(scene, frames, selectedFrameId)

    // Get container dimensions
    const rect = containerRef.current.getBoundingClientRect()
    const canvasWidth = width || rect.width || 800
    const canvasHeight = height || rect.height || 600

    // Create camera
    const aspect = canvasWidth / canvasHeight
    const camera = createCamera3D(75, aspect, 0.1, 1000)
    
    // Set up default camera position
    const defaultCamera = getDefaultCameraState()
    updateCameraFromState(camera, defaultCamera)
    
    cameraRef.current = camera

    // Set renderer size
    renderer.setSize(canvasWidth, canvasHeight, false)

    // Cleanup
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
      if (gridRef.current) {
        scene.remove(gridRef.current)
        // Dispose of geometry and material
        gridRef.current.traverse((child) => {
          if (child instanceof THREE.LineSegments) {
            child.geometry.dispose()
            if (child.material instanceof THREE.Material) {
              child.material.dispose()
            }
          }
        })
      }
      if (axesRef.current) {
        scene.remove(axesRef.current)
        axesRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry.dispose()
            if (child.material instanceof THREE.Material) {
              child.material.dispose()
            }
          }
        })
      }
      // Cleanup frame objects
      cleanupFrames(scene)
      renderer.dispose()
      if (canvas.parentNode) {
        canvas.parentNode.removeChild(canvas)
      }
    }
  }, [])

  // Helper function to render frames
  const renderFrames = useCallback((scene: THREE.Scene, framesToRender: CoordinateFrame[], selectedId: string | null) => {
    // Cleanup existing frame objects
    cleanupFrames(scene)
    
    // Render each frame
    for (const frame of framesToRender) {
      // Only render frames in 3D mode
      if (frame.mode === '3d') {
        // Create frame grid (with selection and hover states)
        const grids = createFrameGrid3D(frame, selectedId, hoveredFrameIdRef.current)
        frameGridsRef.current.push(...grids)
        grids.forEach(grid => scene.add(grid))
        
        // Create frame axes
        const axes = drawFrameAxes3D(scene, frame)
        frameAxesRef.current.push(axes)
        
        // Draw frame vectors (3D only)
        if (viewport.camera3D) {
          const vectors = drawFrameVectors3D(scene, frame, viewport.camera3D, framesToRender)
          frameVectorsRef.current.push(vectors)
          
          // Draw frame determinant fills (3D only)
          const determinantFills = drawFrameDeterminantFills3D(scene, frame, viewport.camera3D, framesToRender)
          frameDeterminantFillsRef.current.push(determinantFills)
          
          // Draw frame surfaces (3D only)
          const surfaces = drawFrameSurfaces3D(scene, frame, viewport.camera3D, framesToRender)
          frameSurfacesRef.current.push(surfaces)
          
          // Draw frame implicit surfaces 3D (3D only)
          const implicitSurfaces = drawFrameImplicitSurfaces3D(scene, frame, viewport.camera3D, framesToRender)
          frameSurfacesRef.current.push(implicitSurfaces)
          
          // Draw frame parametric curves (3D only)
          drawFrameParametricCurves3D(scene, frame, viewport.camera3D, framesToRender)
        }
      }
    }
  }, [viewport.camera3D])

  // Helper function to cleanup frame objects
  const cleanupFrames = useCallback((scene: THREE.Scene) => {
    // Remove frame grids
    frameGridsRef.current.forEach(grid => {
      scene.remove(grid)
      grid.traverse((child) => {
        if (child instanceof THREE.LineSegments || child instanceof THREE.Line) {
          child.geometry.dispose()
          if (child.material instanceof THREE.Material) {
            child.material.dispose()
          }
        }
      })
    })
    frameGridsRef.current = []
    
    // Remove frame axes
    frameAxesRef.current.forEach(axes => {
      scene.remove(axes)
      axes.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          child.geometry.dispose()
          if (child.material instanceof THREE.Material) {
            child.material.dispose()
          }
        }
      })
    })
    frameAxesRef.current = []
    
    // Remove frame vectors
    frameVectorsRef.current.forEach(vectors => {
      scene.remove(vectors)
      vectors.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          child.geometry.dispose()
          if (child.material instanceof THREE.Material) {
            child.material.dispose()
          }
        }
      })
    })
    frameVectorsRef.current = []
    
    // Remove frame determinant fills
    frameDeterminantFillsRef.current.forEach(fills => {
      scene.remove(fills)
      fills.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
          child.geometry.dispose()
          if (child.material instanceof THREE.Material) {
            child.material.dispose()
          }
        }
      })
    })
    frameDeterminantFillsRef.current = []
    
    // Remove frame surfaces
    frameSurfacesRef.current.forEach(surfaces => {
      scene.remove(surfaces)
      surfaces.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
          if (child.geometry) child.geometry.dispose()
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach(mat => mat.dispose())
            } else {
              child.material.dispose()
            }
          }
        }
      })
    })
    frameSurfacesRef.current = []
    
    // Clean up parametric curves
    const parametricCurvesToRemove: THREE.Object3D[] = []
    scene.traverse((object) => {
      if (object instanceof THREE.Line && object.userData.isParametricCurve) {
        parametricCurvesToRemove.push(object)
      }
    })
    parametricCurvesToRemove.forEach((obj) => {
      scene.remove(obj)
      if (obj instanceof THREE.Line) {
        obj.geometry.dispose()
        if (obj.material instanceof THREE.Material) {
          obj.material.dispose()
        }
      }
    })
  }, [])

  // Update 3D formula elements in render loop to keep them in sync with camera
  // Store update function to call from render loop
  const updateFormulasRef = useRef<() => void>(() => {})
  
  useEffect(() => {
    updateFormulasRef.current = () => {
      if (!viewport.camera3D || !containerRef.current || !cameraRef.current) {
        setFormulaElements([])
        return
      }

      const rect = containerRef.current.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600

      if (canvasWidth <= 0 || canvasHeight <= 0) {
        setFormulaElements([])
        return
      }

      // Use Three.js camera for accurate projection
      const threeCamera = cameraRef.current
      if (!threeCamera) {
        setFormulaElements([])
        return
      }

      // Get all formulas from all frames and project to screen
      const elements = getFrameFormulas3D(frames, viewport.camera3D, canvasWidth, canvasHeight, viewport, threeCamera)
      setFormulaElements(elements)
    }
  }, [viewport.camera3D, frames, width, height, viewport.zoom])

  // Update grid and axes when viewport grid step changes
  useEffect(() => {
    if (!sceneRef.current || !gridRef.current || !axesRef.current) return

    // Remove old grid and axes
    sceneRef.current.remove(gridRef.current)
    // Dispose of geometry and material
    gridRef.current.traverse((child) => {
      if (child instanceof THREE.LineSegments) {
        child.geometry.dispose()
        if (child.material instanceof THREE.Material) {
          child.material.dispose()
        }
      }
    })
    
    sceneRef.current.remove(axesRef.current)
    axesRef.current.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        child.geometry.dispose()
        if (child.material instanceof THREE.Material) {
          child.material.dispose()
        }
      }
    })

    // Create new grid and axes with updated size
    const gridSize = Math.max(viewport.gridStep * 50, 100) // Larger for infinite feel
    const gridDivisions = Math.max(Math.floor(gridSize / viewport.gridStep), 50) // More divisions
    const horizonDistance = gridSize * 0.3 // Start fading at 30% of max size
    const newGrid = createGrid3D(gridSize, gridDivisions, 0x888888, horizonDistance)
    
    // Update grid position to follow camera
    if (viewport.camera3D) {
      const cameraPos = new THREE.Vector3(
        viewport.camera3D.position[0],
        viewport.camera3D.position[1],
        viewport.camera3D.position[2]
      )
      updateGridPosition(newGrid, cameraPos)
    }
    sceneRef.current.add(newGrid)
    gridRef.current = newGrid

    const axesLength = Math.max(viewport.gridStep * 5, 5)
    const newAxes = createDetailedAxes3D(sceneRef.current, axesLength)
    axesRef.current = newAxes
  }, [viewport.gridStep])

  // Update frames when frames or selectedFrameId changes
  useEffect(() => {
    if (!sceneRef.current) return
    renderFrames(sceneRef.current, frames, selectedFrameId)
  }, [frames, selectedFrameId, renderFrames])

  // Render drawing visual feedback in 3D
  useEffect(() => {
    if (!sceneRef.current || !viewport.camera3D) return
    
    // Remove old drawing feedback
    if (drawingFeedbackRef.current) {
      sceneRef.current.remove(drawingFeedbackRef.current)
      drawingFeedbackRef.current.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Group) {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry.dispose()
            if (child.material instanceof THREE.Material) {
              child.material.dispose()
            }
          } else {
            // For groups, dispose children
            child.traverse((grandchild) => {
              if (grandchild instanceof THREE.Mesh || grandchild instanceof THREE.Line) {
                grandchild.geometry.dispose()
                if (grandchild.material instanceof THREE.Material) {
                  grandchild.material.dispose()
                }
              }
            })
          }
        }
      })
      drawingFeedbackRef.current = null
    }
    
    // Draw visual feedback if drawing
    if (isDrawing && drawingState.state !== 'idle' && drawingState.origin) {
      const group = new THREE.Group()
      
      // Get canvas dimensions for screen-space scaling
      const canvas = canvasRef.current
      const canvasHeight = canvas ? (canvas.height || canvas.getBoundingClientRect().height || 600) : 600
      
      // Always show origin marker
      const originMarker = createOriginMarker(
        drawingState.origin,
        drawingState.parentFrame,
        viewport.camera3D,
        canvasHeight
      )
      group.add(originMarker)
      
      // Show base vector preview if in definingBaseVector state
      if (drawingState.state === 'definingBaseVector' && drawingState.currentPoint) {
        const vectorPreview = createBaseVectorPreview(
          drawingState.origin,
          drawingState.currentPoint,
          drawingState.parentFrame,
          viewport.camera3D,
          canvasHeight
        )
        group.add(vectorPreview)
      }
      
      sceneRef.current.add(group)
      drawingFeedbackRef.current = group
    }
    
    return () => {
      if (drawingFeedbackRef.current && sceneRef.current) {
        sceneRef.current.remove(drawingFeedbackRef.current)
        drawingFeedbackRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Group) {
            if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
              child.geometry.dispose()
              if (child.material instanceof THREE.Material) {
                child.material.dispose()
              }
            } else {
              child.traverse((grandchild) => {
                if (grandchild instanceof THREE.Mesh || grandchild instanceof THREE.Line) {
                  grandchild.geometry.dispose()
                  if (grandchild.material instanceof THREE.Material) {
                    grandchild.material.dispose()
                  }
                }
              })
            }
          }
        })
        drawingFeedbackRef.current = null
      }
    }
  }, [isDrawing, drawingState, viewport.camera3D])

  // Handle resize
  useEffect(() => {
    if (!containerRef.current || !rendererRef.current || !cameraRef.current) return

    const updateSize = () => {
      const rect = containerRef.current!.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600

      if (rendererRef.current && cameraRef.current) {
        rendererRef.current.setSize(canvasWidth, canvasHeight, false)
        
        if (cameraRef.current instanceof THREE.PerspectiveCamera) {
          cameraRef.current.aspect = canvasWidth / canvasHeight
          cameraRef.current.updateProjectionMatrix()
        }
      }
    }

    updateSize()
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [width, height])

  // Update camera from viewport camera state
  useEffect(() => {
    if (!cameraRef.current || !viewport.camera3D) return
    
    updateCameraFromState(cameraRef.current, viewport.camera3D)
    
    // Update grid position to follow camera (makes it truly infinite)
    if (gridRef.current && viewport.camera3D) {
      const cameraPos = new THREE.Vector3(
        viewport.camera3D.position[0],
        viewport.camera3D.position[1],
        viewport.camera3D.position[2]
      )
      updateGridPosition(gridRef.current, cameraPos)
    }
  }, [viewport.camera3D])

  // Render loop
  const render = useCallback(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) {
      return
    }

    // Update formulas in sync with render (so they move with camera)
    updateFormulasRef.current()

    // Render the scene
    rendererRef.current.render(sceneRef.current, cameraRef.current)

    // Continue animation loop
    animationFrameRef.current = requestAnimationFrame(render)
  }, [])

  // Start render loop
  useEffect(() => {
    render()
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [render])

  // Update propsRef when props change
  useEffect(() => {
    propsRef.current = {
      viewport,
      frames,
      isDrawing,
      onFrameSelected,
      onViewportChange,
      onDrawingModeChange,
      handleDrawingMouseDown,
      handleDrawingMouseMove,
      handleDrawingMouseUp,
      handleCancel,
      selectedFrameId,
    }
  }, [viewport, frames, isDrawing, onFrameSelected, onViewportChange, onDrawingModeChange, handleDrawingMouseDown, handleDrawingMouseMove, handleDrawingMouseUp, handleCancel, selectedFrameId])
  
  // Event listeners are now attached when canvas is created (see initialization effect above)
  // No separate effect needed - listeners persist for canvas lifetime

  return (
    <div
      ref={containerRef}
      className="w-full h-full relative"
      style={{ width: width || '100%', height: height || '100%', pointerEvents: 'auto' }}
    >
      <DrawingCancelOverlay
        onCancel={() => {
          handleCancel()
          if (onDrawingModeChange) {
            onDrawingModeChange(false)
          }
        }}
        isVisible={isDrawing && drawingState.state !== 'idle'}
      />
      {/* 3D Formula Overlay */}
      <div
        ref={formulaOverlayRef}
        className="absolute inset-0 pointer-events-none"
        style={{ zIndex: 10 }}
      >
        {formulaElements.map((element, index) => {
          const [x, y] = element.screenPosition
          const canvasWidth = width || 800
          const canvasHeight = height || 600
          // Only render if position is within canvas bounds (with some margin)
          // Also check for valid coordinates (not NaN or Infinity)
          if (
            !isFinite(x) || !isFinite(y) ||
            x < -200 || x > canvasWidth + 200 ||
            y < -200 || y > canvasHeight + 200
          ) {
            return null
          }
          
          return (
            <div
              key={`formula-${element.formula.id || index}`}
              className="absolute"
              style={{
                left: `${x}px`,
                top: `${y}px`,
                transform: 'translate(-50%, -50%)',
                fontSize: `${element.size}px`,
                color: element.formula.color || '#ffffff',
                pointerEvents: 'none',
              }}
              dangerouslySetInnerHTML={{
                __html: katex.renderToString(element.formula.formula, {
                  throwOnError: false,
                  displayMode: false,
                }),
              }}
            />
          )
        })}
      </div>
    </div>
  )
}

export default Canvas3D

