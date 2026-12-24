import { describe, expect, it } from 'vitest'
import { callAt, renamed } from '../../../src/core/code/cursor'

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

describe('another name for a slider', () => {
  it('changes the variable and nothing else', () => {
    expect(renamed("plot('sin(a*x) + a', -a, 5, color='#a0a0a0')\nb = np.a + ab", 'a', 'speed'))
      .toBe("plot('sin(speed*x) + speed', -speed, 5, color='#a0a0a0')\nb = np.a + ab")
    expect(renamed('draw_points(p, size=size)', 'size', 's')).toBe('draw_points(p, size=s)')
    expect(renamed('size == 3', 'size', 's')).toBe('s == 3')
  })
})
