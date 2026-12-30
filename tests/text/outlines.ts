import type { FormulaOutline } from '../../src/core/text/outline'
import { typeset } from '../../src/text/typeset'

/** The outlines of a formula, as soon as its part of the font is there. */
export async function outlineOf(formula: string): Promise<FormulaOutline> {
  for (;;) {
    const result = typeset(formula)
    if (!(result instanceof Promise)) return result
    await result
  }
}
