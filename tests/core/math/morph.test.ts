import { describe, expect, it } from 'vitest'
import type { Lines } from '../../../src/core/math/lines'
import { alignLines, alignRings } from '../../../src/core/math/morph'

type Point = [number, number]

const closed = (...rings: Point[][]): Lines => {
  let end = 0
  const whole = rings.map(ring => [...ring, ring[0]])
  return { dimension: 2, points: Float64Array.from(whole.flat(2)), ends: Uint32Array.from(whole.map(ring => (end += ring.length))) }
}
const open = (parts: number[][]): Lines => {
  let end = 0
  return { dimension: 2, points: Float64Array.from(parts.flat()), ends: Uint32Array.from(parts.map(part => (end += part.length / 2))) }
}
const bar = (left: number, width: number, height: number): Point[] => [[left, 0], [left + width, 0], [left + width, height], [left, height]]
/** The lines at a moment, as lists of points. */
const at = ({ dimension, from, to, ends }: ReturnType<typeof alignLines>, part: number): Point[][] =>
  Array.from(ends, (end, index) => Array.from({ length: end - (index === 0 ? 0 : ends[index - 1]) }, (_, step) => {
    const start = ((index === 0 ? 0 : ends[index - 1]) + step) * dimension
    return [0, 1].map(axis => from[start + axis] + part * (to[start + axis] - from[start + axis])) as Point
  }))

describe('what belongs together when a line changes', () => {
  it('keeps a bar a bar at every moment, from a flat one to a high one', () => {
    const change = alignLines(closed(bar(0, 2, 0.1)), closed(bar(1, 0.5, 5)), true)
    for (const part of [0, 0.25, 0.5, 0.75, 1]) {
      const [corners] = at(change, part)
      const [left, right, top] = [part, 2 - part / 2, 0.1 + part * 4.9]
      expect(corners).toHaveLength(5)
      for (const [x, y] of corners) {
        expect(Math.min(Math.abs(x - left), Math.abs(x - right))).toBeCloseTo(0, 12)
        expect(Math.min(Math.abs(y), Math.abs(y - top))).toBeCloseTo(0, 12)
      }
      expect(corners[0]).toEqual(corners[4])
    }
  })

  it('does not turn a square that only moves, whichever corner is its first one', () => {
    const square: Point[] = [[0, 0], [1, 0], [1, 1], [0, 1]]
    const moved = square.map(([x, y]): Point => [x + 3, y + 1])
    for (let first = 0; first < 4; first++) {
      const { from, to } = alignRings(square, [...moved.slice(first), ...moved.slice(0, first)])
      from.forEach(([x, y], index) => {
        expect(to[index][0]).toBeCloseTo(x + 3, 12)
        expect(to[index][1]).toBeCloseTo(y + 1, 12)
      })
    }
  })

  it('lets a part without a partner near by appear where it is, instead of flying through the picture', () => {
    const change = alignLines(closed(bar(0, 1, 1), bar(1, 1, 1)), closed(bar(0, 1, 2), bar(1, 1, 2), bar(40, 1, 2)), true)
    expect(change.ends).toHaveLength(2)
    expect(change.leaving).toBeNull()
    expect(Math.min(...change.arriving!.points.filter((_, index) => index % 2 === 0))).toBe(40)
    // The same on both sides at once
    const other = alignLines(closed(bar(0, 1, 1), bar(1, 1, 1), bar(-40, 1, 1)), closed(bar(0, 1, 2), bar(1, 1, 2), bar(40, 1, 2), bar(50, 1, 2)), true)
    expect(other.ends).toHaveLength(2)
    expect(other.leaving!.ends).toHaveLength(1)
    expect(other.arriving!.ends).toHaveLength(2)
  })

  it('leaves a way as it is when it only gets longer', () => {
    const way = [0, 0, 4, 0, 4, 1, 5, 7]
    for (const [a, b] of [[way.slice(0, 6), way], [way, way.slice(0, 6)]]) {
      const { from, to, ends } = alignLines(open([a]), open([b]))
      const middle = [...from].map((value, index) => (value + to[index]) / 2)
      expect(middle).toEqual([0, 0, 4, 0, 4, 1, 4.5, 4])
      expect([...ends]).toEqual([4])
    }
    // Two ways, of which only the second one is longer afterwards, and a graph
    const both = alignLines(open([[0, 0, 1, 1], way.slice(0, 6).map(value => value + 20)]), open([[0, 0, 1, 1], way.map(value => value + 20)]))
    expect([...both.from]).toEqual([0, 0, 1, 1, 20, 20, 24, 20, 24, 21, 24, 21])
    expect([...both.to]).toEqual([0, 0, 1, 1, 20, 20, 24, 20, 24, 21, 25, 27])
    expect([...alignLines(open([[0, 0, 1, 5]]), open([[0, 0, 1, 5, 2, 0]])).from]).toEqual([0, 0, 1, 5, 1, 5])
  })

  it('still moves a single shape across the whole picture', () => {
    const change = alignLines(closed(bar(0, 1, 1)), closed(bar(40, 1, 1)), true)
    expect(at(change, 0.5)[0][0][0]).toBeCloseTo(20, 0)
    expect([change.leaving, change.arriving]).toEqual([null, null])
  })
})
