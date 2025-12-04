import type { CoordinateFrame, Point3D, CameraState } from '../types'
import { createRayFromScreen, intersectRayWithPlane, distanceToCamera } from './rayCasting3D'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'
import { magnitude3D } from './vector3D'

/**
 * Select frame at screen position using ray casting on grid planes
 * Checks intersection with the three grid planes spanned by base vector pairs
 * @param screenX Screen X coordinate
 * @param screenY Screen Y coordinate
 * @param frames All frames
 * @param camera Camera state
 * @param canvasWidth Canvas width
 * @param canvasHeight Canvas height
 * @returns Selected frame ID or null
 */
export function selectFrame3D(
  screenX: number,
  screenY: number,
  frames: CoordinateFrame[],
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): string | null {
  // Create ray from camera through screen point
  const ray = createRayFromScreen([screenX, screenY, 0], camera, canvasWidth, canvasHeight)
  
  let closestFrame: CoordinateFrame | null = null
  let closestDistance = Infinity
  
  // Check each 3D frame
  for (const frame of frames) {
    if (frame.mode !== '3d') continue
    
    // Get 3D base vectors and origin
    const { i: baseI, j: baseJ, k: baseK } = getBaseVectors3D(frame)
    const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
    
    // Calculate grid range (same as in createFrameGrid3D)
    const iMag = magnitude3D(baseI)
    const jMag = magnitude3D(baseJ)
    const kMag = magnitude3D(baseK)
    const maxMag = Math.max(iMag, jMag, kMag)
    const gridRange = Math.max(3, Math.min(10, Math.ceil(maxMag * 2)))
    
    // Check intersection with each of the three grid planes
    // Grid 1: baseI x baseJ
    const intersection1 = intersectRayWithPlane(ray.origin, ray.direction, origin, baseI, baseJ, gridRange)
    // Grid 2: baseI x baseK
    const intersection2 = intersectRayWithPlane(ray.origin, ray.direction, origin, baseI, baseK, gridRange)
    // Grid 3: baseJ x baseK
    const intersection3 = intersectRayWithPlane(ray.origin, ray.direction, origin, baseJ, baseK, gridRange)
    
    // Find closest intersection among the three planes
    let closestIntersection: Point3D | null = null
    let minDist = Infinity
    
    for (const intersection of [intersection1, intersection2, intersection3]) {
      if (intersection) {
        const distance = distanceToCamera(intersection, camera)
        if (distance < minDist) {
          minDist = distance
          closestIntersection = intersection
        }
      }
    }
    
    if (closestIntersection && minDist < closestDistance) {
      closestDistance = minDist
      closestFrame = frame
    }
  }
  
  return closestFrame?.id || null
}

