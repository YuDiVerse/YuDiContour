import { angleTicks } from '../math/ticks'
import { toPython } from './formula'

const KNOWN: Record<string, number> = { pi: Math.PI, tau: 2 * Math.PI, e: Math.E }

/** A number as people write it, such as `2π`, `-π/2` or `1,5`. Null for everything else. */
export function readNumber(text: string): number | null {
  const { code, problem } = toPython(text.trim().replace(/^([-−]?\d+),(\d+)$/, '$1.$2') || '?', { variables: [] })
  const parts = problem === undefined && /^(-?)([\w.]+(?:e[+-]\d+)?)((?:[*/][\w.]+)*)$/.exec(code.replace(/\s+/g, ''))
  if (!parts) return null
  const valueOf = (one: string) => KNOWN[one] ?? Number(one)
  const value = (parts[3].match(/[*/][\w.]+/g) ?? []).reduce((product, part) => (part[0] === '*' ? product * valueOf(part.slice(1)) : product / valueOf(part.slice(1))), valueOf(parts[2]))
  return Number.isFinite(value) ? (parts[1] ? -value : value) + 0 : null
}

/** The same number back, with π where it is a part of a turn. */
export function writeNumber(value: number): string {
  const part = Math.PI / 12
  const steps = Math.round(value / part)
  if (steps === 0 || Math.abs(value - steps * part) > 1e-12 * Math.abs(value)) return String(value)
  return angleTicks((steps - 0.5) * part, (steps + 0.5) * part, part, 'pi')[0].label
}

/** The multiples of π that people write as a fraction. */
const PARTS_OF_PI = [1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 18, 36]

/** A number as code. `isAngle`: a known part of a turn is written with π. */
export function numberCode(value: number, isAngle = false): string {
  const parts = value / Math.PI
  const below = isAngle && value !== 0 ? PARTS_OF_PI.find(one => Math.abs(parts * one - Math.round(parts * one)) < 1e-9 && Math.round(parts * one) !== 0) : undefined
  if (below === undefined) return String(Number(value.toPrecision(12)))
  const above = Math.round(parts * below)
  return `${above < 0 ? '-' : ''}${Math.abs(above) === 1 ? '' : `${Math.abs(above)}*`}np.pi${below === 1 ? '' : `/${below}`}`
}
