import { describe, it, expect } from 'vitest'
import { vectorMagnitude, normalizeVector } from '../../src/utils/vectorUtils'

describe('vectorUtils', () => {
  describe('vectorMagnitude', () => {
    it('calculates magnitude of a vector', () => {
      expect(vectorMagnitude([3, 4])).toBe(5)
      expect(vectorMagnitude([0, 0])).toBe(0)
      expect(vectorMagnitude([1, 0])).toBe(1)
      expect(vectorMagnitude([0, 1])).toBe(1)
    })

    it('handles negative components', () => {
      expect(vectorMagnitude([-3, -4])).toBe(5)
      expect(vectorMagnitude([-1, 0])).toBe(1)
    })
  })

  describe('normalizeVector', () => {
    it('normalizes a vector to unit length', () => {
      const normalized = normalizeVector([3, 4])
      expect(normalized[0]).toBeCloseTo(0.6, 5)
      expect(normalized[1]).toBeCloseTo(0.8, 5)
      expect(vectorMagnitude(normalized)).toBeCloseTo(1, 5)
    })

    it('normalizes unit vectors correctly', () => {
      const normalized = normalizeVector([1, 0])
      expect(normalized[0]).toBe(1)
      expect(normalized[1]).toBe(0)
    })

    it('returns [0, 0] for zero vector', () => {
      const normalized = normalizeVector([0, 0])
      expect(normalized[0]).toBe(0)
      expect(normalized[1]).toBe(0)
    })

    it('returns [0, 0] for very small vectors', () => {
      const normalized = normalizeVector([1e-11, 1e-11])
      expect(normalized[0]).toBe(0)
      expect(normalized[1]).toBe(0)
    })

    it('handles negative components', () => {
      const normalized = normalizeVector([-3, -4])
      expect(normalized[0]).toBeCloseTo(-0.6, 5)
      expect(normalized[1]).toBeCloseTo(-0.8, 5)
      expect(vectorMagnitude(normalized)).toBeCloseTo(1, 5)
    })
  })
})
