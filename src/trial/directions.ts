import { insert, insertOperator, insertShape, remove, type Editing, type Shape } from '../core/formula/edit'
import { nameAtom, sign } from '../core/formula/row'

/** The entries of the ring, and which one a direction means. */

export interface Entry {
  /** In words, for the button and for screen readers. */
  name: string
  latex: string
  does: (editing: Editing) => Editing
}
export interface Group { name: string; latex: string; entries: readonly Entry[] }

/** Accuracy falls with more directions than this. */
export const MOST = 8

const number = (digit: string, name = digit): Entry => ({ name, latex: digit, does: editing => insert(editing, [sign(digit)]) })
const letter = (name: string, latex = name, spoken = name): Entry => ({ name: spoken, latex, does: editing => insert(editing, [nameAtom(name)]) })
const operator = (text: string, name: string, latex = text): Entry => ({ name, latex, does: editing => insertOperator(editing, text) })
const shape = (name: string, latex: string, what: Shape): Entry => ({ name, latex, does: editing => insertShape(editing, what) })
const call = (name: string): Entry => shape(name, `\\${name}`, { kind: 'function', name })
const table = (lines: number, columns: number): Entry => shape(`Matrix, ${lines} by ${columns}`,
  `\\left[\\begin{smallmatrix}${Array.from({ length: lines }, () => Array.from({ length: columns }, () => '\\cdot').join('&')).join('\\\\')}\\end{smallmatrix}\\right]`, { kind: 'matrix', lines, columns })

/** Clockwise from the top. */
export const RING: readonly (Group | Entry)[] = [
  { name: 'Powers', latex: 'x^n', entries: [
    shape('Squared', 'x^2', { kind: 'power', exponent: '2' }), shape('Cubed', 'x^3', { kind: 'power', exponent: '3' }), shape('To a power', 'x^{\\square}', { kind: 'power' }),
    shape('Square root', '\\sqrt{x}', { kind: 'root' }), shape('Another root', '\\sqrt[\\square]{x}', { kind: 'nthRoot' }),
  ] },
  { name: '0 to 4', latex: '0\\,1\\,2', entries: [...'01234'].map(digit => number(digit)).concat(number('.', 'Decimal point')) },
  { name: 'Signs', latex: '+\\,=', entries: [
    operator('+', 'Plus'), operator('=', 'Equals'), operator('*', 'Times', '\\boldsymbol{\\cdot}'), operator('<', 'Less than'), operator('-', 'Minus'), operator('>', 'Greater than'),
    shape('Brackets', '(x)', { kind: 'brackets' }), shape('Fraction', '\\frac{a}{b}', { kind: 'fraction' }),
  ] },
  { name: '5 to 9', latex: '7\\,8\\,9', entries: [...[...'56789'].map(digit => number(digit)), letter('pi', '\\pi', 'Pi'), letter('e'), letter('inf', '\\infty', 'Infinity')] },
  { name: 'Sums, tables', latex: '\\int', entries: [
    shape('Integral with limits', '\\int_a^b', { kind: 'definite' }), shape('Integral without limits', '\\int x', { kind: 'integral' }), shape('Sum', '\\sum', { kind: 'total' }),
    table(2, 2), table(3, 3), table(2, 1), table(3, 1),
  ] },
  { name: 'Delete', latex: '\\leftarrow', does: editing => remove(editing) },
  { name: 'Letters', latex: 'x\\,y', entries: [letter('x'), letter('y'), letter('z'), letter('t'), letter('n'), letter('a'), letter('b'), letter('theta', '\\theta', 'Theta')] },
  { name: 'Functions', latex: '\\sin', entries: [call('sin'), call('cos'), call('tan'), call('arctan'), call('exp'), call('ln'), call('log'), shape('Absolute value', '|x|', { kind: 'bars' })] },
]

/** From the middle to the middle of an entry, half of an entry, and what stays free at the border of the window. */
export const RADIUS = 104
export const HALF = 31
const EDGE = 6
/** Nearer to the middle there is no direction, and farther out a group opens. */
const NEAR = 34
export const FAR = RADIUS + HALF

/** The middle of a ring that is asked for at this point, so that all of it is in the window. */
export function middleFor([x, y]: readonly [number, number], width: number, height: number): [number, number] {
  const reach = RADIUS + HALF + EDGE
  const fit = (at: number, size: number) => (size < 2 * reach ? size / 2 : Math.min(size - reach, Math.max(reach, at)))
  return [fit(x, width), fit(y, height)]
}

/** Which of `count` entries lies in a direction, or null in the middle. */
export function entryAt(right: number, down: number, count: number): number | null {
  if (Math.hypot(right, down) < NEAR) return null
  const turn = Math.atan2(right, -down) / (2 * Math.PI)
  return ((Math.round(turn * count) % count) + count) % count
}

export function placeOf(index: number, count: number): [number, number] {
  const angle = (2 * Math.PI * index) / count
  return [RADIUS * Math.sin(angle), -RADIUS * Math.cos(angle)]
}
