import { afterEach, describe, expect, it, vi } from 'vitest'
import { SvgContext } from '../../src/export/svg'
import type { FormulaOutline } from '../../src/core/text/outline'
import { formulaBlock, wordsBlock, type CopySign } from '../../src/text/blocks'
import { formulaElement, mathElement } from '../../src/text/page'

const ruler = { font: '', measureText: (text: string) => ({ width: 7 * text.length }) } as unknown as CanvasRenderingContext2D
const written = (draw: (ctx: CanvasRenderingContext2D) => void) => {
  const ctx = new SvgContext({ width: 200, height: 100 }, ruler)
  draw(ctx as unknown as CanvasRenderingContext2D)
  return new DOMParser().parseFromString(ctx.finish('', '', 200, 100), 'image/svg+xml').documentElement
}

/** A square that is half as wide as the text is high, and a red one after it. */
const square = { commands: Uint8Array.of(0, 1, 1, 1, 4), points: Float32Array.of(0, 0, 1, 0, 1, 1, 0, 1) }
const outline: FormulaOutline = {
  width: 1, ascent: 0.5, descent: 0, letters: [{ text: '<b>', at: [0, 0], size: 1, part: 0 }], parts: [], meaning: ['math', ['mi', 'x'], ['script', '<b>']],
  glyphs: [{ shape: square, scale: [0.5, -0.5], at: [0, 0], part: 0 }, { shape: square, scale: [0.5, -0.5], at: [0.5, 0], part: 0, color: '#ff0000' }],
}

it('draws a coloured box behind the letters that follow it, also when others come before', () => {
  const [plain, red] = outline.glyphs
  const root = written(ctx => formulaBlock({ ...outline, letters: [], glyphs: [plain, red, plain, plain] }, '#ff0000').draw(ctx, 10, '#000000'))
  expect([...root.querySelectorAll('path')].map(path => path.getAttribute('fill'))).toEqual(['#000000', '#ff0000', '#000000'])
})

describe('the signs of a formula that changes', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  /** What was filled, as the corners of each path, and what was copied: where, how large and in which colour. */
  function drawn(formula: FormulaOutline, isOnSheet = true) {
    vi.stubGlobal('Path2D', class {
      at: number[][] = []
      moveTo = (...at: number[]) => { this.at.push(at) }
      lineTo = this.moveTo
      closePath() {}
    })
    let [x, y] = [0, 0]
    const filled: unknown[] = []
    const copied: unknown[] = []
    const ctx = {
      globalAlpha: 1, fillStyle: '', fillText() {},
      translate(right: number, down: number) { [x, y] = [x + right, y + down] },
      fill(this: CanvasRenderingContext2D, path: { at: number[][] }) { filled.push([this.fillStyle, this.globalAlpha, path.at.length]) },
    } as unknown as CanvasRenderingContext2D
    const copy: CopySign = (sign, size, colour) => (isOnSheet ? at => { copied.push([x, y, size * sign.width, size * sign.descent, colour, at.globalAlpha]) } : null)
    formulaBlock(formula, '#ff0000').drawSigns!(ctx, 10, '#000000', copy)
    return { filled, copied, end: [x, y] }
  }
  const squareAt = (x: number, more: object = {}) => ({ shape: square, scale: [0.5, -0.5] as [number, number], at: [x, 0] as [number, number], part: 0, ...more })
  const once = () => ({ ...squareAt(0.2), shape: { ...square } })
  const formula = (...glyphs: FormulaOutline['glyphs']): FormulaOutline => ({ ...outline, letters: [], glyphs })

  it('are copied at their places when they come again, and what is new is filled', () => {
    drawn(formula(squareAt(0)))
    // The box of the square goes up from the base line, and is half as wide as the text is high
    expect(drawn(formula(squareAt(1), once(), once(), squareAt(2, { color: '#ff0000', opacity: 0.5 })))).toEqual({
      copied: [[10, -5, 5, 5, '#000000', 1], [20, -5, 5, 5, '#ff0000', 0.5]], filled: [['#000000', 1, 8]], end: [0, 0],
    })
  })

  it('are filled as one path as long as they are not on the sheet', () => {
    drawn(formula(squareAt(0)))
    expect(drawn(formula(squareAt(0), squareAt(1), squareAt(2, { color: '#ff0000' })), false)).toEqual({ copied: [], filled: [['#000000', 1, 8], ['#ff0000', 1, 4]], end: [0, 0] })
  })
})

