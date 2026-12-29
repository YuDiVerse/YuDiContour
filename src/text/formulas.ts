import { LIMITS } from '../core/board/limits'
import type { FormulaOutline } from '../core/text/outline'

/**
 * The outlines of formulas, kept as long as they are used. MathJax loads with the first formula, because most boards have
 * none, and a letter of another alphabet can load a part of the font. Until then there is nothing to draw.
 */

type Module = typeof import('./typeset')

/** Outlines, or why there are none. */
export type Formula = FormulaOutline | { problem: string }

/** More than a board can show. If it were less, each picture would make room for its own formulas and never be ready. */
const MOST_KEPT = 2 * LIMITS.objectsPerBoard
/** After a download that failed. It also tries again as soon as the browser has a connection. */
const RETRY_MS = 5000

let mathJax: Module | null = null
let loading: Promise<void> | null = null
/** When a download failed. */
let failedAt: number | null = null
const kept = new Map<string, Formula>()
/** Formulas that wait for a part of the font, and those whose part could not be loaded. */
const waiting = new Set<string>()
const without = new Set<string>()
/** Those that took too long once. The first formula of all waits for code that is not warm yet, on a phone also for a busy processor. */
const slow = new Set<string>()
/** So many get a second chance. A board with more of them only wants to stop the page. */
const MOST_SLOW = 5
const listeners = new Set<() => void>()

/** `listener` is called when there are more formulas to draw. */
export function onFormulas(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const tell = () => listeners.forEach(listener => listener())

function tryAgain() {
  failedAt = null
  momentsFailedAt = null
  without.clear()
  mathJax?.forgetFailures()
}

const onConnection = () => {
  tryAgain()
  tell()
}

function fail() {
  failedAt = performance.now()
  window.addEventListener('online', onConnection, { once: true })
}

const load = () => loading ??= import('./typeset').then(module => { mathJax = module }, (error: unknown) => {
  console.error('[text] Could not load MathJax:', error)
  loading = null
  fail()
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
  if (failedAt !== null && performance.now() - failedAt > RETRY_MS) tryAgain()
  if (!mathJax) {
    if (failedAt !== null) return { problem: formula.slice(0, 1000) }
    void load()
    return null
  }
  if (without.has(formula)) return { problem: `${PROBLEM}a part of its font could not be loaded` }
  if (waiting.has(formula) || isLate()) return null
  try {
    const made = mathJax.typeset(formula)
    if (!(made instanceof Promise)) return keep(formula, made)
    waiting.add(formula)
    made.catch(() => {
      without.add(formula)
      fail()
    }).finally(() => {
      waiting.delete(formula)
      tell()
    })
    return null
  } catch (error) {
    if (error instanceof mathJax.TooSlow && !slow.has(formula) && slow.size < MOST_SLOW) {
      slow.add(formula)
      setTimeout(tell)
      return null
    }
    return keep(formula, { problem: PROBLEM + (error as Error).message })
  }
}

type Moments = typeof import('./moments')
let moments: Moments | null = null
let momentsLoading: Promise<void> | null = null
let momentsFailedAt: number | null = null

/** What draws formulas in the middle of an animation, or null while it loads. Most boards have none. */
export function momentsNow(): Moments | null {
  if (!moments && (momentsFailedAt === null || performance.now() - momentsFailedAt > RETRY_MS)) {
    momentsLoading ??= import('./moments').then(module => { moments = module }, (error: unknown) => {
      console.error('[text] Could not load the animation of formulas:', error)
      momentsLoading = null
      momentsFailedAt = performance.now()
      window.addEventListener('online', onConnection, { once: true })
    }).finally(tell)
  }
  return moments
}

/** Whether MathJax or a part of its font is on the way. `onFormulas` tells when it is there. */
export const areFormulasLoading = () => (!mathJax && loading !== null) || waiting.size > 0 || (!moments && momentsLoading !== null)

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
