import { niceStep, stepValue, ticks, type Tick } from './ticks'

/** The numbers on a logarithmic axis. The place of a tick is its exponent, and its label the number itself. */

const RAISED = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹']
const raised = (exponent: number) => `${exponent < 0 ? '⁻' : ''}${[...String(Math.abs(exponent))].map(digit => RAISED[Number(digit)]).join('')}`
const isE = (base: number) => Math.abs(base - Math.E) < 1e-9

/** `100` for small powers, `10⁷` for others and `e²` for the base e. */
export function powerLabel(base: number, exponent: number, factor = 1): string {
  const value = factor * base ** exponent
  if (!isE(base) && ((value >= 1e-4 && value < 1e5) || exponent === 0)) return String(Number(value.toPrecision(12)))
  const power = exponent === 0 ? '1' : `${isE(base) ? 'e' : Number(base.toPrecision(6))}${exponent === 1 ? '' : raised(exponent)}`
  return factor === 1 ? power : `${factor}·${power}`
}

/** Numbers between the powers of ten, from few to many. */
const BETWEEN = [[1, 2, 5], [1, 2, 3, 4, 5, 6, 7, 8, 9]]
/** Steps of the same size begin when they are nearer than this. Before that, the powers alone are enough. */
const EVEN = 0.35

/** Ticks from one exponent to another, which are at least `least` apart. */
export function logTicks(min: number, max: number, least: number, base: number): Tick[] {
  if (least > 1) return ticks(min, max, niceStep(least)).filter(({ value }) => Number.isInteger(value)).map(({ value }) => ({ value, label: powerLabel(base, value) }))
  const from = Math.floor(min)
  const powers = Array.from({ length: Math.max(0, Math.floor(max) - from + 1) }, (_, index) => from + index)
  const all = (factors: readonly number[]) => powers.flatMap(power => factors.map(factor => ({ value: power + Math.log10(factor), label: powerLabel(base, power, factor) }))).filter(({ value }) => value >= min - 1e-9 && value <= max + 1e-9)
  if (base === 10 && least > 0.03) {
    const fitting = BETWEEN.filter(factors => factors.every((factor, index) => Math.log10((factors[index + 1] ?? 10) / factor) >= least)).at(-1)
    if (fitting) return all(fitting)
  }
  if (least > (base === 10 ? 0.301 : EVEN)) return all([1])
  // Near the largest number they are nearest to each other
  const size = least * Math.log(base) * base ** max
  // Beyond the largest and the smallest number that there is, only the powers can be written
  if (!(size > 0 && Number.isFinite(base ** max) && base ** min > 0)) return all([1])
  const step = niceStep(size)
  if (!(stepValue(step) > 0)) return all([1])
  const even = ticks(base ** min, base ** max, step).filter(({ value }) => value > 0).map(({ value, label }) => ({ value: Math.log(value) / Math.log(base), label }))
  const own = all([1]).filter(power => !even.some(({ value }) => Math.abs(value - power.value) < least))
  return [...own, ...even]
}

/** Lines at the powers of the base and at the whole multiples between them, for an axis with so many pixels for one power. */
export function logLines(min: number, max: number, pixels: number, base: number): { value: number; strength: number }[] {
  const powers = logTicks(Math.floor(min), max, Math.max(1.001, 12 / pixels), base)
  const lines = (12 / pixels <= 1 ? Array.from({ length: Math.max(0, Math.floor(max) - Math.floor(min) + 1) }, (_, index) => ({ value: Math.floor(min) + index })) : powers)
    .map(({ value }) => ({ value, strength: Math.min(1, 0.4 + pixels / 100) }))
  const parts = Number.isInteger(base) && base <= 36 ? base : 0
  // The last two are the nearest ones
  const weak = Math.min(0.5, (Math.log(parts / (parts - 1)) / Math.log(base) * pixels - 3) / 12)
  if (parts > 2 && weak > 0.02 && 12 / pixels <= 1) {
    for (const { value } of [...lines]) for (let part = 2; part < parts; part++) lines.push({ value: value + Math.log(part) / Math.log(base), strength: weak })
  }
  // Far inside of one power
  const near = 90 / pixels
  if (near < (base === 10 ? 0.0458 : EVEN)) lines.push(...logTicks(min, max, near, base).map(({ value }) => ({ value, strength: 0.5 })))
  return lines.filter(({ value }) => value >= min && value <= max)
}
