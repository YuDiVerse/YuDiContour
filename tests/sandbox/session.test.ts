import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import type { CurveObject, MeshObject, SceneObject } from '../../src/core/board/scene'
import { startPython, VIEW_2D, VIEW_3D } from './python'

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

let id = 0
const run = (code: string, { sliders = {}, view = VIEW_2D, frame = 'f' } = {}) =>
  session.run({ id: ++id, frame, code, sliders, axes: axesOf(view), view, draft: false })

/** Runs code that must work, and gives what it drew. */
function draw(code: string, options?: Parameters<typeof run>[1]): SceneObject[] {
  const { error, scene } = run(code, options)
  expect(error).toBeNull()
  return [...scene]
}
const curve = (code: string, options?: Parameters<typeof run>[1]) => draw(code, options)[0] as CurveObject
const mesh = (code: string) => draw(code, { view: VIEW_3D })[0] as MeshObject

/** The largest distance between the drawn graph and the right one, at the points. */
function errorOf({ points }: CurveObject, f: (x: number) => number) {
  let worst = 0
  for (let index = 0; index < points.length; index += 2) worst = Math.max(worst, Math.abs(points[index + 1] - f(points[index])))
  return worst
}

describe('single objects', () => {
  it('draws vectors, matrices and formulas', () => {
    expect(draw(`
draw([2, 3])
draw(np.array([1, 2, 3]), color='#0f0')
fill_determinant([[2, 1], [0, 3]])
fill_determinant(np.eye(3), color='#ff000040')
show_formula(r'\\frac{a}{b}', [1, 2], color='#f00', size=20)
draw_matrix([[1, 0.5], [1e-9, 12345678]], [0, 0])
`)).toEqual([
      { type: 'vector', line: 2, start: [0, 0], end: [2, 3], color: '#3b82f6' },
      { type: 'vector', line: 3, start: [0, 0, 0], end: [1, 2, 3], color: '#00ff00' },
      { type: 'determinant', line: 4, dimension: 2, vectors: [[2, 0], [1, 3]], determinant: 6, color: '#3b82f680' },
      { type: 'determinant', line: 5, dimension: 3, vectors: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], determinant: 1, color: '#ff000040' },
      { type: 'formula', line: 6, formula: '\\frac{a}{b}', position: [1, 2], side: 'below right', color: '#ff0000', size: 20 },
      { type: 'formula', line: 7, formula: String.raw`\begin{bmatrix} 1 & 0.5 \\ 1.00 \cdot 10^{-9} & 1.23 \cdot 10^{7} \end{bmatrix}`, position: [0, 0], side: 'below right' },
    ])
  })

  it.each([
    ["draw([1, 2], color='red')", /color 'red' is not valid/],
    ['draw([1])', /two or three numbers/],
    ['draw_matrix(np.random.rand(100, 100), [0, 0])', /draw_matrix\(\) matrix is too large to show/],
    ["show_formula('x' * 5001, [0, 0])", /show_formula\(\) formula is too large to show/],
    ["plot_surface('atan(y, x)', 0, 1, 0, 1)", /calls atan with 2 arguments, and it takes 1/],
    ["plot('max(x)', 0, 1)", /calls max with 1 arguments, and it takes at least 2/],
    ['draw([1, float("nan")])', /finite/],
    ["draw(['a', 'b'])", /list of numbers/],
    ['fill_determinant([[1, 2, 3], [4, 5, 6]])', /2x2 or 3x3/],
    ['fill_determinant([[1, 2], [3]])', /same length/],
    ['show_formula(5, [0, 0])', /must be a text/],
    ["show_formula('a', [0, 0], size=0)", /size must be more than 0, not 0/],
    ["plot('x', 5, 1)", /x_min must be less than x_max/],
    ["plot('x')", /needs x_min and x_max/],
    ['plot(5, 0, 1)', /needs a function or a formula/],
    ["plot_surface('x', 0, 1, 0, 1, resolution=5000)", /resolution must be from 2 to 500/],
  ])('explains what is wrong with %s', (code, message) => {
    const { error, scene } = run(`a = 1\n${code}`)
    expect(error).toMatchObject({ line: 2, message: expect.stringMatching(message) as string })
    expect(scene).toEqual([])
  })
})

