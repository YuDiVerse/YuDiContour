import { describe, expect, it } from 'vitest'
import { traceContour, traceContours, type ContourOptions } from '../../../src/core/math/contour'
import { distance, type Vec2 } from '../../../src/core/math/vec'
import reference from '../../fixtures/math-reference.json'
import { distanceToPolyline, polylineLength, withMiddles } from './helpers'

const trace = (f: (x: number, y: number) => number, options: Partial<ContourOptions> = {}) =>
  traceContour((x, y) => x.map((value, index) => f(value, y[index])), { x: [-2, 2], y: [-2, 2], columns: 40, rows: 40, ...options })

const circle = (x: number, y: number) => x * x + y * y - 1

/** The largest radial error of the drawn line around the unit circle. */
function circleError(cells: number, shift = 0) {
  const { lines } = trace((x, y) => circle(x - shift, y + shift / 2), { columns: cells, rows: cells })
  expect(lines).toHaveLength(1)
  expect(lines[0].closed).toBe(true)
  return Math.max(...withMiddles(lines[0].points, true).map(([x, y]) => Math.abs(Math.hypot(x - shift, y + shift / 2) - 1)))
}

describe('implicit curves', () => {
  it('draws a circle with an error below h²/r that falls four times when h is halved', () => {
    for (const shift of [0, 0.0123]) {
      const errors = [20, 40, 80, 160].map(cells => circleError(cells, shift))
      errors.forEach((error, index) => {
        const h = 4 / (20 * 2 ** index)
        expect(error).toBeLessThan(h * h)
        if (index > 0) {
          expect(errors[index - 1] / error).toBeGreaterThan(3)
          expect(errors[index - 1] / error).toBeLessThan(5.5)
        }
      })
    }
  })

  it('puts the corners of the line on the curve itself, better than the old refinement (M5)', () => {
    const { lines } = trace(circle)
    expect(Math.max(...lines[0].points.map(p => Math.abs(Math.hypot(...p) - 1)))).toBeLessThan(1e-9)
  })

  it('has the length of an ellipse from elliptic integrals', () => {
    const { lines } = trace((x, y) => (x * x) / 9 + (y * y) / 4 - 1, { x: [-4, 4], y: [-3, 3], columns: 200, rows: 150 })
    expect(lines).toHaveLength(1)
    expect(polylineLength(lines[0].points, true) / reference.lengths.ellipse).toBeCloseTo(1, 4)
  })

  it('goes through the points that SciPy finds on a cubic curve', () => {
    const { lines } = trace((x, y) => y ** 3 + y - (x ** 3 - 2 * x + Math.sin(3 * x)), { columns: 100, rows: 100 })
    expect(lines).toHaveLength(1)
    expect(lines[0].closed).toBe(false)
    for (const p of reference.cubic) expect(distanceToPolyline(p as Vec2, lines[0].points)).toBeLessThan(1e-3)
  })

  it('keeps two separate circles apart', () => {
    const { lines } = trace((x, y) => Math.min(circle(2 * (x + 1), 2 * y), circle(2 * (x - 1), 2 * y)), { columns: 80, rows: 80 })
    expect(lines).toHaveLength(2)
    for (const { points, closed } of lines) {
      expect(closed).toBe(true)
      expect(polylineLength(points, true)).toBeCloseTo(Math.PI, 1)
    }
    expect(lines.map(({ points }) => Math.sign(points[0][0])).sort()).toEqual([-1, 1])
  })

  it.each([40, 41, 37])('draws x*y = 0 as two crossing lines on a grid with %d cells', cells => {
    const { lines, isolated } = trace((x, y) => x * y, { columns: cells, rows: cells })
    expect(isolated).toEqual([])
    expect(lines).toHaveLength(2)
    for (const { points, closed } of lines) {
      expect(closed).toBe(false)
      expect(Math.max(...points.map(([x, y]) => Math.min(Math.abs(x), Math.abs(y))))).toBeLessThan(1e-9)
      expect(polylineLength(points)).toBeCloseTo(4, 9)
      expect(distanceToPolyline([0, 0], points)).toBeLessThan(1e-9)
    }
    // One is horizontal, the other vertical
    const isVertical = lines.map(({ points }) => Math.abs(points[0][1]) > 1)
    expect(isVertical.sort()).toEqual([false, true])
  })

  it('draws crossing lines of other slopes, also when the crossing is between grid points', () => {
    for (const slope of [1, 0.5, 0.3]) {
      const [a, b] = [0.0317, -0.0211]
      const { lines } = trace((x, y) => (y - b) ** 2 - (slope * (x - a)) ** 2)
      expect(lines).toHaveLength(2)
      for (const { points } of lines) {
        const error = ([x, y]: Vec2) => Math.abs(Math.abs(y - b) - slope * Math.abs(x - a)) / Math.hypot(1, slope)
        expect(Math.max(...withMiddles(points).map(error))).toBeLessThan(1e-6)
        expect(distanceToPolyline([a, b], points)).toBeLessThan(1e-6)
        // It goes straight on through the crossing
        expect(distance(points[0], points.at(-1)!)).toBeCloseTo(polylineLength(points), 6)
      }
    }
  })

  it('crosses itself in a lemniscate, with the right length', () => {
    const { lines } = trace((x, y) => (x * x + y * y) ** 2 - (x * x - y * y), { x: [-1.3, 1.31], y: [-0.8, 0.79], columns: 160, rows: 100 })
    expect(lines).toHaveLength(1)
    expect(lines[0].closed).toBe(true)
    expect(polylineLength(lines[0].points, true) / reference.lengths.lemniscate).toBeCloseTo(1, 3)
    expect(lines[0].points.filter(p => Math.hypot(...p) < 1e-6)).toHaveLength(2)
  })

  it('keeps the branches of a hyperbola apart, however near they are', () => {
    for (const size of [1e-1, 1e-2, 1e-3]) {
      for (const sign of [1, -1]) {
        const { lines } = trace((x, y) => x * y - sign * size)
        expect(lines).toHaveLength(2)
        for (const { points } of lines) expect(points.every(([x, y]) => x * y * sign > 0 && x * points[0][0] > 0)).toBe(true)
      }
    }
  })

  it('draws nothing for poles and jumps', () => {
    for (const cells of [40, 41]) {
      const grid = { columns: cells, rows: cells }
      expect(trace(x => 1 / x, grid)).toEqual({ lines: [], isolated: [], touches: false, isNarrow: false })
      expect(trace(x => Math.tan(x), { ...grid, x: [1, 2.1] }).lines).toEqual([])
      // On some grid points x + 0.3·y is only rounding, so the value there is 1e16
      expect(trace((x, y) => 1 / (x + 0.3 * y), grid).lines).toEqual([])
      expect(trace(x => Math.floor(x) + 0.5, grid).lines).toEqual([])
    }
  })

  it('draws the zeros of a function that has poles as well', () => {
    // tan(x) = 0 at 0 and ±π, with poles at ±π/2
    const { lines } = trace(x => Math.tan(x), { x: [-4, 4.1], columns: 60 })
    expect(lines.map(({ points }) => points[0][0]).sort((p, q) => p - q)).toEqual([-Math.PI, 0, Math.PI].map(x => expect.closeTo(x, 9)))
    // y/x is zero on the horizontal axis, and x = 0 is a pole
    const quotient = trace((x, y) => y / x, { columns: 41, rows: 41 })
    expect(quotient.lines.flatMap(({ points }) => points).every(p => Math.abs(p[1]) < 1e-9)).toBe(true)
    expect(quotient.lines.reduce((sum, { points }) => sum + polylineLength(points), 0)).toBeCloseTo(4, 9)
  })

  it('draws a steep function, which is not a jump', () => {
    const { lines } = trace((x, y) => Math.tanh(1e7 * (x - 0.3 * y - 0.01)))
    expect(lines).toHaveLength(1)
    expect(Math.max(...lines[0].points.map(([x, y]) => Math.abs(x - 0.3 * y - 0.01)))).toBeLessThan(1e-9)
  })

  it('finds a single point, and nothing where there is no solution', () => {
    const point = trace((x, y) => (x - 0.33) ** 2 + 2 * (y + 0.41) ** 2)
    expect(point.lines).toEqual([])
    expect(point.isolated).toHaveLength(1)
    expect(distance(point.isolated[0], [0.33, -0.41])).toBeLessThan(1e-9)
    expect(trace((x, y) => x * x + y * y + 0.01)).toEqual({ lines: [], isolated: [], touches: false, isNarrow: false })
  })

  it('says when the function touches zero without a change of sign', () => {
    expect(trace((x, y) => (x - y) ** 2).touches).toBe(true)
    expect(trace((x, y) => (x - 0.313 * y - 0.1) ** 2).touches).toBe(true)
    for (const f of [circle, (x: number) => x ** 3, (x: number, y: number) => x * y, (x: number) => x * x - 1]) {
      expect(trace(f).touches).toBe(false)
    }
  })

  it('stops at the border of the domain', () => {
    const { lines } = trace((x, y) => Math.sqrt(x) - y)
    expect(lines).toHaveLength(1)
    expect(lines[0].points.every(([x, y]) => x >= 0 && Math.abs(Math.sqrt(x) - y) < 1e-9)).toBe(true)
  })

  it('draws solutions on the border of the range, on all four sides', () => {
    const grid = { x: [0, 5], y: [0, 5], columns: 50, rows: 50 } as const
    const length = (f: (x: number, y: number) => number) =>
      trace(f, grid).lines.reduce((sum, { points }) => sum + polylineLength(points), 0)
    for (const f of [(_: number, y: number) => y, (_: number, y: number) => 5 - y, (x: number) => x, (x: number) => 5 - x]) {
      expect(length(f)).toBeCloseTo(5, 12)
      expect(length((x, y) => -f(x, y))).toBeCloseTo(5, 12)
    }
    // Two sides that meet in the corner
    const corner = trace((x, y) => x * y, grid)
    expect(corner.lines).toHaveLength(1)
    expect(polylineLength(corner.lines[0].points)).toBeCloseTo(10, 12)
    // Two branches that start in one point of the border: y = |x|, which lies between grid points
    const vee = trace((x, y) => (x - 0.013) ** 2 - y * y, { y: [0, 2] })
    expect(vee.lines).toHaveLength(1)
    expect(vee.lines[0].points.every(([x, y]) => Math.abs(Math.abs(x - 0.013) - y) < 1e-6)).toBe(true)
    // The border of an area without a sign is not a curve
    expect(length((_, y) => Math.max(0, y - 2.5))).toBe(0)
  })

  it('draws curves along grid lines where the function is only rounding noise', () => {
    // It is cos(πx)·sin(πy): five lines across at whole y, and four lines up at x = ±0.5 and ±1.5
    const f = (x: number, y: number) => Math.sin(Math.PI * (x + y)) - Math.sin(Math.PI * x) * Math.cos(Math.PI * y)
    const { lines, isolated } = trace(f)
    expect(isolated).toEqual([])
    const segments = lines.flatMap(({ points }) => points.slice(1).map((p, index) => [points[index], p]))
    const lengthOn = (axis: 0 | 1, at: number) => segments
      .filter(segment => segment.every(p => Math.abs(p[axis] - at) < 1e-9))
      .reduce((sum, [a, b]) => sum + distance(a, b), 0)
    for (const y of [-2, -1, 0, 1, 2]) expect(lengthOn(1, y)).toBeCloseTo(4, 9)
    for (const x of [-1.5, -0.5, 0.5, 1.5]) expect(lengthOn(0, x)).toBeCloseTo(4, 9)
    expect(segments.reduce((sum, [a, b]) => sum + distance(a, b), 0)).toBeCloseTo(36, 9)
  })

  it('finds nothing for 1/sin(πx), whose poles make the values between them look tiny', () => {
    for (const columns of [8, 40]) {
      expect(trace(x => 1 / Math.sin(Math.PI * x), { columns })).toEqual({ lines: [], isolated: [], touches: false, isNarrow: false })
    }
  })

  it('does not depend on the scale', () => {
    // Moved a little, because rounding decides about grid points that lie exactly on the circle
    const moved = (x: number, y: number) => circle(x - 0.0123, y + 0.0045)
    const small = trace((x, y) => 1e-12 * moved(x / 1e-6, y / 1e-6), { x: [-2e-6, 2e-6], y: [-2e-6, 2e-6] })
    const large = trace(moved)
    expect(small.lines).toHaveLength(1)
    expect(small.lines[0].points).toHaveLength(large.lines[0].points.length)
    small.lines[0].points.forEach(([x, y], index) => expect(distance([x / 1e-6, y / 1e-6], large.lines[0].points[index])).toBeLessThan(1e-9))
  })
})

