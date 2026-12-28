import { mixedColour, parseColour } from '../core/board/colour'
import { latexOf, type FormulaObject } from '../core/board/scene'
import { formulaBetween, matchFormulas, type MixColour, type Names, type Pairing } from '../core/text/changing'
import { withMarks, type ShownMark } from '../core/text/marks'
import type { FormulaOutline } from '../core/text/outline'
import { writtenFormula } from '../core/text/strokes'
import { formulaBlock, type Block } from './blocks'
import type { Formula } from './formulas'

/** Formulas and words in the middle of an animation: on the way to another one, half written, or with a mark. */

/** `usual` is the colour of what has none. A colour that only the browser knows by its name changes in the middle. */
const mixerFor = (usual: string): MixColour => (from, to, part) => {
  if (from === to || part <= 0) return from
  if (part >= 1) return to
  const [a, b] = [parseColour(from ?? usual), parseColour(to ?? usual)]
  return a && b ? mixedColour(a, b, part) : part < 0.5 ? from : to
}

const marked = new WeakMap<readonly ShownMark[], WeakMap<FormulaOutline, Formula>>()

/** With its marks. While nothing changes it is the same formula each time, so its picture can be copied. */
function withItsMarks(formula: Formula, marks: readonly ShownMark[] | undefined, mixer: MixColour): Formula {
  if (!marks || marks.length === 0 || 'problem' in formula) return formula
  if (marks.some(({ strength = 1, drawn = 1 }) => strength < 1 || drawn < 1)) return withMarks(formula, marks, mixer)
  let others = marked.get(marks)
  if (!others) marked.set(marks, others = new WeakMap())
  let found = others.get(formula)
  if (!found) others.set(formula, found = withMarks(formula, marks, mixer))
  return found
}

const pairings = new WeakMap<FormulaOutline, WeakMap<FormulaOutline, { names: string; pairing: Pairing }>>()

/** Finding out what belongs together takes longer than a picture may, so it is done once for each change. */
function pairingOf(a: FormulaOutline, b: FormulaOutline, names: Names = []): Pairing {
  const key = JSON.stringify(names)
  let others = pairings.get(a)
  if (!others) pairings.set(a, others = new WeakMap())
  let found = others.get(b)
  if (found?.names !== key) others.set(b, found = { names: key, pairing: matchFormulas(a, b, names) })
  return found.pairing
}

/** The formula at its moment. `get` gives the outlines of LaTeX, or null while they are on their way. */
export function formulaAt(object: FormulaObject, usual: string, get: (latex: string) => Formula | null): Formula | null {
  const { into, marks, written = 1 } = object
  const mixer = mixerFor(object.color ?? usual)
  let formula: Formula | null
  if (into) {
    const [from, to] = [into.from, into.to].map(one => { const made = get(latexOf(one)); return made && withItsMarks(made, one.marks, mixer) })
    if (!from || !to) return null
    formula = 'problem' in from || 'problem' in to ? (into.part < 0.5 ? from : to) : formulaBetween(from, to, pairingOf(from, to, into.names), into.part, mixer)
  } else {
    const made = get(latexOf(object))
    formula = made && withItsMarks(made, marks, mixer)
  }
  return formula && !('problem' in formula) && written < 1 ? writtenFormula(formula, written) : formula
}

/** Whether the outline is another one in the next picture, so that a copy of it is of no use. */
const isPassing = ({ into, marks = [], written = 1 }: FormulaObject) => into !== undefined || written < 1 || marks.some(({ strength = 1, drawn = 1 }) => strength < 1 || drawn < 1)

export function blockOfMoment(object: FormulaObject, formula: Formula, errorColour: string): Block {
  const block = formulaBlock(formula, errorColour)
  if (!isPassing(object)) return block
  const { isOutline, ...rest } = block
  void isOutline
  return rest
}

/** The first letters of words. */
export const writtenWords = (block: Block, part: number): Block => ({ ...block, draw: (ctx, size, colour) => { (block.drawPart ?? block.draw)(ctx, size, colour, part) } })
