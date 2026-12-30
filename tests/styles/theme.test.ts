import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PALETTES } from '../../src/store/preferences'

const css = readFileSync('src/styles/index.css', 'utf8')
const coloursIn = (start: string) => {
  const from = css.indexOf(start)
  const block = css.slice(from, css.indexOf('\n}', from))
  return new Map([...block.matchAll(/--color-([\w-]+): (#[0-9a-f]{6});/g)].map(([, name, value]) => [name, value]))
}
const dark = coloursIn('@theme static {')
const light = new Map([...dark, ...coloursIn(":root[data-theme='light'] {")])

/** The contrast of two colours after WCAG 2. */
function contrast(a: string, b: string): number {
  const [one, two] = [a, b].map(colour => {
    const [red, green, blue] = [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16) / 255)
      .map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05
  })
  return Math.max(one, two) / Math.min(one, two)
}

describe.each([['dark', dark], ['light', light]])('the %s theme', (_, colours) => {
  const against = (names: string[], behind: string[], least: number) => {
    for (const name of names) {
      for (const other of behind) expect(contrast(colours.get(name)!, colours.get(other)!), `${name} on ${other}`).toBeGreaterThanOrEqual(least)
    }
  }

  it('has text that can be read wherever it is', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 10)
    against(['text-primary', 'text-secondary', 'link', 'success', 'warning', 'error'], ['board', 'panel', 'raised'], 4.5)
    against(['base-i', 'base-j', 'base-k'], ['board'], 4.5)
    against([...colours.keys()].filter(name => name.startsWith('code-')), ['board', 'panel'], 4.5)
    against(['on-primary'], ['primary'], 4.5)
    // The start page and an empty board have text where the light from below is strongest
    against(['text-primary', 'text-secondary', 'link'], ['glow'], 4.5)
  })

  it('has lines, borders of fields and a focus ring that can be seen', () => {
    against(['axis', 'frame-border', ...Array.from({ length: 8 }, (_, level) => `level-${level}`)], ['board'], 3)
    against(['edge', 'focus'], ['board', 'panel', 'raised'], 3)
    against(['primary'], ['board', 'panel'], 3)
  })

  it.each(Object.entries(PALETTES))('has a board on which every %s colour can be seen', (_, palette) => {
    for (const colour of palette) expect(contrast(colour, colours.get('board')!), colour).toBeGreaterThanOrEqual(3)
  })
})
