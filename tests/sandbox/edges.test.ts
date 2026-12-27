import { beforeAll, describe, expect, it } from 'vitest'
import type { Session } from '../../sandbox/session'
import { startPython } from './python'
import { expectNear, only, runAndRead, type Value } from './reading'

/** Numbers that are far from 0, near each other, very many or not there. The answers come from SciPy, mpmath or a closed form. */

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)
const run = (code: string, mode?: '2d' | '3d') => runAndRead(session, code, mode)
const errorOf = (code: string) => runAndRead(session, `try:\n  ${code}\n  found = 'no error'\nexcept Exception as error:\n  found = str(error)\nfound`).value

const near = (cases: [code: string, answer: Value, allowed: number][]) =>
  it.each(cases)('%s', (code, answer, allowed) => expectNear(run(code).value, answer, allowed, code, true))

describe('a derivative', () => {
  near([
    ['plot_tangent(lambda x: math.log(x), 0.0005)', 2000, 1e-8],
    ['plot_tangent(lambda x: math.sin(1e5*x), 0)', 1e5, 1e-8],
    ['plot_tangent(lambda x: math.sin(1000*x), 0.1)', 1000 * Math.cos(100), 1e-8],
    ['plot_tangent(lambda x: math.exp(1000*x), 0)', 1000, 1e-8],
    ['plot_tangent(lambda x: math.gamma(x), 4.5)', 16.1549693937, 1e-8],
    ['plot_tangent(lambda x: math.sin(x), 1e6)', Math.cos(1e6), 1e-8],
  ])

  it.each(['log(x)', 'log2(x)', 'atanh(x)', 'log(log(x))'])('of %s is only where the function is', formula => {
    const { scene } = run(`plot('${formula}', -3, 3, color='#ff0000')\nplot_derivative('${formula}', -3, 3)\n0`)
    const [graph, derivative] = only(scene, 'curve').map(({ points }) => points.filter((_, index) => index % 2 === 0))
    expect(Math.min(...derivative)).toBeGreaterThanOrEqual(Math.min(...graph) - 1e-3)
    expect(Math.max(...derivative)).toBeLessThanOrEqual(Math.max(...graph) + 1e-3)
  })

  it.each([
    ['lambda x: math.fabs(x)', /corner/], ['lambda x: math.cbrt(x)', /vertical/], ['lambda x: math.floor(x)', /vertical there or has a jump/],
    ['lambda x: math.sqrt(x)', /no value on one side/], ['lambda x: math.pow(math.fabs(x), 1.1)', /changes too quickly/],
  ])('is not there for %s, and the note says why', (code, reason) => {
    const { value, warnings } = run(`plot_tangent(${code}, 0)`)
    expect(value).toBe('nan')
    expect(warnings[0]).toMatch(reason)
  })

  it('needs the same plane in every direction', () => {
    expect(run("plot_gradient('where(x**2 + y**2 > 0, x*y*(x - y)/(x**2 + y**2 + 1e-300), 0)', [0, 0])").warnings[0]).toMatch(/no plane touches/)
  })
})

it('goes downhill only where the function has a value', () => {
  const { value, warnings } = run("draw_descent('log(x) + y**2', [0.1, 0], 0.1, 5)")
  expect(value).toEqual([[0.1, 0]])
  expect(warnings[0]).toMatch(/next step leads to a place where the function has no value/)
})

