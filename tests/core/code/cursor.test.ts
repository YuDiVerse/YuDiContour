import { describe, expect, it } from 'vitest'
import { callAt } from '../../../src/core/code/cursor'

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

  it.each(['x = |1', 'plot(1, 2)|', 'other(|1)', 'ax.plot(|1)', "'''\ndraw(\n'''\n|"])('%s has none', text => expect(at(text)).toBeNull())
})
