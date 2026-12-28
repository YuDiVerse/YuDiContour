import { liteAdaptor, type LiteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js'
import type { LiteElement, LiteNode } from '@mathjax/src/js/adaptors/lite/Element.js'
import { MmlFactory } from '@mathjax/src/js/core/MmlTree/MmlFactory.js'
import type { MmlNode, TextNode } from '@mathjax/src/js/core/MmlTree/MmlNode.js'
import { MmlMrow } from '@mathjax/src/js/core/MmlTree/MmlNodes/mrow.js'
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js'
import '@mathjax/src/js/input/tex/base/BaseConfiguration.js'
import '@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'
import '@mathjax/src/js/input/tex/braket/BraketConfiguration.js'
import '@mathjax/src/js/input/tex/cancel/CancelConfiguration.js'
import '@mathjax/src/js/input/tex/color/ColorConfiguration.js'
import '@mathjax/src/js/input/tex/textmacros/TextMacrosConfiguration.js'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import { SVG } from '@mathjax/src/js/output/svg.js'
import { LIMITS } from '../core/board/limits'
import { boxAround } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import type { Vec2 } from '../core/math/vec'
import { boxOfGlyph, cutShape, polygonShape, readShape, turnedShape, type FormulaOutline, type FormulaPart, type Glyph, type Letters, type MathNode, type Shape } from '../core/text/outline'
import { FormulaFont, loadPart } from './font'
import { OWN_COMMANDS } from './commands'

export { forgetFailures } from './font'

/**
 * LaTeX as outlines, with MathJax. The formula can come from a stranger. MathJax writes a tree of its own that is never in the
 * page, and only the numbers in it are read. It has no commands that define others, load something or make a link, because
 * those are in packages that are not here. A formula with many levels, or one that takes too long, is refused.
 */

const PACKAGES = ['base', 'ams', 'boldsymbol', 'braket', 'cancel', 'color', 'textmacros', OWN_COMMANDS]
/** Fractions, roots and exponents in each other. */
const MOST_LEVELS = 10
/** Braces and brackets in each other. Each of them takes a part of the memory for calls. */
const MOST_OPEN = 200
/** Nothing else happens in the page while a formula is made. */
const TIME_MS = 400
/** Of the whole formula, in sizes of its text. 5,000 letters beside each other need less. */
const LARGEST = 10_000
/** MathJax counts in thousandths. */
const UNIT = 1000
/** Lines in tables, as in the styles of MathJax, and the dashes in them. */
const [LINE, DASH] = [70, 140]
const DEFINING = /\\(def|gdef|edef|xdef|let|futurelet|global|long|(?:re)?newcommand|providecommand|(?:re)?newenvironment|DeclareMathOperator|definecolor|require|href|url)(?![A-Za-z])/

/** Why a formula cannot be shown, for its author. */
class FormulaError extends Error {}
/** The computer can have had other work, so this says less about the formula. */
export class TooSlow extends FormulaError {}

let end = Infinity
const checkTime = () => { if (performance.now() > end) throw new TooSlow('it takes too long') }

/** Every part that is read is one of these, so a formula cannot take long between two checks. */
class TimedFactory extends MmlFactory {
  override create(...all: Parameters<MmlFactory['create']>): ReturnType<MmlFactory['create']> {
    checkTime()
    const node = super.create(...all)
    if (node instanceof MmlMrow) {
      // Each operator counts everything in its row, so thousands of them take long without a new part
      const count = node.nonSpaceLength.bind(node)
      node.nonSpaceLength = () => {
        checkTime()
        return count()
      }
    }
    return node
  }
}

const adaptor: LiteAdaptor = liteAdaptor({ fontSize: 16 })
const makeNode = adaptor.node.bind(adaptor)
/** The same for everything that is written. */
adaptor.node = (...all: Parameters<typeof makeNode>) => {
  checkTime()
  return makeNode(...all)
}
RegisterHTMLHandler(adaptor)
mathjax.asyncLoad = loadPart

const input = new TeX<LiteNode, unknown, unknown>({
  packages: PACKAGES, maxMacros: 1000, maxBuffer: 4 * LIMITS.formulaLength,
  formatError: (_: unknown, error: Error) => { throw error },
})
const output = new SVG<LiteNode, unknown, unknown>({ fontData: FormulaFont, fontCache: 'none', linebreaks: { inline: false } })
const pages = mathjax.document('', { InputJax: input, OutputJax: output, MmlFactory: new TimedFactory() })

function mostOpen(formula: string): number {
  let [open, most] = [0, 0]
  for (const [one] of formula.matchAll(/\\left(?![a-z])|\\right(?![a-z])|\\begin(?![a-z])|\\end(?![a-z])|\\[^]|[{}]/g)) {
    if (one === '{' || one === '\\left' || one === '\\begin') most = Math.max(most, ++open)
    else if (one === '}' || one === '\\right' || one === '\\end') open--
  }
  return most
}

const STACKED = new Set(['mfrac', 'msqrt', 'mroot', 'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover', 'mtable', 'menclose'])
const isText = (node: MmlNode | TextNode): node is TextNode => node.isKind('text')

function levelsOf(node: MmlNode): number {
  const inside = Math.max(0, ...node.childNodes.filter(child => child && !isText(child)).map(levelsOf))
  return inside + (STACKED.has(node.kind) ? 1 : 0)
}

/** What the elements are called for a screen reader. Those that are not here say nothing or only have others in them. */
const NAMES = new Set(['mi', 'mn', 'mo', 'mtext', 'ms', 'msqrt', 'mroot', 'mfrac', 'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover', 'mtable', 'mtr', 'mtd'])

function meaningOf(node: MmlNode): (MathNode | string)[] {
  if (isText(node)) return [node.getText()]
  if (node.isKind('mphantom') || node.isKind('mspace')) return []
  const inside = node.childNodes.filter(Boolean).flatMap((child): (MathNode | string)[] => {
    const all = meaningOf(child)
    // A fraction counts what is in it, so each of its parts stays one
    return node.arity > 0 && all.length !== 1 ? [['mrow', ...all]] : all
  })
  if (NAMES.has(node.kind)) return [[node.kind, ...inside]]
  return node.isKind('mlabeledtr') ? [['mtr', ...inside.slice(1)]] : inside
}

const shapes = new Map<string, Shape>()
function shapeOf(path: string): Shape {
  let shape = shapes.get(path)
  if (!shape) {
    const read = readShape(path)
    if (!read) throw new FormulaError('one of its signs cannot be drawn')
    shape = read
    // A font has a few thousand signs, but every root has its own
    if (shapes.size > 3000) shapes.clear()
    shapes.set(path, shape)
  }
  return shape
}

/** Only what a canvas reads as a colour. It would draw any other word in the colour that it used before. */
const COLOUR = /^(#([0-9a-f]{3,4}){1,2}|(?!(?:inherit|initial|unset|revert)$)[a-z]{3,20}|rgb\([\d., %]+\))$/i
const isColour = (text: string) => COLOUR.test(text) && (typeof CSS === 'undefined' || CSS.supports('color', text))

interface Place { scale: Vec2; at: Vec2; color?: string; part: number; role?: string; /** What is outside is not drawn. Moves and scales with the rest. */ cut?: Box<Vec2> }

/** Only moves and scales. MathJax turns nothing but the arrow of \cancelto, see `read`. */
function moved(place: Place, transform: string): Place {
  let { scale, at, cut } = place
  for (const [, name, first, second] of transform.matchAll(/(translate|scale)\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?\s*\)/g)) {
    const by: Vec2 = [Number(first), Number(second ?? (name === 'translate' ? 0 : first))]
    if (name === 'translate') {
      at = [at[0] + scale[0] * by[0], at[1] + scale[1] * by[1]]
      cut &&= { min: [cut.min[0] - by[0], cut.min[1] - by[1]], max: [cut.max[0] - by[0], cut.max[1] - by[1]] }
    } else {
      scale = [scale[0] * by[0], scale[1] * by[1]]
      cut &&= boxAround([[cut.min[0] / by[0], cut.min[1] / by[1]], [cut.max[0] / by[0], cut.max[1] / by[1]]])
    }
  }
  return { ...place, scale, at, ...(cut && { cut }) }
}

const box = (left: number, low: number, right: number, high: number): Vec2[] => [[left, low], [right, low], [right, high], [left, high]]

/** A line as thin boxes, or as a turned one. */
function lineShape(from: Vec2, to: Vec2, width: number, dash: number): Shape {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  if (!(long > 0)) return polygonShape()
  const along: Vec2 = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  const side: Vec2 = [(-along[1] * width) / 2, (along[0] * width) / 2]
  const count = dash > 0 ? Math.min(1000, Math.ceil(long / (2 * dash))) : 1
  return polygonShape(...Array.from({ length: count }, (_, index): Vec2[] => {
    const [start, stop] = dash > 0 ? [2 * index * dash, Math.min(long, (2 * index + 1) * dash)] : [0, long]
    const at = (way: number, sign: number): Vec2 => [from[0] + way * along[0] + sign * side[0], from[1] + way * along[1] + sign * side[1]]
    return [at(start, -1), at(stop, -1), at(stop, 1), at(start, 1)]
  }))
}

function read(svg: LiteElement): Pick<FormulaOutline, 'glyphs' | 'letters' | 'parts'> {
  const glyphs: Glyph[] = []
  const letters: Letters[] = []
  const parts: FormulaPart[] = []

  const visit = (node: LiteElement, before: Place) => {
    const { kind } = node
    if (kind.startsWith('#')) return
    checkTime()
    const text = (name: string) => adaptor.getAttribute(node, name) as string | undefined ?? ''
    const number = (name: string, usual = 0) => { const value = parseFloat(text(name)); return Number.isFinite(value) ? value : usual }
    let place = moved(before, text('transform'))
    const fill = text('fill')
    // MathJax writes black for the bar of \rule when nothing else gives it a colour
    const isBar = kind === 'rect' && fill === 'black' && adaptor.getAttribute(adaptor.parent(node), 'data-mml-node') === 'mspace'
    if (fill && fill !== 'currentColor' && fill !== 'none' && !isBar) {
      if (!isColour(fill)) throw new FormulaError(`there is no colour ${fill}`)
      place = { ...place, color: fill }
    }
    const latex = text('data-latex')
    if (latex && latex !== parts[place.part]?.latex) {
      parts.push({ latex, parent: place.part, box: null })
      place = { ...place, part: parts.length - 1 }
    }
    const role = text('data-mml-node')
    if (role) place = { ...place, role }
    const add = (shape: Shape) => {
      if (shape.points.length === 0) return
      const { scale, at, color, part, role, cut } = place
      glyphs.push({ shape: cut ? cutShape(shape, cut) : shape, scale, at, part, ...(role && { role }), ...(color && { color }) })
    }
    const isDashed = () => /dashed|dotted/.test(text('class'))
    switch (kind) {
      case 'path': {
        const [, angle, x, y] = /rotate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)/.exec(text('transform'))?.map(Number) ?? []
        return add(angle ? turnedShape(shapeOf(text('d')), angle, [x, y]) : shapeOf(text('d')))
      }
      case 'rect': {
        const [x, y, width, height] = [number('x'), number('y'), number('width'), number('height')]
        // The styles of MathJax say that the frame of a table is not filled, and nobody uses them here
        const isFrame = text('data-frame') !== ''
        if (fill !== 'none' && !isFrame) return add(polygonShape(box(x, y, x + width, y + height)))
        // Around something that has a link in MathJax
        if (text('stroke') === 'none') return
        const thick = number('stroke-thickness', number('stroke-width', LINE))
        if (isFrame && isDashed()) {
          const corners = box(x, y, x + width, y + height)
          corners.forEach((corner, index) => add(lineShape(corner, corners[(index + 1) % 4], thick, DASH)))
          return
        }
        const half = thick / 2
        return add(polygonShape(box(x - half, y - half, x + width + half, y + height + half), box(x + half, y + half, x + width - half, y + height - half).reverse()))
      }
      case 'line':
        return add(lineShape([number('x1'), number('y1')], [number('x2'), number('y2')], number('stroke-thickness', number('stroke-width', LINE)), isDashed() ? DASH : 0))
      case 'polygon': {
        const numbers = (text('points').match(/-?[\d.]+/g) ?? []).map(Number)
        return add(polygonShape(Array.from({ length: numbers.length >> 1 }, (_, index): Vec2 => [numbers[2 * index], numbers[2 * index + 1]])))
      }
      case 'text': {
        const { scale, at, color, part } = place
        letters.push({ text: adaptor.textContent(node), at, size: Math.abs(scale[1]) * number('font-size', UNIT), part, ...(color && { color }) })
        return
      }
      case 'svg': {
        // A piece of a long arrow or bracket, cut out of a longer one
        const [left, low, width, height] = text('viewBox').split(/[\s,]+/).map(Number)
        if (!(width > 0 && height > 0)) return
        const { scale, at } = place
        const [sx, sy] = [number('width', width) / width, number('height', height) / height]
        place = {
          ...place, scale: [scale[0] * sx, scale[1] * sy], at: [at[0] + scale[0] * (number('x') - left * sx), at[1] + scale[1] * (number('y') - low * sy)],
          cut: { min: [left, low], max: [left + width, low + height] },
        }
      }
    }
    for (const child of adaptor.childNodes(node)) visit(child as LiteElement, place)
  }
  for (const child of adaptor.childNodes(svg)) visit(child as LiteElement, { scale: [1 / UNIT, 1 / UNIT], at: [0, 0], part: -1 })

  const widen = (index: number, by: Box<Vec2>) => {
    for (let part = parts[index]; part; part = parts[part.parent]) {
      part.box = part.box
        ? { min: [Math.min(part.box.min[0], by.min[0]), Math.min(part.box.min[1], by.min[1])], max: [Math.max(part.box.max[0], by.max[0]), Math.max(part.box.max[1], by.max[1])] }
        : by
    }
  }
  for (const glyph of glyphs) {
    const around = boxOfGlyph(glyph)
    if (around) widen(glyph.part, around)
  }
  for (const { at: [x, y], size, text, part } of letters) widen(part, { min: [x, y - size], max: [x + size * [...text].length, y] })
  return { glyphs, letters, parts }
}

