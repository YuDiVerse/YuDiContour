import { describe, expect, it } from 'vitest'
import { endless } from '../../../src/core/math/steep'

const PIXELS: [number, number] = [60, 60]

describe('upright ends on a logarithmic axis', () => {
  it('go on to the end of the drawing', () => {
    expect(endless([[[1, 0], [1 + 1e-9, 5], [1 + 1e-9, 8]]], PIXELS, [-10, 10])).toEqual([[[1, -10], [1, 0], [1 + 1e-9, 5], [1 + 1e-9, 8], [1 + 1e-9, 10]]])
    // Further than the drawing already
    expect(endless([[[0, 0], [1, 5], [1, 12]]], PIXELS, [-10, 10])).toEqual([[[0, 0], [1, 5], [1, 12], [1, 12]]])
  })

  it('are one line with the pieces that follow', () => {
    expect(endless([[[0, 0], [1, 5], [1, 7]], [[1, 8]], [[1, 9], [1, 9.5]]], PIXELS, [-10, 10])).toHaveLength(1)
  })

  it('never join a jump, or both sides of a pole', () => {
    const jump: [number, number][][] = [[[0, 0], [1, 0]], [[1 + 1e-12, 5], [2, 5]]]
    expect(endless(jump, PIXELS, [-10, 10])).toEqual(jump)
    // log(1 / x²): up on one side, and down on the other
    const pole = endless([[[-1, 0], [-1e-10, 20], [-1e-12, 24]], [[1e-12, 24], [1e-10, 20], [1, 0]]], PIXELS, [-10, 30])
    expect(pole.map(part => [part[0], part.at(-1)])).toEqual([[[-1, 0], [-1e-12, 30]], [[1e-12, 30], [1, 0]]])
  })
})
