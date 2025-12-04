import * as THREE from 'three'
import type { Point3D, CameraState } from '../types'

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
  const cameraPos = new THREE.Vector3(camera.position[0], camera.position[1], camera.position[2])
  const target = new THREE.Vector3(camera.target[0], camera.target[1], camera.target[2])
  const up = new THREE.Vector3(camera.up[0], camera.up[1], camera.up[2])
  
  // Calculate camera direction and right vectors
  const forward = new THREE.Vector3().subVectors(target, cameraPos).normalize()
  const right = new THREE.Vector3().crossVectors(forward, up).normalize()
  const cameraUp = new THREE.Vector3().crossVectors(right, forward).normalize()
  
  // Calculate FOV and aspect ratio
  const fov = (camera.fov * Math.PI) / 180
  const aspect = canvasWidth / canvasHeight
  const near = camera.near
  
  // Calculate point on near plane
  const nearHeight = 2 * Math.tan(fov / 2) * near
  const nearWidth = nearHeight * aspect
  
  const nearPoint = new THREE.Vector3()
    .addScaledVector(right, x * nearWidth / 2)
    .addScaledVector(cameraUp, y * nearHeight / 2)
    .addScaledVector(forward, near)
    .add(cameraPos)
  
  // Ray direction
  const direction = new THREE.Vector3().subVectors(nearPoint, cameraPos).normalize()
  
  return {
    origin: camera.position,
    direction: [direction.x, direction.y, direction.z]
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
  const v1 = new THREE.Vector3(vec1[0], vec1[1], vec1[2])
  const v2 = new THREE.Vector3(vec2[0], vec2[1], vec2[2])
  const normal = new THREE.Vector3().crossVectors(v1, v2).normalize()
  
  // Ray direction vector
  const rayDir = new THREE.Vector3(rayDirection[0], rayDirection[1], rayDirection[2])
  
  // Check if ray is parallel to plane
  const denom = normal.dot(rayDir)
  if (Math.abs(denom) < 1e-6) {
    return null // Ray is parallel to plane
  }
  
  // Calculate intersection point
  const planePointVec = new THREE.Vector3(planePoint[0], planePoint[1], planePoint[2])
  const rayOriginVec = new THREE.Vector3(rayOrigin[0], rayOrigin[1], rayOrigin[2])
  const toPlane = new THREE.Vector3().subVectors(planePointVec, rayOriginVec)
  const t = toPlane.dot(normal) / denom
  
  if (t < 0) {
    return null // Intersection is behind ray origin
  }
  
  // Calculate intersection point
  const intersection = new THREE.Vector3(rayOriginVec.x, rayOriginVec.y, rayOriginVec.z)
    .addScaledVector(rayDir, t)
  const intersectionPoint: Point3D = [intersection.x, intersection.y, intersection.z]
  
  // Check if intersection is within plane bounds
  // Project intersection onto plane coordinate system (vec1, vec2)
  const toIntersection = new THREE.Vector3().subVectors(intersection, planePointVec)
  
  // Calculate coordinates in plane space
  const v1Norm = v1.length()
  const v2Norm = v2.length()
  
  if (v1Norm < 1e-6 || v2Norm < 1e-6) {
    return null // Invalid plane vectors
  }
  
  // Project onto vec1 and vec2
  const coord1 = toIntersection.dot(v1) / (v1Norm * v1Norm)
  const coord2 = toIntersection.dot(v2) / (v2Norm * v2Norm)
  
  // Check if within bounds (using planeSize as radius)
  if (Math.abs(coord1) <= planeSize && Math.abs(coord2) <= planeSize) {
    return intersectionPoint
  }
  
  return null
}

