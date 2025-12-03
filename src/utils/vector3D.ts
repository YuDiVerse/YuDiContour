import type { Point3D, Vector3D } from '../types'

/**
 * Add two 3D vectors
 */
export function add3D(a: Vector3D, b: Vector3D): Vector3D {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

/**
 * Subtract two 3D vectors (a - b)
 */
export function subtract3D(a: Vector3D, b: Vector3D): Vector3D {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/**
 * Multiply a 3D vector by a scalar
 */
export function scale3D(v: Vector3D, s: number): Vector3D {
  return [v[0] * s, v[1] * s, v[2] * s]
}

/**
 * Calculate dot product of two 3D vectors
 */
export function dot3D(a: Vector3D, b: Vector3D): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/**
 * Calculate cross product of two 3D vectors (a × b)
 */
export function cross3D(a: Vector3D, b: Vector3D): Vector3D {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ]
}

/**
 * Calculate magnitude (length) of a 3D vector
 */
export function magnitude3D(v: Vector3D): number {
  return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
}

/**
 * Normalize a 3D vector (return unit vector)
 * Returns zero vector if input is zero vector
 */
export function normalize3D(v: Vector3D): Vector3D {
  const mag = magnitude3D(v)
  if (mag < 1e-10) {
    return [0, 0, 0]
  }
  return [v[0] / mag, v[1] / mag, v[2] / mag]
}

/**
 * Calculate angle between two 3D vectors in radians
 */
export function angle3D(a: Vector3D, b: Vector3D): number {
  const dot = dot3D(a, b)
  const magA = magnitude3D(a)
  const magB = magnitude3D(b)
  
  if (magA < 1e-10 || magB < 1e-10) {
    return 0
  }
  
  const cosAngle = dot / (magA * magB)
  // Clamp to [-1, 1] to avoid numerical errors
  const clamped = Math.max(-1, Math.min(1, cosAngle))
  return Math.acos(clamped)
}

/**
 * Project vector a onto vector b
 */
export function project3D(a: Vector3D, onto: Vector3D): Vector3D {
  const magB = magnitude3D(onto)
  if (magB < 1e-10) {
    return [0, 0, 0]
  }
  const dot = dot3D(a, onto)
  const scale = dot / (magB * magB)
  return scale3D(onto, scale)
}

/**
 * Calculate distance between two 3D points
 */
export function distance3D(a: Point3D, b: Point3D): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const dz = b[2] - a[2]
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

/**
 * Orthonormalize three base vectors using Gram-Schmidt process
 * Returns orthonormalized vectors [i', j', k']
 */
export function orthonormalize3D(
  i: Vector3D,
  j: Vector3D,
  k: Vector3D
): [Vector3D, Vector3D, Vector3D] {
  // Normalize i
  const iNorm = normalize3D(i)
  
  // Make j orthogonal to i
  const jProj = project3D(j, iNorm)
  const jOrtho = subtract3D(j, jProj)
  const jNorm = normalize3D(jOrtho)
  
  // Make k orthogonal to both i and j
  const kProjI = project3D(k, iNorm)
  const kProjJ = project3D(k, jNorm)
  const kOrtho = subtract3D(subtract3D(k, kProjI), kProjJ)
  const kNorm = normalize3D(kOrtho)
  
  return [iNorm, jNorm, kNorm]
}

/**
 * Check if three base vectors form a valid basis (not coplanar, non-zero)
 * Returns true if vectors form a valid basis
 */
export function checkBaseVectors3D(i: Vector3D, j: Vector3D, k: Vector3D): boolean {
  // Check for zero vectors
  if (magnitude3D(i) < 1e-10 || magnitude3D(j) < 1e-10 || magnitude3D(k) < 1e-10) {
    return false
  }
  
  // Check if vectors are coplanar (triple product should be non-zero)
  const cross = cross3D(i, j)
  const tripleProduct = dot3D(cross, k)
  
  // If triple product is close to zero, vectors are coplanar
  return Math.abs(tripleProduct) > 1e-10
}