describe('texts', () => {
  it('have all parts of a look, and only what the code says', () => {
    expect(draw(`
show_text('Two\\nlines', [1, 2])
show_text('a', 'top left', color='#f00', size=20, width=100, side='above', turn=450, background=True, border='#0f0', opacity=0.5)
show_formula('x', [1, 2], side='free', fixed=True, distance=8)
show_formula('x', (1, 2), side='center', background=False, border=None, opacity=1, turn=360)
`)).toEqual([
      { type: 'text', line: 2, text: 'Two\nlines', position: [1, 2], side: 'below right' },
      { type: 'text', line: 3, text: 'a', corner: 'top left', color: '#ff0000', size: 20, width: 100, turn: 90, background: true, border: '#00ff00', opacity: 0.5 },
      { type: 'formula', line: 4, formula: 'x', position: [1, 2], fixed: true, distance: 8 },
      { type: 'formula', line: 5, formula: 'x', position: [1, 2], side: 'center' },
    ])
  })

  it('lie in a plane of space', () => {
    const planes = draw("show_text('a', [0, 0, 0], plane='yz')\nshow_text('a', [0, 0, 0], plane=([1, 1, 0], [0, 0, 2]))", { view: VIEW_3D }).map(one => 'plane' in one && one.plane)
    expect(planes).toEqual([[[0, 1, 0], [0, 0, 1]], [[1, 1, 0], [0, 0, 2]]])
  })

  it('write the notes of other functions into a corner too', () => {
    const [note] = draw("plot_riemann('x', 0, 1, 4, 'left', location='top left')").filter(({ type }) => type === 'text')
    // By hand: 0 + 0.25 + 0.5 + 0.75, times 0.25, and the area is 0.5
    expect(note).toMatchObject({ corner: 'top left', background: true, text: expect.stringMatching(/^sum 0\.375\nerror [−-]0\.125$/) as string })
  })

  it('show letters and backgrounds as the code says', () => {
    expect(draw("show_text('a', 'top left', bold=True, italic=True, font='serif', background=0.5)\nshow_formula('x', 'top left', bold=True, background='#fde68a80')\ndraw_matrix([[1]], 'top left', background=0)")).toMatchObject([
      { bold: true, italic: true, font: 'serif', background: 0.5 }, { bold: true, background: '#fde68a80' }, { background: 0 },
    ])
  })

  it.each([
    ["show_text(5, [0, 0])", /must be a text, not int\. Write str/],
    ["show_text('a', 'middle')", /location must be 'top left', .* or a point such as \[2, 1\], not 'middle'/],
    ["show_text('a', [0, 0], side='top')", /side must be 'center', 'above', .*, 'free', not 'top'/],
    ["show_text('a', [0, 0], distance=5000)", /distance can be at most 1,000,/],
    ["show_text('a', [0, 0], opacity=2)", /opacity must be from 0 to 1, not 2/],
    ["show_text('a', [0, 0], background=1.5)", /background must be from 0 to 1, not 1\.5/],
    ["show_text('a', [0, 0], font='Arial')", /font must be 'sans', 'serif', 'mono', not 'Arial'/],
    ["show_text('a', [0, 0], width=0)", /width must be more than 0/],
    ["show_text('a', [0, 0], turn=float('nan'))", /turn/],
    ["show_text('a', [0, 0], background='red')", /color 'red' is not valid/],
    ["show_text('a', [0, 0], plane='xy')", /plane needs a frame in 3D/],
    ["show_text('x' * 5001, [0, 0])", /show_text\(\) text is too large to show/],
  ])('say what is wrong with %s', (code, message) => {
    expect(run(code).error?.message).toMatch(message)
  })
  it.each([
    ["show_text('a', [0, 0, 0], plane=([1, 0, 0], [2, 0, 0]))", /two vectors in different directions/],
    ["show_text('a', [0, 0, 0], plane='up')", /plane must be 'xy', 'xz', 'yz' or two vectors/],
    ["show_text('a', 'top left', plane='xy')", /a plane or stay in a corner, but not both/],
  ])('say what is wrong in space with %s', (code, message) => {
    expect(run(code, { view: VIEW_3D }).error?.message).toMatch(message)
  })
})

