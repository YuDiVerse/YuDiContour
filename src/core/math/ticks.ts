/**
 * A step of 1, 2 or 5 times a power of ten, kept as whole numbers so that nothing is rounded. With a
 * `base` it is the same series in units of the base: 3, 6, 15 and 30 for a base of 3.
 */
export interface TickStep {
  readonly factor: 1 | 2 | 5
  readonly exponent: number
  readonly base?: number
}

export interface Tick {
  readonly value: number
  readonly label: string
}

/** More ticks than this never fit on a screen, so the request must be a mistake. */
const MAX_TICKS = 10_000

/** How far a tick may lie outside the range, in steps. */
const BORDER = 1e-9

/** `digits·10^exponent`, correctly rounded for the exponents that occur on a board. */
const decimal = (digits: number, exponent: number) => exponent < 0 ? digits / 10 ** -exponent : digits * 10 ** exponent

export const stepValue = ({ factor, exponent, base = 1 }: TickStep) => decimal(factor * base, exponent)

/** The smallest step of the series that is at least `minimum`. */
export function niceStep(minimum: number, base = 1): TickStep {
  if (!(minimum > 0) || !Number.isFinite(minimum)) throw new RangeError(`A tick step must be positive and finite, not ${minimum}`)
  // Rounding in log10 can miss by one, so start one lower and take the first that fits
  for (let exponent = Math.floor(Math.log10(minimum / base)) - 1; ; exponent++) {
    for (const factor of [1, 2, 5] as const) {
      if (decimal(factor * base, exponent) >= minimum) return { factor, exponent, ...(base !== 1 && { base }) }
    }
  }
}

/** The multiple of the step that is nearest to the value, without the noise of a product such as 3·0.1. */
export function snapToStep(value: number, { factor, exponent, base = 1 }: TickStep): number {
  const index = Math.round(value / decimal(factor * base, exponent))
  return Number.isSafeInteger(index) ? decimal(index * factor * base, exponent) + 0 : value
}

/** The numbers of the first and the last multiple of `size` from `min` to `max`. Null when numbers cannot count them exactly. */
export function multiplesIn(min: number, max: number, size: number): [first: number, last: number] | null {
  // 0.3 / 0.1 is a little less than 3. Without the tolerance a tick on the border would be missing
  const first = Math.ceil(min / size - BORDER)
  const last = Math.floor(max / size + BORDER)
  return Number.isSafeInteger(first * 10) && Number.isSafeInteger(last * 10) ? [first, last] : null
}

/** All multiples of the step from `min` to `max`, both included. */
export function ticks(min: number, max: number, step: TickStep): Tick[] {
  const { factor, exponent, base = 1 } = step
  const range = multiplesIn(min, max, stepValue(step))
  if (!range) return []
  const [first, last] = range
  if (last - first > MAX_TICKS) throw new RangeError(`${last - first} ticks are too many`)
  const unit = factor * base
  const lastDigit = exponent - decimalsOf(unit)
  const result: Tick[] = []
  for (let index = first; index <= last; index++) {
    const value = decimal(index * unit, exponent) + 0
    result.push({ value, label: numberLabel(value, lastDigit) })
  }
  return result
}

/** How many decimals a number like 1.25 has. */
function decimalsOf(value: number): number {
  let count = 0
  while (count < 6 && Math.abs(value * 10 ** count - Math.round(value * 10 ** count)) > 1e-9) count++
  return count
}

/**
 * A number as text, with the digits down to `10^lastDigit`, so that all labels of an axis have the
 * same form. When the digits are very small or very large it uses the form `1.5e-7`.
 */
export function numberLabel(value: number, lastDigit: number): string {
  if (value === 0) return '0'
  if (lastDigit >= -8 && lastDigit <= 5) {
    const text = value.toFixed(Math.max(0, -lastDigit))
    return Number(text) === 0 ? '0' : text
  }
  const digits = Math.floor(Math.log10(Math.abs(value)) + 1e-12) - lastDigit
  if (digits < 0) return '0'
  const [mantissa, exponent] = value.toExponential(Math.min(16, digits)).split('e')
  return `${mantissa.includes('.') ? mantissa.replace(/\.?0+$/, '') : mantissa}e${Number(exponent)}`
}

// Angles

export type AngleUnit = 'pi' | 'degrees'

/** The steps that people know, as parts of half a turn. Outside of them the usual series goes on. */
const ANGLE_STEPS: Record<AngleUnit, readonly number[]> = {
  pi: [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1],
  degrees: [1 / 180, 5 / 180, 15 / 180, 30 / 180, 45 / 180, 90 / 180, 1],
}

/** The smallest usual step of an angle that is at least `minimum` radians. */
export function niceAngle(minimum: number, unit: AngleUnit): number {
  const part = minimum / Math.PI
  const known = ANGLE_STEPS[unit]
  const step = known.find(one => one >= part)
  if (step !== undefined && (step !== known[0] || part > known[0] / 2)) return step * Math.PI
  return stepValue(unit === 'pi' ? niceStep(part) : niceStep(part * 180, part > 1 ? 180 : 1)) * (unit === 'pi' ? Math.PI : Math.PI / 180)
}

function fractionOfPi(index: number, step: number): string {
  // Twelfths have all the parts above
  const twelfths = Math.round((index * step * 12) / Math.PI)
  if (Math.abs((twelfths * Math.PI) / 12 - index * step) > 1e-9 * Math.max(step, Math.abs(index * step))) {
    return `${Number(((index * step) / Math.PI).toPrecision(8))}π`
  }
  const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b))
  const common = divisor(Math.abs(twelfths), 12)
  const [top, bottom] = [twelfths / common, 12 / common]
  const start = top === 1 ? 'π' : top === -1 ? '-π' : `${top}π`
  return bottom === 1 ? start : `${start}/${bottom}`
}

/** All multiples of a step from `niceAngle`, from `min` to `max` radians. */
export function angleTicks(min: number, max: number, step: number, unit: AngleUnit): Tick[] {
  const range = multiplesIn(min, max, step)
  if (!range || range[1] - range[0] > MAX_TICKS) return []
  return Array.from({ length: Math.max(0, range[1] - range[0] + 1) }, (_, at) => {
    const index = range[0] + at
    const label = index === 0 ? '0' : unit === 'pi' ? fractionOfPi(index, step) : `${Number(((index * step * 180) / Math.PI).toPrecision(10))}°`
    return { value: index * step, label }
  })
}

/** A number for a list, with three digits after the point. */
export function numberText(value: number): string {
  const text = Math.abs(value) >= 1e6 || (value !== 0 && Math.abs(value) < 1e-3) ? value.toExponential(2) : String(Math.round(value * 1000) / 1000)
  return text.replace('-', '−')
}
