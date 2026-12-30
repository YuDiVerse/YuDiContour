import { areaOf } from '../../src/core/math/rings'
import { boxAround } from '../../src/core/math/clip'
import { formulaBetween, matchFormulas, type Names } from '../../src/core/text/changing'
import { boxOfGlyph, reachOf, type FormulaOutline, type Glyph } from '../../src/core/text/outline'
import { partsNamed } from '../../src/core/text/parts'
import { flattened } from '../../src/core/text/rings'
import { withMarks } from '../../src/core/text/marks'
import { writtenFormula } from '../../src/core/text/strokes'
import { outlineOf } from './outlines'

const half = (_: string | undefined, to: string | undefined) => to
const textOf = ({ parts, glyphs }: FormulaOutline, index: number) => parts[glyphs[index].part].latex
const middleOf = (glyph: Glyph) => {
  const { min, max } = boxOfGlyph(glyph)!
  return [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]
}
async function changed(from: string, to: string, names?: Names) {
  const [a, b] = await Promise.all([outlineOf(from), outlineOf(to)])
  const pairing = matchFormulas(a, b, names)
  return { a, b, pairing, at: (part: number) => formulaBetween(a, b, pairing, part, half), told: pairing.pairs.map(({ from, to, rings }) => `${textOf(a, from)}${rings ? ' becomes ' : ' moves to '}${textOf(b, to)} ${to}`) }
}

describe('a formula that turns into another one', () => {
  it('brings each letter of a^2 + b^2 = c^2 to its place in a^2 = c^2 - b^2', async () => {
    const { a, b, pairing, at, told } = await changed('a^2 + b^2 = c^2', 'a^2 = c^2 - b^2')
    // a, 2, +, b, 2, =, c, 2 become a, 2, =, c, 2, -, b, 2
    expect(pairing.pairs.map(({ from, to }) => [from, to])).toEqual([[0, 0], [1, 1], [2, 5], [3, 6], [4, 7], [5, 2], [6, 3], [7, 4]])
    expect(told.filter(text => text.includes('becomes'))).toEqual(['+ becomes - 5'])
    expect(pairing).toMatchObject({ leaving: [], arriving: [] })
    // The picture is around the same middle all the time, and every sign goes straight to its new place, apart from its way over the others
    pairing.pairs.forEach(({ from, to, rings, group }, index) => {
      if (rings) return
      const [start, end] = [middleOf(a.glyphs[from])[0] - a.width / 2, middleOf(b.glyphs[to])[0] - b.width / 2]
      for (const part of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        const now = at(part)
        const [x, y] = middleOf(now.glyphs[index])
        expect(x - now.width / 2).toBeCloseTo(start + part * (end - start), 6)
        expect(y).toBeCloseTo(middleOf(a.glyphs[from])[1] - 4 * part * (1 - part) * pairing.lifts[group], 6)
      }
    })
    // + b^2 goes over = c^2 as a whole, and only that
    const lifted = pairing.pairs.filter(({ group }) => pairing.lifts[group] > 0).map(({ from }) => from)
    expect(lifted).toEqual([2, 3, 4])
  })

  it('is exactly the first and the last formula at its ends', async () => {
    const { a, b, at } = await changed('x + 1', 'x + 2')
    expect(at(0)).toBe(a)
    expect(at(1)).toBe(b)
  })

  it('knows a sign again inside of something else', async () => {
    const { told } = await changed(String.raw`\frac{a}{b} = c`, 'a = b c')
    expect(told.sort()).toEqual(['= moves to = 1', 'a moves to a 0', 'b moves to b 2', 'c moves to c 3'])
  })

  it('takes what the author has named', async () => {
    const { told } = await changed('a + b = c', 'b + a = c', [['a', 'b'], ['b', 'a']])
    expect(told.sort()).toEqual(['+ moves to + 1', '= moves to = 3', 'a becomes b 0', 'b becomes a 2', 'c moves to c 4'])
    const { told: both } = await changed('a + a', '2 b', [['a', 'b']])
    expect(both.slice(0, 2)).toEqual(['a becomes b 1', 'a becomes b 1'])
  })

  it('lets go of what has no other side before the new signs come', async () => {
    const { a, at, pairing } = await changed('x + y', 'x')
    expect(pairing.leaving.map(index => textOf(a, index))).toEqual(['+', 'y'])
    expect(at(0.25).glyphs.map(({ opacity }) => opacity)).toEqual([0.5, 0.5, undefined])
    expect(at(0.6).glyphs).toHaveLength(1)
  })
})