describe('formulas as text', () => {
  // The old evaluator replaced letters in the text and used the operators of JavaScript (M4)
  it.each<[string, (x: number) => number]>([
    ['exp(x)', Math.exp],
    ['-x**2', x => -(x ** 2)],
    ['asin(x)', Math.asin],
    ['np.sin(x)', Math.sin],
    ['math.cos(x)', Math.cos],
    ['pi*x', x => Math.PI * x],
    ['sinh(x)', Math.sinh],
    ['2*x + 1', x => 2 * x + 1],
    ['x // 0.5', x => Math.floor(x / 0.5)],
    ['x % 2', x => ((x % 2) + 2) % 2],
    ['e**x', Math.exp],
    ['abs(x) + sqrt(x**2)', x => 2 * Math.abs(x)],
    ['atan2(x, 2)', x => Math.atan2(x, 2)],
    ['(x > 0) * x', x => Math.max(x, 0)],
    ['x if x > 0 else -x', Math.abs],
    ['maximum(x, 0.25)', x => Math.max(x, 0.25)],
    ['a*x', x => 3 * x],
  ])('plots %s', (formula, f) => {
    const drawn = curve(`plot('${formula}', -1, 1)`, { sliders: { a: 3 } })
    expect(drawn.points.length).toBeGreaterThan(20)
    expect(errorOf(drawn, f)).toBeLessThan(1e-9)
  })

  it.each([
    ['x^2', /Write \*\* for a power/],
    ['y = x', /equals sign/],
    ['foo(x)', /'foo', which is not/],
    ['b*x', /'b', which is not/],
    ['2x', /cannot be read/],
    ['sin', /without its argument/],
    ['x(2)', /not a function/],
    ['', /empty/],
    ['x.real', /has a dot/],
    ['np.load(x)', /np.load, which is not known/],
    ['().__class__', /./],
    ['__import__("os")', /not a variable/],
    ["'a'", /real numbers/],
    ['[x]', /not allowed/],
    ['(lambda: x)()', /./],
    ['x if (y := x) else 1', /not allowed/],
  ])('refuses %s with a reason', (formula, message) => {
    const { error } = run(`plot(${JSON.stringify(formula)}, -1, 1)`)
    expect(error).toMatchObject({ line: 1, message: expect.stringMatching(message) as string })
  })
})

describe('Python functions', () => {
  it.each<[string, string, (x: number) => number]>([
    ['whole arrays', 'lambda x: np.sin(x) + x**2', x => Math.sin(x) + x * x],
    ['the functions of math', 'lambda x: math.sin(x)', Math.sin],
    ['an if', 'lambda x: 1.0 if x > 0.5 else x', x => (x > 0.5 ? 1 : x)],
    ['a constant', 'lambda x: 2', () => 2],
    ['np.vectorize', 'np.vectorize(lambda x: x * 2)', x => 2 * x],
    ['integers', 'lambda x: np.arange(len(x)) * 0 + 3 if np.ndim(x) else 3', () => 3],
    // Works for arrays and means something else there
    ['a norm', 'lambda x: np.linalg.norm([x, x])', x => Math.SQRT2 * Math.abs(x)],
    ['a mean', 'lambda x: np.mean(x)', x => x],
    ['a change of its argument', 'double', x => 2 * x],
  ])('plots a function with %s', (_, code, f) => {
    const drawn = curve(`def double(x):\n  x *= 2\n  return x\nplot(${code}, -1, 1)`)
    expect(drawn.points.length).toBeGreaterThan(2)
    expect(errorOf(drawn, f)).toBeLessThan(1e-9)
  })

  it('has no value where the function raises an arithmetic error', () => {
    const drawn = curve('plot(lambda x: math.sqrt(x) if x < 3 else 1 / 0, -5, 5)')
    expect(drawn.ends.length).toBe(1)
    expect(drawn.points[0]).toBeCloseTo(0, 6)
    expect(drawn.points[drawn.points.length - 2]).toBeCloseTo(3, 6)
  })

  it('uses the values that variables have during the call', () => {
    const lines = draw('for k in range(3):\n  plot(lambda x: k * x, 0, 1)') as CurveObject[]
    expect(lines.map(({ points }) => points[points.length - 1])).toEqual([0, 1, 2])
  })

  it.each([
    ['plot(lambda x: None, 0, 1)', /returned None/, 1],
    ['plot(lambda x: x + 0*1j + 1j, 0, 1)', /real numbers/, 1],
    ["plot(lambda x: 'a', 0, 1)", /needs numbers/, 1],
    ['plot(lambda x: [1, 2], 0, 1)', /one number for each input/, 1],
    ['plot(lambda x: q, 0, 1)', /NameError: name 'q'/, 1],
    ['def f(x):\n  return x.foo\n\nplot(f, 0, 1)', /AttributeError/, 2],
    ['plot_parametric(lambda t: t, 0, 1)', /returns \[x, y\]/, 1],
  ])('explains the error in %s', (code, message, line) => {
    expect(run(code).error).toMatchObject({ line, message: expect.stringMatching(message) as string })
  })
})

