import { LIMITS } from '../core/board/limits'

/**
 * LaTeX as an element of the page. The formula can come from a stranger, so it never becomes HTML as
 * text, and it cannot stop the page: a formula with many levels, such as 100 roots in each other, makes
 * the browser calculate its layout for hours. So it is counted before it gets into the page.
 */

type Katex = typeof import('katex')['default']

/** Levels of fractions, roots and exponents in each other. The time doubles with each one. */
const MOST_LEVELS = 10
/** 5,000 characters need up to about 20,000 elements. */
const MOST_ELEMENTS = 30_000
/** Usual commands such as `\,` and `\ne` need up to about ten steps each. */
const MOST_STEPS = 10_000
/** Rules and spaces, in the size of the text. */
const LARGEST_SIZE = 20
const MOST_KEPT = 300

/** A formula may not define commands: a few that contain each other make a short text endless. No command of KaTeX copies its text. */
const FORBIDDEN = Object.fromEntries(['def', 'gdef', 'edef', 'xdef', 'let', 'futurelet', 'newcommand', 'renewcommand', 'providecommand', 'global', 'long']
  .map(name => [`\\${name}`, () => { throw new Error(`it uses \\${name}, and a formula cannot define commands`) }]))

let katex: Katex | null = null
let loading: Promise<void> | null = null

/** Most boards have no formula, so this loads with the first one. */
export function loadFormulas(): Promise<void> {
  loading ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([module]) => { katex = module.default })
    .catch(error => {
      loading = null
      throw error
    })
  return loading
}

export const canShowFormulas = () => katex !== null

const kept = new Map<string, HTMLElement>()

function levelsOf(element: Element): number {
  let most = 0
  // Each level of the layout is a table of this class
  const visit = (one: Element, level: number) => {
    const here = level + Number(one.classList.contains('vlist-t'))
    most = Math.max(most, here)
    for (const child of one.children) visit(child, here)
  }
  visit(element, 0)
  return most
}

/** Why the formula is not shown, or null after it was written into the element. */
function write(formula: string, element: HTMLElement): string | null {
  if (formula.length > LIMITS.formulaLength) return `it has more than ${LIMITS.formulaLength.toLocaleString('en')} characters`
  try {
    katex!.render(formula, element, {
      throwOnError: true, trust: false, strict: 'ignore', maxSize: LARGEST_SIZE, maxExpand: MOST_STEPS, macros: { ...FORBIDDEN },
    })
    if (element.getElementsByTagName('*').length > MOST_ELEMENTS) return 'it is too long'
    return levelsOf(element) > MOST_LEVELS ? `it has more than ${MOST_LEVELS} levels in each other` : null
  } catch (error) {
    // The nesting can also be too deep for the parser itself
    return error instanceof RangeError ? 'it has too many levels in each other' : String((error as Error).message).replace(/^KaTeX parse error: /, '')
  }
}

function create(formula: string): HTMLElement {
  const element = document.createElement('span')
  const problem = write(formula, element)
  if (problem === null) return element
  const text = document.createElement('span')
  text.className = 'formula-problem'
  text.textContent = `This formula cannot be shown: ${problem.slice(0, 200)}`
  return text
}

export const isFormulaKept = (formula: string) => kept.has(formula)

/** The formula as a new element. `loadFormulas` must be done. */
export function formulaElement(formula: string): HTMLElement {
  let element = kept.get(formula)
  if (element) kept.delete(formula)
  else element = create(formula)
  // The one that was not used for the longest time is the first
  kept.set(formula, element)
  if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!)
  return element.cloneNode(true) as HTMLElement
}