/** Why, in words that go on after "This formula cannot be shown: ". */
function reasonOf(error: unknown): string {
  if (error instanceof FormulaError) return error.message
  if (error instanceof RangeError) return 'it has too many levels in each other'
  return error instanceof Error || typeof (error as { message?: unknown } | null)?.message === 'string' ? (error as Error).message : 'MathJax cannot read it'
}

/**
 * The outlines of a formula. A promise when a part of the font has to load first, and then it is to be asked again. Throws
 * a `FormulaError` that says why the formula cannot be shown.
 */
export function typeset(formula: string): FormulaOutline | Promise<unknown> {
  if (formula.length > LIMITS.formulaLength) throw new FormulaError(`it has more than ${LIMITS.formulaLength.toLocaleString('en')} characters`)
  const [, command] = DEFINING.exec(formula) ?? []
  if (command) throw new FormulaError(`it uses \\${command}, and a formula cannot define commands, load something or make links`)
  if (mostOpen(formula) > MOST_OPEN) throw new FormulaError('it has too many levels in each other')
  end = performance.now() + TIME_MS
  try {
    const item = new pages.options.MathItem(formula, pages.inputJax[0], false)
    item.setMetrics(16, 8, 1e9, 1)
    item.compile(pages)
    if (levelsOf(item.root) > MOST_LEVELS) throw new FormulaError(`it has more than ${MOST_LEVELS} levels in each other`)
    item.typeset(pages)
    const svg = adaptor.tags(item.typesetRoot as LiteElement, 'svg')[0]
    const [, top, width, height] = String(adaptor.getAttribute(svg, 'viewBox')).split(' ').map(value => Number(value) / UNIT)
    if (![top, width, height].every(value => Math.abs(value) <= LARGEST)) throw new FormulaError('it is too large')
    return { width, ascent: -top, descent: height + top, ...read(svg), meaning: ['math', ...meaningOf(item.root)] }
  } catch (error) {
    const { retry } = error as { retry?: Promise<unknown> }
    if (retry instanceof Promise) return retry
    if (error instanceof TooSlow) throw error
    throw new FormulaError(reasonOf(error).slice(0, 200))
  } finally {
    end = Infinity
    // It remembers the numbers and labels of the formulas before
    input.reset()
  }
}
