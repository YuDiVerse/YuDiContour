import * as THREE from 'three'
import type { CoordinateFrame, Vector, Point3D, CameraState } from '../types'
import { isPoint3D, isVector3D } from '../types'
import { createArrow3D } from './rendering3D'
import { apply } from '../core/math/affine'
import { frameToWorld } from './frameSpace'

/**
 * Draw 3D vectors defined in a frame
 * Vectors are drawn in frame coordinates and transformed to world coordinates
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param _camera Camera state (for future use, e.g., LOD)
 * @param allFrames All frames (for nested frame support)
 * @returns Group containing all vector arrows (so they can be removed later)
 */
export function drawFrameVectors3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  _camera: CameraState,
  allFrames: CoordinateFrame[] = []
): THREE.Group {
  const group = new THREE.Group()
  
  if (!frame.vectors || frame.vectors.length === 0) {
    return group
  }
  
  // Only render vectors in 3D mode
  if (frame.mode !== '3d') {
    return group
  }
  
  const toWorld = frameToWorld(frame, allFrames)

  // Draw each vector as a 3D arrow
  frame.vectors.forEach((vector: Vector) => {
    // Skip 2D vectors (they should be handled by 2D rendering)
    if (!isVector3D(vector)) {
      return
    }
    
    // Ensure both start and end are 3D
    const start3D: Point3D = isPoint3D(vector.start) ? vector.start : [vector.start[0], vector.start[1], 0]
    const end3D: Point3D = isPoint3D(vector.end) ? vector.end : [vector.end[0], vector.end[1], 0]
    
    // Transform from frame coordinates to world coordinates
    const startWorld = apply(toWorld, start3D)
    const endWorld = apply(toWorld, end3D)
    
    // Calculate arrow thickness based on vector magnitude
    // Note: Cylinders appear much thicker than lines, so we use very small values
    const dx = end3D[0] - start3D[0]
    const dy = end3D[1] - start3D[1]
    const dz = end3D[2] - start3D[2]
    const magnitude = Math.sqrt(dx * dx + dy * dy + dz * dz)
    
    // Scale arrow thickness based on magnitude (min 0.005, max 0.01)
    // For very small vectors, use fixed thickness; for larger vectors, scale proportionally
    // Using very small values because cylinders appear much thicker than lines
    const baseThickness = 0.006
    const thickness = magnitude < 0.1 
      ? baseThickness 
      : Math.min(0.01, Math.max(0.005, baseThickness * (1 + magnitude * 0.02)))
    
    // Create 3D arrow
    const arrow = createArrow3D(startWorld, endWorld, vector.color, thickness)
    group.add(arrow)
  })
  
  scene.add(group)
  return group
}

