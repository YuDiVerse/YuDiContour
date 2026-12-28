import { describe, expect, it } from 'vitest'
import { compose, type Affine } from '../../../src/core/math/affine'
import { boardToScreen } from '../../../src/core/math/camera'
import { sampleCurve, sampleGraph, type CurveOptions } from '../../../src/core/math/curve'
import type { Vec2, Vec3 } from '../../../src/core/math/vec'
import reference from '../../fixtures/math-reference.json'
import { distanceToPolyline, placement, polylineLength } from './helpers'

const SIZE = { width: 800, height: 600 }
/** 50 pixels for each unit, so the visible part is 16 wide and 12 high. */
const view: CurveOptions<Vec2> = {
  range: [-8, 8],
  toScreen: boardToScreen({ x: 0, y: 0, zoom: 50 }, SIZE),
  visible: { min: [0, 0], max: [SIZE.width, SIZE.height] },
}
const graph = (f: (x: number) => number, options: Partial<CurveOptions<Vec2>> = {}) =>
  sampleGraph(x => x.map(f), { ...view, ...options })

/** The largest distance in pixels between the drawn line and the graph, looked at between its corners. */
function worstError(parts: Vec2[][], f: (x: number) => number, zoom = 50) {
  let worst = 0
  for (const part of parts) {
    for (let index = 1; index < part.length; index++) {
      const [a, b] = [part[index - 1], part[index]]
      for (const t of [0.25, 0.5, 0.75]) {
        const p: Vec2 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
        // Distance to the tangent, because a steep line is allowed to be a little too high
        const slope = (f(p[0] + 1e-7) - f(p[0] - 1e-7)) / 2e-7
        worst = Math.max(worst, Math.abs(p[1] - f(p[0])) / Math.hypot(1, slope) * zoom)
      }
    }
  }
  return worst
}

