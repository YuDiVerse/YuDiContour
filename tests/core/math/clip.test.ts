import { describe, expect, it } from 'vitest'
import type { Affine } from '../../../src/core/math/affine'
import { clipLine, clipPolygon, clipSegment, isInPolygon, thinned, traceLines } from '../../../src/core/math/clip'
import type { Box } from '../../../src/core/math/curve'
import { linesOf } from '../../../src/core/math/lines'
import type { Vec2 } from '../../../src/core/math/vec'

const box: Box<Vec2> = { min: [0, 0], max: [10, 10] }
const SAME: Affine<Vec2> = { origin: [0, 0], basis: [[1, 0], [0, 1]] }

describe('cutting lines', () => {
  it('gives the visible part of a segment, with its own ends when they are visible', () => {
    expect(clipSegment([-5, 5], [15, 5], box)).toEqual([[0, 5], [10, 5]])
    expect(clipSegment([5, 5], [15, 15], box)).toEqual([[5, 5], [10, 10]])
    expect(clipSegment([1, 2], [3, 4], box)).toEqual([[1, 2], [3, 4]])
    expect(clipSegment([-5, 6], [5, 16], box)).toBeNull()
    expect(clipSegment([12, 0], [12, 10], box)).toBeNull()
  })

  it('stays exact when the segment is a billion times as long as the box', () => {
    const [from, to] = clipSegment([-1e10, 5 - 1e10], [1e10, 5 + 1e10], box)!
    expect(from[0]).toBeCloseTo(0, 5)
    expect(from[1]).toBeCloseTo(5, 5)
    expect(to[0]).toBeCloseTo(5, 5)
    expect(to[1]).toBeCloseTo(10, 5)
  })

  it('gives the visible part of an endless line', () => {
    expect(clipLine([100, 3], [-1, 0], box)).toEqual([[10, 3], [0, 3]])
    expect(clipLine([100, 11], [1, 0], box)).toBeNull()
    expect(clipLine([5, 5], [0, 0], box)).toBeNull()
  })
})

describe('areas', () => {
  it('cuts a triangle to the box', () => {
    // By hand: the triangle with the corners (5, 5), (15, 5) and (5, 15) loses everything beyond x = 10 and y = 10
    const cut = clipPolygon([[5, 5], [15, 5], [5, 15]], box)
    const area = cut.reduce((sum, [x, y], index) => {
      const [nextX, nextY] = cut[(index + 1) % cut.length]
      return sum + (x * nextY - nextX * y) / 2
    }, 0)
    expect(area).toBeCloseTo(25, 10)
    expect(clipPolygon([[20, 20], [30, 20], [20, 30]], box)).toEqual([])
    // The box is inside the area
    expect(clipPolygon([[-99, -99], [99, -99], [99, 99], [-99, 99]], box)).toHaveLength(4)
  })

  it('knows what is inside a parallelogram', () => {
    const border: Vec2[] = [[2, 0], [6, 0], [4, 4], [0, 4]]
    expect(isInPolygon([3, 2], border)).toBe(true)
    expect(isInPolygon([1, 1], border)).toBe(false)
    expect(isInPolygon([5.5, 3], border)).toBe(false)
  })
})

