import { useEffect, useRef, useCallback } from 'react'
import * as THREE from 'three'
import { getPixelRatio, updateCameraFromState } from '../utils/renderer3D'
import { createGrid3D, updateGridPosition } from '../utils/grid3D'
import { createDetailedAxes3D } from '../utils/axes3D'
import { createFrameGrid3D } from '../utils/grid3DFrame'
import { drawFrameAxes3D } from '../utils/axes3DFrame'
import { drawFrameVectors3D } from '../utils/vectorDrawing3D'
import { drawFrameDeterminantFills3D } from '../utils/determinantDrawing3D'
import { drawFrameSurfaces3D } from '../utils/surfaceDrawing3D'
import { drawFrameImplicitSurfaces3D } from '../utils/implicitDrawing3D'
import { drawFrameParametricCurves3D } from '../utils/parametricDrawing3D'
import { getFrameFormulas3D, type Formula3DElement } from '../utils/formulaDrawing3D'
import type { ViewportState, CoordinateFrame } from '../types'

interface UseCanvas3DRenderingProps {
  rendererRef: React.RefObject<THREE.WebGLRenderer | null>
  sceneRef: React.RefObject<THREE.Scene | null>
  cameraRef: React.RefObject<THREE.PerspectiveCamera | null>
  gridRef: React.RefObject<THREE.Group | null>
  axesRef: React.RefObject<THREE.Group | null>
  frameGridsRef: React.RefObject<THREE.Group[]>
  frameAxesRef: React.RefObject<THREE.Group[]>
  frameVectorsRef: React.RefObject<THREE.Group[]>
  frameDeterminantFillsRef: React.RefObject<THREE.Group[]>
  frameSurfacesRef: React.RefObject<THREE.Group[]>
  hoveredFrameIdRef: React.RefObject<string | null>
  viewport: ViewportState
  frames: CoordinateFrame[]
  selectedFrameId: string | null
  width?: number
  height?: number
  containerRef: React.RefObject<HTMLDivElement | null>
  setFormulaElements: (elements: Formula3DElement[]) => void
}

