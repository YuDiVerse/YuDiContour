import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync('src/styles/index.css', 'utf8')

describe('theme', () => {
  // The canvas code draws with the same values as text, so a change here must be made there too
  it.each([
    ['bg-primary', '#0f172a'],
    ['grid-line', '#334155'],
    ['axis', '#64748b'],
    ['primary', '#3b82f6'],
    ['text-primary', '#f1f5f9'],
    ['panel-bg', '#1e293b'],
    ['border', '#334155'],
  ])('defines %s as %s', (name, value) => {
    expect(css).toContain(`--color-${name}: ${value};`)
  })
})
