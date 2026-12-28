import { expect, it } from 'vitest'
import { readNumber, writeNumber } from '../../../src/core/code/number'

it.each([['2', 2], ['-1.5', -1.5], ['1,5', 1.5], ['2π', 2 * Math.PI], ['-π/2', -Math.PI / 2], ['3π/4', 0.75 * Math.PI], ['pi', Math.PI], ['1e-3', 0.001], ['2*e', 2 * Math.E]])('reads %s', (text, value) => {
  expect(readNumber(text)).toBeCloseTo(value, 12)
})

it.each(['', 'x', '1+', '1/0', '2 3x', 'sin(1)', '1 = 1', 'inf'])('says that “%s” is no number', text => expect(readNumber(text)).toBeNull())

it('writes a part of a turn with π, and every number so that it comes back', () => {
  expect([2 * Math.PI, -Math.PI / 2, 0, 3, 0.1, 1e-7].map(writeNumber)).toEqual(['2π', '-π/2', '0', '3', '0.1', '1e-7'])
  for (const value of [2 * Math.PI, 7 * Math.PI / 12, -Math.PI, 0.3, 1e-7, 1234.5]) expect(readNumber(writeNumber(value))).toBeCloseTo(value, 12)
})
