import { describe, expect, it } from 'vitest'
import { bentPartly, between, coordinatesAt, dimensionOf, mappingOf, straightCoordinatesAt, straightFor, straightMapping, stretchAt, type KnownSystem } from '../../../src/core/math/coordinates'
import type { Vec2, Vec3 } from '../../../src/core/math/vec'

const SPACE: KnownSystem[] = [{ type: 'cylindrical' }, { type: 'spherical' }]
const PLANE: KnownSystem[] = [
  { type: 'polar' }, { type: 'logarithmic', x: true, y: true, base: 10 }, { type: 'logarithmic', x: true, y: false, base: 2 }, { type: 'logarithmic', x: false, y: true, base: Math.E },
]

/** The same numbers in every run. */
function randomNumbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32
    return state / 2 ** 32
  }
}

const placeOf = (system: KnownSystem, ...coordinates: number[]) => mappingOf(system)(coordinates.map(value => Float64Array.of(value))).map(([value]) => value)

describe('places in known systems', () => {
  it('knows polar coordinates', () => {
    const cases: [number, number, Vec2][] = [[2, 0, [2, 0]], [2, Math.PI / 2, [0, 2]], [1, Math.PI / 6, [Math.sqrt(3) / 2, 0.5]], [0, 1.234, [0, 0]]]
    for (const [r, theta, [x, y]] of cases) {
      const place = placeOf({ type: 'polar' }, r, theta)
      expect(place[0]).toBeCloseTo(x, 14)
      expect(place[1]).toBeCloseTo(y, 14)
    }
  })

  it('puts a negative r on the opposite side', () => {
    const [x, y] = placeOf({ type: 'polar' }, -2, Math.PI / 2)
    expect(x).toBeCloseTo(0, 14)
    expect(y).toBeCloseTo(-2, 14)
  })

  it('counts φ from the z axis', () => {
    expect(placeOf({ type: 'spherical' }, 3, 1, 0)).toEqual([0, 0, 3])
    const [x, y, z] = placeOf({ type: 'spherical' }, 2, Math.PI / 2, Math.PI / 2)
    expect(x).toBeCloseTo(0, 14)
    expect(y).toBeCloseTo(2, 14)
    expect(z).toBeCloseTo(0, 14)
  })

  it('has exact logarithms of powers, and no place for zero and less', () => {
    expect(placeOf({ type: 'logarithmic', x: true, y: true, base: 10 }, 1000, 0.01)).toEqual([3, -2])
    expect(placeOf({ type: 'logarithmic', x: true, y: true, base: 2 }, 1024, 0.125)).toEqual([10, -3])
    expect(placeOf({ type: 'logarithmic', x: true, y: false, base: 10 }, 0, -5)).toEqual([NaN, -5])
    expect(placeOf({ type: 'logarithmic', x: false, y: true, base: 10 }, -1, -1)).toEqual([-1, NaN])
  })
})

describe('there and back', () => {
  it.each([...PLANE, ...SPACE])('brings 1,000 random places back in $type', system => {
    const random = randomNumbers(7)
    for (let index = 0; index < 1000; index++) {
      const place = Array.from({ length: dimensionOf(system) }, () => 20 * random() - 10) as Vec2 | Vec3
      const coordinates = coordinatesAt(system, place)
      placeOf(system, ...coordinates).forEach((value, axis) => { expect(Math.abs(value - place[axis]!)).toBeLessThan(1e-13 * 20) })
      if (system.type !== 'logarithmic') {
        expect(coordinates[0]).toBeGreaterThanOrEqual(0)
        expect(coordinates[1]).toBeGreaterThanOrEqual(0)
        expect(coordinates[1]).toBeLessThan(2 * Math.PI)
      }
    }
  })

  it.each([...PLANE, ...SPACE])('brings 1,000 random coordinates back in $type', system => {
    const random = randomNumbers(11)
    const largest = system.type === 'spherical' ? [10, 2 * Math.PI, Math.PI] : system.type === 'logarithmic' ? [1000, 1000] : [10, 2 * Math.PI, 10]
    for (let index = 0; index < 1000; index++) {
      const coordinates = largest.slice(0, dimensionOf(system)).map(size => size * (0.01 + 0.98 * random()))
      const back = coordinatesAt(system, placeOf(system, ...coordinates) as Vec2)
      back.forEach((value, axis) => { expect(Math.abs(value - coordinates[axis])).toBeLessThan(1e-12 * largest[axis]) })
    }
  })

  it('has the angle 0 in the middle, and never a whole turn', () => {
    expect(coordinatesAt({ type: 'polar' }, [0, 0])).toEqual([0, 0])
    expect(coordinatesAt({ type: 'polar' }, [1, -1e-300])[1]).toBeLessThan(2 * Math.PI)
    expect(coordinatesAt({ type: 'spherical' }, [0, 0, -2])).toEqual([2, 0, Math.PI])
  })
})