describe('two lines between the same nodes', () => {
  it('are said to be missing', () => {
    // They meet at a small angle, are 0.01 apart, or are the long sides of a thin ellipse
    expect(trace((x, y) => (y - 0.02 * x - 0.013) * (y + 0.02 * x - 0.021)).isNarrow).toBe(true)
    expect(trace((x, y) => (y - x) * (y - x - 0.01)).isNarrow).toBe(true)
    expect(trace((x, y) => x * x + ((y - 0.007) / 0.004) ** 2 - 1).isNarrow).toBe(true)
  })

  it('are not found where all lines are drawn', () => {
    // The ends of round lines cross single edges twice
    for (const size of [0.3, 0.52, 0.999, 1.01, 1.5]) for (const at of [0, 0.013, 0.049]) {
      expect(trace((x, y) => (x - at) ** 2 + y * y - size ** 2).isNarrow, `${size} ${at}`).toBe(false)
      expect(trace((x, y) => (x - at) ** 2 / 4 + 4 * y * y - size ** 2).isNarrow).toBe(false)
      expect(trace((x, y) => y - Math.sin(5 * (x - at)) * size).isNarrow).toBe(false)
      expect(trace((x, y) => (x - at) * y * size).isNarrow).toBe(false)
      expect(trace((x, y) => (y - x) * (y - 0.6 * x) * size).isNarrow).toBe(false)
    }
    expect(trace((x, y) => (x - y) ** 2).isNarrow).toBe(false)
    expect(trace((x, y) => y - Math.tan(3 * x)).isNarrow).toBe(false)
  })
})

