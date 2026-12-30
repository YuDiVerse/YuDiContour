import { describe, expect, it } from 'vitest'
import { angleTicks, niceAngle, niceStep, snapToStep, stepValue, ticks } from '../../../src/core/math/ticks'

describe('ticks', () => {
  it.each([[1, 1], [1.01, 2], [2, 2], [3, 5], [5.1, 10], [0.03, 0.05], [0.1, 0.1], [700, 1000], [1.5e-7, 2e-7], [3e11, 5e11]])(
    'rounds %d up to the step %d', (minimum, expected) => {
      expect(stepValue(niceStep(minimum))).toBe(expected)
    })

  it('always takes the smallest step of the series that fits', () => {
    for (let exponent = -12; exponent <= 12; exponent += 0.037) {
      const minimum = 10 ** exponent
      const { factor, exponent: power } = niceStep(minimum)
      const value = stepValue({ factor, exponent: power })
      expect(value).toBeGreaterThanOrEqual(minimum)
      expect(value / minimum).toBeLessThanOrEqual(2.5 * (1 + 1e-12))
      expect([1, 2, 5]).toContain(factor)
    }
  })

  it('has exact values and labels with the same decimals, both ends included', () => {
    const tenths = ticks(-0.3, 0.3, { factor: 1, exponent: -1 })
    expect(tenths.map(tick => tick.value)).toEqual([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3])
    expect(tenths.map(tick => tick.label)).toEqual(['-0.3', '-0.2', '-0.1', '0', '0.1', '0.2', '0.3'])
    expect(ticks(0.9, 1.6, { factor: 5, exponent: -1 }).map(tick => tick.label)).toEqual(['1.0', '1.5'])
    expect(ticks(900, 1600, { factor: 5, exponent: 2 }).map(tick => tick.label)).toEqual(['1000', '1500'])
  })

  it('writes the value of the tick, for every step', () => {
    for (let exponent = -12; exponent <= 12; exponent++) {
      for (const factor of [1, 2, 5] as const) {
        const size = stepValue({ factor, exponent })
        const some = ticks(-12 * size, 31 * size, { factor, exponent })
        expect(some).toHaveLength(44)
        for (const { value, label } of some) expect(Number(label)).toBe(value)
      }
    }
  })

  it('stays exact far from zero at a deep zoom', () => {
    const some = ticks(1000, 1000.000005, { factor: 1, exponent: -6 })
    expect(some.map(tick => tick.label)).toEqual(['1000.000000', '1000.000001', '1000.000002', '1000.000003', '1000.000004', '1000.000005'])
    expect(some.map(tick => tick.value)).toEqual(some.map(tick => Number(tick.label)))
  })

  it('refuses a step that makes no sense', () => {
    for (const bad of [0, -1, NaN, Infinity]) expect(() => niceStep(bad)).toThrow(RangeError)
    expect(() => ticks(0, 1e9, { factor: 1, exponent: 0 })).toThrow('too many')
  })
})

describe('steps in units of a base', () => {
  it('has the multiples of the base that fit', () => {
    expect([1, 2.5, 3, 4, 7, 16].map(minimum => stepValue(niceStep(minimum, 3)))).toEqual([1.5, 3, 3, 6, 15, 30])
    expect(ticks(-1, 1, niceStep(0.4, 0.25)).map(tick => tick.label)).toEqual(['-1.0', '-0.5', '0', '0.5', '1.0'])
    expect(ticks(0, 0.5, niceStep(0.2, 0.25)).map(tick => tick.label)).toEqual(['0', '0.25', '0.50'])
  })

  it('snaps without the noise of a product', () => {
    expect(snapToStep(0.31, { factor: 1, exponent: -1 })).toBe(0.3)
    expect(snapToStep(-0.04, { factor: 1, exponent: -1 })).toBe(0)
    expect(Object.is(snapToStep(-0.04, { factor: 1, exponent: -1 }), 0)).toBe(true)
    expect(snapToStep(7, niceStep(3, 3))).toBe(6)
  })
})

describe('angles', () => {
  const labels = (min: number, max: number, least: number, unit: 'pi' | 'degrees') =>
    angleTicks(min * Math.PI, max * Math.PI, niceAngle(least * Math.PI, unit), unit).map(({ label }) => label)

  it('names parts of π as in textbooks', () => {
    expect(labels(-1, 1, 0.4, 'pi')).toEqual(['-π', '-π/2', '0', 'π/2', 'π'])
    expect(labels(0, 1, 0.2, 'pi')).toEqual(['0', 'π/4', 'π/2', '3π/4', 'π'])
    expect(labels(0, 0.5, 0.1, 'pi')).toEqual(['0', 'π/6', 'π/3', 'π/2'])
    expect(labels(0, 30, 6, 'pi')).toEqual(['0', '10π', '20π', '30π'])
    expect(labels(0, 0.02, 0.009, 'pi')).toEqual(['0', '0.01π', '0.02π'])
  })

  it('names degrees', () => {
    expect(labels(-1, 1, 0.4, 'degrees')).toEqual(['-180°', '-90°', '0', '90°', '180°'])
    expect(labels(0, 4, 0.9, 'degrees')).toEqual(['0', '180°', '360°', '540°', '720°'])
    expect(labels(0, 0.01, 0.002, 'degrees')).toEqual(['0', '0.5°', '1°', '1.5°'])
  })

  it('gives values in radians', () => {
    const [, first] = angleTicks(0, 1, niceAngle(0.5, 'degrees'), 'degrees')
    expect(first.label).toBe('30°')
    expect(first.value).toBeCloseTo(Math.PI / 6, 14)
  })
})
