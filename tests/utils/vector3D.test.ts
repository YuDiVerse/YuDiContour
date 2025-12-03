import { describe, it, expect } from 'vitest'
import {
  add3D,
  subtract3D,
  scale3D,
  dot3D,
  cross3D,
  magnitude3D,
  normalize3D,
  angle3D,
  project3D,
  distance3D,
  orthonormalize3D,
  checkBaseVectors3D,
} from '../../src/utils/vector3D'
import type { Vector3D } from '../../src/types'

describe('3D Vector Math Utilities', () => {
  describe('add3D', () => {
    it('adds two 3D vectors', () => {
      const a: Vector3D = [1, 2, 3]
      const b: Vector3D = [4, 5, 6]
      const result = add3D(a, b)
      expect(result).toEqual([5, 7, 9])
    })
  })

  describe('subtract3D', () => {
    it('subtracts two 3D vectors', () => {
      const a: Vector3D = [5, 7, 9]
      const b: Vector3D = [1, 2, 3]
      const result = subtract3D(a, b)
      expect(result).toEqual([4, 5, 6])
    })
  })

  describe('scale3D', () => {
    it('scales a 3D vector by a scalar', () => {
      const v: Vector3D = [1, 2, 3]
      const result = scale3D(v, 2)
      expect(result).toEqual([2, 4, 6])
    })
  })

  describe('dot3D', () => {
    it('calculates dot product of two vectors', () => {
      const a: Vector3D = [1, 2, 3]
      const b: Vector3D = [4, 5, 6]
      const result = dot3D(a, b)
      expect(result).toBe(1*4 + 2*5 + 3*6) // 32
    })

    it('returns 0 for perpendicular vectors', () => {
      const a: Vector3D = [1, 0, 0]
      const b: Vector3D = [0, 1, 0]
      const result = dot3D(a, b)
      expect(result).toBe(0)
    })
  })

  describe('cross3D', () => {
    it('calculates cross product of two vectors', () => {
      const a: Vector3D = [1, 0, 0]
      const b: Vector3D = [0, 1, 0]
      const result = cross3D(a, b)
      expect(result).toEqual([0, 0, 1])
    })

    it('cross product is anti-commutative', () => {
      const a: Vector3D = [1, 0, 0]
      const b: Vector3D = [0, 1, 0]
      const crossAB = cross3D(a, b)
      const crossBA = cross3D(b, a)
      // Use toBeCloseTo for floating point comparison (handles -0 vs 0)
      expect(crossAB[0]).toBeCloseTo(-crossBA[0], 10)
      expect(crossAB[1]).toBeCloseTo(-crossBA[1], 10)
      expect(crossAB[2]).toBeCloseTo(-crossBA[2], 10)
    })
  })

  describe('magnitude3D', () => {
    it('calculates magnitude of a vector', () => {
      const v: Vector3D = [3, 4, 0]
      const result = magnitude3D(v)
      expect(result).toBe(5)
    })

    it('calculates magnitude of zero vector', () => {
      const v: Vector3D = [0, 0, 0]
      const result = magnitude3D(v)
      expect(result).toBe(0)
    })
  })

  describe('normalize3D', () => {
    it('normalizes a vector', () => {
      const v: Vector3D = [3, 4, 0]
      const result = normalize3D(v)
      const mag = magnitude3D(result)
      expect(mag).toBeCloseTo(1, 5)
    })

    it('returns zero vector for zero input', () => {
      const v: Vector3D = [0, 0, 0]
      const result = normalize3D(v)
      expect(result).toEqual([0, 0, 0])
    })
  })

  describe('angle3D', () => {
    it('calculates angle between two vectors', () => {
      const a: Vector3D = [1, 0, 0]
      const b: Vector3D = [0, 1, 0]
      const result = angle3D(a, b)
      expect(result).toBeCloseTo(Math.PI / 2, 5)
    })

    it('returns 0 for parallel vectors', () => {
      const a: Vector3D = [1, 0, 0]
      const b: Vector3D = [2, 0, 0]
      const result = angle3D(a, b)
      expect(result).toBeCloseTo(0, 5)
    })
  })

  describe('project3D', () => {
    it('projects vector a onto vector b', () => {
      const a: Vector3D = [2, 2, 0]
      const onto: Vector3D = [1, 0, 0]
      const result = project3D(a, onto)
      expect(result).toEqual([2, 0, 0])
    })
  })

  describe('distance3D', () => {
    it('calculates distance between two points', () => {
      const a: Vector3D = [0, 0, 0]
      const b: Vector3D = [3, 4, 0]
      const result = distance3D(a, b)
      expect(result).toBe(5)
    })
  })

  describe('orthonormalize3D', () => {
    it('orthonormalizes three base vectors', () => {
      const i: Vector3D = [2, 0, 0]
      const j: Vector3D = [1, 2, 0]
      const k: Vector3D = [0, 0, 3]
      const [iNorm, jNorm, kNorm] = orthonormalize3D(i, j, k)
      
      // Check magnitudes are 1
      expect(magnitude3D(iNorm)).toBeCloseTo(1, 5)
      expect(magnitude3D(jNorm)).toBeCloseTo(1, 5)
      expect(magnitude3D(kNorm)).toBeCloseTo(1, 5)
      
      // Check orthogonality
      expect(dot3D(iNorm, jNorm)).toBeCloseTo(0, 5)
      expect(dot3D(iNorm, kNorm)).toBeCloseTo(0, 5)
      expect(dot3D(jNorm, kNorm)).toBeCloseTo(0, 5)
    })
  })

  describe('checkBaseVectors3D', () => {
    it('returns true for valid base vectors', () => {
      const i: Vector3D = [1, 0, 0]
      const j: Vector3D = [0, 1, 0]
      const k: Vector3D = [0, 0, 1]
      const result = checkBaseVectors3D(i, j, k)
      expect(result).toBe(true)
    })

    it('returns false for zero vectors', () => {
      const i: Vector3D = [0, 0, 0]
      const j: Vector3D = [0, 1, 0]
      const k: Vector3D = [0, 0, 1]
      const result = checkBaseVectors3D(i, j, k)
      expect(result).toBe(false)
    })

    it('returns false for coplanar vectors', () => {
      const i: Vector3D = [1, 0, 0]
      const j: Vector3D = [0, 1, 0]
      const k: Vector3D = [1, 1, 0] // Coplanar with i and j
      const result = checkBaseVectors3D(i, j, k)
      expect(result).toBe(false)
    })
  })
})

