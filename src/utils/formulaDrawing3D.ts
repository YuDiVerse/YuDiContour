import type { CoordinateFrame, FormulaLabel, Point2D, Point3D, CameraState, ViewportState } from '../types'
import { isPoint3D } from '../types'
import { apply } from '../core/math/affine'
import { frameToWorld } from './frameSpace'
import { perspectiveCamera } from '../core/math/camera'
import { distance as distanceBetween } from '../core/math/vec'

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
 * @returns Array of formula elements with screen positions
 */
export function getFrameFormulas3D(
  frames: CoordinateFrame[],
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number,
  viewport: ViewportState
): Formula3DElement[] {
  const elements: Formula3DElement[] = []
  const view = perspectiveCamera(camera, { width: canvasWidth, height: canvasHeight })
  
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
    
    const toWorld = frameToWorld(frame, frames)

    frame.formulas.forEach((formula) => {
      try {
        // Transform formula position to world coordinates first
        // A 2D position lies in the plane of the frame (z = 0)
        const { position } = formula
        const position3D: Point3D = isPoint3D(position) ? position : [position[0], position[1], 0]
        const worldPos = apply(toWorld, position3D)
        
        // Calculate distance from camera to formula position for size scaling
        const distance = distanceBetween(worldPos, camera.position)
        
        // Skip what is behind the camera, too near or too far
        const projected = view.project(worldPos)
        if (!projected || projected.depth < -1 || projected.depth > 1) return
        const screenPos: Point2D = [projected.x, projected.y]
        
        // Calculate base font size - respect user-specified size
        const baseSize = formula.size || 2  // Default size is 2px if not specified
        
        // Apply zoom scaling (square root to prevent excessive growth)
        const combinedZoom = mainZoom * frameZoom
        const zoomFactor = Math.sqrt(combinedZoom)
        const zoomedSize = baseSize * zoomFactor
        
        // Scale font size based on distance from camera
        // Use distance from camera to target as reference distance for consistent scaling
        const referenceDistance = distanceBetween(camera.target, camera.position)
        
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

