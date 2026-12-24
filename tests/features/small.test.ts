import { describe, expect, it } from 'vitest'
import { newParameter } from '../../src/core/board/create'
import { onStep, sweep } from '../../src/features/board/sweep'
import { valueText } from '../../src/features/board/Sliders'
import { problemWithSlider } from '../../src/features/board/panel/sliderProblem'
import { projected } from '../../src/features/home/surface'
import { timeText } from '../../src/features/home/timeText'

describe('a slider that moves by itself', () => {
  const range = { min: -3, max: 3, step: 0.1 }

  it('crosses its range in six seconds, and turns around at each end', () => {
    expect(sweep(range, -3, 1, 1000)).toEqual({ position: -2, direction: 1 })
    expect(sweep(range, 2.5, 1, 1000)).toEqual({ position: 3, direction: -1 })
    expect(sweep(range, -2.5, -1, 1000)).toEqual({ position: -3, direction: 1 })
  })

  it('has only values that a hand can give it', () => {
    expect(onStep({ min: 0, max: 1, step: 0.1 }, 0.29)).toBe(0.3)
    expect(onStep({ min: 0.1, max: 1, step: 0.1 }, 0.31)).toBe(0.3)
    // The last step is shorter when the range is no multiple of it
    expect(onStep({ min: 0, max: 1, step: 0.4 }, 1)).toBe(0.8)
    expect(onStep({ min: 1, max: 9, step: 3 }, 9)).toBe(7)
  })

  it.each([[1.5, 0.05, '1.5'], [0.30000000000000004, 0.1, '0.3'], [12, 1, '12'], [1e-3, 1e-3, '0.001']])('shows %s with a step of %s as %s', (value, step, text) => {
    expect(valueText({ value, step })).toBe(text)
  })
})

describe('the form of a slider', () => {
  const slider = newParameter('a')

  it('accepts one that is good', () => {
    expect(problemWithSlider(slider, [newParameter('b')])).toBeNull()
  })

  it.each([
    [{ name: '' }, 'needs a name'],
    [{ name: '2a' }, 'starts with a letter'],
    [{ name: 'x' }, 'variable of a plot'],
    [{ name: 'taken' }, 'has a slider taken already'],
    [{ min: 5, max: 1 }, 'smallest value'],
    [{ step: 0 }, /step/],
    [{ name: 'for' }, /name/],
  ])('says what is wrong with %o', (changes, problem) => {
    expect(problemWithSlider({ ...slider, ...changes }, [newParameter('taken')])).toMatch(problem)
  })
})

describe('the time of a board', () => {
  const now = Date.UTC(2026, 5, 15)
  it.each([
    [0, 'just now'], [59, 'just now'], [60, '1 minute ago'], [3 * 3600, '3 hours ago'], [24 * 3600, 'yesterday'], [15 * 24 * 3600, '2 weeks ago'], [-100, 'just now'],
  ])('%s seconds ago is "%s"', (seconds, text) => {
    expect(timeText(now - 1000 * seconds, now)).toBe(text)
  })
  it('is empty when nobody knows it', () => expect(timeText(0, now)).toBe(''))
})

describe('the surface of the start page', () => {
  it('has its middle in the middle, and what is nearer is larger', () => {
    expect(projected(0, 0, 0, 0)).toEqual([0, -0])
    const [near, far] = [projected(1, -3, 0, 0), projected(1, 3, 0, 0)]
    expect(near[0]).toBeGreaterThan(1)
    expect(far[0]).toBeLessThan(1)
    // Up in space is up on the screen
    expect(projected(0, 0, 1, 0)[1]).toBeLessThan(0)
  })
})
