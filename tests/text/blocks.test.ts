import { describe, expect, it } from 'vitest'
import { SvgContext } from '../../src/export/svg'
import type { FormulaOutline } from '../../src/core/text/outline'
import { formulaBlock, wordsBlock } from '../../src/text/blocks'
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
