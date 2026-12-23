import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { createOriginMarker, createBaseVectorPreview } from '../utils/drawingVisualFeedback'
import type { ViewportState, CoordinateFrame, Point2D, Point3D } from '../types'

interface DrawingStateData {
  state: 'idle' | 'selectingOrigin' | 'definingBaseVector'
  origin: Point3D | null
  originScreen: Point2D | null
  currentPoint: Point3D | null
  currentPointScreen: Point2D | null
  parentFrame: CoordinateFrame | null
}

interface UseCanvas3DDrawingFeedbackProps {
  sceneRef: React.RefObject<THREE.Scene | null>
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  isDrawing: boolean
  drawingState: DrawingStateData
  viewport: ViewportState
}

export function useCanvas3DDrawingFeedback({
  sceneRef,
  canvasRef,
  isDrawing,
  drawingState,
  viewport,
}: UseCanvas3DDrawingFeedbackProps) {
  const drawingFeedbackRef = useRef<THREE.Group | null>(null)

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
      if (drawingState.origin) {
        const originMarker = createOriginMarker(
          drawingState.origin,
          drawingState.parentFrame,
          viewport.camera3D,
          canvasHeight
        )
        group.add(originMarker)
      }
      
      // Show base vector preview if in definingBaseVector state
      if (drawingState.state === 'definingBaseVector' && drawingState.currentPoint && drawingState.origin) {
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
  }, [isDrawing, drawingState, viewport.camera3D, sceneRef, canvasRef])
}