describe('chances with many degrees of freedom', () => {
  near([
    ["draw_p_value(2.1, distribution('t', 60))", 0.0399417643863949, 1e-10],
    ["draw_distribution(distribution('t', 300), low=2)", 0.0232007604915777, 1e-10],
    ["draw_p_value(3, distribution('f', 3, 996))", 0.0297723864144096, 1e-10],
    ["draw_p_value(4, distribution('f', 3, 20))", 0.0220769996623625, 1e-10],
    ["draw_p_value(5.991, distribution('chi2', 2))", Math.exp(-5.991 / 2), 1e-10],
    ["draw_p_value(60, distribution('poisson', 10))", 6.5219033278e-27, 1e-8],
    // So far away that a list of all counts up to it has no room
    ["draw_p_value(1e9, distribution('poisson', 5))", 0, 0],
    ["draw_p_value(0, distribution('poisson', 5))", 0.0121910389120948, 1e-12],
    ["[distribution('chi2', 1).cdf(np.nan), distribution('t', 3).sf(np.nan), distribution('chi2', 3).pdf(np.inf)]", ['nan', 'nan', 0], 0],
  ])

  it('come within a part of a second', () => {
    // It was more than two minutes, and a run may take ten seconds. All other checks can use the processor at the same time,
    // so a slow one is measured again
    let fastest = Infinity
    for (let turn = 0; turn < 3 && fastest >= 5000; turn++) {
      const start = performance.now()
      run("draw_distribution(distribution('t', 998), low=2)\ndraw_bayes(3000, 2000)\ndraw_p_value(3, distribution('f', 3, 996))\n0")
      fastest = Math.min(fastest, performance.now() - start)
    }
    expect(fastest).toBeLessThan(5000)
  })

  it.each([
    ["distribution('chi2', 1e9)", /at most 1,000,000/], ["draw_p_value(2.5, distribution('binomial', 10, 0.5))", /must be a count that/],
    ["draw_p_value(11, distribution('binomial', 10, 0.5))", /must be a count that/],
  ])('an error for %s', (code, message) => expect(errorOf(code)).toMatch(message))
})

describe('a list with one value, which is not exact in binary', () => {
  it.each([
    ['t_test([1.1]*7, mean=1.1)', /differ from each other/], ['t_test([0.7]*25, mean=0.7)', /differ from each other/], ['draw_regression([.1]*3, [1, 2, 4])', /different values for x/],
    ['correlation([.1]*3, [.1]*3)', /differ from each other/], ['pca([[.1, 1], [.1, 2], [.1, 4]], standardize=True)', /cannot standardize column 1/],
    ['pca([[.1, .7]] * 3)', /differ from each other/], ['plot_density([.1]*3)', /needs a width/],
  ])('has no spread in %s', (code, message) => expect(errorOf(code)).toMatch(message))

  it('has no effect on a network', () => {
    const { value } = run("found = train_network([[0, .1], [1, .1], [2, .1], [3, .1]], list('aabb'), steps=200)\n(found.chances([[0, .1]]) - found.chances([[0, .0999999]])).tolist()")
    for (const change of (value as number[][])[0]) expect(Math.abs(change)).toBeLessThan(1e-5)
  })
})

it('least squares of years are the best ones', () => {
  // From mpmath with 50 digits
  for (const [degree, best] of [[6, 15.557088], [9, 12.262708]] as const) {
    const { scene } = run(`data = dataset('co2')\ndraw_least_squares(np.column_stack([data['year'], data['ppm']]), ${degree})\n0`)
    // Each error is a line with two ends
    const { points } = only(scene, 'curve')[0]
    let sum = 0
    for (let at = 1; at < points.length; at += 4) sum += (points[at + 2] - points[at]) ** 2
    expect(sum).toBeCloseTo(best, 3)
  }
})

it('a density has the area 1 for every width', () => {
  for (const code of ['[0, 100], .05', '[0, 100], .02', '[0, 1e6], .001', '[1, 2, 2, 3]', 'np.random.default_rng(0).normal(size=20000), .005']) {
    const [{ points }] = only(run(`plot_density(${code})\n0`).scene, 'area')
    let sum = 0
    for (let at = 0; at < points.length; at += 2) sum += (points[at] * points[(at + 3) % points.length] - points[(at + 2) % points.length] * points[at + 1]) / 2
    expect(Math.abs(sum), code).toBeCloseTo(1, 3)
  }
})