describe('a name that is not known', () => {
  it.each([
    ['plot(sin(x), 0, 1)', /'sin' is not defined\. Write np\.sin, or write the whole formula between quotes/],
    ['print(x)', /'x' is not defined\. Write a formula between quotes/],
    ["plto('x', 0, 1)", /'plto' is not defined\. Did you mean plot\?/],
    ['prnt(1)', /Did you mean print\?/],
    ['qqqqq', /^NameError: name 'qqqqq' is not defined$/],
  ])('gets a hint in %s', (code, message) => {
    expect(run(code).error?.message).toMatch(message)
  })
})

describe('the other plots', () => {
  const ends = ({ points, dimension }: CurveObject) => [[...points.slice(0, dimension)], [...points.slice(-dimension)]].map(p => p.map(v => Math.round(v * 1e6) / 1e6 + 0))

  it.each([
    ["plot_parametric('t', '2*t', 0, 1)", 2],
    ["plot_parametric('t', '2*t', 0, 1, '#ff0000')", 2],
    ["plot_parametric('t', '2*t', t_min=0, t_max=1, color='#ff0000')", 2],
    ["plot_parametric(lambda t: t, '2*t', 0, t_max=1, color='#ff0000')", 2],
    ["plot_parametric(lambda t: [t, 2*t], 0, 1, '#ff0000')", 2],
    ["plot_parametric('t', '2*t', '3*t', 0, 1, '#ff0000')", 3],
    ["plot_parametric('t', '2*t', '3*t', t_min=0, t_max=1)", 3],
    ["plot_parametric(lambda t: (t, 2*t, 3*t), 0, 1)", 3],
    ["plot_parametric(lambda t: np.array([t, 2*t, 3*t]), t_min=0, t_max=1, color='#ff0000')", 3],
  ])('accepts %s', (code, dimension) => {
    const drawn = curve(code, { view: dimension === 2 ? VIEW_2D : VIEW_3D })
    expect(ends(drawn)).toEqual([[0, 0, 0].slice(0, dimension), [1, 2, 3].slice(0, dimension)])
    expect(drawn.color).toBe(code.includes('color') || code.includes(", '#") ? '#ff0000' : '#3b82f6')
  })

  it('draws a circle as one closed line', () => {
    const { points, ends: [end, ...more] } = curve("plot_implicit('x**2 + y**2 - 4', -3, 3, -3, 3)")
    expect(more).toEqual([])
    expect([points[0], points[1]]).toEqual([points[2 * end - 2], points[2 * end - 1]])
    for (let index = 0; index < points.length; index += 2) expect(Math.hypot(points[index], points[index + 1])).toBeCloseTo(2, 9)
  })

  it('draws a surface and a sphere', () => {
    const { positions, color, grid } = mesh("plot_surface('x*y', -1, 1, -1, 1, resolution=10)")
    // Without a colour the picture shows the height
    expect({ color, grid }).toEqual({ color: undefined, grid: true })
    expect(mesh("plot_implicit_3d('x + y + z', -1, 1, -1, 1, -1, 1, resolution=5, color='#f00', grid=False)")).toMatchObject({ color: '#ff0000', grid: false })
    expect(positions.length).toBe(3 * 121)
    for (let index = 0; index < positions.length; index += 3) expect(positions[index + 2]).toBeCloseTo(positions[index] * positions[index + 1], 12)
    const sphere = mesh("plot_implicit_3d(lambda x, y, z: x**2 + y**2 + z**2 - 1, -2, 2, -2, 2, -2, 2, resolution=12)").positions
    expect(sphere.length).toBeGreaterThan(300)
    for (let index = 0; index < sphere.length; index += 3) expect(Math.hypot(...sphere.slice(index, index + 3))).toBeCloseTo(1, 6)
  })
})

