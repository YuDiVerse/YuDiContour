import { mixColours, type Rgba } from '../math/mixColours'

const HEX = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/**
 * A colour as `#rrggbb`, or `#rrggbbaa` when it is transparent. Accepts every CSS hex form, with or
 * without the `#`. Null when the text is not one of them.
 */
export function parseColour(text: string): string | null {
  const digits = HEX.exec(text.trim())?.[1].toLowerCase()
  if (!digits) return null
  const long = digits.length < 6 ? [...digits].map(digit => digit + digit).join('') : digits
  return `#${long.endsWith('ff') && long.length === 8 ? long.slice(0, 6) : long}`
}

/** The parts of a colour from `parseColour`, for drawing code that takes the transparency separately. */
export const splitColour = (colour: string): { rgb: string; alpha: number } => ({
  rgb: colour.slice(0, 7),
  alpha: colour.length === 9 ? parseInt(colour.slice(7), 16) / 255 : 1,
})

/** From a colour of `parseColour` to numbers from 0 to 255 with the opacity from 0 to 1, and back. */
export const rgbaOf = (colour: string): Rgba => {
  const { rgb, alpha } = splitColour(colour)
  const number = parseInt(rgb.slice(1), 16)
  return [number >> 16, (number >> 8) & 255, number & 255, alpha]
}
const two = (value: number) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')
const colourOf = ([red, green, blue, alpha]: Rgba): string => `#${two(red)}${two(green)}${two(blue)}${Math.round(255 * alpha) >= 255 ? '' : two(255 * alpha)}`

export const mixedColour = (a: string, b: string, part: number): string => (a === b ? a : colourOf(mixColours(rgbaOf(a), rgbaOf(b), part)))

/** The same colour with less of it. */
export const fainter = (colour: string, opacity: number): string => {
  const [red, green, blue, alpha] = rgbaOf(colour)
  return opacity === 1 ? colour : colourOf([red, green, blue, alpha * opacity])
}
