import { traceGlyph, type Glyph, type MathNode, type OutlineSink } from '../core/text/outline'
import type { Formula } from './formulas'

/**
 * Formulas as elements of the page. They can come from a stranger, so nothing of them becomes HTML: every element is made here,
 * with a name from a list, and has only numbers and texts.
 */

const [SVG, MATHML] = ['http://www.w3.org/2000/svg', 'http://www.w3.org/1998/Math/MathML']
const NAMES = new Set(['math', 'mrow', 'mi', 'mn', 'mo', 'mtext', 'ms', 'msqrt', 'mroot', 'mfrac', 'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover', 'mtable', 'mtr', 'mtd'])

/** What a screen reader says. */
export function mathElement([name, ...inside]: MathNode): Element {
  const element = document.createElementNS(MATHML, NAMES.has(name) ? name : 'mrow')
  element.append(...inside.map(one => (typeof one === 'string' ? one : mathElement(one))))
  return element
}

const short = (value: number) => String(Math.round(value * 1000) / 1000)
/** One unit of the picture is a hundredth of the size of the text, so that three digits are enough. */
export const UNITS = 100

export function pathOf(glyphs: readonly Glyph[]): string {
  const parts: string[] = []
  const write = (letter: string) => (...values: number[]) => { parts.push(letter + values.map(short).join(' ')) }
  const sink: OutlineSink = { moveTo: write('M'), lineTo: write('L'), quadraticCurveTo: write('Q'), bezierCurveTo: write('C'), closePath: write('Z') }
  for (const glyph of glyphs) traceGlyph(glyph, 0, 0, UNITS, sink)
  return parts.join('')
}

function svg(name: string, attributes: Record<string, string>): Element {
  const element = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}

/** A formula in a line of text, with its size and its colour. */
export function formulaElement(formula: Formula): HTMLElement {
  const element = document.createElement('span')
  if ('problem' in formula) {
    element.className = 'text-error font-mono'
    element.textContent = formula.problem
    return element
  }
  const { width, ascent, descent, glyphs, letters, meaning } = formula
  const height = ascent + descent
  const picture = svg('svg', {
    viewBox: [0, -ascent * UNITS, width * UNITS, height * UNITS].map(short).join(' '), width: `${short(width)}em`, height: `${short(height)}em`,
    style: `display:inline-block;vertical-align:${short(-descent)}em;overflow:visible`, 'aria-hidden': 'true', 'data-formula': '',
  })
  for (const color of new Set(glyphs.map(glyph => glyph.color))) {
    picture.append(svg('path', { d: pathOf(glyphs.filter(glyph => glyph.color === color)), fill: color ?? 'currentColor' }))
  }
  for (const { text, at: [x, y], size, color } of letters) {
    const letter = svg('text', { x: short(x * UNITS), y: short(y * UNITS), 'font-size': short(size * UNITS), fill: color ?? 'currentColor' })
    letter.textContent = text
    picture.append(letter)
  }
  const spoken = document.createElement('span')
  spoken.className = 'sr-only'
  spoken.append(mathElement(meaning))
  element.append(picture, spoken)
  return element
}