describe('a run', () => {
  it('starts with a new namespace and unchanged modules', () => {
    expect(run('secret = 5\nnp.pi = 3\nnp.mine = 1\nmath.sin = None\nimport builtins\nbuiltins.len = None\ndraw = None').error).toBeNull()
    const { error, output } = run("print('secret' in globals(), np.pi, hasattr(np, 'mine'), math.sin(0), len([1]), callable(draw))")
    expect(error).toBeNull()
    expect(output).toBe('False 3.141592653589793 False 0.0 1 True\n')
  })

  it('gives the same random numbers every time, so a slider does not change the data', () => {
    const outputs = [1, 2].map(() => run('print(np.random.rand())').output)
    expect(outputs[0]).toBe(outputs[1])
  })

  it('shows printed text, also before an error, and not without a limit', () => {
    expect(run('print("a")\nprint(1 / 0)')).toMatchObject({ output: 'a\n', error: { line: 2, message: 'ZeroDivisionError: division by zero' } })
    expect(run('for i in range(100000): print("many words")').output.length).toBeLessThan(21_000)
  })

  it('knows the line of an error in a function and gives the traceback', () => {
    const { error } = run('def f(a):\n  return a[5]\n\nf([1])')
    expect(error).toMatchObject({ line: 2, message: 'IndexError: list index out of range' })
    expect(error!.details).toMatch(/line 4[^]*f\(\[1\]\)[^]*line 2[^]*return a\[5\]/)
    expect(error!.details).not.toMatch(/_run/)
  })

  it.each([
    ['x = (', 1, /SyntaxError/],
    ['a = 1\n  b = 2', 2, /IndentationError/],
    ['def f(): f()\nf()', 1, /RecursionError/],
    ['a = input("?")', 1, /input\(\) does not work here/],
    ['import requests', 1, /requests/],
  ])('explains %s', (code, line, message) => {
    expect(run(code).error).toMatchObject({ line, message: expect.stringMatching(message) as string })
  })

  it('ends normally with exit()', () => {
    expect(draw('import sys\ndraw([1, 1])\nsys.exit()\ndraw([2, 2])')).toHaveLength(1)
  })

  it('stops at the limits, also when the code hides the error', () => {
    expect(run('for i in range(5000): draw([1, 1])').error!.message).toBe('One run can draw up to 2,000 objects')
    const hidden = run('try:\n  for i in range(3): plot_implicit_3d("sin(9*x)*sin(9*y)*sin(9*z)-0.1", -5, 5, -5, 5, -5, 5, resolution=120)\nexcept Exception: pass', { view: VIEW_3D })
    expect(hidden.error).not.toBeNull()
    expect(hidden.scene).toEqual([])
  })

  it('ignores a task that draws after the run', async () => {
    expect(run('import asyncio\nasync def later():\n  draw([9, 9])\nasyncio.ensure_future(later())').scene).toEqual([])
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(draw('draw([1, 1])')).toHaveLength(1)
  })
})

describe('warnings', () => {
  const warnings = (code: string, view = VIEW_2D) => run(code, { view }).warnings

  it.each([
    ["plot('log(x)', -5, -1)", /no value in this range/],
    ['plot(lambda x: math.log(x), -5, -1)', /no value in this range \(.+\)/],
    ["plot('x + 100', -5, 5)", /outside the visible part/],
    ["plot_implicit('x**2 + y**2 + 1', -5, 5, -5, 5)", /found no place .* where the function is zero/],
    ["plot_implicit('(x - y)**2 - 0', -5, 5, -5, 5)", /without a change of sign/],
    ["plot_surface('x', -5, 5, -5, 5)", /2D frame cannot show plot_surface\(\)/],
  ])('says why %s shows nothing', (code, message) => {
    expect(warnings(code)).toEqual([expect.stringMatching(message)])
  })

  it('says nothing about a family of curves with some of them outside', () => {
    expect(warnings("for k in range(9):\n  plot(lambda x: 9*k + 0*x, -5, 5)")).toEqual([])
    expect(warnings("plot('x', -5, 5)\nplot('x + 100', -5, 5)")).toEqual([expect.stringMatching(/^Line 2: .*outside/)])
  })

  it('says that an equation is never true, also when another one of the loop is seen', () => {
    expect(warnings('for c in [4, -1]:\n  plot_implicit(lambda x, y: x**2 + y**2 - c, -5, 5, -5, 5)')).toEqual([expect.stringMatching(/^Line 2: .*found no place/)])
    // A family of circles, some of them outside
    const small = { ...VIEW_2D, seen: { ...VIEW_2D.seen, toScreen: { origin: [600, 600], basis: [[600, 0], [0, -600]] } } } as typeof VIEW_2D
    expect(warnings('for c in [0.25, 16]:\n  plot_implicit(lambda x, y: x**2 + y**2 - c, -5, 5, -5, 5)', small)).toEqual([])
  })

  it('says it once for a loop, with the line', () => {
    expect(warnings("a = 1\nfor k in range(9):\n  plot('log(x)', -5, -1)")).toEqual([expect.stringMatching(/^Line 3: plot\(\)/)])
    expect(warnings("plot('x', -5, 5)", VIEW_3D)).toEqual(['A 3D frame cannot show plot()'])
  })
})

