import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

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
  it('has text that can be read on the board and on a panel', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 10)
    for (const name of ['text-primary', 'text-secondary', 'base-i', 'base-j']) {
      for (const behind of ['bg-primary', 'panel-bg']) expect(contrast(colours.get(name)!, colours.get(behind)!), `${name} on ${behind}`).toBeGreaterThan(4.5)
    }
  })

  it('has axes and borders that can be seen', () => {
    for (const name of ['axis', 'frame-border', 'primary', 'warning', ...Array.from({ length: 8 }, (_, level) => `level-${level}`)]) {
      expect(contrast(colours.get(name)!, colours.get('bg-primary')!), name).toBeGreaterThan(3)
    }
  })
})