describe('a curve of degree 2 far away, or much larger in one direction', () => {
  const shape = (equation: string) => run(`found = plot_conic('${equation}')\n[found.name, found.center, found.axes]`).value
  it.each<[string, string, number[], number[]]>([
    ['(x-1000)**2 + (y-2000)**2 - 0.0025', 'Circle', [1000, 2000], [0.05, 0.05]],
    ['(x-1e5)**2 + (y-1e5)**2 - 16', 'Circle', [1e5, 1e5], [4, 4]],
    ['(x-100)**2 + (y-100)**2 - 1e-6', 'Circle', [100, 100], [0.001, 0.001]],
    ['x**2 - 200*x + y**2 - 200*y + 19999.99', 'Circle', [100, 100], [0.1, 0.1]],
    ['x**2 + y**2 - 1e14', 'Circle', [0, 0], [1e7, 1e7]],
    ['x**2/1e10 + y**2 - 1', 'Ellipse', [0, 0], [1e5, 1]],
    ['(x-2025)**2/9 + (y-300)**2/4 - 1', 'Ellipse', [2025, 300], [3, 2]],
    ['(x-300)*(y+200) - 1', 'Hyperbola', [300, -200], [Math.SQRT2, Math.SQRT2]],
    ['x**2 - 0.2*x + 0.01 + y**2 - 0.4*y + 0.04', 'Point', [0.1, 0.2], []],
  ])('%s', (equation, name, center, axes) => {
    expectNear(shape(equation), [name, center, axes], 1e-7, equation)
  })
  it.each([['(x-1000)**2 - y', 'Parabola'], ['(0.6*x + 0.8*y - 500)**2 - 1', 'Two parallel lines'], ['(0.6*x + 0.8*y - 500)**2', 'Line, counted twice'], ['x + y - 1e6', 'Line']])('%s', (equation, name) =>
    expect((shape(equation) as Value[])[0]).toBe(name))
  it('a small sphere', () => expect(run("found = plot_quadric('(x-1000)**2 + y**2 + z**2 - 1e-4', 999, 1001, -1, 1, -1, 1)\n[found.name, found.axes[0]]", '3d').value).toEqual(['Sphere', expect.closeTo(0.01, 8)]))
})

it.each<[string, number[]]>([
  ['[[1, 100000], [0, 2]]', [2, 1]], ['[[1, 1e4], [0, 1.1]]', [1.1, 1]], ['[[1, 2000], [0, 1.03]]', [1.03, 1]], ['[[2, 1], [0, 2]]', [2]], ['[[1, 1], [-1, 3]]', [2]],
])('the eigenvalues of %s', (matrix, values) => expect(run(`from yudimath._algebra import _eigenspaces\n[value for value, _ in _eigenspaces(np.array(${matrix}, dtype=float))]`).value).toEqual(values.map(value => expect.closeTo(value, 7))))

describe('limits and solutions', () => {
  near([
    ["plot_limit('x', 1000000, 1000000, 0.01)", 0.01, 1e-6], ["plot_limit('x', 1e9, 1e9, 0.5)", 0.5, 1e-6],
    ["plot_limit('x', 0, 0, 1e-8)", 1e-8, 1e-6], ["plot_limit('1000*x', 0, 0, 1e-6)", 1e-9, 1e-6],
  ])
  it('says that an equation changes too fast, and not that the slope has no value', () => {
    expect(run("plot_solution('-20000*(y - cos(x))', [0, 0], 0, 5)").warnings[0]).toMatch(/needs too many steps/)
  })
})

it('writes numbers with all the digits that they need', () => {
  expect(only(run('heat_map([[12340, 5]], write=True)\n0').scene, 'formula').map(({ formula }) => formula).join(' ')).toContain('12340')
  expect(only(run('draw_matrix([[1234.5, 2025.25]], [0, 0])\n0').scene, 'formula')[0].formula).toContain('1234.5 & 2025.25')
})

it('says when lines of an equation are nearer to each other than its cells', () => {
  expect(run("plot_implicit('(y - 0.02*x - 0.013)*(y + 0.02*x - 0.021)', -3, 3, -3, 3)\n0").warnings[0]).toMatch(/nearer to each other than its cells/)
  expect(run("plot_levels('1/x', 0.5, 2, 0, 1, [0, 1])\n0").warnings[0]).toMatch(/for the level 0,/)
})