describe('a formula with many arguments', () => {
  it('takes the largest of all of them', () => {
    const { positions } = mesh("plot_surface('max(x, y, 5 - x, min(1, 9, x))', 0, 2, 0, 2, resolution=10)")
    for (let at = 0; at < positions.length; at += 3) expect(positions[at + 2]).toBeCloseTo(5 - positions[at], 9)
  })
})

describe('sampling again for another view', () => {
  it('shows a graph that was outside during the run, and says so', () => {
    const { warnings } = run("plot('x', 20, 30)", { frame: 'away' })
    expect(warnings).toEqual([expect.stringMatching(/outside the visible part/)])
    const [low, high] = [VIEW_2D.seen.toScreen.origin[0] - 25 * 60, VIEW_2D.seen.toScreen.origin[1] + 25 * 60]
    const there = { ...VIEW_2D, seen: { ...VIEW_2D.seen, toScreen: { ...VIEW_2D.seen.toScreen, origin: [low, high] } } } as typeof VIEW_2D
    const again = session.sample({ id: 1, frame: 'away', view: there })
    expect(again).toMatchObject({ type: 'sampled', warnings: [] })
    expect(again.type === 'sampled' && (again.objects[0].object as CurveObject).ends.length).toBe(1)
  })

  const near = { ...VIEW_2D, seen: { toScreen: { origin: [600, 600], basis: [[6000, 0], [0, -6000]] }, visible: { min: [0, 0], max: [1200, 1200] } } } as typeof VIEW_2D

  it('gives finer curves without running the code', () => {
    const [before] = draw("plot('sin(50*x)', -5, 5)\ndraw([1, 1])", { frame: 'a' }) as CurveObject[]
    const again = session.sample({ id: 1, frame: 'a', view: near })
    if (again.type !== 'sampled') throw new Error(again.type)
    expect(again.objects.map(({ index }) => index)).toEqual([0])
    const xs = (again.objects[0].object as CurveObject).points.filter((_, index) => index % 2 === 0)
    expect(Math.max(...xs)).toBeLessThan(0.2)
    expect(Math.max(...before.points.filter((_, index) => index % 2 === 0))).toBe(5)
  })

  it('gives the curves for a picture without a change for the window', () => {
    // Zoomed in, an implicit curve is traced on the visible part only
    run("plot_implicit('y - x', -10, 10, -10, 10)\nplot('x + 1', 0, 5)", { frame: 'a', view: near })
    const largest = (reply: ReturnType<typeof session.sample>) => reply.type === 'sampled' && reply.objects.map(({ object }) => Math.max(...(object as CurveObject).points))
    const picture = session.sample({ id: 1, frame: 'a', view: VIEW_2D, isExport: true })
    expect(largest(picture)).toEqual([expect.closeTo(10, 9), 6])
    // Later the window shows all of it too, and still gets the long curve
    expect(largest(session.sample({ id: 2, frame: 'a', view: VIEW_2D }))).toEqual([expect.closeTo(10, 9), 6])
  })

  it('asks for a new run when a function has changed or is gone', () => {
    run('for k in range(3): plot(lambda x: k * x, 0, 1)', { frame: 'a' })
    expect(session.sample({ id: 7, frame: 'a', view: near })).toEqual({ type: 'changed', id: 7 })
    session.forget('a')
    expect(session.sample({ id: 8, frame: 'a', view: near })).toEqual({ type: 'changed', id: 8 })
  })

  it('has new warnings', () => {
    expect(run("plot('x + 1', 0, 5)", { frame: 'a' }).warnings).toEqual([])
    expect(session.sample({ id: 1, frame: 'a', view: near })).toMatchObject({ warnings: [expect.stringMatching(/outside the visible part/)] })
    expect(session.sample({ id: 1, frame: 'a', view: VIEW_2D })).toMatchObject({ warnings: [] })
  })
})
