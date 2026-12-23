import { describe, expect, it } from 'vitest'
import { traceContour } from '../../../src/core/math/contour'
import { sampleCurve, sampleGraph } from '../../../src/core/math/curve'
import { traceIsosurface } from '../../../src/core/math/isosurface'
import { meshSurface } from '../../../src/core/math/surface'
import type { Affine } from '../../../src/core/math/affine'
import type { Vec2 } from '../../../src/core/math/vec'

/**
 * How much is asked of the user's function. Times differ from computer to computer, and these numbers
 * do not. `npm run bench` measures the times.
 */

const MOST_ROUNDS = 20
const seen = {
  toScreen: { origin: [600, 400], basis: [[60, 0], [0, -60]] } as Affine<Vec2>,
  visible: { min: [0, 0], max: [1200, 800] } as { min: Vec2; max: Vec2 },
}
const { sin, cos, tan, floor } = Math

function counter() {
  const work = { rounds: 0, points: 0 }
  const count = (f: (...numbers: number[]) => number) => (...inputs: Float64Array[]) => {
    work.rounds++
    work.points += inputs[0].length
    return inputs[0].map((_, index) => f(...inputs.map(input => input[index])))
  }
  return { work, count }
}

describe('the work for a graph', () => {
  it.each<[string, (x: number) => number, number, number]>([
    ['sin(x)', sin, 1, 5_000],
    ['tan(x)', tan, 7, 8_000],
    ['tan(10x)', x => tan(10 * x), 65, 40_000],
    ['tan(50x)', x => tan(50 * x), 319, 150_000],
    ['floor(x / 2)', x => floor(x / 2), 11, 6_000],
  ])('%s', (_, f, parts, most) => {
    const { work, count } = counter()
    const result = sampleGraph(count(f), { range: [-10, 10], ...seen })
    // The last value of floor(x / 2) is a single point at x = 10
    expect(result.parts).toHaveLength(f(10) === 5 ? parts - 1 : parts)
    expect(result.complete).toBe(true)
    expect(work.rounds).toBeLessThanOrEqual(MOST_ROUNDS)
    expect(work.points).toBeLessThanOrEqual(most)
  })

  it('is not fooled by poles that have the same distance as the samples', () => {
    for (const k of [60 * Math.PI, 120 * Math.PI, 377]) {
      const { parts } = sampleGraph(x => x.map(value => tan(k * value)), { range: [-10, 10], ...seen })
      const piece = ([x]: Vec2) => floor((k * x) / Math.PI + 0.5)
      expect(new Set(parts.map(part => piece(part[0]))).size).toBeGreaterThan(1000)
      for (const part of parts) expect(piece(part[0])).toBe(piece(part[part.length - 1]))
    }
  })

  it('joins a curve with too much detail when it stays in the picture', () => {
    const { parts, complete } = sampleGraph(x => x.map(value => sin(5000 * value)), { range: [-10, 10], ...seen })
    expect(complete).toBe(false)
    expect(parts).toHaveLength(1)
  })

  it('a rough picture has the same parts and needs less', () => {
    const [fine, rough] = [counter(), counter()]
    const parts = [fine, rough].map(({ count }, index) =>
      sampleGraph(count(x => tan(30 * x)), { range: [-10, 10], ...seen, isRough: index === 1 }).parts.length)
    expect(parts).toEqual([191, 191])
    expect(rough.work.points).toBeLessThan(0.9 * fine.work.points)
  })
})

it('the work for a parametric curve with poles', () => {
  const work = { rounds: 0, points: 0 }
  const { parts } = sampleCurve<Vec2>(t => {
    work.rounds++
    work.points += t.length
    return [t.map(tan), t.map(value => 1 / tan(value))]
  }, { range: [-10, 10], ...seen })
  expect(parts).toHaveLength(14)
  expect(work.rounds).toBeLessThanOrEqual(MOST_ROUNDS)
  expect(work.points).toBeLessThanOrEqual(20_000)
})

describe('the work for an implicit curve', () => {
  // The grid itself has (cells + 1)² points
  it.each<[string, (x: number, y: number) => number, number, number, number]>([
    ['a circle', (x, y) => x * x + y * y - 25, 200, 1, 50_000],
    ['y = tan(x)', (x, y) => y - tan(x), 200, 7, 110_000],
    ['sin(x·y) = 0', (x, y) => sin(x * y), 400, 126, 450_000],
    ['tan(x·y) = 1', (x, y) => tan(x * y) - 1, 400, 128, 1_000_000],
    ['a jump along a line', (x, y) => floor(x + 0.3 * y) + 0.5, 200, 0, 250_000],
  ])('%s', (_, f, cells, lines, most) => {
    const { work, count } = counter()
    const result = traceContour(count(f), { x: [-10, 10], y: [-10, 10], columns: cells, rows: cells })
    expect(result.lines).toHaveLength(lines)
    expect(work.rounds).toBeLessThanOrEqual(MOST_ROUNDS)
    expect(work.points).toBeLessThanOrEqual(most)
  })
})

describe('the work for a surface', () => {
  it.each<[string, (x: number, y: number) => number, number]>([
    ['sin(x)·cos(y)', (x, y) => sin(x) * cos(y), 60_000],
    ['tan(x + y)', (x, y) => tan(x + y), 300_000],
    ['1 / (x² + y²)', (x, y) => 1 / (x * x + y * y), 70_000],
    ['floor(x) + floor(y)', (x, y) => floor(x) + floor(y), 500_000],
  ])('%s', (_, f, most) => {
    const { work, count } = counter()
    expect(meshSurface(count(f), { x: [-5, 5], y: [-5, 5], columns: 100, rows: 100 }).triangles.length).toBeGreaterThan(0)
    expect(work.rounds).toBeLessThanOrEqual(MOST_ROUNDS)
    expect(work.points).toBeLessThanOrEqual(most)
  })
})

describe('the work for an implicit surface', () => {
  // The grid itself has 51³ = 132,651 points
  it.each<[string, (x: number, y: number, z: number) => number, number]>([
    ['a sphere', (x, y, z) => x * x + y * y + z * z - 4, 300_000],
    ['z = tan(x)', (x, _y, z) => z - tan(x), 600_000],
    ['gyroid', (x, y, z) => sin(x) * cos(y) + sin(y) * cos(z) + sin(z) * cos(x), 900_000],
  ])('%s', (_, f, most) => {
    const { work, count } = counter()
    traceIsosurface(count(f), { x: [-5, 5], y: [-5, 5], z: [-5, 5], cells: [50, 50, 50] })
    expect(work.rounds).toBeLessThanOrEqual(MOST_ROUNDS)
    expect(work.points).toBeLessThanOrEqual(most)
  })
})
