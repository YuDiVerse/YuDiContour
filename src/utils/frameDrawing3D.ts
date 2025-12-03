import * as THREE from 'three'
import type { CoordinateFrame, Point3D } from '../types'
import { point2DTo3D } from './modeCompatibility'
import { createLine3D } from './rendering3D'

/**
 * Draw 3D frame boundaries (parallelepiped defined by base vectors)
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param _allFrames All frames (for nested frame support - not used yet)
 * @param selectedFrameId ID of selected frame (for highlighting)
 * @returns Group containing frame edges (so it can be removed later)
 */
export function drawFrame3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  _allFrames: CoordinateFrame[],
  selectedFrameId: string | null = null
): THREE.Group {
  const group = new THREE.Group()
  
  // Get 3D base vectors
  const baseI: Point3D = point2DTo3D(frame.baseI, 0)
  const baseJ: Point3D = point2DTo3D(frame.baseJ, 0)
  const baseK = frame.baseK || [0, 0, 1]
  
  // Get origin
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  // Calculate frame bounds in frame coordinates
  // For now, use a default size (will be improved in later phases)
  const frameSize = 1.0 // Size in frame coordinates
  
  // Calculate 8 vertices of the parallelepiped
  const vertices: Point3D[] = []
  for (let i = 0; i <= 1; i++) {
    for (let j = 0; j <= 1; j++) {
      for (let k = 0; k <= 1; k++) {
        const u = (i - 0.5) * frameSize
        const v = (j - 0.5) * frameSize
        const w = (k - 0.5) * frameSize
        
        // Transform to world coordinates
        const x = origin[0] + u * baseI[0] + v * baseJ[0] + w * baseK[0]
        const y = origin[1] + u * baseI[1] + v * baseJ[1] + w * baseK[1]
        const z = origin[2] + u * baseI[2] + v * baseJ[2] + w * baseK[2]
        
        vertices.push([x, y, z])
      }
    }
  }
  
  // Define edges of the parallelepiped (12 edges)
  const edges = [
    // Bottom face (z = -frameSize/2)
    [0, 1], [1, 3], [3, 2], [2, 0],
    // Top face (z = frameSize/2)
    [4, 5], [5, 7], [7, 6], [6, 4],
    // Vertical edges
    [0, 4], [1, 5], [2, 6], [3, 7]
  ]
  
  // Determine color based on selection
  const isSelected = frame.id === selectedFrameId
  const edgeColor = isSelected ? 0xffff00 : 0x888888 // Yellow if selected, gray otherwise
  const lineWidth = isSelected ? 2 : 1
  
  // Draw edges
  for (const [startIdx, endIdx] of edges) {
    const start = vertices[startIdx]
    const end = vertices[endIdx]
    const line = createLine3D([start, end], edgeColor, lineWidth)
    group.add(line)
  }
  
  scene.add(group)
  return group
}

