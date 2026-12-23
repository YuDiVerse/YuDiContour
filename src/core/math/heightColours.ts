import type { Range } from './evaluate'
import { usualRange } from './usualRange'

/**
 * Colours for heights: viridis, from dark violet over green to yellow. Its brightness grows evenly, so
 * it is also right for people who see fewer colours, and in a print without colour.
 */

/** A polynomial for each of red, green and blue that follows viridis to about 1% (Matt Zucker, public domain). */
const VIRIDIS = [
  [0.2777273272, 0.1050930431, -0.3308618287, -4.634230499, 6.2282699363, 4.77638499767, -5.4354558559],
  [0.0054073445, 1.4046135299, 0.2148475595, -5.7991009734, 14.1799333668, -13.7451453777, 4.6458526122],
  [0.3340998053, 1.3845901626, 0.0950951630, -19.3324409563, 56.6905526007, -65.3530326334, 26.3124352496],
]
/** The darkest part cannot be seen in front of the dark theme. */
const FIRST = 0.12
const STEPS = 256

const TABLE = Uint8Array.from({ length: 3 * STEPS }, (_, index) => {
  const t = FIRST + ((1 - FIRST) * Math.floor(index / 3)) / (STEPS - 1)
  const value = VIRIDIS[index % 3].reduceRight((sum, factor) => sum * t + factor, 0)
  return Math.round(255 * Math.min(1, Math.max(0, value)))
})

/** Red, green, blue and an opacity of 255 for each point `x, y, z`. Heights far outside the usual ones have the colour of the nearest usual one. */
export function coloursByHeight(positions: Float64Array): Uint8Array {
  const [low, high]: Range = usualRange(positions, 2, 3) ?? [0, 0]
  const scale = high > low ? (STEPS - 1) / (high - low) : 0
  const count = positions.length / 3
  const colours = new Uint8Array(4 * count)
  for (let index = 0; index < count; index++) {
    // A flat surface has the colour in the middle
    const step = scale === 0 ? STEPS >> 1 : Math.round(Math.min(STEPS - 1, Math.max(0, (positions[3 * index + 2] - low) * scale)))
    colours[4 * index] = TABLE[3 * step]
    colours[4 * index + 1] = TABLE[3 * step + 1]
    colours[4 * index + 2] = TABLE[3 * step + 2]
    colours[4 * index + 3] = 255
  }
  return colours
}
