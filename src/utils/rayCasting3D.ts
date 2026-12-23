import type { Point3D, CameraState } from '../types'
import { add3D, cross3D, dot3D, magnitude3D, normalize3D, scale3D, subtract3D } from './vector3D'

/**
 * Create a ray from camera through screen point
 * @param screenPoint Screen coordinates [x, y]
 * @param camera Camera state
 * @param canvasWidth Canvas width
 * @param canvasHeight Canvas height
 * @returns Ray origin and direction
 */
export function createRayFromScreen(
  screenPoint: Point3D,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): { origin: Point3D; direction: Point3D } {
  // Convert screen point to normalized device coordinates (-1 to 1)
  const x = (screenPoint[0] / canvasWidth) * 2 - 1
  const y = -(screenPoint[1] / canvasHeight) * 2 + 1
  
  // For perspective projection, create ray from camera position
  // through the point on the near plane
  // Calculate camera direction and right vectors
  const forward = normalize3D(subtract3D(camera.target, camera.position))
  const right = normalize3D(cross3D(forward, camera.up))
  const cameraUp = normalize3D(cross3D(right, forward))
  
  // Calculate FOV and aspect ratio
  const fov = (camera.fov * Math.PI) / 180
  const aspect = canvasWidth / canvasHeight
  const near = camera.near
  
  // Calculate point on near plane
  const nearHeight = 2 * Math.tan(fov / 2) * near
  const nearWidth = nearHeight * aspect
  
  // From the camera to the point on the near plane
  const toNearPoint = add3D(
    add3D(scale3D(right, x * nearWidth / 2), scale3D(cameraUp, y * nearHeight / 2)),
    scale3D(forward, near)
  )
  
  return {
    origin: camera.position,
    direction: normalize3D(toNearPoint)
  }
}

/**
 * Intersect ray with a parallelepiped (box defined by 8 vertices)
 * @param rayOrigin Ray origin
 * @param rayDirection Ray direction
 * @param vertices 8 vertices of the parallelepiped
 * @returns Intersection point if found, null otherwise
 */
export function intersectRayWithParallelepiped(
  rayOrigin: Point3D,
  rayDirection: Point3D,
  vertices: Point3D[]
): Point3D | null {
  if (vertices.length !== 8) {
    return null
  }
  
  // Use a simplified approach: intersect with bounding box
  // Calculate bounding box of parallelepiped
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  
  for (const v of vertices) {
    minX = Math.min(minX, v[0])
    minY = Math.min(minY, v[1])
    minZ = Math.min(minZ, v[2])
    maxX = Math.max(maxX, v[0])
    maxY = Math.max(maxY, v[1])
    maxZ = Math.max(maxZ, v[2])
  }
  
  // Ray-box intersection using slab method
  const invDirX = 1 / rayDirection[0]
  const invDirY = 1 / rayDirection[1]
  const invDirZ = 1 / rayDirection[2]
  
  const t1 = (minX - rayOrigin[0]) * invDirX
  const t2 = (maxX - rayOrigin[0]) * invDirX
  const t3 = (minY - rayOrigin[1]) * invDirY
  const t4 = (maxY - rayOrigin[1]) * invDirY
  const t5 = (minZ - rayOrigin[2]) * invDirZ
  const t6 = (maxZ - rayOrigin[2]) * invDirZ
  
  const tMin = Math.max(
    Math.min(t1, t2),
    Math.min(t3, t4),
    Math.min(t5, t6)
  )
  const tMax = Math.min(
    Math.max(t1, t2),
    Math.max(t3, t4),
    Math.max(t5, t6)
  )
  
  if (tMax < 0 || tMin > tMax) {
    return null
  }
  
  const t = tMin > 0 ? tMin : tMax
  if (t < 0) {
    return null
  }
  
  return [
    rayOrigin[0] + rayDirection[0] * t,
    rayOrigin[1] + rayDirection[1] * t,
    rayOrigin[2] + rayDirection[2] * t
  ]
}

/**
 * Calculate distance from camera to intersection point
 * Used for selecting closest frame when overlapping
 */
export function distanceToCamera(intersection: Point3D, camera: CameraState): number {
  const dx = intersection[0] - camera.position[0]
  const dy = intersection[1] - camera.position[1]
  const dz = intersection[2] - camera.position[2]
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

/**
 * Intersect ray with a plane defined by a point and two direction vectors
 * @param rayOrigin Ray origin
 * @param rayDirection Ray direction
 * @param planePoint Point on the plane
 * @param vec1 First direction vector on the plane
 * @param vec2 Second direction vector on the plane
 * @param planeSize Size of the plane to check (radius from origin)
 * @returns Intersection point if found within plane bounds, null otherwise
 */
export function intersectRayWithPlane(
  rayOrigin: Point3D,
  rayDirection: Point3D,
  planePoint: Point3D,
  vec1: Point3D,
  vec2: Point3D,
  planeSize: number = 5
): Point3D | null {
  // Calculate plane normal using cross product
  const normal = normalize3D(cross3D(vec1, vec2))
  
  // Check if ray is parallel to plane
  const denom = dot3D(normal, rayDirection)
  if (Math.abs(denom) < 1e-6) {
    return null // Ray is parallel to plane
  }
  
  const t = dot3D(subtract3D(planePoint, rayOrigin), normal) / denom
  
  if (t < 0) {
    return null // Intersection is behind ray origin
  }
  
  const intersection = add3D(rayOrigin, scale3D(rayDirection, t))
  
  // Check if intersection is within plane bounds
  // Project intersection onto plane coordinate system (vec1, vec2)
  const toIntersection = subtract3D(intersection, planePoint)
  
  const v1Norm = magnitude3D(vec1)
  const v2Norm = magnitude3D(vec2)
  
  if (v1Norm < 1e-6 || v2Norm < 1e-6) {
    return null // Invalid plane vectors
  }
  
  // Project onto vec1 and vec2
  const coord1 = dot3D(toIntersection, vec1) / (v1Norm * v1Norm)
  const coord2 = dot3D(toIntersection, vec2) / (v2Norm * v2Norm)
  
  // Check if within bounds (using planeSize as radius)
  if (Math.abs(coord1) <= planeSize && Math.abs(coord2) <= planeSize) {
    return intersection
  }
  
  return null
}

