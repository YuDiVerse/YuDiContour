import { describe, expect, it } from 'vitest'
import { activeArgument, callAt, callsAround, placeOf, unitsOf, type Argument } from '../../../src/core/code/cursor'

const FUNCTIONS = new Set(['plot', 'draw'])
/** The cursor is at the |. */
const at = (text: string) => callAt(text.replace('|', ''), text.indexOf('|'), FUNCTIONS)

describe('the call at the cursor', () => {
  it.each([
    ["plot('sin(x)', |-5, 5)", { name: 'plot', argument: 1 }],
    ["plot(|)", { name: 'plot', argument: 0 }],
    ["plot('sin(x, |y)', -5)", { name: 'plot', argument: 0 }],
    ["plot('x', -5, 5, color='#ff|0000')", { name: 'plot', argument: 'color' }],
    ["plot('x', -5, 5, col|or='red')", { name: 'plot', argument: 'color' }],
    ['draw([1, |2], 3)', { name: 'draw', argument: 0 }],
    ['draw([1, 2],\n  |3)', { name: 'draw', argument: 1 }],
    ['pl|ot(x)', { name: 'plot', argument: null }],
    ['# draw(\nplot(1, |', { name: 'plot', argument: 1 }],
    ["x = 'draw(\nplot(1, |2)", { name: 'plot', argument: 1 }],
    ['plot(np.sin(|1), 2)', { name: 'plot', argument: 0 }],
  ])('%s', (text, call) => expect(at(text)).toEqual(call))

  it.each(['x = |1', 'plot(1, 2)|', 'other(|1)', 'ax.plot(|1)', "df['a'].plot(|1)", 'f(1).draw(|)', "'''\ndraw(\n'''\n|"])('%s has none', text => expect(at(text)).toBeNull())
})

describe('the calls around the cursor', () => {
  const around = (text: string) => callsAround(text.replace('|', ''), text.indexOf('|')).map(({ name, argument }) => [name, argument])
  it.each<[string, [string, number | string][]]>([
    ['plot(np.linspace(0, |1), 2)', [['plot', 0], ['np.linspace', 1]]],
    ['np.zeros((3, |2), dtype=int)', [['np.zeros', 0]]],
    ['a.reshape(order=|', [['a.reshape', 'order']]],
    ['f(1).mean(|', [['.mean', 0]]],
    ["df['a'].plot(|", [['.plot', 0]]],
    ['größe(1, |', [['größe', 1]]],
    ['def area(width, |', []],
    ['class Own(|', []],
    ['if (|', []],
    ['x = not (|', []],
    ['print ("(", |', [['print', 1]]],
    ['"f(|"', []],
  ])('%s', (text, calls) => expect(around(text)).toEqual(calls))

  it('knows where the bracket is', () => expect(callsAround('f(g(1', 5).map(({ open }) => open)).toEqual([2, 4]))
})

describe('the argument that one writes', () => {
  const list = ([['a', 'any'], ['b', 'any'], ['rest', 'many'], ['c', 'named'], ['more', 'others']] as const).map(([name, place]): Argument => ({ name, place, label: name, about: '' }))
  it.each<[number | string, number]>([[0, 0], [1, 1], [2, 2], [9, 2], ['b', 1], ['c', 3], ['rest', 4], ['new', 4]])('%s', (argument, index) => {
    expect(activeArgument(list, argument)).toBe(index)
  })
  it('is none when there are too many, or one that needs its name', () => {
    expect(activeArgument([list[0], list[3]], 1)).toBe(-1)
    expect(activeArgument([list[0]], 5)).toBe(-1)
    expect(activeArgument([list[0]], 'x')).toBe(-1)
  })
})

it('counts places as Python does', () => {
  const code = 'x = 1\n𝑎 = "é" + y'
  expect(placeOf(code, code.length)).toEqual({ line: 2, column: 11 })
  expect(unitsOf('𝑎 = "é" + y', 11)).toBe(12)
  expect(placeOf(code, 0)).toEqual({ line: 1, column: 0 })
})