describe('the holes of a sign', () => {
  const ringsAt = (shape: Glyph) => flattened(shape).map(areaOf)
  it('stay holes from 0 to 8 and back', async () => {
    for (const [from, to] of [['0', '8'], ['8', '0'], ['6', '9'], ['0', '1'], ['A', 'B'], ['D', 'B']]) {
      const { at, pairing } = await changed(from, to)
      expect(pairing.pairs, `${from} ${to}`).toHaveLength(1)
      for (let part = 0.05; part < 1; part += 0.05) {
        const areas = ringsAt(at(part).glyphs[0])
        const outer = areas.filter(area => area > 0)
        const holes = areas.filter(area => area < 0)
        expect(outer, `${from} ${to} ${part}`).toHaveLength(1)
        expect(holes.length).toBeGreaterThan(0)
        // What is filled is never more than the letter without its holes, and never nothing
        expect(-holes.reduce((sum, area) => sum + area, 0)).toBeLessThan(outer[0])
      }
    }
  })

  it('fall into as many parts as a sign has islands', async () => {
    const { at } = await changed('a - b', 'a = b')
    const sign = at(0.5).glyphs.find(({ role }) => role === 'mo')!
    expect(ringsAt(sign).every(area => area > 0)).toBe(true)
    const [first, second] = flattened(sign).map(ring => boxAround(ring))
    // One above the other
    expect(Math.abs(first.min[0] - second.min[0])).toBeLessThan(0.05)
    expect(first.min[1]).not.toBeCloseTo(second.min[1], 2)
  })
})

describe('parts of a formula', () => {
  it.each([
    ['a^2 + b^2 = c^2', 'b^2', [[3, 4]]], ['a^2 + b^2 = c^2', ' b ^ 2', [[3, 4]]], ['a^2 + b^2 = c^2', '2', [[1], [4], [7]]], ['a + b = c', 'a+b', [[0, 1, 2]]],
    [String.raw`\frac{a+b}{2}`, 'a + b', [[0, 1, 2]]], [String.raw`\sin x + 1`, String.raw`\sin x`, [[0, 1, 2, 3]]], ['a + b', 'a + c', []], ['x', 'x', [[0]]],
  ])('%s has %s', async (formula, part, wanted) => {
    expect(partsNamed(await outlineOf(formula), part)).toEqual(wanted)
  })

  it('stand out of the formula with their frame, and on their way over others', async () => {
    const formula = await outlineOf('a + b')
    expect(Math.max(...reachOf(formula))).toBeLessThan(0.05)
    // 0.14 between the letter and its frame, which is 0.06 wide
    const [side] = reachOf(withMarks(formula, [{ part: 'a', box: '#f59e0b' }], half) as FormulaOutline)
    expect(side).toBeCloseTo(0.2 - boxOfGlyph(formula.glyphs[0])!.min[0], 2)
    const { a, b, at } = await changed('a + b', 'b + a')
    expect(Math.max(...reachOf(a), ...reachOf(b))).toBeLessThan(0.05)
    // Halfway a letter is 0.75 higher, and the b is higher than an a
    expect(reachOf(at(0.5))[1]).toBeGreaterThan(0.4)
    expect(reachOf(at(0.5))[1]).toBeLessThan(0.8)
  })

  it('get a colour and a frame around them', async () => {
    const formula = await outlineOf('a^2 + b^2')
    const marked = withMarks(formula, [{ part: 'b^2', color: '#ef4444', box: '#f59e0b' }], half) as FormulaOutline
    expect(marked.glyphs.map(({ color }) => color)).toEqual([undefined, undefined, undefined, '#ef4444', '#ef4444', '#f59e0b'])
    const [b, two, frame] = marked.glyphs.slice(3).map(glyph => boxOfGlyph(glyph)!)
    expect(frame.min[0]).toBeLessThan(b.min[0])
    expect(frame.min[1]).toBeLessThan(two.min[1])
    expect(frame.max[0]).toBeGreaterThan(two.max[0])
    // Only the second 2
    expect((withMarks(formula, [{ part: '2', number: 2, color: '#ef4444' }], half) as FormulaOutline).glyphs.map(({ color }) => color !== undefined)).toEqual([false, false, false, false, true])
    expect(withMarks(formula, [{ part: 'c' }], half)).toEqual({ problem: 'This formula has no part c of its own: a^2 + b^2' })
  })
})

it('writes a formula one sign after the other', async () => {
  const formula = await outlineOf('a + b = c + d + e')
  expect(writtenFormula(formula, 0).glyphs).toEqual([])
  expect(writtenFormula(formula, 1)).toBe(formula)
  let before = 0
  for (let part = 0.1; part < 1; part += 0.1) {
    const { glyphs } = writtenFormula(formula, part)
    const right = Math.max(...glyphs.map(glyph => boxOfGlyph(glyph)!.max[0]))
    expect(right).toBeGreaterThanOrEqual(before)
    before = right
  }
  // At first it is only a line
  expect(writtenFormula(formula, 0.05).glyphs.every(({ shape }) => !formula.glyphs.some(one => one.shape === shape))).toBe(true)
})
