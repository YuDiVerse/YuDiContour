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

interface Canvas3DProps {
  viewport: ViewportState
  onViewportChange?: (viewport: ViewportState) => void
  width?: number
  height?: number
  frames?: CoordinateFrame[]
  selectedFrameId?: string | null
  onFrameSelected?: (frameId: string | null) => void
}

function Canvas3D({
  viewport,
  width,
  height,
  frames = [],
  selectedFrameId = null,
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

  return (
    <div
      ref={containerRef}
      className="w-full h-full"
      style={{ width: width || '100%', height: height || '100%' }}
    />
  )
}

export default Canvas3D

