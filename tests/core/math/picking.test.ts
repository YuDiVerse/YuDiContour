import { describe, expect, it } from 'vitest'
import { rayLine, rayParallelepiped, rayPlane, raySegment, rayTriangle } from '../../../src/core/math/picking'
import { add, distance, scale, type Vec3 } from '../../../src/core/math/vec'
import reference from '../../fixtures/math-reference.json'
import { between, placement, randomVec, seededRandom } from './helpers'

describe('picking', () => {
  it('gives the coordinates of a hit on a skewed plane', () => {
    // x + y + z = 3 with skewed directions, hit from [0, 0, 0] along [1, 1, 1] in [1, 1, 1]
    const hit = rayPlane({ origin: [0, 0, 0], direction: [2, 2, 2] }, [3, 0, 0], [-1, 1, 0], [-1, 0, 1])!
    expect(hit.t).toBeCloseTo(0.5, 12)
    expect(distance(hit.point, [1, 1, 1])).toBeLessThan(1e-12)
    expect([hit.u, hit.v]).toEqual([expect.closeTo(1, 12), expect.closeTo(1, 12)])
  })

  it('misses a plane behind the ray, a parallel one and a flat one', () => {
    const [x, y]: Vec3[] = [[1, 0, 0], [0, 1, 0]]
    expect(rayPlane({ origin: [0, 0, 1], direction: [0, 0, 1] }, [0, 0, 0], x, y)).toBeNull()
    expect(rayPlane({ origin: [0, 0, 1], direction: [1, 1, 0] }, [0, 0, 0], x, y)).toBeNull()
    expect(rayPlane({ origin: [0, 0, 1], direction: [0, 0, -1] }, [0, 0, 0], x, x)).toBeNull()
  })

  it('hits a triangle exactly when the weights of the corners are positive, at any scale', () => {
    const random = seededRandom(20)
    for (let index = 0; index < 500; index++) {
      const size = 10 ** between(random, -6, 6)
      const [a, b, c, origin] = Array.from({ length: 4 }, () => randomVec<Vec3>(random, 3, size))
      const [u, v] = [between(random, -0.3, 1.3), between(random, -0.3, 1.3)]
      const target = add(add(scale(a, 1 - u - v), scale(b, u)), scale(c, v))
      const hit = rayTriangle({ origin, direction: [target[0] - origin[0], target[1] - origin[1], target[2] - origin[2]] }, a, b, c)
      if (u > 0 && v > 0 && u + v < 1) expect(hit!.t).toBeCloseTo(1, 6)
      else expect(hit).toBeNull()
    }
    expect(rayTriangle({ origin: [0, 0, 1], direction: [0, 0, 1] }, [-1, -1, 0], [1, -1, 0], [0, 1, 0])).toBeNull()
  })

  it('finds the same distance to a segment as SciPy', () => {
    for (const { start, direction, a, b, distance: expected } of reference.raySegments) {
      const near = raySegment({ origin: start as Vec3, direction: direction as Vec3 }, a as Vec3, b as Vec3)
      expect(near.distance).toBeCloseTo(expected, 7)
      expect(near.t).toBeGreaterThanOrEqual(0)
      expect(near.s).toBeGreaterThanOrEqual(0)
      expect(near.s).toBeLessThanOrEqual(1)
    }
  })

  it('measures parallel lines, a segment of length zero and a line far away', () => {
    const ray = { origin: [0, 0, 0] as Vec3, direction: [1, 0, 0] as Vec3 }
    expect(raySegment(ray, [2, 3, 0], [5, 3, 0]).distance).toBe(3)
    expect(raySegment(ray, [-5, 3, 0], [-4, 3, 0]).distance).toBe(5)
    expect(raySegment(ray, [2, 0, 4], [2, 0, 4]).distance).toBe(4)
    expect(rayLine(ray, [7, 1, -30], [0, 0, 2])).toMatchObject({ s: 15, t: 7, distance: 1 })
  })

  it('hits a skewed box where linear programming says', () => {
    let hits = 0
    for (const { origin, basis, start, direction, t } of reference.rayBoxes) {
      const hit = rayParallelepiped({ origin: start as Vec3, direction: direction as Vec3 }, placement(origin, basis))
      if (t === null) expect(hit).toBeNull()
      else {
        hits++
        expect(hit!.t).toBeCloseTo(t, 6)
      }
    }
    expect(hits).toBeGreaterThan(15)
    expect(hits).toBeLessThan(45)
  })

  it('does not hit the space next to a skewed box that a box around it would contain', () => {
    const box = placement<Vec3>([0, 0, 0], [[1, 0, 0], [3, 1, 0], [0, 0, 1]])
    const down: Vec3 = [0, 0, -1]
    expect(rayParallelepiped({ origin: [3, 0.1, 5], direction: down }, box)).toBeNull()
    expect(rayParallelepiped({ origin: [2, 0.5, 5], direction: down }, box)!.t).toBe(4)
    // From inside, the hit is the way out
    expect(rayParallelepiped({ origin: [2, 0.5, 0.25], direction: down }, box)!.t).toBe(0.25)
    expect(rayParallelepiped({ origin: [2, 0.5, -1], direction: down }, box)).toBeNull()
  })
})
