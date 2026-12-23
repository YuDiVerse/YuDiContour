import type { Point2D } from '../types'

/**
 * Calculate the magnitude (length) of a 2D vector
 */
export function vectorMagnitude(vector: Point2D): number {
  return Math.sqrt(vector[0] ** 2 + vector[1] ** 2)
}

/**
 * Normalize a 2D vector to unit length
 * Returns [0, 0] if the vector is zero or too small
 */
export function normalizeVector(vector: Point2D): Point2D {
  const magnitude = vectorMagnitude(vector)
  if (magnitude < 1e-10) {
    return [0, 0]
  }
  return [vector[0] / magnitude, vector[1] / magnitude]
}

/**
 * Calculate a vector orthogonal to the given vector
 * For a 2D vector [a, b], an orthogonal vector is [-b, a] (rotated 90 degrees counterclockwise)
 * The result is normalized to unit length
 * @param vector Input vector
 * @returns Normalized vector orthogonal to the input, or [0, 0] if input is zero
 */
export function orthogonalVector(vector: Point2D): Point2D {
  const magnitude = vectorMagnitude(vector)
  if (magnitude < 1e-10) {
    return [0, 0]
  }
  // Rotate 90 degrees counterclockwise: [a, b] -> [-b, a]
  const orthogonal: Point2D = [-vector[1], vector[0]]
  return normalizeVector(orthogonal)
}

