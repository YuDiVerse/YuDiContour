import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Frame } from '../core/board/schema'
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
import { useCanvasDrawing3D } from '../hooks/useCanvasDrawing3D'
import { useCanvas3DEvents } from '../hooks/useCanvas3DEvents'
import { useCanvas3DRendering } from '../hooks/useCanvas3DRendering'
import { useCanvas3DDrawingFeedback } from '../hooks/useCanvas3DDrawingFeedback'
import type { CameraState } from '../types'
import type { Formula3DElement } from '../utils/formulaDrawing3D'
import DrawingCancelOverlay from './DrawingCancelOverlay'
import { canShowFormulas, formulaElement, loadFormulas } from '../render2d/formula'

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
  onFrameCreated?: (frame: Frame) => void
  defaultParentFrameId?: string | null  // Default parent frame when drawing (e.g., 3D viewport frame)
  allFrames?: CoordinateFrame[]  // All frames including the default parent (for finding defaultParentFrameId)
}

function Formula({ text }: { text: string }) {
  const place = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let isGone = false
    const show = () => { if (!isGone) place.current?.replaceChildren(formulaElement(text)) }
    if (canShowFormulas()) show()
    else loadFormulas().then(show, error => console.error('Could not load KaTeX:', error))
    return () => { isGone = true }
  }, [text])
  return <span ref={place} />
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
  const { drawingState, handleMouseDown: handleDrawingMouseDown, handleMouseMove: handleDrawingMouseMove, handleMouseUp: handleDrawingMouseUp, handleCancel } = useCanvasDrawing3D({
    isDrawing,
    viewport,
    frames,
    onFrameCreated,
    defaultParentFrameId,
    allFrames,
  })
  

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
      containerRef.current.appendChild(canvas)
      canvasRef.current = canvas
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
      // Cleanup frame objects (handled by rendering hook)
      renderer.dispose()
      canvas.remove()
      // React runs effects twice in development. Without this the second run would draw on the
      // canvas that was just removed from the page.
      canvasRef.current = null
    }
    // Runs once per mount. useCanvas3DRendering follows later changes of the frames, the size and the
    // camera. Phase 6 replaces this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Use rendering hook
  const { renderFrames } = useCanvas3DRendering({
    rendererRef,
    sceneRef,
    cameraRef,
    gridRef,
    axesRef,
    frameGridsRef,
    frameAxesRef,
    frameVectorsRef,
    frameDeterminantFillsRef,
    frameSurfacesRef,
    hoveredFrameIdRef,
    viewport,
    frames,
    selectedFrameId,
    width,
    height,
    containerRef,
    setFormulaElements,
  })

  // Use event handlers hook
  useCanvas3DEvents({
    canvasRef,
    sceneRef,
    hoveredFrameIdRef,
    isDraggingRef,
    lastMousePosRef,
    initialMousePosRef,
    draggingFrameIdRef,
    isRotatingRef,
    isPanningRef,
    initialCameraStateRef,
    mouseDownPosRef,
    mouseDownFrameIdRef,
    touchStateRef,
    propsRef,
    renderFrames,
    listenersAttachedRef,
  })


  // Use drawing feedback hook
  useCanvas3DDrawingFeedback({
    sceneRef,
    canvasRef,
    isDrawing,
    drawingState,
    viewport,
  })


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
              key={index}
              className="absolute"
              style={{
                left: `${x}px`,
                top: `${y}px`,
                transform: 'translate(-50%, -50%)',
                fontSize: `${element.size}px`,
                color: element.formula.color,
                pointerEvents: 'none',
              }}
            >
              <Formula text={element.formula.formula} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default Canvas3D

