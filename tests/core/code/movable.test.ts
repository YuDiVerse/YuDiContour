import { describe, expect, it } from 'vitest'
import { constantOf, movableAt, valueOf, withNumbers, withoutCall, type Movable, type Moved, type Part, type Term } from '../../../src/core/code/movable'
import { numberCode } from '../../../src/core/code/number'

const read = (code: string, type = 'vector', sliders: string[] = [], line = 1) => movableAt(code, line, type, sliders)
const grips = (...given: Parameters<typeof read>) => {
  const found = read(...given)
  if ('why' in found) throw new Error(found.why)
  return found
}
const why = (...given: Parameters<typeof read>) => (read(...given) as { why: string }).why

/** The code after one point has got these numbers. */
function moved(code: string, numbers: number[], { type = 'vector', part, index = 0, line = 1, sliders = [], angles = [] }: { type?: string; part?: Part; index?: number; line?: number; sliders?: string[]; angles?: number[] } = {}) {
  const movable: Movable = grips(code, type, sliders, line)
  const grip = movable.grips.find(one => (part === undefined || one.part === part) && one.index === index)!
  const map = new Map<Term, number>(grip.terms.map((term, axis) => [term, numbers[axis]]))
  return withNumbers(code, movable, { numbers: map, sliders: {} }, axis => angles.includes(axis))
}

