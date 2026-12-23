import { describe, expect, it } from 'vitest'
import { cross, distance, dot, length, mix, normalize, type Vec3 } from '../../../src/core/math/vec'

describe('vectors', () => {
  it('has a right-handed cross product', () => {
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1])
    expect(cross([1, 2, 3], [4, 5, 6])).toEqual([-3, 6, -3])
  })

  it('measures lengths and angles in 2D and 3D', () => {
    expect(length([3, 4])).toBe(5)
    expect(length([2, 3, 6])).toBe(7)
    expect(distance([1, 1, 1], [3, 4, 7])).toBe(7)
    expect(dot([1, 2, 3], [4, 5, 6])).toBe(32)
    expect(dot([1, 2], [4, 5])).toBe(14)
  })

  it('normalizes very short and very long vectors, and leaves zero alone', () => {
    for (const size of [1e-200, 1, 1e200]) {
      const [x, y, z] = normalize<Vec3>([2 * size, 3 * size, 6 * size])
      expect(x).toBeCloseTo(2 / 7, 14)
      expect(y).toBeCloseTo(3 / 7, 14)
      expect(z).toBeCloseTo(6 / 7, 14)
    }
    expect(normalize([0, 0, 0])).toEqual([0, 0, 0])
  })

  it('mixes with exact ends', () => {
    expect(mix([0.1, 0.7], [0.3, 0.2], 0)).toEqual([0.1, 0.7])
    expect(mix([0.1, 0.7], [0.3, 0.2], 1)).toEqual([0.3, 0.2])
    expect(mix([0, 0], [4, 8], 0.25)).toEqual([1, 2])
  })
})
