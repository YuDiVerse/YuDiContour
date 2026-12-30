import type { Vec2 } from '../math/vec'
import type { FormulaOutline, Glyph } from './outline'
import { polygonShape } from './outline'
import { flattened } from './rings'

/** A formula that is written: each sign first gets its line and then its colour, one after the other. */

/** Of the line, in sizes of the text. */
const THIN = 0.025
/** How many signs are written at the same time, as a part of all of them, and at least this many. */
const [TOGETHER, FEWEST] = [0.15, 2]
/** The line of a sign is ready after this part of its time, and the colour begins earlier. */
const [LINE_ENDS, COLOUR_BEGINS] = [0.7, 0.4]

/** The first part of a closed line as a strip with a width. */
export function strokeOf(ring: readonly Vec2[], part: number, width: number): Vec2[][] {
  const lengths = ring.map(([x, y], index) => { const [u, v] = ring[(index + 1) % ring.length]; return Math.hypot(u - x, v - y) })
  let left = part * lengths.reduce((sum, length) => sum + length, 0)
  const pieces: Vec2[][] = []
  for (let index = 0; index < ring.length && left > 0; index++) {
    const long = lengths[index]
    if (!(long > 0)) continue
    const [[x, y], [u, v]] = [ring[index], ring[(index + 1) % ring.length]]
    const [dx, dy] = [(u - x) / long, (v - y) / long]
    // A little longer, so that no gap is where two pieces meet
    const [start, end] = [-width / 4, Math.min(left, long) + width / 4]
    const at = (way: number, side: number): Vec2 => [x + way * dx - side * dy * width / 2, y + way * dy + side * dx * width / 2]
    pieces.push([at(start, -1), at(end, -1), at(end, 1), at(start, 1)])
    left -= long
  }
  return pieces
}

const inside = (value: number) => Math.min(1, Math.max(0, value))

/** How far the sign with this place is, when the whole is written to a part. */
function writtenPart(index: number, count: number, part: number): number {
  const together = Math.max(FEWEST, TOGETHER * count)
  return inside((part * (count + together - 1) - index) / together)
}

/** The formula while it is written. 0 is nothing, and 1 the whole. */
export function writtenFormula(formula: FormulaOutline, part: number): FormulaOutline {
  if (part >= 1) return formula
  const { glyphs, letters } = formula
  const count = glyphs.length + letters.length
  return {
    ...formula,
    glyphs: glyphs.flatMap((glyph, index): Glyph[] => {
      const done = writtenPart(index, count, part)
      if (done <= 0) return []
      if (done >= 1) return [glyph]
      const colour = inside((done - COLOUR_BEGINS) / (1 - COLOUR_BEGINS))
      const line = polygonShape(...flattened(glyph).flatMap(ring => strokeOf(ring, inside(done / LINE_ENDS), THIN)))
      const { shape, scale, at, ...rest } = glyph
      void [shape, scale, at]
      return [...(colour > 0 ? [{ ...glyph, opacity: colour * (glyph.opacity ?? 1) }] : []), { ...rest, shape: line, scale: [1, 1], at: [0, 0] }]
    }),
    letters: letters.flatMap((one, index) => {
      const done = writtenPart(glyphs.length + index, count, part)
      return done > 0 ? [{ ...one, opacity: done * (one.opacity ?? 1) }] : []
    }),
  }
}
