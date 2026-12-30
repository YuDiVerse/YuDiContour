import { describe, expect, it } from 'vitest'
import type { SceneObject } from '../../../src/core/board/scene'
import { lastPlay, textsIn, waysFor, withChange, withName, withoutStep, writeMotion, type Motion } from '../../../src/core/code/animating'
import type { FrameAxes } from '../../../src/core/code/axes'

const FLAT: FrameAxes = { mode: '2d' }
const vector: SceneObject = { type: 'vector', start: [0, 0], end: [2, 1], color: '#ff0000' }
const point: SceneObject = { type: 'points', dimension: 2, points: new Float64Array([1, 2]), size: 7, color: '#ff0000' }
const MOTION: Motion = { way: 'to', numbers: ['1', '3'], angle: '90', axis: 'z', factor: '2', color: '#ef4444', into: [], time: '1', ease: 'smooth', isTogether: false }

const write = (parts: Partial<Motion>, frame = FLAT, sliders: string[] = [], call = 'draw([2, 1])') => writeMotion({ ...MOTION, ...parts }, { name: 'v', call }, frame, sliders)

describe('withName', () => {
  const named = (code: string, line = 1, sliders: string[] = []) => {
    const found = withName(code, line, 'vector', sliders)
    return 'why' in found ? found.why : [found.code, found.name, found.line]
  }

  it('gives a drawing a name that nothing else has', () => {
    expect(named('draw([2, 1])  # mine')).toEqual(['v = draw([2, 1])  # mine', 'v', 1])
    expect(named('v = 3\ndraw([v, 1])', 2, ['v2'])).toEqual(['v = 3\nv3 = draw([v, 1])', 'v3', 2])
    expect(named('draw(\n  [2, 1],\n)\nplot("x", 0, 1)')).toEqual(['v = draw(\n  [2, 1],\n)\nplot("x", 0, 1)', 'v', 1])
  })

  it('takes the name that is there, as long as the code gives it to nothing else', () => {
    expect(named('u = draw([2, 1])')).toEqual(['u = draw([2, 1])', 'u', 1])
    expect(named('with drawing() as a:\n    size = fill_determinant([[1, 0], [0, 1]])', 2)).toEqual(['with drawing() as a:\n    size = fill_determinant([[1, 0], [0, 1]])', 'a', 2])
    expect(named('u = draw([2, 1])\nu = draw([1, 1])')).toEqual(['with drawing() as v:\n    u = draw([2, 1])\nu = draw([1, 1])', 'v', 2])
  })

  it('leaves the numbers of a function to the code, and names what it draws', () => {
    expect(named('size = fill_determinant([[1, 0], [0, 1]])')).toEqual(['with drawing() as v:\n    size = fill_determinant([[1, 0], [0, 1]])', 'v', 2])
  })

  it('says why something cannot get a name', () => {
    expect(named('for i in range(3):\n    draw([i, 1])', 2)).toMatch(/Line 2 is in a loop/)
    expect(named('draw([1, 1]); draw([2, 1])')).toMatch(/does more/)
    expect(named('play(write(draw([1, 1])))')).toMatch(/does more/)
    expect(named('draw([1, 1])', 7)).toMatch(/does more/)
  })
})