describe('paths of curves', () => {
  function trace(parts: Vec2[][], toScreen = SAME, detail = 0) {
    const path: string[] = []
    const points: Vec2[] = []
    traceLines(linesOf(parts, 2), toScreen, box, detail, {
      moveTo: (x, y) => path.push(`M${x},${y}`),
      lineTo: (x, y) => path.push(`L${x},${y}`),
    }, (x, y) => points.push([x, y]))
    return { path: path.join(' '), points }
  }

  it('leaves the gap between two parts open, which is a break of the curve', () => {
    expect(trace([[[1, 1], [2, 2]], [[3, 3], [4, 4], [5, 4]]]).path).toBe('M1,1 L2,2 M3,3 L4,4 L5,4')
  })

  it('leaves out what is outside, and starts a new piece when the curve comes back', () => {
    expect(trace([[[5, 5], [15, 5], [15, 8], [5, 8]]]).path).toBe('M5,5 L10,5 M10,8 L5,8')
    expect(trace([[[-5, 5], [15, 5]]]).path).toBe('M0,5 L10,5')
    expect(trace([[[20, 1], [20, 9], [30, 9]]]).path).toBe('')
  })

  it('goes through a skewed coordinate system', () => {
    // By hand: (1, 2) is the origin (1, 1) and once (2, 1) and twice (0, 3)
    expect(trace([[[0, 0], [1, 2]]], { origin: [1, 1], basis: [[2, 1], [0, 3]] }).path).toBe('M1,1 L3,8')
  })

  it('leaves out points nearer than the detail, but never the last one', () => {
    const near: Vec2[] = Array.from({ length: 101 }, (_, index) => [index / 100, 0])
    const corner: Vec2[] = [...near, ...near.map(([x]): Vec2 => [1, x])]
    expect(trace([corner], SAME, 0.5).path).toBe('M0,0 L1,0 L1,1')
    expect(trace([near.slice(0, 31)], SAME, 0.5).path).toBe('M0,0 L0.3,0')
  })

  it('leaves out the middle of what is straight, and no point lies beside the path', () => {
    const detail = 0.05
    const through = (points: Vec2[]) => {
      const kept: Vec2[] = []
      const take = (x: number, y: number) => { kept.push([x, y]) }
      traceLines(linesOf([points], 2), SAME, box, detail, { moveTo: take, lineTo: take }, () => {})
      return kept
    }
    const farthest = (points: Vec2[], kept: Vec2[]) => Math.max(...points.filter(([, y]) => y >= 0).map(([x, y]) => Math.min(...kept.slice(1).map(([toX, toY], index) => {
      const [fromX, fromY] = kept[index]
      const [wayX, wayY] = [toX - fromX, toY - fromY]
      const part = Math.min(1, Math.max(0, ((x - fromX) * wayX + (y - fromY) * wayY) / (wayX ** 2 + wayY ** 2 || 1)))
      return Math.hypot(x - fromX - part * wayX, y - fromY - part * wayY)
    }))))
    const all = (count: number, at: (part: number) => Vec2) => Array.from({ length: count + 1 }, (_, index) => at(index / count))
    for (const [points, most] of [
      [all(1000, part => [10 * part, 5 + 4 * Math.sin(9 * part)]), 60],
      [all(2000, part => [5 + 3 * Math.cos(2 * Math.PI * part), 5 + 3 * Math.sin(2 * Math.PI * part)]), 45],
      // Back on the same line
      [all(1000, part => [5 + 4 * Math.sin(20 * part), 5]), 10],
      // The top of a narrow peak
      [all(1000, part => [10 * part, 9 - 80 * Math.abs(part - 0.5)]), 6],
    ] as const) {
      const kept = through([...points])
      expect(kept.length).toBeLessThan(most)
      expect(farthest([...points], kept)).toBeLessThan(1.01 * detail)
    }
  })

  it('has fewer points for a picture that moves, with the same ends and breaks', () => {
    const wave = Array.from({ length: 2001 }, (_, index): Vec2 => [index / 200, Math.sin(index / 200)])
    const { points, ends, dimension } = thinned(linesOf([wave, [[3, 4]], [[1, 1], [2, 1]]], 2), 0.01)
    expect(dimension).toBe(2)
    expect(ends).toHaveLength(3)
    expect(ends[0]).toBeLessThan(200)
    expect([ends[1] - ends[0], ends[2] - ends[1]]).toEqual([1, 2])
    expect([...points.slice(2 * ends[0])]).toEqual([3, 4, 1, 1, 2, 1])
    expect([...points.slice(0, 2), ...points.slice(2 * ends[0] - 2, 2 * ends[0])]).toEqual([...wave[0], ...wave[2000]])
    // Each middle between two of them is where the sine is
    for (let index = 0; index < ends[0] - 1; index++) {
      const [x, y, toX, toY] = points.slice(2 * index, 2 * index + 4)
      expect(Math.abs((y + toY) / 2 - Math.sin((x + toX) / 2))).toBeLessThan(0.01)
    }
  })

  it('gives single points on their own', () => {
    expect(trace([[[3, 4]], [[30, 4]], [[1, 1], [2, 1]]])).toEqual({ path: 'M1,1 L2,1', points: [[3, 4]] })
  })
})