describe('graphs of functions', () => {
  it('draws smooth functions within half a pixel and with the right length', () => {
    for (const f of [Math.sin, (x: number) => x ** 3 / 20, (x: number) => 5 * Math.sin(20 * x), (x: number) => Math.exp(-x * x)]) {
      const { parts, complete } = graph(f)
      expect(complete).toBe(true)
      expect(parts).toHaveLength(1)
      expect(worstError(parts, f)).toBeLessThan(0.5)
    }
    const { parts } = graph(Math.sin, { range: [0, 2 * Math.PI], tolerance: 0.01 })
    expect(polylineLength(parts[0])).toBeCloseTo(reference.lengths.sine, 3)
  })

  it('uses few points for a straight line', () => {
    const { parts } = graph(x => 2 * x - 1)
    expect(parts).toHaveLength(1)
    expect(parts[0].length).toBeLessThan(1000)
  })

  // The poles between -8 and 8 are at ±π/2, ±3π/2 and ±5π/2. The largest zoom only shows π/2
  it.each([[10, 0, 6], [50, 0, 6], [400, 1.5, 1]])('breaks tan(x) at every pole and never joins across it, at zoom %d', (zoom, x, count) => {
    const toScreen = boardToScreen({ x, y: 0, zoom }, SIZE)
    const { parts } = graph(Math.tan, { toScreen })
    const poles = count === 1 ? [Math.PI / 2] : [-5, -3, -1, 1, 3, 5].map(n => (n * Math.PI) / 2)
    expect(parts).toHaveLength(count + 1)
    poles.forEach((pole, index) => {
      expect(parts[index].at(-1)![0]).toBeLessThan(pole)
      expect(parts[index + 1][0][0]).toBeGreaterThan(pole)
    })
    // It ends a little outside the visible part: on top before the pole and at the bottom after it
    const edge = (SIZE.height / 2 / zoom) * 1.5
    for (const part of parts.slice(1, -1)) {
      expect(part[0][1]).toBeCloseTo(-edge, 6)
      expect(part.at(-1)![1]).toBeCloseTo(edge, 6)
    }
    expect(worstError(parts, Math.tan, zoom)).toBeLessThan(0.5)
  })

  it('breaks 1/x whether or not a sample hits the pole', () => {
    for (const range of [[-8, 8], [-8, 7.77]] as const) {
      const { parts } = graph(x => 1 / x, { range })
      expect(parts).toHaveLength(2)
      expect(parts[0].every(([x, y]) => x < 0 && y < 0)).toBe(true)
      expect(parts[1].every(([x, y]) => x > 0 && y > 0)).toBe(true)
    }
  })

  it('draws nothing in the visible part between the two sides of 1/x²', () => {
    const { parts } = graph(x => 1 / x ** 2)
    expect(parts).toHaveLength(2)
    expect(parts[0].at(-1)![1]).toBeCloseTo(9, 6)
    expect(parts[1][0][1]).toBeCloseTo(9, 6)
  })

  it('draws the steps of floor(x) up to the jump', () => {
    const { parts } = graph(Math.floor, { range: [-2.5, 2.5] })
    expect(parts).toHaveLength(6)
    parts.forEach((part, index) => {
      expect(part.every(p => p[1] === index - 3)).toBe(true)
      expect(part[0][0]).toBeCloseTo(Math.max(-2.5, index - 3), 9)
      expect(part.at(-1)![0]).toBeCloseTo(Math.min(2.5, index - 2), 9)
    })
  })

  it('breaks sign(x), whose value at the jump lies in the middle of it', () => {
    const { parts } = graph(Math.sign)
    expect(parts.map(part => part[0][1])).toEqual([-1, 1])
  })

  it('does not break a steep but continuous slope', () => {
    for (const steepness of [1e2, 1e4, 1e6, 1e8]) {
      const { parts } = graph(x => 3 * Math.tanh(steepness * (x - 0.1234)))
      expect(parts).toHaveLength(1)
    }
    expect(graph(x => 1e5 * x).parts).toHaveLength(1)
    expect(graph(Math.cbrt).parts).toHaveLength(1)
  })

  it('goes to the end of the domain', () => {
    const root = graph(Math.sqrt)
    expect(root.parts).toHaveLength(1)
    expect(root.parts[0][0][0]).toBeCloseTo(0, 9)
    expect(root.parts[0][0][1]).toBeLessThan(1e-4)
    const arc = graph(x => Math.sqrt(1 - x * x))
    expect(arc.parts).toHaveLength(1)
    expect(arc.parts[0][0][0]).toBeCloseTo(-1, 9)
    expect(arc.parts[0].at(-1)![0]).toBeCloseTo(1, 9)
    expect(polylineLength(arc.parts[0])).toBeCloseTo(Math.PI, 2)
    const log = graph(Math.log)
    expect(log.parts).toHaveLength(1)
    expect(log.parts[0][0][1]).toBeCloseTo(-9, 6)
  })

  it('gives the same picture for the same function at another scale', () => {
    const f = (x: number) => (x < 0.3 ? Math.sin(3 * x) : Math.sin(3 * x) + 1)
    const small = graph(f, { range: [-2, 2] })
    const toScreen = compose(view.toScreen, placement<Vec2>([0, 0], [[1e6, 0], [0, 1e-9]]))
    const large = graph(x => 1e9 * f(1e6 * x), { range: [-2e-6, 2e-6], toScreen })
    expect(large.parts).toHaveLength(2)
    expect(large.parts.map(part => part.length)).toEqual(small.parts.map(part => part.length))
  })

  it('measures in pixels in a skewed frame too', () => {
    // j points almost along i, so heights are hardly visible and few points are enough
    const skewed: Affine<Vec2> = compose(view.toScreen, placement<Vec2>([0, 0], [[1, 0], [0.5, 0.01]]))
    const { parts } = graph(x => Math.sin(x), { toScreen: skewed })
    expect(parts).toHaveLength(1)
    expect(parts[0].length).toBeLessThan(graph(Math.sin).parts[0].length * 1.5)
  })

  it('has no parts when there is no value or nothing is visible', () => {
    expect(graph(() => NaN).parts).toEqual([])
    expect(graph(() => 1e6).parts).toEqual([])
  })

  it('finds a curve that is out of view at every first sample', () => {
    // At whole x it is 20, which is above the view. It comes down to 0 between them
    const wave = (x: number) => 10 + 10 * Math.cos(2 * Math.PI * x)
    const [wide, narrow] = [graph(wave, { range: [-1000, 1000] }), graph(wave, { range: [-12, 12] })]
    expect(wide).toEqual(narrow)
    // One valley for each of the 24 units that are visible with the margin
    expect(wide.parts).toHaveLength(24)
    expect(worstError(wide.parts, wave)).toBeLessThan(0.6)
    // Also when the steps cannot be put in the visible part
    const coarse = graph(wave, { range: [-8, 8], start: 16 })
    expect(coarse.parts).toHaveLength(16)
    expect(graph(wave, { range: [500, 600] }).parts).toEqual([])
  })

  it('stops at the limit and says so', () => {
    let evaluated = 0
    const result = sampleGraph(x => {
      evaluated += x.length
      return x.map(value => 4 * Math.sin(1 / value))
    }, { ...view, maxPoints: 5000 })
    expect(result.complete).toBe(false)
    expect(evaluated).toBeLessThanOrEqual(5000)
  })

  it('accepts a function with plain lists, and refuses a wrong number of values', () => {
    const plain = sampleGraph(x => Array.from(x, Math.cos), view)
    expect(plain.parts).toEqual(graph(Math.cos).parts)
    expect(() => sampleGraph(() => [1, 2, 3], view)).toThrow('returned 3 values')
    expect(() => graph(Math.sin, { range: [1, 1] })).toThrow(RangeError)
  })
})

