import type { FormulaOutline } from '../core/text/outline'

/**
 * The outlines of formulas, kept as long as they are used. MathJax loads with the first formula, because most boards have
 * none, and a letter of another alphabet can load a part of the font. Until then there is nothing to draw.
 */

type Typeset = typeof import('./typeset')['typeset']

/** Outlines, or why there are none. */
export type Formula = FormulaOutline | { problem: string }

const MOST_KEPT = 1000

let typeset: Typeset | null = null
let loading: Promise<void> | null = null
let hasFailed = false
const kept = new Map<string, Formula>()
/** Formulas that wait for a part of the font. */
const waiting = new Set<string>()
const listeners = new Set<() => void>()

/** `listener` is called when there are more formulas to draw. */
export function onFormulas(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const tell = () => listeners.forEach(listener => listener())

const load = () => loading ??= import('./typeset').then(module => { typeset = module.typeset }, error => {
  console.error('[text] Could not load MathJax:', error)
  hasFailed = true
}).finally(tell)

function keep(formula: string, made: Formula): Formula {
  kept.set(formula, made)
  if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!)
  return made
}

const PROBLEM = 'This formula cannot be shown: '

/** The formula, or null while something loads or when `isLate` and it is not made yet. */
export function formulaNow(formula: string, isLate = () => false): Formula | null {
  const known = kept.get(formula)
  if (known) {
    // The one that was not used for the longest time is the first
    kept.delete(formula)
    kept.set(formula, known)
    return known
  }
  if (hasFailed) return { problem: formula.slice(0, 1000) }
  if (!typeset) {
    void load()
    return null
  }
  if (waiting.has(formula) || isLate()) return null
  try {
    const made = typeset(formula)
    if (!(made instanceof Promise)) return keep(formula, made)
    waiting.add(formula)
    made.then(() => { waiting.delete(formula) }, () => {
      waiting.delete(formula)
      keep(formula, { problem: `${PROBLEM}a part of its font could not be loaded` })
    }).finally(tell)
    return null
  } catch (error) {
    return keep(formula, { problem: PROBLEM + (error as Error).message })
  }
}

/** Whether MathJax or a part of its font is on the way. `onFormulas` tells when it is there. */
export const areFormulasLoading = () => !hasFailed && (!typeset || waiting.size > 0)

/** The same, for a caller that can wait. */
export function formulaSoon(formula: string): Promise<Formula> {
  return new Promise(resolve => {
    const look = () => {
      const made = formulaNow(formula)
      if (!made) return
      listeners.delete(look)
      resolve(made)
    }
    listeners.add(look)
    look()
  })
}
