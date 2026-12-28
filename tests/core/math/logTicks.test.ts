import { describe, expect, it } from 'vitest'
import { logLines, logTicks, powerLabel } from '../../../src/core/math/logTicks'

const labels = (...all: Parameters<typeof logTicks>) => logTicks(...all).map(({ label }) => label)

describe('the numbers on a logarithmic axis', () => {
  it('are the powers, then 2 and 5 between them, then all of them', () => {
    expect(labels(-2, 2, 0.9, 10)).toEqual(['0.01', '0.1', '1', '10', '100'])
    expect(labels(0, 1, 0.3, 10)).toEqual(['1', '2', '5', '10'])
    expect(labels(0, 1, 0.04, 10)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
    expect(labels(-2, 2, 0.9, 2)).toEqual(['0.25', '0.5', '1', '2', '4'])
  })

  it('leave powers out when there are many, and never have half a power', () => {
    expect(labels(-30, 30, 7, 10)).toEqual(['10⁻³⁰', '10⁻²⁰', '10⁻¹⁰', '1', '10¹⁰', '10²⁰', '10³⁰'])
    for (const { value } of logTicks(-7, 7, 1.2, 10)) expect(Number.isInteger(value)).toBe(true)
  })

  it('have even steps far inside of one power', () => {
    const ticks = logTicks(Math.log10(3.1), Math.log10(3.42), 0.008, 10)
    expect(ticks.map(({ label }) => label)).toEqual(['3.1', '3.2', '3.3', '3.4'])
    for (const { value, label } of ticks) expect(10 ** value).toBeCloseTo(Number(label), 12)
  })

  it.each([10, 2, 3, Math.E, 1.5])('stand where their number is, and not nearer than asked, for the base %d', base => {
    for (const least of [0.01, 0.03, 0.1, 0.25, 0.4, 0.8, 1, 3]) {
      const places = logTicks(-3.3, 2.1, least, base).map(({ value }) => value).sort((a, b) => a - b)
      expect(places.length).toBeGreaterThan(0)
      places.slice(1).forEach((value, index) => expect(value - places[index]).toBeGreaterThan(0.999 * Math.min(least, 1)))
    }
  })

  it('are there at the ends of all numbers', () => {
    for (const [base, power] of [[1000, 103], [1000, -110], [10, 309], [10, -324]]) {
      for (const least of [0.7, 0.2, 0.01]) for (const { value } of logTicks(power - 1, power + 1, least, base)) expect(Number.isFinite(value)).toBe(true)
      expect(() => logLines(power - 0.1, power + 0.1, 4000, base)).not.toThrow()
    }
  })

  it('are written as people write them', () => {
    expect([powerLabel(10, 4), powerLabel(10, 5), powerLabel(10, -4), powerLabel(10, -12), powerLabel(10, 7, 2)]).toEqual(['10000', '10⁵', '0.0001', '10⁻¹²', '2·10⁷'])
    expect([-1, 0, 1, 2].map(power => powerLabel(Math.E, power))).toEqual(['e⁻¹', '1', 'e', 'e²'])
  })

  it('have lines at the same places, with more between them when there is room', () => {
    const near = logLines(0, 1, 400, 10).map(({ value }) => 10 ** value).sort((a, b) => a - b)
    near.forEach((value, index) => expect(value).toBeCloseTo(index + 1, 9))
    expect(logLines(-3, 3, 40, 10).every(({ value }) => Number.isInteger(value))).toBe(true)
    expect(logLines(-200, 200, 2, 10).length).toBeLessThan(60)
  })
})