describe('parametric curves', () => {
  it('has the length that SciPy gives for a spiral and an ellipse', () => {
    const spiral = sampleCurve<Vec2>(t => [t.map(v => v * Math.cos(v)), t.map(v => v * Math.sin(v))],
      { ...view, visible: undefined, range: [0, 6 * Math.PI], tolerance: 0.01 })
    expect(spiral.parts).toHaveLength(1)
    expect(polylineLength(spiral.parts[0]) / reference.lengths.spiral).toBeCloseTo(1, 4)
    const ellipse = sampleCurve<Vec2>(t => [t.map(v => 3 * Math.cos(v)), t.map(v => 2 * Math.sin(v))],
      { ...view, range: [0, 2 * Math.PI], tolerance: 0.01 })
    expect(polylineLength(ellipse.parts[0]) / reference.lengths.ellipse).toBeCloseTo(1, 4)
  })

  it('cuts a circle that is larger than the visible part into its visible arcs', () => {
    const { parts } = sampleCurve<Vec2>(t => [t.map(v => 11 * Math.cos(v)), t.map(v => 11 * Math.sin(v))],
      { ...view, range: [0, 2 * Math.PI] })
    // The box with its margin is 24 by 18, so only the arcs around the four corners are inside
    const inside = parts.flat()
    expect(inside.every(([x, y]) => Math.abs(x) <= 12 + 1e-9 && Math.abs(y) <= 9 + 1e-9)).toBe(true)
    expect(inside.every(p => Math.abs(Math.hypot(...p) - 11) * 50 < 0.5)).toBe(true)
  })

  it('finds the few turns of a long spiral that cross the view', () => {
    const centre = -300
    const { parts, complete } = sampleCurve<Vec2>(t => [t.map(v => v * Math.cos(v)), t.map(v => v * Math.sin(v))],
      { ...view, toScreen: boardToScreen({ x: 0, y: centre, zoom: 50 }, SIZE), range: [0, 200 * Math.PI] })
    expect(complete).toBe(true)
    // At the bottom t is 3π/2 + 2πn. The view with its margin goes from -309 to -291
    const turns = Array.from({ length: 100 }, (_, n) => 1.5 * Math.PI + 2 * Math.PI * n).filter(t => t > 291 && t < 309)
    expect(turns.length).toBeGreaterThan(1)
    for (const t of turns) expect(Math.min(...parts.map(part => distanceToPolyline([0, -t], part)))).toBeLessThan(0.02)
    expect(parts.flat().every(p => Math.abs(p[0]) <= 12 + 1e-9 && Math.abs(p[1] - centre) <= 9 + 1e-9)).toBe(true)
  })

  it('works in 3D', () => {
    const toScreen = placement<Vec3>([0, 0, 0], [[50, 0, 0], [0, 50, 0], [0, 0, 50]])
    const { parts } = sampleCurve<Vec3>(t => [t.map(Math.cos), t.map(Math.sin), t.map(v => 0.2 * v)],
      { range: [0, 6 * Math.PI], toScreen, tolerance: 0.01 })
    expect(parts).toHaveLength(1)
    expect(polylineLength(parts[0]) / reference.lengths.helix).toBeCloseTo(1, 4)
  })

  it('breaks where one coordinate jumps', () => {
    const { parts } = sampleCurve<Vec2>(t => [t, t.map(v => (v < 1 ? 0 : 2))], { ...view, range: [0, 2] })
    expect(parts).toHaveLength(2)
    expect(distanceToPolyline([1, 1], parts[0])).toBeCloseTo(1, 6)
  })
})

describe('where the parts begin', () => {
  it('is the parameter of their first point, also at the border and at a break', () => {
    const toScreen: Affine<Vec2> = { origin: [0, 0], basis: [[100, 0], [0, 100]] }
    const visible: CurveOptions<Vec2>['visible'] = { min: [0, 0], max: [400, 400] }
    // From −1 on it is visible with the margin around the box, and 1/(x − 2) goes away at 2
    const { parts, froms } = sampleCurve<Vec2>(t => [t, t.map(x => 1 / (x - 2))], { range: [-3, 6], toScreen, visible })
    expect(froms).toHaveLength(parts.length)
    parts.forEach(([[x]], index) => expect(froms[index]).toBeCloseTo(x, 9))
    expect(parts.length).toBeGreaterThan(1)
  })
})
