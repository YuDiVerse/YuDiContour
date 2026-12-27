// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { boardToScreen } from '../../src/core/math/camera'
import type { Vec2 } from '../../src/core/math/vec'
import { gridLinesOf, labelsOf, TakenPlaces, type GridPlace, type Label } from '../../src/render2d/grid'

const SIZE = { width: 1000, height: 600 }
const visible = { min: [0, 0] as Vec2, max: [1000, 600] as Vec2 }
const board = (x: number, y: number, zoom: number, gridStep = 1): GridPlace => ({ toScreen: boardToScreen({ x, y, zoom }, SIZE), visible, gridStep })
const skewed = (i: Vec2, j: Vec2): GridPlace => ({ toScreen: { origin: [500, 300], basis: [i, j] }, visible, gridStep: 1 })
const widthOf = (text: string) => 7 * text.length
const ZOOMS = Array.from({ length: 241 }, (_, index) => 10 ** (index / 20 - 6))

describe('grid lines', () => {
  it('stand at the multiples of the grid step', () => {
    const lines = gridLinesOf(board(0, 0, 50))
    const vertical = lines.filter(({ from, to }) => from[0] === to[0]).map(({ from }) => from[0]).sort((a, b) => a - b)
    // 50 pixels per unit: from -10 to 10, without the axis
    expect(vertical.filter(x => x % 50 === 0)).toEqual([...Array(21).keys()].filter(index => index !== 10).map(index => 50 * index))
    // With a step of 3 only every third of them
    const wide = gridLinesOf(board(0, 0, 50, 3)).filter(({ from, to }) => from[0] === to[0] && from[0] > 500)
    expect(wide.map(({ from }) => from[0]).slice(0, 3)).toEqual([515, 530, 545])
    expect(wide.filter(({ strength }) => strength === 1).map(({ from }) => Math.round(from[0] * 1e6) / 1e6)).toEqual([650, 800, 950])
  })

  it('never jump from one zoom to the next, from 1e-6 to 1e6', () => {
    const strongest = (zoom: number, value: number) =>
      gridLinesOf(board(0, 0, zoom)).find(({ from, to }) => from[0] === to[0] && Math.abs(from[0] - 500 - value * zoom) < 1e-3)?.strength ?? 0
    for (const zoom of ZOOMS) {
      const lines = gridLinesOf(board(0, 0, zoom))
      expect(lines.length).toBeGreaterThan(4)
      expect(lines.length).toBeLessThan(260)
      // The line 100 pixels away, in a round number of units, gets stronger or weaker by a small amount
      const value = 10 ** Math.round(Math.log10(100 / zoom))
      expect(Math.abs(strongest(zoom, value) - strongest(zoom * 1.05, value))).toBeLessThan(0.05)
    }
  })

  it('lie on whole coordinates in a skewed frame', () => {
    // i = (50, 0) and j = (25, -50): u = (dx + dy / 2) / 50 and v = -dy / 50 for a point (dx, dy) from the origin
    for (const { from: [x, y], to: [endX, endY] } of gridLinesOf(skewed([50, 0], [25, -50])).filter(({ strength }) => strength === 1)) {
      const [u, v, endU, endV] = [(x - 500 + (y - 300) / 2) / 50, (300 - y) / 50, (endX - 500 + (endY - 300) / 2) / 50, (300 - endY) / 50]
      const [value, end] = Math.abs(u - endU) < 1e-9 ? [u, endU] : [v, endV]
      expect(end).toBeCloseTo(value, 9)
      expect(value).toBeCloseTo(Math.round(value), 9)
    }
  })

  it('are none for base vectors on one line, and few for a very short one', () => {
    expect(gridLinesOf(skewed([50, 0], [100, 0]))).toEqual([])
    expect(gridLinesOf(skewed([50, 0], [0, 1e-11])).length).toBeLessThan(400)
    expect(gridLinesOf(skewed([1e-9, 0], [1e9, 1])).length).toBeLessThan(400)
  })
})

