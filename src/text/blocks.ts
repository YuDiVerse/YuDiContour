import type { WordsObject } from '../core/board/scene'
import type { FontName } from '../core/board/text'
import type { Vec2 } from '../core/math/vec'
import { LIMITS } from '../core/board/limits'
import { linesOf } from '../core/text/lines'
import { boxOfGlyph, reachOf, traceGlyph, type FormulaOutline, type Glyph, type Shape } from '../core/text/outline'
import type { Formula } from './formulas'

/** Formulas and plain texts as blocks, which a canvas and the writer of an SVG can draw at every size. All lengths are parts of the size. */

type Context = CanvasRenderingContext2D

/** What draws a copy of the sign, with its upper left corner at the origin of `ctx`, or null when there is none. */
export type CopySign = (sign: Block, size: number, colour: string) => ((ctx: Context) => void) | null

export interface Block {
  width: number
  /** Above its first base line, and below it. */
  ascent: number
  descent: number
  /** The left end of the first base line is at zero, and the size is 1 after `ctx.scale`. */
  draw(ctx: Context, size: number, colour: string): void
  /** The first part of it, from 0 to 1, letter by letter. Only words have it, because a formula is written with its outlines. */
  drawPart?(ctx: Context, size: number, colour: string, part: number): void
  /** Draws a formula that changes, with copies of the signs that keep their shape. */
  drawSigns?(ctx: Context, size: number, colour: string, copy: CopySign): void
  /** How far it draws outside of its box, to each side and up or down. Without it, not at all. */
  reach?(): Vec2
  /** Made of outlines, which take longer to draw than letters of the browser. */
  isOutline?: true
  /** The next picture has another one, so a copy of it is of no use. */
  isPassing?: true
}

const WORDS_FONT = '"Geist Variable", system-ui, "Segoe UI", Roboto, sans-serif'
const CODE_FONT = '"Geist Mono Variable", ui-monospace, monospace'
/** The one with serifs is that of the formulas. The browser loads it with the first text that has it. */
const FONTS: Readonly<Record<FontName, string>> = { sans: WORDS_FONT, serif: '"STIX Two Text Variable", Georgia, serif', mono: CODE_FONT }
const [ASCENT, DESCENT, LINE] = [0.8, 0.24, 1.3]
/** Texts are measured at this size, because the browser rounds small ones. */
const MEASURED = 100

const kept = new Map<string, Block>()
/** For fonts that arrived. A width from before is wrong. */
export const forgetWords = () => kept.clear()

let ruler: Context | null = null
function widthIn(font: string, style: string) {
  ruler ??= document.createElement('canvas').getContext('2d')
  return (text: string) => {
    if (!ruler) return 0.55 * text.length
    ruler.font = `${style}${MEASURED}px ${font}`
    return ruler.measureText(text).width / MEASURED
  }
}