describe('the numbers of an object', () => {
  it('writes only the numbers again, and leaves spaces, comments and other arguments', () => {
    expect(moved("draw( [2,  -1.5 ] , color = '#ff0000' )  # my vector, [1, 2]", [3, 0.5])).toBe("draw( [3,  0.5 ] , color = '#ff0000' )  # my vector, [1, 2]")
    expect(moved('draw(\n  [2, 1],  # where to\n  start=[0, 1],\n)', [5, 6], { part: 'start' })).toBe('draw(\n  [2, 1],  # where to\n  start=[5, 6],\n)')
    expect(moved('a = 1\ndraw(np.array([2, 1]))\nb = 2', [7, 8], { line: 2 })).toBe('a = 1\ndraw(np.array([7, 8]))\nb = 2')
    expect(moved('draw((2, 1), None, (1, 1))', [0, 0], { part: 'start' })).toBe('draw((2, 1), None, (0, 0))')
    expect(moved('draw(color="red", vector=[2, 1])', [1, 1])).toBe('draw(color="red", vector=[1, 1])')
    expect(moved('draw([2, 1]); draw_points([[1, 1]])', [4, 4], { type: 'vector' })).toBe('draw([4, 4]); draw_points([[1, 1]])')
  })

  it('reads the fields of an f-string as a part of their text', () => {
    const line = "draw([2, 1], color=f'#{int(c):02x}0000')"
    expect(moved(line, [1, 0], { part: 'start' })).toBe("draw([2, 1], color=f'#{int(c):02x}0000', start=[1, 0])")
    expect(withoutCall(`${line}\ndraw([1, 1])`, 1)).toBe('draw([1, 1])')
  })

  it('leaves alone what only looks like a number', () => {
    // A name of the code itself, and not the constant
    expect(grips('e = 2\ndraw([e, 1])', 'vector', [], 2).grips[0].terms.map(({ value }) => value)).toEqual([null, 1])
    expect(grips('import numpy as np\ndraw([np.e, 1])', 'vector', [], 2).grips[0].terms[0].value).toBeCloseTo(Math.E, 12)
    for (const list of ['2*array([2, 1])', '-array([2, 1])']) expect(why(`draw(${list})`)).toContain('calculates')
    expect(moved('draw(array([2, 1]))', [3, 1])).toBe('draw(array([3, 1]))')
    expect(why('draw_points([[0, 0], *p, [3, 4]])', 'points')).toContain('calculates')
  })

  it('writes a start when there is none', () => {
    expect(moved("draw([2, 1], color='#ff0000')  # v", [1, 2], { part: 'start' })).toBe("draw([2, 1], color='#ff0000', start=[1, 2])  # v")
    expect(moved('draw([2, 1],)', [1, 2], { part: 'start' })).toBe('draw([2, 1], start=[1, 2],)')
    expect(moved('draw([2, 1, 3])', [1, 2, 0], { part: 'start' })).toBe('draw([2, 1, 3], start=[1, 2, 0])')
  })

  it('finds each point, each column and the place of a text', () => {
    const points = 'draw_points([[1, 2], [3, 1], p], size=10)'
    expect(grips(points, 'points').grips.map(({ index }) => index)).toEqual([0, 1])
    expect(moved(points, [0, 9], { type: 'points', index: 1 })).toBe('draw_points([[1, 2], [0, 9], p], size=10)')
    expect(moved('draw_points([4, 5])', [1, 2], { type: 'points' })).toBe('draw_points([1, 2])')
    // The columns of a matrix stand below each other
    expect(moved('area = fill_determinant([[2, 1], [0, 1]])', [5, 6], { type: 'determinant', index: 1 })).toBe('area = fill_determinant([[2, 5], [0, 6]])')
    expect(moved("show_text('a, [1, 2]', [1, 2], size=30)", [3, 4], { type: 'text' })).toBe("show_text('a, [1, 2]', [3, 4], size=30)")
    expect(moved('draw_matrix([[1, 0], [0, 1]], [1, 3])', [0, 0], { type: 'formula' })).toBe('draw_matrix([[1, 0], [0, 1]], [0, 0])')
  })

  it('knows sliders, but not a variable that the code sets itself', () => {
    expect(grips('draw([a, 1])', 'vector', ['a']).grips[0].terms).toMatchObject([{ slider: 'a', value: null }, { slider: null, value: 1 }])
    for (const own of ['a = 3', 'a += 1', 'b, a = 1, 2', 'for a in range(3): pass', 'import x as a', 'def a(): pass']) {
      expect(grips(`${own}\ndraw([a, 1])`, 'vector', ['a'], 2).grips[0].terms[0], own).toMatchObject({ slider: null, value: null })
    }
    expect(grips('b = f(a=3)\ndraw([a, 1])', 'vector', ['a'], 2).grips[0].terms[0].slider).toBe('a')
  })

  it('moves along the numbers when another coordinate is calculated', () => {
    const { grips: [tip] } = grips('draw([2*a, 1])', 'vector', ['a'])
    expect(tip.terms.map(({ value, slider }) => value ?? slider)).toEqual([null, 1])
  })

  it('goes into an if, and not into a loop or a function', () => {
    expect(moved('if step >= 2:\n    draw([1, 2])', [3, 4], { line: 2 })).toBe('if step >= 2:\n    draw([3, 4])')
    expect(why('for i in range(3):\n    if i:\n        draw([1, 2])', 'vector', [], 3)).toMatch(/Line 3 is in a loop/)
    expect(why('for i in range(3): draw([1, 2])')).toMatch(/loop/)
    expect(why('while x:\n  draw([1, 2])', 'vector', [], 2)).toMatch(/loop/)
    expect(why('def f():\n  draw([1, 2])\nf()', 'vector', [], 2)).toMatch(/in a function/)
    expect(why('[draw([i, 1]) for i in range(3)]')).toMatch(/calculates/)
  })

  it.each([
    ['draw(v)', 'vector', 'from v,'], ['draw([2*a, b + 1])', 'vector', 'from 2*a and b + 1,'], ['draw([1, 2], start=p)', 'vector', 'from p,'],
    ['draw_points(data)', 'points', 'from data,'], ['fill_determinant(A)', 'determinant', 'from A,'], ["show_text('a', p)", 'text', 'from p,'],
    ['draw_points([[x, x**2] for x in range(3)])', 'points', 'calculates'], ['draw(*v)', 'vector', 'calculates'], ['draw([1, 2] * 2)', 'vector', 'calculates'],
  ])('says why %s cannot be moved', (code, type, text) => expect(why(code, type)).toContain(text))

  it('says what helps for a text in a corner', () => expect(why("show_text('a', 'top left')", 'text')).toMatch(/corner.*Choose a point/))
  it('does not take a function of the code for ours', () => expect(why('def draw(v): pass\ndraw([1, 2])', 'vector', [], 2)).toMatch(/function of this code/))
})

