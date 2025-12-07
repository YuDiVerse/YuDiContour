import type { Point2D, Point3D, CameraState, CoordinateFrame, ViewportState } from '../types'
import { createRayFromScreen, intersectRayWithPlane } from './rayCasting3D'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'
import { magnitude3D, dot3D, subtract3D, add3D, scale3D, normalize3D } from './vector3D'
import { screenToWorld } from './coordinates'

/**
 * Project a 3D point onto a line defined by origin and direction
 * @param point Point to project
 * @param lineOrigin Line origin point
 * @param lineDirection Line direction vector (should be normalized)
 * @returns Projected point on the line
 */
export function projectPointOntoLine(
  point: Point3D,
  lineOrigin: Point3D,
  lineDirection: Point3D
): Point3D {
  // Vector from line origin to point
  const toPoint = subtract3D(point, lineOrigin)
  
  // Project onto line direction
  const t = dot3D(toPoint, lineDirection)
  
  // Calculate projected point
  return add3D(lineOrigin, scale3D(lineDirection, t))
}

/**
 * Project screen point to a frame's plane (spanned by baseI-baseJ, w=0 in frame coordinates)
 * @param screenPoint Screen coordinates [x, y]
 * @param frame The coordinate frame
 * @param camera Camera state
 * @param canvasWidth Canvas width
 * @param canvasHeight Canvas height
 * @returns Point in parent frame coordinates (3D)
 */
export function projectToFramePlane(
  screenPoint: Point2D,
  frame: CoordinateFrame,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  // Create ray from camera through screen point
  const ray = createRayFromScreen([screenPoint[0], screenPoint[1], 0], camera, canvasWidth, canvasHeight)
  
  // Get 3D base vectors and origin
  const { i: baseI, j: baseJ } = getBaseVectors3D(frame)
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  // Calculate grid range for intersection bounds (larger range for drawing)
  const iMag = magnitude3D(baseI)
  const jMag = magnitude3D(baseJ)
  const maxMag = Math.max(iMag, jMag)
  const gridRange = Math.max(10, Math.ceil(maxMag * 3))
  
  // Intersect ray with the frame's main plane (baseI x baseJ)
  const intersection = intersectRayWithPlane(ray.origin, ray.direction, origin, baseI, baseJ, gridRange)
  
  if (intersection) {
    // Return intersection point in world coordinates
    // We'll work in parent frame coordinates throughout drawing
    return intersection
  }
  
  // Fallback: use simplified projection if ray doesn't intersect plane
  return origin
}

/**
 * Project screen point to ground plane (spanned by baseI-baseK vectors, typically XZ plane, y=0)
 * @param screenPoint Screen coordinates [x, y]
 * @param camera Camera state
 * @param canvasWidth Canvas width
 * @param canvasHeight Canvas height
 * @returns Point in world coordinates (3D)
 */
export function projectToGroundPlane(
  screenPoint: Point2D,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  // Create ray from camera through screen point
  const ray = createRayFromScreen([screenPoint[0], screenPoint[1], 0], camera, canvasWidth, canvasHeight)
  
  // Ground plane: spanned by baseI=[1,0,0] and baseK=[0,0,1], so normal is [0,1,0] (Y-axis)
  // Plane point: origin [0, 0, 0]
  // Plane vectors: baseI and baseK
  const planePoint: Point3D = [0, 0, 0]
  const baseI: Point3D = [1, 0, 0]
  const baseK: Point3D = [0, 0, 1]
  
  // Large range for ground plane
  const gridRange = 100
  
  // Intersect ray with ground plane
  const intersection = intersectRayWithPlane(ray.origin, ray.direction, planePoint, baseI, baseK, gridRange)
  
  if (intersection) {
    return intersection
  }
  
  // Fallback: project to y=0 plane using simplified method
  // This is a backup if ray-plane intersection fails
  const [cx, cy, cz] = camera.position
  const [tx, ty, tz] = camera.target
  
  // Calculate ray direction
  const dirX = tx - cx
  const dirY = ty - cy
  const dirZ = tz - cz
  const dirLength = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ)
  
  if (dirLength < 1e-10) {
    return [cx, 0, cz] // Use camera position projected to y=0
  }
  
  // Find intersection with y=0 plane
  if (Math.abs(dirY) < 1e-6) {
    // Ray is parallel to y=0 plane
    return [cx, 0, cz]
  }
  
  const t = -cy / dirY
  const worldX = cx + (dirX / dirLength) * t
  const worldZ = cz + (dirZ / dirLength) * t
  
  return [worldX, 0, worldZ]
}

