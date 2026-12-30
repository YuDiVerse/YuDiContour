import { describe, expect, it } from 'vitest'
import { orthonormalBasis, unitBasis, type Basis } from '../../../src/core/math/basis'

const near = (actual: Basis | null, expected: Basis) =>
  expected.forEach((vector, row) => vector.forEach((value, column) => expect(actual![row][column]).toBeCloseTo(value, 12)))

describe('unitBasis', () => {
  it('keeps the directions', () => near(unitBasis([[3, 4, 0], [0, -2, 0], [0, 0, 5]]), [[0.6, 0.8, 0], [0, -1, 0], [0, 0, 1]]))
  it('has no answer for a zero vector', () => expect(unitBasis([[1, 0, 0], [0, 0, 0], [0, 0, 1]])).toBeNull())
})

describe('orthonormalBasis', () => {
  const K = [0, 0, 1] as [number, number, number]

  it('turns the plane by a quarter, counterclockwise from i to j', () => {
    // By hand: j is i turned by 90 degrees, (x, y) to (-y, x)
    near(orthonormalBasis([[3, 4, 0], [1, 1, 0], K], 0), [[0.6, 0.8, 0], [-0.8, 0.6, 0], K])
    // And i is j turned back, so [0, 1] belongs to [1, 0] and not to [-1, 0]
    near(orthonormalBasis([[5, 5, 0], [0, 2, 0], K], 1), [[1, 0, 0], [0, 1, 0], K])
  })

  it('keeps the plane of two vectors in space', () => {
    // i stays, k loses its part along i, and j = k × i
    near(orthonormalBasis([[2, 0, 0], [9, 9, 9], [1, 0, 3]], 0), [[1, 0, 0], [0, 1, 0], [0, 0, 1]])
    near(orthonormalBasis([[1, 0, 1], [9, 9, 9], [0, 0, 2]], 2), [[1, 0, 0], [0, 1, 0], [0, 0, 1]])
    // k along y: j = k × i = y × x = -z
    near(orthonormalBasis([[1, 0, 0], [0, 0, 1], [0, 1, 0]], 0), [[1, 0, 0], [0, 0, -1], [0, 1, 0]])
  })

  it('has no answer without a plane', () => {
    expect(orthonormalBasis([[0, 0, 0], [0, 1, 0], K], 0)).toBeNull()
    expect(orthonormalBasis([[0, 0, 3], [0, 1, 0], K], 0)).toBeNull()
  })
})