describe('numbers', () => {
  it.each([['2', 2], ['-1.5', -1.5], ['np.pi/4', Math.PI / 4], ['-math.pi', -Math.PI], ['2*np.pi/3', 2 * Math.PI / 3], ['1/2', 0.5], ['1e3', 1000], ['a', null], ['2 + 1', null], ['np.sin(1)', null]])('reads %s', (text, value) => {
    if (value === null) expect(constantOf(text)).toBeNull()
    else expect(constantOf(text)).toBeCloseTo(value, 14)
  })
  it('writes angles as people do, and what is no angle as a number', () => {
    expect([Math.PI, -Math.PI / 4, 2 * Math.PI / 3, 7 * Math.PI / 36, 0, 1.2].map(value => numberCode(value, true))).toEqual(['np.pi', '-np.pi/4', '2*np.pi/3', '7*np.pi/36', '0', '1.2'])
    expect(numberCode(Math.PI)).toBe('3.14159265359')
    expect(numberCode(0.1 + 0.2)).toBe('0.3')
    expect(moved('draw([2, np.pi/4])', [2, Math.PI / 2], { angles: [1] })).toBe('draw([2, np.pi/2])')
  })
  it('gives the value of a slider, a new number or the old one', () => {
    const { grips: [{ terms: [a, one] }] } = grips('draw([a, 1])', 'vector', ['a'])
    const now: Moved = { numbers: new Map(), sliders: { a: 3 } }
    expect([valueOf(a, now), valueOf(one, now), valueOf(one, { ...now, numbers: new Map([[one, 5]]) })]).toEqual([3, 1, 5])
  })
})

describe('withoutCall', () => {
  it('takes away one call with everything in its lines, and nothing else', () => {
    expect(withoutCall('a = 1\ndraw([1, 2])  # mine\nplot("x")', 2)).toBe('a = 1\nplot("x")')
    expect(withoutCall('draw(\n  [1, 2],\n  color="red",\n)\nplot("x")', 1)).toBe('plot("x")')
    expect(withoutCall("show_text('''one\ntwo''', [1, 1])\ndraw([1, 2])", 1)).toBe('draw([1, 2])')
  })

  it('leaves what does more, or belongs to more', () => {
    for (const code of ['draw([1, 2]); draw([2, 1])', 'for i in range(3): draw([i, 1])', 'draw([1, 2]) if a else None']) expect(withoutCall(code, 1), code).toBeNull()
    expect(withoutCall('if a > 1:\n    draw([1, 2])', 2)).toBeNull()
    expect(withoutCall('draw([1, 2])', 5)).toBeNull()
  })

  it('takes along what an animation does with it, and leaves what others need', () => {
    expect(withoutCall('v = draw([1, 2])\nw = draw([0, 1])\nplay(v.to([2, 2]), w.move([1, 0]), v.color("red"), time=2)\nplay(v.scale(2))', 1))
      .toBe('w = draw([0, 1])\nplay(w.move([1, 0]), time=2)')
    expect(withoutCall('v = draw([1, 2])\nplay(v.to([2, 2]))', 1)).toBe('')
    expect(withoutCall('v = draw([1, 2])\ndraw([0, 1])\n', 1)).toBe('draw([0, 1])\n')
    expect(withoutCall('draw([0, 1])\nwith drawing() as a:\n    size = fill_determinant([[1, 0], [0, 1]])\nplay(a.move([1, 0]))', 3)).toBe('draw([0, 1])')
    // The same letters, and not the same thing
    expect(withoutCall('v = draw([1, 2])\nw = draw([0, 1])\nplay(w.to(np.v))', 1)).toBe('w = draw([0, 1])\nplay(w.to(np.v))')
    expect(withoutCall('size = fill_determinant([[1, 0], [0, 1]])\nshow_text(f"{size}", [0, 0])', 1)).toBeNull()
    expect(withoutCall('v = draw([1, 2])\nfor i in range(3):\n    play(v.move([1, 0]))', 1)).toBeNull()
    expect(withoutCall('with drawing() as a:\n    draw([1, 2])\n    draw([2, 1])', 2)).toBeNull()
  })
})
