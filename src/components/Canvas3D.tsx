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
import type { CameraState, Point3D } from '../types'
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
  const zoomDirectionRef = useRef<[number, number, number] | null>(null)
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null)
  const mouseDownFrameIdRef = useRef<string | null>(null)
  const touchStateRef = useRef<{
    touches: TouchList | null
    initialDistance: number | null
    initialCamera: CameraState | null
  }>({ touches: null, initialDistance: null, initialCamera: null })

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

  // Handle mouse events for frame selection and navigation
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const handleMouseDown = (e: MouseEvent) => {
      if (!viewport.camera3D) return
      
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      
      // Handle drawing mode (only for left button)
      if (isDrawing && e.button === 0) {
        handleDrawingMouseDown(x, y, canvasWidth, canvasHeight)
        return
      }
      
      // Store mouse down position and frame for later selection on mouseup
      mouseDownPosRef.current = { x, y }
      if (e.button === 0 && onFrameSelected) {
        const selectedId = selectFrame3D(
          x,
          y,
          frames,
          viewport.camera3D,
          canvasWidth,
          canvasHeight
        )
        mouseDownFrameIdRef.current = selectedId
        
        // Check if clicking inside a frame for frame-level navigation
        if (selectedId) {
          draggingFrameIdRef.current = selectedId
        } else {
          draggingFrameIdRef.current = null
        }
      } else {
        mouseDownFrameIdRef.current = null
      }
      
      // Determine interaction mode based on mouse button
      // Always allow rotation/panning - frame selection happens on mouseup if minimal movement
      if (e.button === 0) {
        // Left button: start rotation immediately (selection happens on mouseup)
        if (viewport.camera3D) {
          initialCameraStateRef.current = { ...viewport.camera3D }
          initialMousePosRef.current = { x, y }
          isRotatingRef.current = true
        }
      } else if (e.button === 1) {
        // Middle button (wheel hold): panning
        e.preventDefault() // Prevent scrolling
        if (viewport.camera3D) {
          initialCameraStateRef.current = { ...viewport.camera3D }
          initialMousePosRef.current = { x, y }
          isPanningRef.current = true
        }
      }
      
      isDraggingRef.current = true
      lastMousePosRef.current = { x, y }
    }

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      // Account for canvas scaling (device pixel ratio)
      const scaleX = canvas.width / rect.width
      const scaleY = canvas.height / rect.height
      const x = (e.clientX - rect.left) * scaleX
      const y = (e.clientY - rect.top) * scaleY
      
      // Handle drawing mode
      if (isDrawing) {
        handleDrawingMouseMove(x, y, canvasWidth, canvasHeight)
        // Don't return - allow hover detection even during drawing
      }
      
      // Check for hover (only when not dragging and not in drawing mode)
      // Skip hover detection during active gestures to avoid blocking wheel/touch events
      if (!isDraggingRef.current && !isDrawing && viewport.camera3D && sceneRef.current) {
        const hoveredId = selectFrame3D(x, y, frames, viewport.camera3D, canvasWidth, canvasHeight)
        if (hoveredId !== hoveredFrameIdRef.current) {
          hoveredFrameIdRef.current = hoveredId
          // Re-render frames to update hover state
          renderFrames(sceneRef.current, frames, selectedFrameId)
        }
      } else if ((isDraggingRef.current || isDrawing) && hoveredFrameIdRef.current !== null) {
        // Clear hover when dragging or drawing
        hoveredFrameIdRef.current = null
        if (sceneRef.current) {
          renderFrames(sceneRef.current, frames, selectedFrameId)
        }
      }
      
      // Handle camera rotation (left button: rotate around viewport center)
      if (isRotatingRef.current && isDraggingRef.current && viewport.camera3D && onViewportChange && initialCameraStateRef.current && initialMousePosRef.current) {
        if (!draggingFrameIdRef.current) {
          // Rotate camera around viewport center (camera target)
          const sensitivity = 0.003 // Reduced for less aggressive rotation
          const pixelDx = x - initialMousePosRef.current.x
          const pixelDy = y - initialMousePosRef.current.y
          
          const angleDx = pixelDx * sensitivity
          const angleDy = pixelDy * sensitivity
          
          // Rotate around camera target (viewport center)
          // Inverted logic: drag right = rotate left, drag down = rotate up
          const newCamera = rotateCameraAroundPoint(
            initialCameraStateRef.current,
            initialCameraStateRef.current.target,
            -angleDx,
            -angleDy
          )
          
          onViewportChange({
            ...viewport,
            camera3D: newCamera
          })
        }
      }
      
      // Handle camera panning (middle button: move camera up/down/left/right)
      if (isPanningRef.current && isDraggingRef.current && viewport.camera3D && onViewportChange && initialCameraStateRef.current && initialMousePosRef.current) {
        if (!draggingFrameIdRef.current) {
          // Pan camera in camera space (up/down/left/right)
          const panSensitivity = 0.015 // Increased for more aggressive panning
          const pixelDx = x - initialMousePosRef.current.x
          const pixelDy = y - initialMousePosRef.current.y
          
          // Pan in camera space: right = positive X, up = positive Y
          // Invert directions: drag right = pan left, drag down = pan up
          const panX = -pixelDx * panSensitivity
          const panY = pixelDy * panSensitivity // Positive because screen Y increases downward
          
          const newCamera = panCamera(
            initialCameraStateRef.current,
            panX,
            panY,
            0 // No depth panning
          )
          
          onViewportChange({
            ...viewport,
            camera3D: newCamera
          })
        }
      }
      
      lastMousePosRef.current = { x, y }
    }

    const handleMouseUp = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      // Account for canvas scaling (device pixel ratio)
      const scaleX = canvas.width / rect.width
      const scaleY = canvas.height / rect.height
      const x = (e.clientX - rect.left) * scaleX
      const y = (e.clientY - rect.top) * scaleY
      
      // Handle drawing mode
      if (isDrawing) {
        handleDrawingMouseUp(x, y, canvasWidth, canvasHeight)
        // Note: drawing mode change is handled by the hook when frame is created
      }
      
      // Handle frame selection on mouseup (only if minimal movement = click, not drag)
      if (e.button === 0 && onFrameSelected && mouseDownPosRef.current) {
        const movement = Math.sqrt(
          Math.pow(x - mouseDownPosRef.current.x, 2) + 
          Math.pow(y - mouseDownPosRef.current.y, 2)
        )
        // If movement is small (< 5 pixels), treat as click and select frame
        if (movement < 5) {
          // mouseDownFrameIdRef.current will be null if clicking on background
          // The parent component (Canvas) will handle converting null to the 3D viewport frame ID
          onFrameSelected(mouseDownFrameIdRef.current)
        }
      }
      
      isDraggingRef.current = false
      isRotatingRef.current = false
      isPanningRef.current = false
      lastMousePosRef.current = null
      initialMousePosRef.current = null
      draggingFrameIdRef.current = null
      initialCameraStateRef.current = null
      zoomDirectionRef.current = null // Reset zoom direction when interaction ends
      mouseDownPosRef.current = null
      mouseDownFrameIdRef.current = null
    }

    const handleMouseLeave = () => {
      // Clear hover state when mouse leaves canvas
      if (hoveredFrameIdRef.current !== null && sceneRef.current) {
        hoveredFrameIdRef.current = null
        renderFrames(sceneRef.current, frames, selectedFrameId)
      }
    }

    // Handle ESC key to cancel drawing
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isDrawing && e.key === 'Escape') {
        handleCancel()
        if (onDrawingModeChange) {
          onDrawingModeChange(false)
        }
        e.preventDefault()
      }
    }

    const handleWheel = (e: WheelEvent) => {
      if (!viewport.camera3D || !onViewportChange) return
      
      e.preventDefault()
      
      // Trackpad two-finger gesture detection:
      // 1. Ctrl/Cmd + wheel = pinch zoom (browser default, but we handle it as pan)
      // 2. Wheel with significant deltaX/deltaY = two-finger pan (no ctrl needed)
      // 3. Wheel with only deltaY = scroll zoom
      const hasHorizontalMovement = Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.3
      const hasSignificantMovement = Math.abs(e.deltaX) > 1 || Math.abs(e.deltaY) > 1
      
      if (e.ctrlKey || e.metaKey || (hasHorizontalMovement && hasSignificantMovement)) {
        // Two-finger pan gesture on trackpad (with or without ctrl)
        // Use deltaX and deltaY for panning (trackpad sends these for two-finger gestures)
        const panSensitivity = 0.015
        const panX = -e.deltaX * panSensitivity
        const panY = -e.deltaY * panSensitivity
        
        const newCamera = panCamera(viewport.camera3D, panX, panY, 0)
        
        onViewportChange({
          ...viewport,
          camera3D: newCamera
        })
        return
      }
      
      // Normal wheel: zoom
      // Store zoom direction on first wheel event if not already stored
      if (!zoomDirectionRef.current) {
        const forward = subtract3D(viewport.camera3D.target, viewport.camera3D.position)
        const forwardDist = magnitude3D(forward)
        if (forwardDist > 0.001) {
          zoomDirectionRef.current = normalize3D(forward) as [number, number, number]
        } else {
          zoomDirectionRef.current = [0, 0, 1]
        }
      }
      
      // Linear zoom: move camera by constant world-space distance
      // Inverted: Positive deltaY = scroll down = zoom out (negative delta)
      // Negative deltaY = scroll up = zoom in (positive delta)
      // Use constant speed in world units (not percentage-based)
      const linearZoomSpeed = 0.1 // World units per scroll unit - constant linear movement (reduced for smoother control)
      const delta = -e.deltaY * linearZoomSpeed // Inverted: scroll up = zoom in, scroll down = zoom out
      
      const newCamera = zoomCameraDistance(viewport.camera3D, delta, zoomDirectionRef.current)
      onViewportChange({
        ...viewport,
        camera3D: newCamera
      })
    }

    // Touch event handlers
    const handleTouchStart = (e: TouchEvent) => {
      if (!viewport.camera3D) return
      
      const touches = e.touches
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      
      // Handle drawing mode (only for single touch)
      if (isDrawing && touches.length === 1) {
        const touch = touches[0]
        // Account for canvas scaling (device pixel ratio)
        const scaleX = canvas.width / rect.width
        const scaleY = canvas.height / rect.height
        const x = (touch.clientX - rect.left) * scaleX
        const y = (touch.clientY - rect.top) * scaleY
        handleDrawingMouseDown(x, y, canvasWidth, canvasHeight)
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
        if (onFrameSelected) {
          const scaleX = canvas.width / rect.width
          const scaleY = canvas.height / rect.height
          const scaledX = x * scaleX
          const scaledY = y * scaleY
          const selectedId = selectFrame3D(
            scaledX,
            scaledY,
            frames,
            viewport.camera3D,
            canvasWidth,
            canvasHeight
          )
          mouseDownFrameIdRef.current = selectedId
        } else {
          mouseDownFrameIdRef.current = null
        }
        
        // Store unscaled coordinates for rotation (rotation uses pixel deltas, doesn't need scaling)
        initialCameraStateRef.current = { ...viewport.camera3D }
        initialMousePosRef.current = { x, y }
        isRotatingRef.current = true
        isDraggingRef.current = true
        touchStateRef.current = { touches, initialDistance: null, initialCamera: viewport.camera3D }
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
        
        initialCameraStateRef.current = { ...viewport.camera3D }
        initialMousePosRef.current = { x: midX, y: midY }
        isPanningRef.current = true
        isDraggingRef.current = true
        touchStateRef.current = { touches, initialDistance: distance, initialCamera: viewport.camera3D }
      }
    }
    
    const handleTouchMove = (e: TouchEvent) => {
      if (!viewport.camera3D) return
      
      const touches = e.touches
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      
      // Handle drawing mode (only for single touch)
      if (isDrawing && touches.length === 1) {
        const touch = touches[0]
        // Account for canvas scaling (device pixel ratio)
        const scaleX = canvas.width / rect.width
        const scaleY = canvas.height / rect.height
        const x = (touch.clientX - rect.left) * scaleX
        const y = (touch.clientY - rect.top) * scaleY
        handleDrawingMouseMove(x, y, canvasWidth, canvasHeight)
        e.preventDefault()
        return
      }
      
      // Don't allow rotation/panning during drawing
      if (isDrawing) {
        e.preventDefault()
        return
      }
      
      if (!onViewportChange) return
      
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
        
        onViewportChange({
          ...viewport,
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
        let currentCamera = touchStateRef.current.initialCamera || viewport.camera3D
        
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
          let zoomDir: Point3D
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
            let zoomDir: Point3D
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
        onViewportChange({
          ...viewport,
          camera3D: currentCamera
        })
      }
    }
    
    const handleTouchEnd = (e: TouchEvent) => {
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      
      // Handle drawing mode
      if (isDrawing) {
        // Get the last touch position if available
        if (e.changedTouches.length > 0) {
          const touch = e.changedTouches[0]
          // Account for canvas scaling (device pixel ratio)
          const scaleX = canvas.width / rect.width
          const scaleY = canvas.height / rect.height
          const x = (touch.clientX - rect.left) * scaleX
          const y = (touch.clientY - rect.top) * scaleY
          handleDrawingMouseUp(x, y, canvasWidth, canvasHeight)
        }
        // Note: drawing mode change is handled by the hook when frame is created
        e.preventDefault()
        return
      }
      
      // Handle frame selection on touch end (tap, not drag)
      if (e.changedTouches.length === 1 && onFrameSelected && mouseDownPosRef.current && viewport.camera3D) {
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
          onFrameSelected(mouseDownFrameIdRef.current)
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

    canvas.addEventListener('mousedown', handleMouseDown)
    canvas.addEventListener('mousemove', handleMouseMove)
    canvas.addEventListener('mouseup', handleMouseUp)
    canvas.addEventListener('mouseleave', handleMouseLeave)
    canvas.addEventListener('wheel', handleWheel, { passive: false })
    canvas.addEventListener('touchstart', handleTouchStart, { passive: false })
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false })
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false })
    canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false })
    window.addEventListener('keydown', handleKeyDown)
    
    return () => {
      canvas.removeEventListener('mousedown', handleMouseDown)
      canvas.removeEventListener('mousemove', handleMouseMove)
      canvas.removeEventListener('mouseup', handleMouseUp)
      canvas.removeEventListener('mouseleave', handleMouseLeave)
      canvas.removeEventListener('wheel', handleWheel)
      canvas.removeEventListener('touchstart', handleTouchStart)
      canvas.removeEventListener('touchmove', handleTouchMove)
      canvas.removeEventListener('touchend', handleTouchEnd)
      canvas.removeEventListener('touchcancel', handleTouchEnd)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [viewport, frames, isDrawing, onFrameSelected, onViewportChange, onDrawingModeChange, handleDrawingMouseDown, handleDrawingMouseMove, handleDrawingMouseUp, handleCancel])

  return (
    <div
      ref={containerRef}
      className="w-full h-full relative"
      style={{ width: width || '100%', height: height || '100%' }}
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

