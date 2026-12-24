import type { Parameter } from '../../core/board/schema'

type Range = Pick<Parameter, 'min' | 'max' | 'step'>

/** From one end to the other. */
const SWEEP_MS = 6000

/** Where a slider that moves by itself is after some time. At each end it turns around. */
export function sweep({ min, max }: Range, position: number, direction: 1 | -1, ms: number): { position: number; direction: 1 | -1 } {
  const next = position + (direction * (max - min) * ms) / SWEEP_MS
  if (next >= max) return { position: max, direction: -1 }
  return next <= min ? { position: min, direction: 1 } : { position: next, direction }
}

/** The nearest value that the slider can have, without the noise of a sum such as 0.1 + 0.2. */
export function onStep({ min, max, step }: Range, position: number): number {
  const last = Math.floor((max - min) / step + 1e-9)
  return Number((min + Math.min(last, Math.round((position - min) / step)) * step).toPrecision(12))
}
