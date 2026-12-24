import { describe, expect, it } from 'vitest'
import { coloursByHeight } from '../../../src/core/math/heightColours'
import { usualRange } from '../../../src/core/math/usualRange'

/** From black over red to white. */
const RAMP = ['#000000', '#ff0000', '#ffffff']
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
  it('go through the colours of the theme, and are opaque', () => {
    const colours = coloursByHeight(heights(...Array.from({ length: 101 }, (_, index) => index - 50)), RAMP)
    const all = Array.from({ length: 101 }, (_, index) => colours.subarray(4 * index, 4 * index + 4))
    expect(all.every(colour => colour[3] === 255)).toBe(true)
    all.slice(1).forEach((colour, index) => expect(brightness(colour)).toBeGreaterThanOrEqual(brightness(all[index]) - 1.5))
    expect([...all[0]]).toEqual([0, 0, 0, 255])
    expect([...all[100]]).toEqual([255, 255, 255, 255])
    ;[255, 0, 0].forEach((value, index) => expect(Math.abs(all[50][index] - value)).toBeLessThan(3))
    ;[128, 0, 0].forEach((value, index) => expect(Math.abs(all[25][index] - value)).toBeLessThan(3))
  })

  it('stay different beside a pole, and a plane has one colour', () => {
    const values = Array.from({ length: 1000 }, (_, index) => (index === 500 ? 1e12 : index % 100))
    const colours = coloursByHeight(heights(...values), RAMP)
    expect(brightness(colours.subarray(4 * 90)) - brightness(colours.subarray(0))).toBeGreaterThan(80)
    const flat = coloursByHeight(heights(2, 2, 2), RAMP)
    expect([...flat.subarray(0, 4)]).toEqual([...flat.subarray(8, 12)])
  })
})
