/** A step of 1, 2 or 5 times a power of ten, kept as whole numbers so that nothing is rounded. */
export interface TickStep {
  readonly factor: 1 | 2 | 5
  readonly exponent: number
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

export const stepValue = ({ factor, exponent }: TickStep) => decimal(factor, exponent)

/** The smallest step of the 1-2-5 series that is at least `minimum`. */
export function niceStep(minimum: number): TickStep {
  if (!(minimum > 0) || !Number.isFinite(minimum)) throw new RangeError(`A tick step must be positive and finite, not ${minimum}`)
  // Rounding in log10 can miss by one, so start one lower and take the first that fits
  for (let exponent = Math.floor(Math.log10(minimum)) - 1; ; exponent++) {
    for (const factor of [1, 2, 5] as const) {
      if (decimal(factor, exponent) >= minimum) return { factor, exponent }
    }
  }
}

/** All multiples of the step from `min` to `max`, both included. */
export function ticks(min: number, max: number, step: TickStep): Tick[] {
  const size = stepValue(step)
  // 0.3 / 0.1 is a little less than 3. Without the tolerance a tick on the border would be missing
  const first = Math.ceil(min / size - BORDER)
  const last = Math.floor(max / size + BORDER)
  if (!Number.isSafeInteger(first * step.factor) || !Number.isSafeInteger(last * step.factor)) return []
  if (last - first > MAX_TICKS) throw new RangeError(`${last - first} ticks are too many`)
  const result: Tick[] = []
  for (let index = first; index <= last; index++) {
    const digits = index * step.factor
    result.push({ value: decimal(digits, step.exponent) + 0, label: tickLabel(digits, step.exponent) })
  }
  return result
}

/**
 * Text for `digits·10^exponent`, with exactly the decimals that the step needs, so that all labels of
 * an axis have the same form. Very large and very small steps use the form `1.5e-7`.
 */
function tickLabel(digits: number, exponent: number): string {
  if (digits === 0) return '0'
  if (exponent >= -6 && exponent <= 5) return decimal(digits, exponent).toFixed(Math.max(0, -exponent))
  const text = String(Math.abs(digits))
  const fraction = text.slice(1).replace(/0+$/, '')
  return `${digits < 0 ? '-' : ''}${text[0]}${fraction && `.${fraction}`}e${exponent + text.length - 1}`
}
