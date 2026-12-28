import type { Frame, Parameter } from './schema'

/** What the picture of a frame depends on. When this did not change, its code does not have to run again. */

const USES_AXES = /\b(origin|base_[ijk]|basis_matrix)\b/

const isSame = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** The origin and the base vectors as the code sees them: a 2D frame has two components. */
export function axesOf({ mode, origin, basis }: Pick<Frame, 'mode' | 'origin' | 'basis'>): { origin: number[]; basis: number[][] } {
  const size = mode === '3d' ? 3 : 2
  return { origin: origin.slice(0, size), basis: basis.slice(0, size).map(vector => vector.slice(0, size)) }
}

export const slidersOf = ({ parameters }: { parameters: readonly Pick<Parameter, 'name' | 'value'>[] }): Record<string, number> =>
  Object.fromEntries(parameters.map(({ name, value }) => [name, value]))

export const hasSameInputs = (a: Frame, b: Frame): boolean =>
  a.code === b.code && a.mode === b.mode && isSame(a.coordinates, b.coordinates) && isSame(slidersOf(a), slidersOf(b)) && (!USES_AXES.test(b.code) || isSame(axesOf(a), axesOf(b)))

/** Python has something to do for this frame. An own mapping needs it for its grid, also without code. */
export const hasWork = ({ code, coordinates }: Pick<Frame, 'code' | 'coordinates'>): boolean => code.trim() !== '' || coordinates?.type === 'own'

/** The code can read the tables of the board. */
export const usesData = ({ code }: Pick<Frame, 'code'>) => /\bdataset\b/.test(code)

/** A slider with this name chooses the random numbers. Which one is the next says nothing, so it gets a button for a new sample. */
export const isSeed = ({ name, step }: Pick<Parameter, 'name' | 'step'>) => name === 'seed' && step >= 1

/** Another value of the slider. `chance` is from 0 to less than 1. */
export function anotherOnStep(slider: Pick<Parameter, 'min' | 'max' | 'step' | 'value'>, chance: number): number {
  const { min, max, step, value } = slider
  const now = Math.round((value - min) / step)
  const others = Math.floor((max - min) / step + 1e-9)
  const next = Math.floor(chance * others)
  return onStep(slider, min + (next < now ? next : next + 1) * step)
}

/** The nearest value that the slider can have, without the noise of a sum such as 0.1 + 0.2. */
export function onStep({ min, max, step }: Pick<Parameter, 'min' | 'max' | 'step'>, position: number): number {
  const last = Math.floor((max - min) / step + 1e-9)
  return Number((min + Math.min(last, Math.round((position - min) / step)) * step).toPrecision(12))
}
