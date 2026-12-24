import { describe, expect, it } from 'vitest'
import { answer, EXACT, findZeros, ROUGH } from '../../../src/core/math/roots'

/** Searches on the segment from `from` to `to` for each of them, and counts the work. */
function search(f: (x: number) => number, segments: [number, number][], exactness = EXACT) {
  let [rounds, points] = [0, 0]
  const zeros = answer(findZeros(segments.map(([from]) => f(from)), segments.map(([, to]) => f(to)), exactness), ({ segments: which, t }) => {
    rounds++
    points += t.length
    return t.map((position, index) => f(segments[which[index]][0] + position * (segments[which[index]][1] - segments[which[index]][0])))
  })
  return { found: Array.from(zeros, (t, i) => segments[i][0] + t * (segments[i][1] - segments[i][0])), rounds, points: points / segments.length }
}

describe('findZeros', () => {
  it.each<[string, (x: number) => number, [number, number], number, number?]>([
    ['x² - 2', x => x * x - 2, [1, 2], Math.SQRT2],
    ['sin(x)', Math.sin, [3, 3.3], Math.PI],
    ['exp(x) - 1000', x => Math.exp(x) - 1000, [0, 10], Math.log(1000)],
    ['tan(x) - 1 next to its pole', x => Math.tan(x) - 1, [0.1, 1.57], Math.PI / 4],
    // The value there is zero in doubles long before the place is exact
    ['a zero of third order', x => (x - 0.3) ** 3, [0, 1], 0.3, 1e-3],
    ['a cube root', x => Math.cbrt(x - 0.3), [0, 1], 0.3],
    ['a very steep line', x => Math.tanh(1e9 * (x - 0.37)), [0, 1], 0.37],
    ['a zero between two huge values', x => (x - 0.4) / ((x - 0.4) ** 2 + 1e-8), [0, 1], 0.4],
    ['a zero far from the origin', x => x - 1e6 - 0.25, [1e6, 1e6 + 1], 1e6 + 0.25],
    ['values with rounding noise', x => (1 + (x - 0.6) * 1e-6 - 1) * 1e6, [0, 1], 0.6],
  ])('finds the zero of %s', (_, f, segment, zero, exactness = 1e-8) => {
    const { found, rounds } = search(f, [segment])
    expect(Math.abs(found[0] - zero)).toBeLessThan(exactness)
    expect(rounds).toBeLessThanOrEqual(12)
  })

  it.each<[string, (x: number) => number, [number, number]]>([
    ['1/x', x => 1 / (x - 0.3), [0, 1]],
    ['1/x³', x => 1 / (x - 0.3) ** 3, [0, 1]],
    ['the pole of the cube root', x => 1 / Math.cbrt(x - 0.3), [0, 1]],
    ['tan(x)', Math.tan, [1.5, 1.7]],
    ['cot(x) next to a node', x => 1 / Math.tan(x), [-1e-6, 0.1]],
    ['a jump', x => Math.floor(x) + 0.5, [-0.4, 0.7]],
    ['a jump with other values around it', x => Math.sign(x - 0.3) * (2 + x), [0, 1]],
    ['a gap in the domain', x => (Math.abs(x - 0.5) < 0.1 ? NaN : x - 0.5), [0, 1]],
  ])('finds no zero at %s', (_, f, segment) => {
    const { found, rounds } = search(f, [segment])
    expect(found[0]).toBeNaN()
    expect(rounds).toBeLessThanOrEqual(12)
  })

  it('needs few rounds and points for smooth functions and for poles', () => {
    const segments = Array.from({ length: 100 }, (_, index): [number, number] => [3 + 0.001 * index, 3.2 + 0.001 * index])
    const smooth = search(Math.sin, segments)
    expect(smooth.rounds).toBeLessThanOrEqual(5)
    expect(smooth.points).toBeLessThanOrEqual(15)
    const poles = search(x => 1 / Math.sin(x), segments)
    expect(poles.rounds).toBeLessThanOrEqual(5)
    expect(poles.points).toBeLessThanOrEqual(15)
  })

  it('needs few points for jumps', () => {
    const jumps = search(x => Math.floor(x) + 0.5, Array.from({ length: 100 }, (_, index): [number, number] => [-0.5 + 0.001 * index, 0.5]))
    expect(jumps.rounds).toBeLessThanOrEqual(12)
    expect(jumps.points).toBeLessThanOrEqual(350)
  })

  it('gives a rough answer after one round when it is clear', () => {
    const segments = Array.from({ length: 100 }, (_, index): [number, number] => [3 + 0.001 * index, 3.2 + 0.001 * index])
    const zeros = search(Math.sin, segments, ROUGH)
    expect(zeros.rounds).toBe(1)
    for (const zero of zeros.found) expect(Math.abs(zero - Math.PI)).toBeLessThan(0.02 * 0.2)
    const poles = search(x => 1 / Math.sin(x), segments, ROUGH)
    expect(poles).toMatchObject({ rounds: 1, found: segments.map(() => NaN) })
    expect(search(x => Math.floor(x) + 0.5, [[-0.4, 0.7]], ROUGH).found[0]).toBeNaN()
  })

  it('takes a node that is exactly zero, and asks for nothing', () => {
    expect(search(x => x, [[0, 1], [-1, 0]])).toMatchObject({ found: [0, 0], rounds: 0 })
  })
})