function textBlock(text: string, width: number, align: 'left' | 'center' | 'right', font: string, { style = '', colour }: { style?: string; colour?: string } = {}): Block {
  const key = JSON.stringify([text, Math.round(width * 100), align, font, style, colour])
  let block = kept.get(key)
  if (block) return block
  const widthOf = widthIn(font, style)
  const lines = linesOf(text, width, widthOf)
  const widths = lines.map(widthOf)
  const widest = Math.max(...widths)
  const drawPart = (ctx: Context, size: number, usual: string, part: number) => {
    ctx.font = `${style}${size}px ${font}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = colour ?? usual
    let left = part >= 1 ? Infinity : part * lines.reduce((sum, line) => sum + [...line].length, 0)
    lines.forEach((line, index) => {
      const free = size * (widest - widths[index])
      const shown = left === Infinity ? line : [...line].slice(0, Math.round(left)).join('')
      if (shown) ctx.fillText(shown, align === 'left' ? 0 : align === 'center' ? free / 2 : free, index * LINE * size)
      left = Math.max(0, left - [...line].length)
    })
  }
  block = {
    width: widest, ascent: ASCENT, descent: DESCENT + (lines.length - 1) * LINE, drawPart,
    draw: (ctx, size, usual) => { drawPart(ctx, size, usual, 1) },
  }
  // More than a board can have, so that no picture makes room for its own texts
  if (kept.size > 2 * LIMITS.objectsPerBoard) kept.clear()
  kept.set(key, block)
  return block
}

/** Python writes a negative number with a hyphen, which is too short for a minus. In 3-5 and in 2026-01-31 it is one. */
const withMinus = (text: string) => text.replace(/(?<![\p{L}\d)\]-])-(?=\.?\d)/gu, '−')

/** `width` is where the lines break, in sizes of the text. */
export const wordsBlock = ({ text, bold, italic, font = 'sans' }: Pick<WordsObject, 'text' | 'bold' | 'italic' | 'font'>, width: number, align: 'left' | 'center' | 'right'): Block =>
  textBlock(withMinus(text), width, align, FONTS[font], { style: `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}` })

interface Inked { color?: string; opacity: number; path: Path2D }

/** Glyphs beside each other that have the same colour and shine through as much. */
function runsOf(glyphs: readonly Glyph[]): Glyph[][] {
  const runs: Glyph[][] = []
  for (const glyph of glyphs) {
    const last = runs.at(-1)
    if (last && last[0].color === glyph.color && last[0].opacity === glyph.opacity) last.push(glyph)
    else runs.push([glyph])
  }
  return runs
}

const inked = new WeakMap<FormulaOutline, readonly Inked[]>()

/** One path for all glyphs of a colour that follow each other. A canvas draws it many times faster than its lines one by one. The order stays, because a coloured box lies behind its letters. */
function pathsOf(outline: FormulaOutline): readonly Inked[] {
  let paths = inked.get(outline)
  if (!paths) {
    paths = runsOf(outline.glyphs).map(glyphs => {
      const path = new Path2D()
      for (const glyph of glyphs) traceGlyph(glyph, 0, 0, 1, path)
      return { color: glyphs[0].color, opacity: glyphs[0].opacity ?? 1, path }
    })
    inked.set(outline, paths)
  }
  return paths
}

interface Sign { block: Block; corner: Vec2; long: number; isFlipped: boolean }
/** Null for a shape that one picture has had. Most shapes on the way from one sign to another never come again. */
const signs = new WeakMap<Shape, Sign | null>()

/** A sign as a block of its own, which is as large as its longer side. Null when it is new, or wider than it should be. */
function signOf({ shape, scale: [x, y] }: Glyph): Sign | null {
  if (x <= 0 || Math.abs(x - Math.abs(y)) > 1e-6 * x) return null
  const known = signs.get(shape)
  if (known === undefined) {
    signs.set(shape, null)
    return null
  }
  const isFlipped = y < 0
  if (known?.isFlipped === isFlipped) return known
  const box = boxOfGlyph({ shape, scale: [1, isFlipped ? -1 : 1], at: [0, 0], part: -1 })
  const long = box && Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1])
  if (!long) return null
  const at: Vec2 = [-box.min[0] / long, -box.min[1] / long]
  const path = new Path2D()
  traceGlyph({ shape, scale: [1 / long, (isFlipped ? -1 : 1) / long], at, part: -1 }, 0, 0, 1, path)
  const block: Block = {
    width: (box.max[0] - box.min[0]) / long, ascent: 0, descent: (box.max[1] - box.min[1]) / long,
    draw(ctx, size, colour) {
      ctx.save()
      ctx.scale(size, size)
      ctx.fillStyle = colour
      ctx.fill(path)
      ctx.restore()
    },
  }
  const sign: Sign = { block, corner: box.min, long, isFlipped }
  signs.set(shape, sign)
  return sign
}

/** Copies the signs that keep their shape, and fills the others, in the order that they have. Those beside each other are one path. */
function drawSigns(ctx: Context, { glyphs }: FormulaOutline, size: number, usual: string, copy: CopySign): void {
  const opacity = ctx.globalAlpha
  let rest: Path2D | null = null
  let restLook = ''
  const fillRest = () => {
    if (rest) ctx.fill(rest)
    rest = null
  }
  for (const glyph of glyphs) {
    const { at: [x, y], scale: [scale], color = usual, opacity: own = 1 } = glyph
    const sign = signOf(glyph)
    const draw = sign && copy(sign.block, size * scale * sign.long, color)
    if (draw) {
      fillRest()
      const [left, top] = [size * (x + scale * sign.corner[0]), size * (y + scale * sign.corner[1])]
      ctx.globalAlpha = opacity * own
      ctx.translate(left, top)
      draw(ctx)
      ctx.translate(-left, -top)
      continue
    }
    const look = `${own} ${color}`
    if (!rest || restLook !== look) {
      fillRest()
      ctx.globalAlpha = opacity * own
      ctx.fillStyle = color
      rest = new Path2D()
      restLook = look
    }
    traceGlyph(glyph, 0, 0, size, rest)
  }
  fillRest()
  ctx.globalAlpha = opacity
}

/** Draws what the font of the formulas does not have. */
function drawLetters(ctx: Context, { letters }: FormulaOutline, size: number, usual: string): void {
  const opacity = ctx.globalAlpha
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const { text, at: [x, y], size: part, color, opacity: own = 1 } of letters) {
    ctx.globalAlpha = opacity * own
    ctx.font = `${part * size}px ${WORDS_FONT}`
    ctx.fillStyle = color ?? usual
    ctx.fillText(text, x * size, y * size)
  }
  ctx.globalAlpha = opacity
}

const blocks = new WeakMap<Formula, Block>()

/** The same block for the same formula, because others remember what they did with it. */
export function formulaBlock(formula: Formula, errorColour: string): Block {
  if ('problem' in formula) return textBlock(formula.problem, 40, 'left', CODE_FONT, { colour: errorColour })
  const known = blocks.get(formula)
  if (known) return known
  const { width, ascent, descent } = formula
  const block: Block = {
    width, ascent, descent, isOutline: true, reach: () => reachOf(formula),
    draw(ctx, size, usual) {
      const opacity = ctx.globalAlpha
      if ('drawPixels' in ctx) {
        // The writer of an SVG has its own numbers
        for (const glyphs of runsOf(formula.glyphs)) {
          ctx.globalAlpha = opacity * (glyphs[0].opacity ?? 1)
          ctx.fillStyle = glyphs[0].color ?? usual
          ctx.beginPath()
          for (const glyph of glyphs) traceGlyph(glyph, 0, 0, size, ctx)
          ctx.fill()
        }
      } else {
        ctx.save()
        ctx.scale(size, size)
        for (const { color, opacity: own, path } of pathsOf(formula)) {
          ctx.globalAlpha = opacity * own
          ctx.fillStyle = color ?? usual
          ctx.fill(path)
        }
        ctx.restore()
      }
      ctx.globalAlpha = opacity
      drawLetters(ctx, formula, size, usual)
    },
    drawSigns(ctx, size, usual, copy) {
      drawSigns(ctx, formula, size, usual, copy)
      drawLetters(ctx, formula, size, usual)
    },
  }
  blocks.set(formula, block)
  return block
}
