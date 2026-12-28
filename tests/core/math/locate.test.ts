import { describe, expect, it } from 'vitest'
import { mappingOf, type Mapping } from '../../../src/core/math/coordinates'
import { coordinatesFor } from '../../../src/core/math/locate'

const each = (f: (...at: number[]) => number[]): Mapping => columns => {
  const points = Array.from(columns[0], (_, index) => f(...columns.map(column => column[index])))
  return columns.map((_, axis) => Float64Array.from(points, point => point[axis]))
}
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const near = (answer: number[], expected: number[], digits = 6) => answer.forEach((value, axis) => expect(value).toBeCloseTo(expected[axis], digits))

describe('the way back of a mapping', () => {
  it('finds the coordinates of 200 random places, for a turn that everybody can turn round', () => {
    const next = random(7)
    for (let round = 0; round < 200; round++) {
      const [r, angle] = [0.05 + 3.9 * next(), 0.01 + 6.25 * next()]
      const found = coordinatesFor(mappingOf({ type: 'polar' }), [[0, 4], [0, 2 * Math.PI]], [r * Math.cos(angle), r * Math.sin(angle)])
      expect(found).toHaveLength(1)
      near(found[0], [r, angle])
    }
  })

  it('finds both answers where the mapping folds, and none outside', () => {
    const square = each((u, v) => [u * u - v * v, 2 * u * v])
    // (1 + 2i)² = -3 + 4i, and the other root is the negative one
    const roots = coordinatesFor(square, [[-3, 3], [-3, 3]], [-3, 4])
    expect(roots).toHaveLength(2)
    near(roots[0], [-1, -2])
    near(roots[1], [1, 2])
    expect(coordinatesFor(square, [[0, 3], [0, 3]], [-3, 4])).toHaveLength(1)
    expect(coordinatesFor(each((u, v) => [u * u, v]), [[-2, 2], [0, 1]], [-0.5, 0.5])).toEqual([])
    const folded = coordinatesFor(each((u, v) => [u * u, v]), [[-2, 2], [0, 1]], [1e-3, 0.5])
    expect(folded.map(([u]) => Math.round(u * u * 1e9) / 1e9)).toEqual([1e-3, 1e-3])
  })

  it('finds all three places of a wave, and the place on the fold itself', () => {
    const wave = each((u, v) => [u ** 3 - 3 * u, v])
    const three = coordinatesFor(wave, [[-3, 3], [-1, 1]], [0, 0.25])
    expect(three.map(([u]) => u)).toEqual([-Math.sqrt(3), 0, Math.sqrt(3)].map(value => expect.closeTo(value, 6)))
    // At -2 are u = 1, where it turns, and u = -2
    const two = coordinatesFor(wave, [[-3, 3], [-1, 1]], [-2, 0])
    expect(two.some(([u]) => Math.abs(u + 2) < 1e-6)).toBe(true)
    expect(two.some(([u]) => Math.abs(u - 1) < 1e-3)).toBe(true)
  })

  it('works in space, and with places that do not exist', () => {
    const next = random(3)
    const ball = mappingOf({ type: 'spherical' })
    for (let round = 0; round < 10; round++) {
      const at = [0.3 + 2.5 * next(), 0.1 + 6 * next(), 0.1 + 2.9 * next()]
      const place = ball(at.map(value => Float64Array.of(value))).map(([value]) => value)
      const found = coordinatesFor(ball, [[0, 3], [0, 2 * Math.PI], [0, Math.PI]], place)
      expect(found.length).toBe(1)
      near(found[0], at, 5)
    }
    const logarithm = each((u, v) => [u > 0 ? Math.log(u) : NaN, v])
    const found = coordinatesFor(logarithm, [[-5, 5], [-5, 5]], [Math.log(2), 1])
    expect(found).toHaveLength(1)
    near(found[0], [2, 1])
    expect(coordinatesFor(each(() => [NaN, NaN]), [[0, 1], [0, 1]], [0, 0])).toEqual([])
  })
})
