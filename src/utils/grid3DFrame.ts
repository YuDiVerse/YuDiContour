import * as THREE from 'three'
import type { CoordinateFrame, Point3D } from '../types'
import { point2DTo3D } from './modeCompatibility'

/**
 * Create 3D grid helpers for a frame based on its base vectors
 * @param frame The coordinate frame
 * @returns Array of GridHelper objects (one for each plane: XY, XZ, YZ)
 */
export function createFrameGrid3D(frame: CoordinateFrame): THREE.GridHelper[] {
  const grids: THREE.GridHelper[] = []
  
  // Get 3D base vectors
  const baseI: Point3D = point2DTo3D(frame.baseI, 0)
  const baseJ: Point3D = point2DTo3D(frame.baseJ, 0)
  const baseK = frame.baseK || [0, 0, 1]
  
  // Get origin
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  // Calculate grid size based on base vector magnitudes
  const iMag = Math.sqrt(baseI[0] ** 2 + baseI[1] ** 2 + baseI[2] ** 2)
  const jMag = Math.sqrt(baseJ[0] ** 2 + baseJ[1] ** 2 + baseJ[2] ** 2)
  const kMag = Math.sqrt(baseK[0] ** 2 + baseK[1] ** 2 + baseK[2] ** 2)
  
  const gridSize = Math.max(iMag, jMag, kMag) * 2
  const divisions = 10
  
  // Create grid on XY plane (spanned by baseI and baseJ)
  const gridXY = new THREE.GridHelper(gridSize, divisions, 0x888888, 0x888888)
  // Transform grid to align with baseI and baseJ
  // This is simplified - full implementation would properly orient the grid
  gridXY.position.set(origin[0], origin[1], origin[2])
  grids.push(gridXY)
  
  // Create grid on XZ plane (spanned by baseI and baseK)
  const gridXZ = new THREE.GridHelper(gridSize, divisions, 0x666666, 0x666666)
  gridXZ.position.set(origin[0], origin[1], origin[2])
  // Rotate to align with XZ plane
  gridXZ.rotation.x = Math.PI / 2
  grids.push(gridXZ)
  
  // Create grid on YZ plane (spanned by baseJ and baseK)
  const gridYZ = new THREE.GridHelper(gridSize, divisions, 0x777777, 0x777777)
  gridYZ.position.set(origin[0], origin[1], origin[2])
  // Rotate to align with YZ plane
  gridYZ.rotation.z = Math.PI / 2
  grids.push(gridYZ)
  
  return grids
}

