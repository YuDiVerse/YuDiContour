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
