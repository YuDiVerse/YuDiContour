import { expect, it } from 'vitest'
import { anotherOnStep, isSeed } from '../../../src/core/board/inputs'

it('gives every other value of the slider, and never the one that it has', () => {
  for (const value of [1, 3, 5]) {
    const slider = { min: 1, max: 5, step: 1, value }
    const found = new Set(Array.from({ length: 400 }, (_, index) => anotherOnStep(slider, index / 400)))
    expect([...found].sort()).toEqual([1, 2, 3, 4, 5].filter(one => one !== value))
  }
  // A slider with one position stays there
  expect(anotherOnStep({ min: 2, max: 2, step: 1, value: 2 }, 0.5)).toBe(2)
})

it('is only for a slider that chooses random numbers', () => {
  expect([isSeed({ name: 'seed', step: 1 }), isSeed({ name: 'seed', step: 0.1 }), isSeed({ name: 'a', step: 1 })]).toEqual([true, false, false])
})
