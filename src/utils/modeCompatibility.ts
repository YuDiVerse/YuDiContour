import type { Point2D, Point3D, Vector2D, Vector3D, CoordinateMode, CoordinateFrame } from '../types'
import { isPoint3D, is3DMode } from '../types'

/**
 * Convert 2D point to 3D point (adds z coordinate)
 * @param point 2D point [x, y]
 * @param z Z coordinate (default: 0)
 * @returns 3D point [x, y, z]
 */
export function point2DTo3D(point: Point2D, z: number = 0): Point3D {
  return [point[0], point[1], z]
}

/**
 * Project 3D point to 2D point (drops z coordinate)
 * @param point 3D point [x, y, z]
 * @returns 2D point [x, y]
 */
export function point3DTo2D(point: Point3D): Point2D {
  return [point[0], point[1]]
}

/**
 * Convert 2D vector to 3D vector (adds z component)
 * @param vector 2D vector [x, y]
 * @param z Z component (default: 0)
 * @returns 3D vector [x, y, z]
 */
export function vector2DTo3D(vector: Vector2D, z: number = 0): Vector3D {
  return [vector[0], vector[1], z]
}

/**
 * Project 3D vector to 2D vector (drops z component)
 * @param vector 3D vector [x, y, z]
 * @returns 2D vector [x, y]
 */
export function vector3DTo2D(vector: Vector3D): Vector2D {
  return [vector[0], vector[1]]
}

/**
 * Convert 2D frame to 3D representation
 * Adds default 3D properties (baseK, origin3D) if not present
 * @param frame 2D or 3D frame
 * @returns Frame with 3D properties ensured
 */
export function frame2DTo3D(frame: CoordinateFrame): CoordinateFrame {
  return {
    ...frame,
    origin3D: frame.origin3D || point2DTo3D(frame.origin, 0),
    baseK: frame.baseK || [0, 0, 1],
    mode: '3d' as const
  }
}

/**
 * Ensure point is 3D based on mode
 * @param point Point (2D or 3D)
 * @param mode Coordinate mode
 * @returns 3D point
 */
export function ensure3D<T extends Point2D | Point3D>(
  point: T,
  mode: CoordinateMode
): Point3D {
  if (isPoint3D(point)) {
    return point
  }
  if (is3DMode(mode)) {
    return point2DTo3D(point)
  }
  // In 2D mode, still return 3D with z=0 for consistency
  return point2DTo3D(point, 0)
}

/**
 * Ensure point is 2D based on mode
 * @param point Point (2D or 3D)
 * @param mode Coordinate mode
 * @returns 2D point
 */
export function ensure2D<T extends Point2D | Point3D>(
  point: T,
  _mode: CoordinateMode
): Point2D {
  if (!isPoint3D(point)) {
    return point
  }
  // In 3D mode, project to 2D (drop z)
  return point3DTo2D(point)
}

/**
 * Get base vectors for a frame based on mode
 * Returns appropriate base vectors (2D or 3D) based on frame mode
 */
/**
 * Get 3D base vectors from a frame, using baseI3D/baseJ3D if available
 * @param frame The coordinate frame
 * @returns 3D base vectors
 */
export function getBaseVectors3D(frame: CoordinateFrame): {
  i: Point3D
  j: Point3D
  k: Point3D
} {
  // Use baseI3D and baseJ3D if available (should be set in 3D mode)
  const baseI3D = frame.baseI3D
  const baseJ3D = frame.baseJ3D
  
  const i: Point3D = baseI3D || point2DTo3D(frame.baseI, 0)
  const j: Point3D = baseJ3D || point2DTo3D(frame.baseJ, 0)
  const k: Point3D = frame.baseK || [0, 0, 1]
  
  return { i, j, k }
}

export function getBaseVectors(frame: CoordinateFrame): {
  i: Point2D | Point3D
  j: Point2D | Point3D
  k?: Point3D
} {
  if (is3DMode(frame.mode)) {
    return {
      i: point2DTo3D(frame.baseI, 0),
      j: point2DTo3D(frame.baseJ, 0),
      k: frame.baseK || [0, 0, 1]
    }
  }
  return {
    i: frame.baseI,
    j: frame.baseJ
  }
}