describe('labels', () => {
  const pixelOf = ({ toScreen: { origin, basis } }: GridPlace, { axis, text }: Label): Vec2 =>
    [origin[0] + Number(text) * basis[axis!][0], origin[1] + Number(text) * basis[axis!][1]]

  it('stay few with base vectors that are nearly on one line', () => {
    for (const lean of [1e-1, 1e-3, 1e-5, 1e-8]) {
      const place = skewed([50, 0], [50, 50 * lean])
      const labels = labelsOf(place, widthOf)
      expect(labels.length).toBeGreaterThan(4)
      expect(labels.length).toBeLessThan(100)
      for (const label of labels.filter(({ axis }) => axis !== null)) {
        const [x, y] = pixelOf(place, label)
        expect(Math.hypot(label.x - x, label.y - y)).toBeLessThan(40)
      }
      expect(gridLinesOf(place).length).toBeLessThan(400)
    }
  })

  it('say the coordinate of the place where they stand, at every zoom', () => {
    for (const zoom of ZOOMS) {
      const place = board(3.7, -1.2, zoom)
      const labels = labelsOf(place, widthOf).filter(({ axis }) => axis !== null)
      expect(labels.length).toBeGreaterThan(4)
      for (const label of labels) expect(Math.abs(pixelOf(place, label)[label.axis as 0 | 1] - (label.axis === 0 ? label.x : label.y))).toBeLessThan(0.02)
    }
  })

  it('do not touch each other, at every zoom', () => {
    for (const zoom of ZOOMS) {
      for (const place of [board(0, 0, zoom), board(1234.5, -99.9, zoom)]) {
        for (const axis of [0, 1] as const) {
          const labels = labelsOf(place, widthOf).filter(label => label.axis === axis)
          labels.slice(1).forEach((label, index) => {
            const before = labels[index]
            if (axis === 0) expect(label.x - before.x).toBeGreaterThan((label.width + before.width) / 2)
            else expect(before.y - label.y).toBeGreaterThan((label.height + before.height) / 2)
          })
        }
      }
    }
  })

  it('stand at the border of the window when their axis is outside', () => {
    const labels = labelsOf(board(100, 100, 50), widthOf)
    const [bottom, left] = [labels.filter(({ axis }) => axis === 0), labels.filter(({ axis }) => axis === 1)]
    expect(bottom.length).toBeGreaterThan(5)
    expect(left.length).toBeGreaterThan(5)
    for (const { y, height } of bottom) {
      expect(y + height / 2).toBeLessThanOrEqual(600)
      expect(y).toBeGreaterThan(560)
    }
    for (const { x, width } of left) {
      expect(x - width / 2).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(60)
    }
  })

  it('stand on the other side of an axis that is at the border', () => {
    const { toScreen: { basis }, visible, gridStep } = board(0, 0, 50)
    const { min, max } = visible
    const numbers = (origin: Vec2, axis: 0 | 1) => labelsOf({ toScreen: { origin, basis }, visible, gridStep }, widthOf).filter(label => label.axis === axis)
    for (const { x, width } of numbers([min[0] + 8, 300], 1)) expect(x - width / 2).toBeGreaterThan(min[0] + 8)
    for (const { y, height } of numbers([300, max[1] - 8], 0)) expect(y + height / 2).toBeLessThan(max[1] - 8)
    for (const { x, width } of numbers([min[0] + 200, 300], 1)) expect(x + width / 2).toBeLessThan(min[0] + 200)
  })

  it('have one zero when both axes are visible', () => {
    expect(labelsOf(board(0, 0, 50), widthOf).filter(({ text }) => text === '0')).toHaveLength(1)
    // Only the horizontal axis is visible, so its zero has a label like every other number
    expect(labelsOf(board(0, 100, 50), widthOf).filter(({ text }) => text === '0')).toMatchObject([{ axis: 0 }])
  })
})

it('gives a place on the screen only once', () => {
  const taken = new TakenPlaces()
  const label = (x: number, y: number): Label => ({ text: '1', axis: 0, x, y, width: 30, height: 12 })
  expect(taken.take(label(100, 100))).toBe(true)
  expect(taken.take(label(120, 105))).toBe(false)
  expect(taken.take(label(140, 100))).toBe(true)
  expect(taken.take(label(100, 116))).toBe(true)
})
