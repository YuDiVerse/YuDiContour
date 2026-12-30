import { cross, dot, length, normalize, scale, subtract, type Vec3 } from './vec'

export type Basis = [Vec3, Vec3, Vec3]

/** A part this small of a vector is only a rounding error. */
const TINY = 1e-9

/** The same directions with length 1, or null when one of the vectors is zero. */
export function unitBasis([i, j, k]: Basis): Basis | null {
  return [i, j, k].every(vector => length(vector) > 0) ? [normalize(i), normalize(j), normalize(k)] : null
}

/**
 * The right-handed basis with right angles and lengths of 1 that keeps the direction of vector
 * number `kept`. Of the others it keeps what it can: the plane of the kept one and k, or of k and i.
 * Null when those two are on one line. With k = [0, 0, 1] this also is the answer for the plane.
 */
export function orthonormalBasis(basis: Basis, kept: 0 | 1 | 2): Basis | null {
  const first = normalize(basis[kept])
  const other = normalize(basis[kept === 2 ? 0 : 2])
  const rest = subtract(other, scale(first, dot(other, first)))
  if (length(first) === 0 || length(rest) < TINY) return null
  const second = normalize(rest)
  switch (kept) {
    case 0: return [first, cross(second, first), second]
    case 1: return [cross(first, second), first, second]
    case 2: return [second, cross(first, second), first]
  }
}
