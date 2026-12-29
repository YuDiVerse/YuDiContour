import { useSyncExternalStore } from 'react'
import type { FormulaOutline } from '../core/text/outline'
import { formulaNow, onFormulas, type Formula } from '../text/formulas'
import { pathOf, UNITS } from '../text/page'

/** One object for each problem. React asks again and again, and another object would be news every time. */
const problems = new Map<string, { problem: string }>()

/** The same without waiting for React, for something that has to be known in the same moment. */
export function formulaAt(latex: string): Formula | null {
  const made = formulaNow(latex)
  if (!made || !('problem' in made)) return made
  // Without MathJax the problem is only the formula itself
  const problem = made.problem === latex.slice(0, 1000) ? 'The font of the formulas could not be loaded. Check your connection.' : made.problem
  if (!problems.has(problem)) problems.set(problem, { problem })
  return problems.get(problem)!
}

/** What MathJax makes of a formula, or null while it loads. */
export const useFormula = (latex: string): Formula | null => useSyncExternalStore(onFormulas, () => formulaAt(latex))

interface PictureProps { formula: FormulaOutline; size: number; className?: string }

export function OutlinePicture({ formula: { width, ascent, descent, glyphs }, size, className = '' }: PictureProps) {
  return (
    <svg viewBox={[0, -ascent, width, ascent + descent].map(value => value * UNITS).join(' ')} width={width * size} height={(ascent + descent) * size} className={`shrink-0 overflow-visible ${className}`} aria-hidden="true">
      <path d={pathOf(glyphs)} fill="currentColor" />
    </svg>
  )
}

/** A formula as a picture. What it says has to be beside it. */
export function Latex({ latex, size, className }: { latex: string; size: number; className?: string }) {
  const formula = useFormula(latex)
  if (!formula) return null
  if ('problem' in formula) return <span className="text-error text-sm">{formula.problem}</span>
  return <OutlinePicture formula={formula} size={size} className={className} />
}