describe('writeMotion', () => {
  it('writes each way as people would write it', () => {
    expect(write({})).toEqual({ change: 'v.to([1, 3])', named: {}, problems: {} })
    expect(write({ way: 'move', numbers: ['1/2', '-a'], time: '2', ease: 'linear' }, FLAT, ['a'])).toEqual({ change: 'v.move([1/2, -a])', named: { time: '2', ease: "'linear'" }, problems: {} })
    expect(write({ way: 'turn' }).change).toBe('v.rotate(np.radians(90))')
    expect(write({ way: 'turn', axis: 'x' }, { mode: '3d' }).change).toBe('v.rotate(np.radians(90), axis=[1, 0, 0])')
    expect(write({ way: 'scale' }).change).toBe('v.scale(2)')
    expect(write({ way: 'color' }).change).toBe("v.color('#ef4444')")
    expect(write({ way: 'appear' }).change).toBe('write(v)')
    expect(write({ way: 'disappear' }).change).toBe('fade_out(v)')
  })

  it('writes another formula into a copy of the line, with everything else that it says', () => {
    const become = (call: string, ...into: string[]) => write({ way: 'become', into }, FLAT, ['k'], call)
    expect(become("show_formula(r'\\frac{a}{2}', [0, 2],  size=30)", '\\frac{b}{2}').change).toBe("v.to(show_formula(r'\\frac{b}{2}', [0, 2],  size=30))")
    expect(become("plot('sin(x)', -5, 5, '#ff0000')", 'k·x²').change).toBe("v.to(plot('k*x**2', -5, 5, '#ff0000'))")
    expect(become("plot_parametric('cos(t)', 'sin(t)', 0, 6)", '2t', 'sin(t)').change).toBe("v.to(plot_parametric('2*t', 'sin(t)', 0, 6))")
    // It has moved since then
    expect(writeMotion({ ...MOTION, way: 'become', into: ['b'] }, { name: 'v', call: "show_formula('a', [0, 2], size=30)", place: [1, 0.5] }, FLAT, []).change).toBe("v.to(show_formula('b', [1, 0.5], size=30))")
    expect(become("show_text('a', [0, 0])", ' ')).toMatchObject({ change: null, problems: { 'text 0': 'Write some words.' } })
    expect(become("plot('sin(x)', -5, 5)", 'q·x').problems).toEqual({ 'text 0': 'q has no value yet.' })
    expect(textsIn("plot('x**2', -5, 5)", FLAT)).toEqual(['x²'])
    // Python calculates it, so nobody can write another one into a field
    for (const call of ['plot(lambda x: x, -5, 5)', 'draw([2, 1])', 'plot(f, 0, 1)', 'draw_circle([0, 0], 1)']) expect(textsIn(call, FLAT), call).toBeNull()
  })

  it('says what is wrong with a field', () => {
    expect(write({ numbers: ['', '1'] })).toMatchObject({ change: null, problems: { 'number 0': 'Write a number.' } })
    expect(write({ numbers: ['b', '1'] }).problems).toEqual({ 'number 0': 'b has no value yet.' })
    expect(write({ way: 'scale', factor: '0' }).problems).toEqual({ factor: 'It must be larger than 0.' })
    expect(write({ time: '-1' }).problems).toEqual({ time: 'It must be larger than 0.' })
    // The time is that of the other play
    expect(write({ time: '-1', isTogether: true }).problems).toEqual({})
  })
})

describe('withChange', () => {
  const change = { change: 'v.scale(2)', named: { time: '2' } }

  it('adds a play at the end, or one more change to the last one', () => {
    const code = 'v = draw([2, 1])\nplay(v.to([1, 3]), time=3)\n'
    expect(withChange(code, change, false)).toBe('v = draw([2, 1])\nplay(v.to([1, 3]), time=3)\nplay(v.scale(2), time=2)')
    expect(withChange(code, change, true)).toBe('v = draw([2, 1])\nplay(v.to([1, 3]), v.scale(2), time=3)\n')
    expect(lastPlay('v = draw([2, 1])')).toBeNull()
    expect(lastPlay('play(v.to([1, 3]))\nwait(1)')).toBeNull()
    expect(lastPlay('for i in range(3):\n    play(v.to([1, i]))')).toBeNull()
  })

  it('takes one step away', () => {
    expect(withoutStep('v = draw([2, 1])\nplay(v.to([1, 3]))\nplay(v.scale(2))', 2)).toBe('v = draw([2, 1])\nplay(v.scale(2))')
    expect(withoutStep('for i in range(3):\n    play(v.to([1, i]))', 2)).toBeNull()
    expect(withoutStep('draw([2, 1])', 1)).toBeNull()
  })
})

it('offers what is possible for a thing', () => {
  expect(waysFor([vector], 'draw([2, 1])', FLAT)).toEqual(['to', 'move', 'turn', 'scale', 'color', 'appear', 'disappear'])
  expect(waysFor([point], 'draw_points([[1, 2]])', FLAT)).toEqual(['to', 'color', 'appear', 'disappear'])
  expect(waysFor([vector, vector], 'draw_line([0, 0], [1, 1])', FLAT)).toEqual(['move', 'turn', 'scale', 'color', 'appear', 'disappear'])
  expect(waysFor([vector], 'draw([2, 1])', { mode: '2d', coordinates: { type: 'polar' } })).toEqual(['to', 'color', 'appear', 'disappear'])
  expect(waysFor([{ type: 'formula', formula: 'a', position: [0, 0] }], "show_formula('a', [0, 0])", FLAT)).toEqual(['to', 'become', 'turn', 'scale', 'color', 'appear', 'disappear'])
  expect(waysFor([{ type: 'text', text: 'a', corner: 'top left' }], "show_text('a', 'top left')", FLAT)).toEqual(['become', 'color', 'appear', 'disappear'])
})
