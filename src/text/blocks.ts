import type { WordsObject } from '../core/board/scene'
import type { FontName } from '../core/board/text'
import { LIMITS } from '../core/board/limits'
import { linesOf } from '../core/text/lines'
import { traceGlyph, type FormulaOutline, type Glyph } from '../core/text/outline'
import type { Formula } from './formulas'

/** Formulas and plain texts as blocks, which a canvas and the writer of an SVG can draw at every size. All lengths are parts of the size. */

type Context = CanvasRenderingContext2D

export interface Block {
  width: number
  /** Above its first base line, and below it. */
  ascent: number
  descent: number
  /** The left end of the first base line is at zero, and the size is 1 after `ctx.scale`. */
  draw(ctx: Context, size: number, colour: string): void
  /** Made of outlines, which take longer to draw than letters of the browser. */
  isOutline?: true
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
  block = {
    width: widest, ascent: ASCENT, descent: DESCENT + (lines.length - 1) * LINE,
    draw(ctx, size, usual) {
      ctx.font = `${style}${size}px ${font}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = colour ?? usual
      lines.forEach((line, index) => {
        const free = size * (widest - widths[index])
        if (line) ctx.fillText(line, align === 'left' ? 0 : align === 'center' ? free / 2 : free, index * LINE * size)
      })
    },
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

interface Inked { color?: string; path: Path2D }

/** Glyphs beside each other that have the same colour. */
function runsOf(glyphs: readonly Glyph[]): Glyph[][] {
  const runs: Glyph[][] = []
  for (const glyph of glyphs) {
    const last = runs.at(-1)
    if (last?.[0].color === glyph.color && last) last.push(glyph)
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
      return { color: glyphs[0].color, path }
    })
    inked.set(outline, paths)
  }
  return paths
}

const blocks = new WeakMap<Formula, Block>()

/** The same block for the same formula, because others remember what they did with it. */
export function formulaBlock(formula: Formula, errorColour: string): Block {
  if ('problem' in formula) return textBlock(formula.problem, 40, 'left', CODE_FONT, { colour: errorColour })
  const known = blocks.get(formula)
  if (known) return known
  const { width, ascent, descent, letters } = formula
  const block: Block = {
    width, ascent, descent, isOutline: true,
    draw(ctx, size, usual) {
      if ('drawPixels' in ctx) {
        // The writer of an SVG has its own numbers
        for (const glyphs of runsOf(formula.glyphs)) {
          ctx.fillStyle = glyphs[0].color ?? usual
          ctx.beginPath()
          for (const glyph of glyphs) traceGlyph(glyph, 0, 0, size, ctx)
          ctx.fill()
        }
      } else {
        ctx.save()
        ctx.scale(size, size)
        for (const { color, path } of pathsOf(formula)) {
          ctx.fillStyle = color ?? usual
          ctx.fill(path)
        }
        ctx.restore()
      }
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      for (const { text, at: [x, y], size: part, color } of letters) {
        ctx.font = `${part * size}px ${WORDS_FONT}`
        ctx.fillStyle = color ?? usual
        ctx.fillText(text, x * size, y * size)
      }
    },
  }
  blocks.set(formula, block)
  return block
}