describe('words as a block', () => {
  const textOf = (text: string) => written(ctx => wordsBlock({ text }, Infinity, 'left').draw(ctx, 10, '#000000')).textContent

  it('have a minus before a number, and a hyphen in everything else', () => {
    expect(textOf('x = -0.5')).toBe('x = −0.5')
    expect(textOf('(-1, -.5)')).toBe('(−1, −.5)')
    for (const same of ['3-5', '2026-01-31', 'k-means', 'x-1', 'well-known', 'a - b']) expect(textOf(same)).toBe(same)
  })

  it('have the letters that the code asks for', () => {
    const text = written(ctx => wordsBlock({ text: 'a', bold: true, italic: true, font: 'serif' }, Infinity, 'left').draw(ctx, 10, '#000000')).querySelector('text')!
    expect(['font-weight', 'font-style', 'font-size'].map(name => text.getAttribute(name))).toEqual(['700', 'italic', '10'])
    expect(text.getAttribute('font-family')).toMatch(/^"STIX Two Text/)
  })

  it('have their lines below each other, at the side where the text begins', () => {
    const lines = (align: 'left' | 'center' | 'right') => [...written(ctx => wordsBlock({ text: 'long\nab' }, Infinity, align).draw(ctx, 10, '#000000')).querySelectorAll('text')]
      .map(text => [Number(text.getAttribute('x')), Number(text.getAttribute('y'))])
    expect(lines('left')).toEqual([[0, 0], [0, 13]])
    expect(lines('right')).toEqual([[0, 0], [expect.closeTo(11, 6), 13]])
    expect(lines('center')[1][0]).toBeCloseTo(5.5, 6)
  })
})

describe('a formula as a block', () => {
  it('is one path for each colour in a file', () => {
    const paths = [...written(ctx => formulaBlock(outline, '#000000').draw(ctx, 20, '#0000ff')).querySelectorAll('path')]
    expect(paths.map(path => [path.getAttribute('d'), path.getAttribute('fill')])).toEqual([['M0 0L10 0L10 -10L0 -10Z', '#0000ff'], ['M10 0L20 0L20 -10L10 -10Z', '#ff0000']])
  })

  it('says what is wrong in the colour of a mistake', () => {
    const root = written(ctx => formulaBlock({ problem: 'Missing <b>' }, '#aa0000').draw(ctx, 10, '#0000ff'))
    expect(root.querySelector('text')!.getAttribute('fill')).toBe('#aa0000')
    expect(root.textContent).toBe('Missing <b>')
  })
})

describe('a formula as an element of the page', () => {
  it('has numbers, texts and names from a list, and nothing else', () => {
    const element = formulaElement(outline)
    const [svg, spoken] = element.children
    expect(svg.getAttribute('viewBox')).toBe('0 -50 100 50')
    expect([...svg.querySelectorAll('path')].map(path => path.getAttribute('fill'))).toEqual(['currentColor', '#ff0000'])
    expect(svg.querySelector('text')!.textContent).toBe('<b>')
    expect(spoken.querySelector('math')!.outerHTML).toContain('<mi>x</mi><mrow>&lt;b&gt;</mrow>')
    expect(element.querySelectorAll('script, b')).toHaveLength(0)
    expect(mathElement(['iframe', 'x']).localName).toBe('mrow')
  })
})
