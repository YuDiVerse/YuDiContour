import * as THREE from 'three'
import type { CoordinateFrame, FormulaLabel, Point2D, Point3D, CameraState, ViewportState } from '../types'
import { isPoint3D } from '../types'
import { frameToParent3D, parentToFrame3D } from './frameTransforms'
import { subtract3D, magnitude3D } from './vector3D'

/**
 * Transform a 3D point from frame coordinates to world coordinates
 * Recursively transforms through all parent frames for nested frames
 */
function frameToWorld3DForFormula(point: Point3D, frame: CoordinateFrame, allFrames: CoordinateFrame[]): Point3D {
  // If this frame has a parent, transform through the parent first
  if (frame.parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === frame.parentFrameId)
    if (parentFrame) {
      // Transform point from this frame's coordinate system to parent's coordinate system
      const parentWorldPoint = frameToParent3D(point, frame)
      const parentFramePoint = parentToFrame3D(parentWorldPoint, parentFrame)
      // Recursively transform through parent
      return frameToWorld3DForFormula(parentFramePoint, parentFrame, allFrames)
    }
  }
  // No parent (or parent not found), transform directly to world coordinates
  return frameToParent3D(point, frame)
}

/**
 * Formula element for 3D rendering - contains formula and its projected screen position
 */
export interface Formula3DElement {
  formula: FormulaLabel
  screenPosition: Point2D
  size: number
}

/**
 * Get all formulas from frames that need to be rendered in 3D
 * Projects 3D positions to screen coordinates for HTML overlay positioning
 * @param frames All frames to check
 * @param camera Camera state for 3D projection
 * @param canvasWidth Canvas width in pixels
 * @param canvasHeight Canvas height in pixels
 * @param viewport Viewport state (for zoom calculations)
 * @param threeCamera Three.js camera for accurate projection
 * @returns Array of formula elements with screen positions
 */
export function getFrameFormulas3D(
  frames: CoordinateFrame[],
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number,
  viewport: ViewportState,
  threeCamera: THREE.PerspectiveCamera
): Formula3DElement[] {
  const elements: Formula3DElement[] = []
  
  // Process all frames
  for (const frame of frames) {
    if (!frame.formulas || frame.formulas.length === 0) {
      continue
    }
    
    // Only render formulas from frames in 3D mode
    if (frame.mode !== '3d') {
      continue
    }
    
    // Calculate effective font size based on zoom levels
    const mainZoom = viewport.zoom
    const frameZoom = frame.viewport.zoom
    
    frame.formulas.forEach((formula) => {
      try {
        // Transform formula position to world coordinates first
        let worldPos: Point3D
        if (isPoint3D(formula.position)) {
          worldPos = frameToWorld3DForFormula(formula.position, frame, frames)
        } else {
          // 2D position in 3D mode: project to frame plane (z=0)
          const position3D: Point3D = [formula.position[0], formula.position[1], 0]
          worldPos = frameToWorld3DForFormula(position3D, frame, frames)
        }
        
        // Calculate distance from camera to formula position for size scaling
        const cameraToPoint = subtract3D(worldPos, camera.position)
        const distance = magnitude3D(cameraToPoint)
        
        // Project to screen using Three.js camera
        const worldVector = new THREE.Vector3(worldPos[0], worldPos[1], worldPos[2])
        worldVector.project(threeCamera)
        
        // Check if formula is visible (in front of camera and within view frustum)
        // worldVector.z is in normalized device coordinates: -1 (near) to 1 (far)
        // Values outside this range or behind camera should be skipped
        if (worldVector.z < -1 || worldVector.z > 1) {
          // Behind camera or outside view frustum
          return
        }
        
        // Convert from normalized device coordinates [-1, 1] to screen pixels
        const screenPos: Point2D = [
          (worldVector.x * 0.5 + 0.5) * canvasWidth,
          (worldVector.y * -0.5 + 0.5) * canvasHeight  // Flip Y axis
        ]
        
        // Calculate base font size - respect user-specified size
        const baseSize = formula.size || 2  // Default size is 2px if not specified
        
        // Apply zoom scaling (square root to prevent excessive growth)
        const combinedZoom = mainZoom * frameZoom
        const zoomFactor = Math.sqrt(combinedZoom)
        const zoomedSize = baseSize * zoomFactor
        
        // Scale font size based on distance from camera
        // Use distance from camera to target as reference distance for consistent scaling
        const cameraToTarget = subtract3D(camera.target, camera.position)
        const referenceDistance = magnitude3D(cameraToTarget)
        
        // If reference distance is too small or zero, use a reasonable default
        const effectiveReferenceDistance = referenceDistance > 0.1 ? referenceDistance : 5.0
        
        // Calculate scale factor: closer objects appear larger
        // At reference distance, scale is 1.0
        // At 2x reference distance, scale is 0.5
        // At 0.5x reference distance, scale is 2.0
        // Prevent division by zero and extreme values
        const safeDistance = Math.max(distance, effectiveReferenceDistance * 0.01)
        const distanceScale = effectiveReferenceDistance / safeDistance
        
        // Apply distance scaling to zoomed size
        // The size should scale with distance: closer = larger, farther = smaller
        // No minimum clamp - if far enough, text becomes invisible (which is fine)
        const effectiveSize = Math.min(96, zoomedSize * distanceScale)  // Only clamp maximum to 96px
        
        elements.push({
          formula,
          screenPosition: screenPos,
          size: effectiveSize,
        })
      } catch (error) {
        // If transformation fails, skip this formula
        console.warn('[getFrameFormulas3D] Failed to transform formula:', formula, error)
      }
    })
  }
  
  return elements
}

