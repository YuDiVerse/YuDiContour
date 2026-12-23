import { describe, expect, it } from 'vitest'
import type { Affine } from '../../../src/core/math/affine'
import { clipLine, clipPolygon, clipSegment, clipToConvex, isInPolygon, traceLines } from '../../../src/core/math/clip'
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
  it('cuts a square to a diamond, in both directions around it', () => {
    // By hand: the diamond |x| + |y| <= 4 leaves the triangle (0, 0), (4, 0), (0, 4) of the square from 0 to 9
    const square: Vec2[] = [[0, 0], [9, 0], [9, 9], [0, 9]]
    const diamond: Vec2[] = [[4, 0], [0, 4], [-4, 0], [0, -4]]
    const wanted = [[0, 0], [0, 4], [4, 0]]
    for (const around of [diamond, [...diamond].reverse()]) {
      const cut = new Set(clipToConvex(square, around).map(point => point.map(value => value + 0).join()))
      expect([...cut].sort()).toEqual(wanted.map(String).sort())
    }
    expect(clipToConvex([[5, 5], [9, 5], [9, 9]], diamond)).toEqual([])
    expect(clipToConvex(square, [[0, 0], [5, 5], [9, 9]])).toEqual([])
  })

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
    expect(trace([near], SAME, 0.5).path).toBe('M0,0 L0.5,0 L1,0')
    expect(trace([near.slice(0, 31)], SAME, 0.5).path).toBe('M0,0 L0.3,0')
  })

  it('gives single points on their own', () => {
    expect(trace([[[3, 4]], [[30, 4]], [[1, 1], [2, 1]]])).toEqual({ path: 'M1,1 L2,1', points: [[3, 4]] })
  })
})
