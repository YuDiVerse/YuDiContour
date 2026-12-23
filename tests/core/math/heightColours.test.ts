import { describe, expect, it } from 'vitest'
import { coloursByHeight } from '../../../src/core/math/heightColours'
import { usualRange } from '../../../src/core/math/usualRange'

const heights = (...values: number[]) => Float64Array.from(values.flatMap(z => [0, 0, z]))
const brightness = ([red, green, blue]: ArrayLike<number> & Iterable<number>) => 0.2126 * red + 0.7152 * green + 0.0722 * blue

describe('the usual range', () => {
  it('is all values when none is far away', () => {
    expect(usualRange([3, -1, 2])).toEqual([-1, 3])
    expect(usualRange([9, 1, 9, 5, 9, 2], 1, 2)).toEqual([1, 5])
    expect(usualRange([4])).toEqual([4, 4])
    expect(usualRange([])).toBeNull()
  })

  it('leaves out a pole', () => {
    const values = Array.from({ length: 2001 }, (_, index) => 1 / ((index - 1000.5) / 1000))
    const [low, high] = usualRange(values)!
    // 4% of the 2001 points are 80, and the 80th one beside the pole is at 0.08
    expect(low).toBeCloseTo(-1 / 0.08, 0)
    expect(high).toBeCloseTo(-low, 0)
    expect(usualRange([...Array(500).fill(0).map((_, index) => index % 10), 1e9])).toEqual([0, 9])
  })
})

describe('colours by height', () => {
  it('go from dark to bright, and are opaque', () => {
    const colours = coloursByHeight(heights(...Array.from({ length: 101 }, (_, index) => index - 50)))
    const all = Array.from({ length: 101 }, (_, index) => colours.subarray(4 * index, 4 * index + 4))
    expect(all.every(colour => colour[3] === 255)).toBe(true)
    all.slice(1).forEach((colour, index) => expect(brightness(colour)).toBeGreaterThanOrEqual(brightness(all[index]) - 1.5))
    expect(brightness(all[100]) - brightness(all[0])).toBeGreaterThan(130)
    // Matplotlib gives (253, 231, 37) for the end and (33, 145, 140) for the middle of the whole table
    ;[253, 231, 37].forEach((value, index) => expect(Math.abs(all[100][index] - value)).toBeLessThan(8))
    ;[33, 145, 140].forEach((value, index) => expect(Math.abs(all[43][index] - value)).toBeLessThan(8))
  })

  it('stay different beside a pole, and a plane has one colour', () => {
    const values = Array.from({ length: 1000 }, (_, index) => (index === 500 ? 1e12 : index % 100))
    const colours = coloursByHeight(heights(...values))
    expect(brightness(colours.subarray(4 * 90)) - brightness(colours.subarray(0))).toBeGreaterThan(80)
    const flat = coloursByHeight(heights(2, 2, 2))
    expect([...flat.subarray(0, 4)]).toEqual([...flat.subarray(8, 12)])
  })
})
