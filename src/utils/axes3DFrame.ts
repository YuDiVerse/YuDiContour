import * as THREE from 'three'
import type { CoordinateFrame, Point3D } from '../types'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'
import { createArrow3D } from './rendering3D'

/**
 * Draw 3D axes for a frame based on its coordinate system
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param length Optional axis length (default: based on base vector magnitudes)
 * @returns Group containing the axes (so it can be removed later)
 */
export function drawFrameAxes3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  length?: number
): THREE.Group {
  const group = new THREE.Group()
  
  // Get 3D base vectors (using baseI3D/baseJ3D if available)
  const { i: baseI, j: baseJ, k: baseK } = getBaseVectors3D(frame)
  
  // Get origin
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  // Calculate base vector magnitudes
  const iMag = Math.sqrt(baseI[0] ** 2 + baseI[1] ** 2 + baseI[2] ** 2)
  const jMag = Math.sqrt(baseJ[0] ** 2 + baseJ[1] ** 2 + baseJ[2] ** 2)
  const kMag = Math.sqrt(baseK[0] ** 2 + baseK[1] ** 2 + baseK[2] ** 2)
  
  // If a fixed length is provided, use it for all axes
  // Otherwise, each axis should be drawn at its actual base vector magnitude
  // to match the grid spacing (grid lines are at integer intervals of base vectors)
  const useFixedLength = length !== undefined
  
  // Calculate end points for each axis
  // Each arrow should represent the actual base vector (or scaled version if length is provided)
  // Handle zero-magnitude vectors by using a default direction
  const iEnd: Point3D = useFixedLength && iMag > 1e-10
    ? [
        origin[0] + baseI[0] * (length / iMag),
        origin[1] + baseI[1] * (length / iMag),
        origin[2] + baseI[2] * (length / iMag)
      ]
    : [
        origin[0] + baseI[0],
        origin[1] + baseI[1],
        origin[2] + baseI[2]
      ]
  
  const jEnd: Point3D = useFixedLength && jMag > 1e-10
    ? [
        origin[0] + baseJ[0] * (length / jMag),
        origin[1] + baseJ[1] * (length / jMag),
        origin[2] + baseJ[2] * (length / jMag)
      ]
    : [
        origin[0] + baseJ[0],
        origin[1] + baseJ[1],
        origin[2] + baseJ[2]
      ]
  
  const kEnd: Point3D = useFixedLength && kMag > 1e-10
    ? [
        origin[0] + baseK[0] * (length / kMag),
        origin[1] + baseK[1] * (length / kMag),
        origin[2] + baseK[2] * (length / kMag)
      ]
    : [
        origin[0] + baseK[0],
        origin[1] + baseK[1],
        origin[2] + baseK[2]
      ]
  
  // Create arrows for each axis (bolder for better visibility)
  // Note: Using small thickness because cylinders appear much thicker than lines
  // X-axis (baseI) - red
  const xAxis = createArrow3D(origin, iEnd, 0xff0000, 0.008)
  group.add(xAxis)
  
  // Y-axis (baseJ) - green
  const yAxis = createArrow3D(origin, jEnd, 0x00ff00, 0.008)
  group.add(yAxis)
  
  // Z-axis (baseK) - blue
  const zAxis = createArrow3D(origin, kEnd, 0x0000ff, 0.008)
  group.add(zAxis)
  
  scene.add(group)
  return group
}

