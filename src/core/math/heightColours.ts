import type { Range } from './evaluate'
import { usualRange } from './usualRange'

/**
 * Colours for heights. The theme gives them as `#rrggbb`, from the lowest to the highest. They get
 * brighter all the way, so they are also right for people who see fewer colours, and in a print without colour.
 */

const STEPS = 256

/** Red, green and blue for each step. */
function tableOf(ramp: readonly string[]): Uint8Array {
  const stops = ramp.map(colour => [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16)))
  return Uint8Array.from({ length: 3 * STEPS }, (_, index) => {
    const at = (Math.floor(index / 3) / (STEPS - 1)) * (stops.length - 1)
    const low = Math.min(stops.length - 2, Math.floor(at))
    const [from, to] = [stops[low][index % 3], stops[low + 1][index % 3]]
    return Math.round(from + (to - from) * (at - low))
  })
}

/** Red, green, blue and an opacity of 255 for each point `x, y, z`. Heights far outside the usual ones have the colour of the nearest usual one. */
export function coloursByHeight(positions: Float64Array, ramp: readonly string[]): Uint8Array {
  const table = tableOf(ramp)
  const [low, high]: Range = usualRange(positions, 2, 3) ?? [0, 0]
  const scale = high > low ? (STEPS - 1) / (high - low) : 0
  const count = positions.length / 3
  const colours = new Uint8Array(4 * count)
  for (let index = 0; index < count; index++) {
    // A flat surface has the colour in the middle
    const step = scale === 0 ? STEPS >> 1 : Math.round(Math.min(STEPS - 1, Math.max(0, (positions[3 * index + 2] - low) * scale)))
    colours[4 * index] = table[3 * step]
    colours[4 * index + 1] = table[3 * step + 1]
    colours[4 * index + 2] = table[3 * step + 2]
    colours[4 * index + 3] = 255
  }
  return colours
}