export function useCanvas3DRendering({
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
}: UseCanvas3DRenderingProps) {
  const animationFrameRef = useRef<number | null>(null)
  const updateFormulasRef = useRef<() => void>(() => {})

  // Helper function to cleanup frame objects
  const cleanupFrames = useCallback((scene: THREE.Scene) => {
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
  }, [frameGridsRef, frameAxesRef, frameVectorsRef, frameDeterminantFillsRef, frameSurfacesRef])

  // Helper function to render frames
  const renderFrames = useCallback((scene: THREE.Scene, framesToRender: CoordinateFrame[], selectedId: string | null) => {
    cleanupFrames(scene)
    
    for (const frame of framesToRender) {
      if (frame.mode === '3d') {
        const grids = createFrameGrid3D(frame, selectedId, hoveredFrameIdRef.current)
        frameGridsRef.current.push(...grids)
        grids.forEach(grid => scene.add(grid))
        
        const axes = drawFrameAxes3D(scene, frame)
        frameAxesRef.current.push(axes)
        
        if (viewport.camera3D) {
          const vectors = drawFrameVectors3D(scene, frame, viewport.camera3D, framesToRender)
          frameVectorsRef.current.push(vectors)
          
          const determinantFills = drawFrameDeterminantFills3D(scene, frame, viewport.camera3D, framesToRender)
          frameDeterminantFillsRef.current.push(determinantFills)
          
          const surfaces = drawFrameSurfaces3D(scene, frame, viewport.camera3D, framesToRender)
          frameSurfacesRef.current.push(surfaces)
          
          const implicitSurfaces = drawFrameImplicitSurfaces3D(scene, frame, viewport.camera3D, framesToRender)
          frameSurfacesRef.current.push(implicitSurfaces)
          
          drawFrameParametricCurves3D(scene, frame, viewport.camera3D, framesToRender)
        }
      }
    }
  }, [viewport.camera3D, cleanupFrames, hoveredFrameIdRef, frameGridsRef, frameAxesRef, frameVectorsRef, frameDeterminantFillsRef, frameSurfacesRef])

  // Update frames when frames or selectedFrameId changes
  useEffect(() => {
    if (!sceneRef.current) return
    renderFrames(sceneRef.current, frames, selectedFrameId)
  }, [frames, selectedFrameId, renderFrames, sceneRef])

  // Update 3D formula elements in render loop to keep them in sync with camera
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

      const threeCamera = cameraRef.current
      if (!threeCamera) {
        setFormulaElements([])
        return
      }

      const elements = getFrameFormulas3D(frames, viewport.camera3D, canvasWidth, canvasHeight, viewport, threeCamera)
      setFormulaElements(elements)
    }
  }, [viewport, frames, width, height, containerRef, cameraRef, setFormulaElements])

  // Update camera from viewport camera state
  useEffect(() => {
    if (!cameraRef.current || !viewport.camera3D) return
    
    updateCameraFromState(cameraRef.current, viewport.camera3D)
    
    if (gridRef.current && viewport.camera3D) {
      const cameraPos = new THREE.Vector3(
        viewport.camera3D.position[0],
        viewport.camera3D.position[1],
        viewport.camera3D.position[2]
      )
      updateGridPosition(gridRef.current, cameraPos)
    }
  }, [viewport.camera3D, cameraRef, gridRef])

  // Update grid and axes when viewport grid step changes
  useEffect(() => {
    if (!sceneRef.current || !gridRef.current || !axesRef.current) return

    sceneRef.current.remove(gridRef.current)
    gridRef.current.traverse((child: THREE.Object3D) => {
      if (child instanceof THREE.LineSegments) {
        child.geometry.dispose()
        if (child.material instanceof THREE.Material) {
          child.material.dispose()
        }
      }
    })
    
    sceneRef.current.remove(axesRef.current)
    axesRef.current.traverse((child: THREE.Object3D) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        child.geometry.dispose()
        if (child.material instanceof THREE.Material) {
          child.material.dispose()
        }
      }
    })

    const gridSize = Math.max(viewport.gridStep * 50, 100)
    const gridDivisions = Math.max(Math.floor(gridSize / viewport.gridStep), 50)
    const horizonDistance = gridSize * 0.3
    const newGrid = createGrid3D(gridSize, gridDivisions, 0x888888, horizonDistance)
    
    if (viewport.camera3D) {
      const cameraPos = new THREE.Vector3(
        viewport.camera3D.position[0],
        viewport.camera3D.position[1],
        viewport.camera3D.position[2]
      )
      updateGridPosition(newGrid, cameraPos)
    }
    sceneRef.current.add(newGrid)
    // Update ref by replacing the object
    if (gridRef.current) {
      // Remove old grid from scene
      sceneRef.current.remove(gridRef.current)
    }
    gridRef.current = newGrid

    const axesLength = Math.max(viewport.gridStep * 5, 5)
    const newAxes = createDetailedAxes3D(sceneRef.current, axesLength)
    // Update ref by replacing the object
    if (axesRef.current) {
      // Remove old axes from scene
      sceneRef.current.remove(axesRef.current)
    }
    axesRef.current = newAxes
  }, [viewport.gridStep, sceneRef, gridRef, axesRef, viewport.camera3D])

  // Handle resize
  useEffect(() => {
    if (!containerRef.current || !rendererRef.current || !cameraRef.current) return

    const updateSize = () => {
      const rect = containerRef.current!.getBoundingClientRect()
      const canvasWidth = width || rect.width || 800
      const canvasHeight = height || rect.height || 600

      if (rendererRef.current && cameraRef.current) {
        // The page zoom changes the pixel ratio
        rendererRef.current.setPixelRatio(getPixelRatio())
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
  }, [width, height, containerRef, rendererRef, cameraRef])

  // Render loop
  const render = useCallback(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) {
      return
    }

    updateFormulasRef.current()

    rendererRef.current.render(sceneRef.current, cameraRef.current)

    animationFrameRef.current = requestAnimationFrame(render)
  }, [rendererRef, sceneRef, cameraRef])

  // Start render loop
  useEffect(() => {
    render()
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [render])

  return { renderFrames }
}

