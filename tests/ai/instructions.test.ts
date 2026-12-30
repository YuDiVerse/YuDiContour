import { expect, it } from 'vitest'
import { INSTRUCTIONS } from '../../src/ai/instructions'
import { DRAWING_GROUPS } from '../../src/core/code/drawing'
import { TOOLS } from '../../src/core/tools/definitions'

it('has every drawing function with its arguments', () => {
  const functions = DRAWING_GROUPS.flatMap(group => group.functions)
  expect(functions.length).toBeGreaterThan(30)
  for (const { name, summary } of functions) {
    expect(INSTRUCTIONS).toContain(`${name}(`)
    expect(INSTRUCTIONS).toContain(summary)
  }
})

it('stays short, because the user pays for it with every question', () => {
  // The coordinates of frames took about 2,300 of them, which are 600 tokens and mostly read from the cache of the provider.
  // Animations took about 2,000, and moving spaces, views and formulas another 1,900
  expect(INSTRUCTIONS.length + JSON.stringify(TOOLS).length).toBeLessThan(43_400)
})
