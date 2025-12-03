import type { CoordinateFrame, Point3D, CameraState } from '../types'
import { createRayFromScreen, intersectRayWithParallelepiped, distanceToCamera } from './rayCasting3D'
import { point2DTo3D } from './modeCompatibility'

/**
 * Calculate 8 vertices of a frame's parallelepiped
 */
export function getFrameVertices(frame: CoordinateFrame): Point3D[] {
  const baseI: Point3D = point2DTo3D(frame.baseI, 0)
  const baseJ: Point3D = point2DTo3D(frame.baseJ, 0)
  const baseK = frame.baseK || [0, 0, 1]
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  // Use frame bounds to determine size
  const frameSize = 1.0 // Default size (will be improved)
  
  const vertices: Point3D[] = []
  for (let i = 0; i <= 1; i++) {
    for (let j = 0; j <= 1; j++) {
      for (let k = 0; k <= 1; k++) {
        const u = (i - 0.5) * frameSize
        const v = (j - 0.5) * frameSize
        const w = (k - 0.5) * frameSize
        
        const x = origin[0] + u * baseI[0] + v * baseJ[0] + w * baseK[0]
        const y = origin[1] + u * baseI[1] + v * baseJ[1] + w * baseK[1]
        const z = origin[2] + u * baseI[2] + v * baseJ[2] + w * baseK[2]
        
        vertices.push([x, y, z])
      }
    }
  }
  
  return vertices
}

/**
 * Select frame at screen position using ray casting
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
    
    const vertices = getFrameVertices(frame)
    const intersection = intersectRayWithParallelepiped(ray.origin, ray.direction, vertices)
    
    if (intersection) {
      const distance = distanceToCamera(intersection, camera)
      if (distance < closestDistance) {
        closestDistance = distance
        closestFrame = frame
      }
    }
  }
  
  return closestFrame?.id || null
}