/**
 * Project screen point to a line along baseJ direction from origin
 * Uses ray-line closest point approach to allow y coordinate selection
 * @param screenPoint Screen coordinates [x, y]
 * @param origin Origin point in world coordinates
 * @param baseJ BaseJ vector (direction to constrain to)
 * @param parentFrame Parent frame if drawing inside one, null for root space
 * @param camera Camera state
 * @param canvasWidth Canvas width
 * @param canvasHeight Canvas height
 * @returns Point constrained to baseJ line in world coordinates (3D)
 */
export function projectToBaseJLine(
  screenPoint: Point2D,
  origin: Point3D,
  baseJ: Point3D,
  _parentFrame: CoordinateFrame | null,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  // Normalize baseJ direction
  const baseJNormalized = normalize3D(baseJ)
  
  // Create ray from camera through screen point
  const ray = createRayFromScreen([screenPoint[0], screenPoint[1], 0], camera, canvasWidth, canvasHeight)
  
  // The goal: find a point on the baseJ line (origin + t * baseJNormalized)
  // that corresponds to the screen point, ensuring the vector goes from origin along baseJ
  
  // Strategy: Find the closest point on the baseJ line to the ray
  // Then ensure the result is relative to origin (not absolute position)
  
  // Vector from ray origin to line origin
  const w = subtract3D(origin, ray.origin)
  
  // We want to find t such that (origin + t * baseJNormalized) is closest to the ray
  // The closest point occurs when the vector from ray to line is perpendicular to both directions
  
  // Project the ray direction onto the plane perpendicular to baseJ
  // This gives us the component of ray direction that's "visible" along baseJ
  const rayDotBaseJ = dot3D(ray.direction, baseJNormalized)
  const rayPerpToBaseJ = subtract3D(ray.direction, scale3D(baseJNormalized, rayDotBaseJ))
  
  // Project w (vector from ray origin to line origin) onto the same plane
  const wDotBaseJ = dot3D(w, baseJNormalized)
  const wPerpToBaseJ = subtract3D(w, scale3D(baseJNormalized, wDotBaseJ))
  
  // If ray is parallel to baseJ, use simple projection
  if (magnitude3D(rayPerpToBaseJ) < 1e-10) {
    return projectPointOntoLine(ray.origin, origin, baseJNormalized)
  }
  
  // The closest approach occurs when wPerpToBaseJ is perpendicular to rayPerpToBaseJ
  // This happens at parameter s along the ray: s = -dot(wPerpToBaseJ, rayPerpToBaseJ) / dot(rayPerpToBaseJ, rayPerpToBaseJ)
  const rayPerpMag2 = dot3D(rayPerpToBaseJ, rayPerpToBaseJ)
  const s = -dot3D(wPerpToBaseJ, rayPerpToBaseJ) / rayPerpMag2
  
  // At this point along the ray, the closest point on baseJ line is:
  // t = wDotBaseJ + s * rayDotBaseJ
  const t = wDotBaseJ + s * rayDotBaseJ
  
  // Return point at origin + t * baseJNormalized
  // This ensures the vector always starts from origin and goes along baseJ
  return add3D(origin, scale3D(baseJNormalized, -t))
}

/**
 * Project screen point to appropriate plane based on context
 * @param screenX Screen X coordinate
 * @param screenY Screen Y coordinate
 * @param parentFrame Parent frame if drawing inside one, null for root space
 * @param viewport Viewport state
 * @param canvasWidth Canvas width
 * @param canvasHeight Canvas height
 * @returns Point in appropriate coordinate system (3D)
 */
export function projectToPlane(
  screenX: number,
  screenY: number,
  parentFrame: CoordinateFrame | null,
  viewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  if (parentFrame && viewport.camera3D) {
    // Only project to parent frame's plane if it's a 3D frame (not a 3D viewport frame)
    // 3D viewport frames are containers, so we project to ground plane instead
    if (parentFrame.frameType === '3d' && parentFrame.mode === '3d') {
      // Project to parent 3D frame's plane
      return projectToFramePlane([screenX, screenY], parentFrame, viewport.camera3D, canvasWidth, canvasHeight)
    } else {
      // For 3D viewport frames, project to ground plane
      return projectToGroundPlane([screenX, screenY], viewport.camera3D, canvasWidth, canvasHeight)
    }
  } else if (viewport.camera3D) {
    // Project to ground plane
    return projectToGroundPlane([screenX, screenY], viewport.camera3D, canvasWidth, canvasHeight)
  } else {
    // 2D mode: use existing screenToWorld
    const worldPoint = screenToWorld(screenX, screenY, viewport, canvasWidth, canvasHeight)
    return [worldPoint[0], worldPoint[1], 0]
  }
}