describe('straight axes', () => {
  const straight = straightFor([[0, 5], [0, 2 * Math.PI]], { min: [-8, -4], max: [8, 4] })

  it('fills the box', () => {
    const place = straightMapping(straight)([Float64Array.of(0, 5), Float64Array.of(0, 2 * Math.PI)])
    expect(place.map(values => [...values])).toEqual([[-8, 8], [-4, 4]])
    expect(straightCoordinatesAt(straight, [0, 0])).toEqual([2.5, Math.PI])
  })

  it('goes from one to the other in straight lines', () => {
    const [first, second] = [straightMapping(straight), mappingOf({ type: 'polar' })]
    const point = [Float64Array.of(2), Float64Array.of(1)]
    const [from, to, middle] = [first(point), second(point), between(first, second, 0.5)(point)]
    middle.forEach(([value], axis) => { expect(value).toBeCloseTo((from[axis][0] + to[axis][0]) / 2, 14) })
    expect(between(first, second, 0)).toBe(first)
    expect(between(first, second, 1)).toBe(second)
  })
})

describe('straight axes that become polar ones', () => {
  const straight = { shift: [-3.2, -4], scale: [1.6, 1.2] }
  const at = (part: number, r: number, theta: number) => bentPartly({ type: 'polar' }, straight, part)([Float64Array.of(r), Float64Array.of(theta)]).map(([value]) => value)

  it('begin and end where both are, without a jump', () => {
    for (const [r, theta] of [[0, 0], [2, 1], [4, 6], [-1, 3]]) {
      expect(at(0, r, theta)).toEqual([-3.2 + 1.6 * r, -4 + 1.2 * theta])
      expect(at(1, r, theta)).toEqual([r * Math.cos(theta), r * Math.sin(theta)])
      for (const [part, end] of [[1e-9, 0], [1 - 1e-9, 1]]) at(part, r, theta).forEach((value, axis) => expect(value).toBeCloseTo(at(end, r, theta)[axis], 6))
    }
  })

  it('close like a fan: every circle is an arc around one centre, and each angle a straight line to it', () => {
    // Half of the way: half of each angle, around a centre that is as far away as the angles are long
    const centre = [0.5 * -3.2 - 1.2, 0.5 * -4]
    for (const r of [0, 1, 3]) {
      for (const theta of [0, 1, 2, 5]) {
        const [x, y] = at(0.5, r, theta)
        expect(Math.hypot(x - centre[0], y - centre[1])).toBeCloseTo(Math.sqrt(1.6) * r + 1.2, 12)
        expect(Math.atan2(y - centre[1], x - centre[0])).toBeCloseTo(theta / 2, 12)
      }
    }
  })

  it('never fold: an area has the same side up at every moment', () => {
    const step = 1e-5
    for (let part = 0; part <= 1; part += 0.05) {
      for (const r of [0.2, 1, 4]) {
        for (const theta of [0, 1.5, 3, 6]) {
          const here = at(part, r, theta)
          const [a, b] = [at(part, r + step, theta), at(part, r, theta + step)].map(there => there.map((value, axis) => (value - here[axis]) / step))
          expect(a[0] * b[1] - a[1] * b[0]).toBeGreaterThan(0.05)
        }
      }
    }
  })

  it('keep the height of cylindrical coordinates on its way', () => {
    const [x, y, z] = bentPartly({ type: 'cylindrical' }, { shift: [...straight.shift, 1], scale: [...straight.scale, 3] }, 0.5)([[2], [1], [4]].map(values => Float64Array.from(values)))
    expect([x[0], y[0]]).toEqual(at(0.5, 2, 1))
    expect(z[0]).toBe((13 + 4) / 2)
  })

  it('close to a sphere without turning anything inside out, because φ comes down on both', () => {
    const box = { shift: [-4, -3, 4], scale: [1.6, 1, -8 / Math.PI] }
    const inSpace = (part: number, ...point: number[]) => bentPartly({ type: 'spherical' }, box, part)(point.map(value => Float64Array.of(value))).map(([value]) => value)
    const step = 1e-5
    for (const point of [[1, 0.5, 0.3], [3, 2, 1.5], [3, 5, 2.8], [2, 6, 1]]) {
      for (const [part, end] of [[1e-9, 0], [1 - 1e-9, 1]]) inSpace(part, ...point).forEach((value, axis) => expect(value).toBeCloseTo(inSpace(end, ...point)[axis], 6))
      for (let part = 0; part <= 1; part += 0.1) {
        const here = inSpace(part, ...point)
        const [[a, b, c], [d, e, f], [g, h, i]] = [0, 1, 2].map(moved => inSpace(part, ...point.map((value, axis) => value + (axis === moved ? step : 0))).map((value, axis) => (value - here[axis]) / step))
        expect(a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)).toBeLessThan(-0.05)
      }
    }
  })
})

describe('how a frame stretches', () => {
  it.each([...PLANE, ...SPACE])('is as long as small steps in $type', system => {
    const at = system.type === 'logarithmic' ? [30, 0.2] : [2.5, 1.1, 0.7].slice(0, dimensionOf(system))
    const here = placeOf(system, ...at)
    stretchAt(system, at).forEach((size, axis) => {
      const step = 1e-6
      const there = placeOf(system, ...at.map((value, index) => value + (index === axis ? step : 0)))
      expect(Math.hypot(...there.map((value, index) => value - here[index])) / step).toBeCloseTo(size, 4)
    })
  })
})
