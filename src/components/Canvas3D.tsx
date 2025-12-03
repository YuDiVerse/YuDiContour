import { useEffect, useRef, useCallback } from 'react'
import * as THREE from 'three'
import type { ViewportState, CoordinateFrame } from '../types'
import {
  createRenderer3D,
  createScene3D,
  createCamera3D,
  updateCameraFromState,
  getDefaultCameraState,
} from '../utils/renderer3D'
import { createGrid3D } from '../utils/grid3D'
import { createDetailedAxes3D } from '../utils/axes3D'
import { createFrameGrid3D } from '../utils/grid3DFrame'
import { drawFrameAxes3D } from '../utils/axes3DFrame'
import { drawFrame3D } from '../utils/frameDrawing3D'
import { selectFrame3D } from '../utils/frameSelection3D'
import { useCanvasDrawing } from '../hooks/useCanvasDrawing'
import { rotateCameraAroundPoint, zoomCameraDistance } from '../utils/camera3D'
import { worldToScreen3D } from '../utils/coordinates3D'
import type { CameraState } from '../types'
import { createRayFromScreen } from '../utils/rayCasting3D'
import { createLine3D } from '../utils/rendering3D'
import { frameToParent3D } from '../utils/frameTransforms'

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
}: Canvas3DProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const gridRef = useRef<THREE.GridHelper | null>(null)
  const axesRef = useRef<THREE.Group | null>(null)
  const frameGridsRef = useRef<THREE.GridHelper[]>([])
  const frameAxesRef = useRef<THREE.Group[]>([])
  const frameEdgesRef = useRef<THREE.Group[]>([])
  const isDraggingRef = useRef<boolean>(false)
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null)
  const initialMousePosRef = useRef<{ x: number; y: number } | null>(null)
  const draggingFrameIdRef = useRef<string | null>(null)
  const isPanningRef = useRef<boolean>(false)
  const rotationCenterRef = useRef<[number, number, number] | null>(null)
  const initialCameraStateRef = useRef<CameraState | null>(null)
  const initialAngleOffsetRef = useRef<[number, number] | null>(null)

  // Use drawing hook for 3D mode
  const { drawingRect, handleMouseDown: handleDrawingMouseDown, handleMouseMove: handleDrawingMouseMove, handleMouseUp: handleDrawingMouseUp } = useCanvasDrawing({
    isDrawing,
    viewport,
    frames,
    width,
    height,
    onFrameCreated,
  })
  
  // Drawing rectangle visualization in 3D
  const drawingRectRef = useRef<THREE.Group | null>(null)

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
    const gridSize = Math.max(viewport.gridStep * 20, 20)
    const gridDivisions = Math.max(Math.floor(gridSize / viewport.gridStep), 10)
    const grid = createGrid3D(gridSize, gridDivisions, 0x888888)
    scene.add(grid)
    gridRef.current = grid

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
        gridRef.current.dispose()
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
        // Create frame grid
        const grids = createFrameGrid3D(frame)
        frameGridsRef.current.push(...grids)
        grids.forEach(grid => scene.add(grid))
        
        // Create frame axes
        const axes = drawFrameAxes3D(scene, frame)
        frameAxesRef.current.push(axes)
        
        // Draw frame edges
        const edges = drawFrame3D(scene, frame, framesToRender, selectedId)
        frameEdgesRef.current.push(edges)
      }
    }
  }, [])

  // Helper function to cleanup frame objects
  const cleanupFrames = useCallback((scene: THREE.Scene) => {
    // Remove frame grids
    frameGridsRef.current.forEach(grid => {
      scene.remove(grid)
      grid.dispose()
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
    
    // Remove frame edges
    frameEdgesRef.current.forEach(edges => {
      scene.remove(edges)
      edges.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          child.geometry.dispose()
          if (child.material instanceof THREE.Material) {
            child.material.dispose()
          }
        }
      })
    })
    frameEdgesRef.current = []
  }, [])

  // Update grid and axes when viewport grid step changes
  useEffect(() => {
    if (!sceneRef.current || !gridRef.current || !axesRef.current) return

    // Remove old grid and axes
    sceneRef.current.remove(gridRef.current)
    gridRef.current.dispose()
    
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
    const gridSize = Math.max(viewport.gridStep * 20, 20)
    const gridDivisions = Math.max(Math.floor(gridSize / viewport.gridStep), 10)
    const newGrid = createGrid3D(gridSize, gridDivisions, 0x888888)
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

  // Render drawing rectangle in 3D
  useEffect(() => {
    if (!sceneRef.current || !viewport.camera3D) return
    
    // Remove old drawing rectangle
    if (drawingRectRef.current) {
      sceneRef.current.remove(drawingRectRef.current)
      drawingRectRef.current.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          child.geometry.dispose()
          if (child.material instanceof THREE.Material) {
            child.material.dispose()
          }
        }
      })
      drawingRectRef.current = null
    }
    
    // Draw new rectangle if drawing
    if (isDrawing && drawingRect.start && drawingRect.end) {
      const group = new THREE.Group()
      
      // Find parent frame if drawing inside one
      const parentFrame = drawingRect.parentFrame
      
      // Convert rectangle corners to 3D world coordinates
      let corners3D: [number, number, number][]
      
      if (parentFrame) {
        // Drawing inside a frame - convert frame coordinates to world
        // Create rectangle corners in frame coordinates
        const [u1, v1] = drawingRect.start
        const [u2, v2] = drawingRect.end
        const minU = Math.min(u1, u2)
        const maxU = Math.max(u1, u2)
        const minV = Math.min(v1, v2)
        const maxV = Math.max(v1, v2)
        
        corners3D = [
          frameToParent3D([minU, maxV, 0], parentFrame),
          frameToParent3D([maxU, maxV, 0], parentFrame),
          frameToParent3D([maxU, minV, 0], parentFrame),
          frameToParent3D([minU, minV, 0], parentFrame),
        ]
      } else {
        // Drawing on background - convert 2D to 3D
        const [x1, y1] = drawingRect.start
        const [x2, y2] = drawingRect.end
        const minX = Math.min(x1, x2)
        const maxX = Math.max(x1, x2)
        const minY = Math.min(y1, y2)
        const maxY = Math.max(y1, y2)
        
        corners3D = [
          [minX, maxY, 0],
          [maxX, maxY, 0],
          [maxX, minY, 0],
          [minX, minY, 0],
        ]
      }
      
      // Draw rectangle edges
      const edges = [
        [0, 1], [1, 2], [2, 3], [3, 0] // Rectangle edges
      ]
      
      for (const [startIdx, endIdx] of edges) {
        const line = createLine3D([corners3D[startIdx], corners3D[endIdx]], 0x3b82f6, 2)
        group.add(line)
      }
      
      sceneRef.current.add(group)
      drawingRectRef.current = group
    }
    
    return () => {
      if (drawingRectRef.current && sceneRef.current) {
        sceneRef.current.remove(drawingRectRef.current)
        drawingRectRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry.dispose()
            if (child.material instanceof THREE.Material) {
              child.material.dispose()
            }
          }
        })
        drawingRectRef.current = null
      }
    }
  }, [isDrawing, drawingRect, viewport.camera3D, frames])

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
  }, [viewport.camera3D])

  // Render loop
  const render = useCallback(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) {
      return
    }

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
      if (e.button !== 0) return // Only handle left mouse button
      
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      
      // Handle drawing mode
      if (isDrawing) {
        handleDrawingMouseDown(x, y, canvasWidth, canvasHeight)
        return
      }
      
      // Select frame using ray casting
      if (onFrameSelected) {
        const selectedId = selectFrame3D(
          x,
          y,
          frames,
          viewport.camera3D,
          canvasWidth,
          canvasHeight
        )
        onFrameSelected(selectedId)
        
        // Check if clicking inside a frame for frame-level navigation
        if (selectedId) {
          draggingFrameIdRef.current = selectedId
        } else {
          draggingFrameIdRef.current = null
        }
      }
      
      // Calculate rotation center: 3D point under cursor
      // Use a simpler approach: intersect ray with plane at target distance
      // This keeps the rotation center at a consistent depth
      if (!draggingFrameIdRef.current && viewport.camera3D) {
        const ray = createRayFromScreen(
          [x, y, 0],
          viewport.camera3D,
          canvasWidth,
          canvasHeight
        )
        
        const target = viewport.camera3D.target
        const cameraPos = viewport.camera3D.position
        
        // Calculate distance from camera to target
        const targetDistance = Math.sqrt(
          (target[0] - cameraPos[0]) ** 2 +
          (target[1] - cameraPos[1]) ** 2 +
          (target[2] - cameraPos[2]) ** 2
        )
        
        if (targetDistance > 0.001) {
          // Intersect ray with plane at target distance along camera direction
          const cameraDir = [
            target[0] - cameraPos[0],
            target[1] - cameraPos[1],
            target[2] - cameraPos[2]
          ]
          const dirLength = Math.sqrt(
            cameraDir[0] ** 2 + cameraDir[1] ** 2 + cameraDir[2] ** 2
          )
          
          if (dirLength > 0.001) {
            const normalizedDir = [
              cameraDir[0] / dirLength,
              cameraDir[1] / dirLength,
              cameraDir[2] / dirLength
            ]
            
            // Plane: point on plane is at target distance along camera direction
            // Normal is camera direction
            const planePoint: [number, number, number] = [
              cameraPos[0] + normalizedDir[0] * targetDistance,
              cameraPos[1] + normalizedDir[1] * targetDistance,
              cameraPos[2] + normalizedDir[2] * targetDistance
            ]
            
            // Ray-plane intersection: (point - planePoint) . normal = 0
            // Ray: origin + t * direction
            const rayDir = ray.direction
            const denom = rayDir[0] * normalizedDir[0] +
                         rayDir[1] * normalizedDir[1] +
                         rayDir[2] * normalizedDir[2]
            
            if (Math.abs(denom) > 0.001) {
              const t = (
                (planePoint[0] - ray.origin[0]) * normalizedDir[0] +
                (planePoint[1] - ray.origin[1]) * normalizedDir[1] +
                (planePoint[2] - ray.origin[2]) * normalizedDir[2]
              ) / denom
              
              if (t > 0) {
                rotationCenterRef.current = [
                  ray.origin[0] + t * rayDir[0],
                  ray.origin[1] + t * rayDir[1],
                  ray.origin[2] + t * rayDir[2]
                ]
              } else {
                // Ray is behind camera, use target as fallback
                rotationCenterRef.current = target
              }
            } else {
              // Ray is parallel to plane, use target as fallback
              rotationCenterRef.current = target
            }
          } else {
            rotationCenterRef.current = target
          }
        } else {
          rotationCenterRef.current = target
        }
      }
      
      // Store initial camera state and mouse position when starting rotation
      if (!draggingFrameIdRef.current && viewport.camera3D && rotationCenterRef.current) {
        // Calculate where rotation center appears on screen
        // This will be used to adjust rotation calculation to prevent jump
        const currentCamera = viewport.camera3D
        const centerScreenPos = worldToScreen3D(
          rotationCenterRef.current,
          currentCamera,
          canvasWidth,
          canvasHeight
        )
        
        // Calculate offset from cursor to where rotation center appears
        const screenOffsetX = x - centerScreenPos[0]
        const screenOffsetY = y - centerScreenPos[1]
        
        // Convert screen offset to angle offset
        // This accounts for the difference between cursor position and rotation center position
        const fovRad = (currentCamera.fov * Math.PI) / 180
        const aspect = canvasWidth / canvasHeight
        const near = currentCamera.near
        
        const nearHeight = 2 * Math.tan(fovRad / 2) * near
        const nearWidth = nearHeight * aspect
        
        // Normalize offset to [-1, 1] range
        const normalizedOffsetX = (screenOffsetX / canvasWidth) * 2
        const normalizedOffsetY = -(screenOffsetY / canvasHeight) * 2 // Negative because screen Y increases downward
        
        // Calculate angle offset
        const angleOffsetX = Math.atan2(normalizedOffsetX * nearWidth / 2, near)
        const angleOffsetY = Math.atan2(normalizedOffsetY * nearHeight / 2, near)
        
        // Store initial camera state (no visual change - no jump on click)
        initialCameraStateRef.current = { ...currentCamera }
        initialMousePosRef.current = { x, y }
        initialAngleOffsetRef.current = [angleOffsetX, angleOffsetY]
      }
      
      isDraggingRef.current = true
      isPanningRef.current = true
      lastMousePosRef.current = { x, y }
    }

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      
      // Handle drawing mode
      if (isDrawing) {
        handleDrawingMouseMove(x, y, canvasWidth, canvasHeight)
        return
      }
      
      // Handle camera rotation (panning = rotating camera around cursor point)
      if (isPanningRef.current && isDraggingRef.current && lastMousePosRef.current && viewport.camera3D && onViewportChange) {
        if (!draggingFrameIdRef.current && rotationCenterRef.current && initialCameraStateRef.current && initialMousePosRef.current) {
          // Rotate camera around the point under cursor
          // Use initial camera state as baseline to prevent angle jumps
          // Drag right = rotate camera right (positive theta)
          // Drag down = rotate camera down (positive phi)
          
          // Calculate rotation from mouse movement
          // Use a simpler, more intuitive approach: convert pixel movement to angle
          // Use a sensitivity factor to make rotation feel natural
          const sensitivity = 0.005 // Adjust this to control rotation speed
          const pixelDx = x - initialMousePosRef.current.x
          const pixelDy = y - initialMousePosRef.current.y
          
          // Convert pixel movement directly to angle changes
          // This matches the visual movement on screen
          const angleDx = pixelDx * sensitivity
          const angleDy = pixelDy * sensitivity
          
          // Apply initial angle offset to account for screen position difference
          // This prevents the jump when starting rotation
          const adjustedAngleDx = angleDx + (initialAngleOffsetRef.current?.[0] || 0)
          const adjustedAngleDy = angleDy + (initialAngleOffsetRef.current?.[1] || 0)
          
          // Negate horizontal rotation to fix reversed direction
          // Use initial camera state as baseline
          const newCamera = rotateCameraAroundPoint(
            initialCameraStateRef.current,
            rotationCenterRef.current,
            -adjustedAngleDx,
            -adjustedAngleDy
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
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      
      // Handle drawing mode
      if (isDrawing) {
        handleDrawingMouseUp(x, y, canvasWidth, canvasHeight)
        if (onDrawingModeChange) {
          onDrawingModeChange(false)
        }
      }
      
      isDraggingRef.current = false
      isPanningRef.current = false
      lastMousePosRef.current = null
      initialMousePosRef.current = null
      draggingFrameIdRef.current = null
      rotationCenterRef.current = null
      initialCameraStateRef.current = null
      initialAngleOffsetRef.current = null
    }

    const handleWheel = (e: WheelEvent) => {
      if (!viewport.camera3D) return
      
      e.preventDefault()
      
      // Zoom by moving camera forward/backward (not changing FOV)
      // Positive deltaY = scroll down = move camera away (positive delta)
      // Negative deltaY = scroll up = move camera closer (negative delta)
      const zoomSpeed = 0.01 // Reduced from 0.1 for less aggressive zooming
      const delta = e.deltaY * zoomSpeed // Scroll down = positive = move away
      
      if (onViewportChange && viewport.camera3D) {
        const newCamera = zoomCameraDistance(viewport.camera3D, delta)
        onViewportChange({
          ...viewport,
          camera3D: newCamera
        })
      }
    }

    canvas.addEventListener('mousedown', handleMouseDown)
    canvas.addEventListener('mousemove', handleMouseMove)
    canvas.addEventListener('mouseup', handleMouseUp)
    canvas.addEventListener('wheel', handleWheel, { passive: false })
    
    return () => {
      canvas.removeEventListener('mousedown', handleMouseDown)
      canvas.removeEventListener('mousemove', handleMouseMove)
      canvas.removeEventListener('mouseup', handleMouseUp)
      canvas.removeEventListener('wheel', handleWheel)
    }
  }, [viewport, frames, isDrawing, onFrameSelected, onViewportChange, onDrawingModeChange, handleDrawingMouseDown, handleDrawingMouseMove, handleDrawingMouseUp])

  return (
    <div
      ref={containerRef}
      className="w-full h-full"
      style={{ width: width || '100%', height: height || '100%' }}
    />
  )
}

export default Canvas3D

