import type { Vec2 } from '../math/vec'
import type { MixColour } from './changing'
import { boxOfGlyph, polygonShape, type FormulaOutline, type Glyph } from './outline'
import { partsNamed } from './parts'
import { strokeOf } from './strokes'

/** What points at a part of a formula: another colour, and a frame around it. */

export interface Mark {
  /** The LaTeX of the part. */
  part: string
  /** Which one, from 1, when the formula has it more than once. Without it, all of them. */
  number?: number
  color?: string
  /** The colour of the frame. */
  box?: string
}

/** A mark at a moment. */
export interface ShownMark extends Mark {
  /** How much of its colour is there, from 0 to 1. */
  strength?: number
  /** How much of its frame is drawn. */
  drawn?: number
}

/** Between a part and its frame, and the width of that. In sizes of the text. */
const [GAP, WIDTH, ROUND] = [0.14, 0.06, 0.12]
const CORNER = 5

function roundBox([left, top]: Vec2, [right, bottom]: Vec2, round: number): Vec2[] {
  const corner = (x: number, y: number, from: number) => Array.from({ length: CORNER + 1 }, (_, index): Vec2 => {
    const angle = (from + index / CORNER) * Math.PI / 2
    return [x + round * Math.cos(angle), y + round * Math.sin(angle)]
  })
  return [...corner(left + round, top + round, 2), ...corner(right - round, top + round, 3), ...corner(right - round, bottom - round, 0), ...corner(left + round, bottom - round, 1)]
}

function frameAround(glyphs: readonly Glyph[], color: string, drawn: number): Glyph[] {
  const boxes = glyphs.flatMap(glyph => boxOfGlyph(glyph) ?? [])
  if (boxes.length === 0) return []
  const min: Vec2 = [Math.min(...boxes.map(box => box.min[0])) - GAP, Math.min(...boxes.map(box => box.min[1])) - GAP]
  const max: Vec2 = [Math.max(...boxes.map(box => box.max[0])) + GAP, Math.max(...boxes.map(box => box.max[1])) + GAP]
  const [outer, middle, inner] = [WIDTH, WIDTH / 2, 0].map(by => roundBox([min[0] - by, min[1] - by], [max[0] + by, max[1] + by], ROUND + by))
  const shape = drawn >= 1 ? polygonShape(outer, inner.reverse()) : polygonShape(...strokeOf(middle, drawn, WIDTH))
  return [{ shape, scale: [1, 1], at: [0, 0], part: -1, role: 'frame', color }]
}

/** The formula with its marks, or why one of them is not possible. */
export function withMarks(formula: FormulaOutline, marks: readonly ShownMark[], mixColour: MixColour): FormulaOutline | { problem: string } {
  const glyphs = [...formula.glyphs]
  const frames: Glyph[] = []
  for (const { part, number, color, box, strength = 1, drawn = 1 } of marks) {
    const found = partsNamed(formula, part)
    const wanted = number === undefined ? found : found.slice(number - 1, number)
    if (wanted.length === 0) return { problem: found.length === 0 ? `This formula has no part ${part} of its own: ${formula.parts[0]?.latex ?? ''}` : `This formula has ${part} only ${found.length} times` }
    for (const signs of wanted) {
      if (color !== undefined && strength > 0) {
        for (const index of signs) {
          const mixed = mixColour(glyphs[index].color, color, strength)
          glyphs[index] = { ...glyphs[index], ...(mixed !== undefined && { color: mixed }) }
        }
      }
      if (box !== undefined && drawn > 0) frames.push(...frameAround(signs.map(index => formula.glyphs[index]), box, drawn))
    }
  }
  return { ...formula, glyphs: [...glyphs, ...frames] }
}