describe('several levels', () => {
  const functions: [string, (x: number, y: number) => number, number[]][] = [
    ['circles', (x, y) => x * x + y * y, [-1, 0, 0.5, 1, 2, 3]],
    ['a saddle with a crossing at 0', (x, y) => x * y, [-1, 0, 0.25]],
    ['branches with poles', (x, y) => y - Math.tan(3 * x), [-0.5, 0, 0.5]],
  ]

  it.each(functions)('gives the curves of %s that each level has alone', (_, f, levels) => {
    const onGrid = (x: Float64Array, y: Float64Array) => x.map((value, index) => f(value, y[index]))
    const options = { x: [-2, 2], y: [-2, 2], columns: 40, rows: 40 } as const
    expect(traceContours(onGrid, levels, options)).toEqual(levels.map(level => trace((x, y) => f(x, y) - level)))
  })

  it('calls the function about as often for ten levels as for one, also with more nodes than are worked on at once', () => {
    const roundsFor = (levels: number[], cells: number) => {
      let rounds = 0
      traceContours((x, y) => { rounds++; return x.map((value, index) => value * value + y[index] * y[index]) }, levels, { x: [-2, 2], y: [-2, 2], columns: cells, rows: cells })
      return rounds
    }
    const ten = Array.from({ length: 10 }, (_, index) => 0.3 * (index + 1))
    expect(roundsFor(ten, 40)).toBeLessThanOrEqual(roundsFor([1], 40) + 2)
    // Two groups of five share the grid
    expect(roundsFor(ten, 440)).toBeLessThanOrEqual(2 * roundsFor(ten, 40))
  })
})
