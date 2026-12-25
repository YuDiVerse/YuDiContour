import { beforeAll, describe, expect, it } from 'vitest'
import type { Session } from '../../sandbox/session'
import { isScene } from '../../src/core/board/scene'
import reference from '../fixtures/statistics-reference.json'
import type { SeenIn } from '../../src/runtime/protocol'
import { startPython } from './python'
import { expectNear, only, pointsOf, runAndRead, type Value } from './reading'

/** The functions for statistics and data science against SciPy and scikit-learn, see `tests/fixtures/make_statistics_reference.py`. */

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)
const run = (code: string, mode?: '2d' | '3d') => runAndRead(session, code, mode)
const shorter = (code: string) => (code.length > 90 ? `${code.slice(0, 90)}…` : code)

describe('the same as SciPy and scikit-learn', () => {
  it.each(reference.map((one, index) => [`${index} ${shorter(one.code.replaceAll('\n', ' '))}`, one] as const))('%s', (_, { code, expected, mode, tolerance, relative }) => {
    const { value, scene } = run(code, mode as '2d' | '3d')
    expectNear(value, expected as Value, tolerance, shorter(code), relative)
    expect(isScene(scene)).toBe(true)
  })
})

/** The area of polygons, with every corner turning the same way. */
function areaOf({ points, ends }: { points: Float64Array; ends: Uint32Array }): number {
  let [sum, first] = [0, 0]
  for (const end of ends) {
    let own = 0
    for (let at = first; at < end; at++) {
      const next = at + 1 < end ? at + 1 : first
      own += (points[2 * at] * points[2 * next + 1] - points[2 * next] * points[2 * at + 1]) / 2
    }
    sum += Math.abs(own)
    first = end
  }
  return sum
}
const legendOf = (code: string) => only(run(`${code}\n0`).scene, 'legend')[0]
const textsOf = (code: string) => legendOf(code).entries.map(({ text }) => text)
const errorOf = (code: string) => {
  const view: SeenIn = { mode: '2d', seen: { toScreen: { origin: [0, 0], basis: [[60, 0], [0, -60]] }, visible: { min: [-600, -600], max: [600, 600] } } }
  return session.run({ id: 1, frame: 'e', code, sliders: {}, axes: { origin: [0, 0], basis: [[1, 0], [0, 1]] }, view, draft: false }).error?.message
}

describe('what stands for a chance is an area of this size', () => {
  it('for a range of a distribution', () => {
    for (const [code, expected] of [["distribution('normal'), low=-1, high=1", 0.682689], ["distribution('exponential', 2), high=1", 0.393469], ["distribution('beta', 0.5, 0.5), low=0.25", 2 / 3]] as const) {
      const { scene, value } = run(`draw_distribution(${code})`)
      expect(value).toBeCloseTo(expected, 5)
      expect(areaOf(only(scene, 'area')[0]), code).toBeCloseTo(expected, 2)
    }
  })
  it('for a p-value, with both tails, also when the distribution is not even', () => {
    for (const code of ["1.5, distribution('t', 9)", "-1.5, distribution('t', 9)", "14, distribution('chi2', 5), side='both'", "3, distribution('cauchy')"]) {
      const { scene, value } = run(`draw_p_value(${code})`)
      const areas = only(scene, 'area').map(areaOf)
      expect(areas).toHaveLength(2)
      expect(areas[0] + areas[1], code).toBeCloseTo(value as number, 2)
      expect(areas[0], code).toBeCloseTo(areas[1], 2)
    }
  })
  it('for the bars of a density, whatever the bins are', () => {
    for (const bins of [1, 3, 40]) expect(areaOf(only(run(`histogram(distribution('normal').sample(500), bins=${bins}, density=True)\n0`).scene, 'area')[0])).toBeCloseTo(1, 10)
    // Values outside make the bars smaller, so that they still fit to the curve
    expect(areaOf(only(run("histogram([0.5] * 3 + [9], bins=2, low=0, high=1, density=True)\n0").scene, 'area')[0])).toBeCloseTo(0.75, 10)
  })
  it('for a density, which can be more than 1', () => {
    const { scene } = run("plot_density([0, 0.1, 0.2, 0.2], width=0.05)\n0")
    expect(areaOf(only(scene, 'area')[0])).toBeCloseTo(1, 3)
    expect(Math.max(...pointsOf(only(scene, 'curve')[0]).map(([, y]) => y))).toBeGreaterThan(3)
  })
})

describe('chance', () => {
  it('is the same for two people, and another one with another seed', async () => {
    const other = await startPython()
    const code = `
a = draw_means(distribution('exponential', 1), 20, count=50, seed=4)
b = np.random.default_rng().normal(size=3)
import random
[*a[:5], *b, random.random(), np.random.rand(), *distribution('gamma', 2, 3).sample(3, seed=9), *train_network([[0, 0], [1, 1], [0, 1]], [0, 1, 0], steps=5, seed=2).losses]`
    const first = run(code).value
    // Something else in between
    run('np.random.default_rng().normal(size=100)\nnp.random.rand(7)\n0')
    expect(run(code).value).toEqual(first)
    expect(runAndRead(other.session, code).value).toEqual(first)
    expect(run(code.replace('seed=4', 'seed=5')).value).not.toEqual(first)
  }, 60_000)

  it('makes means as narrow as the root of the size says, and those of Cauchy not at all', () => {
    const [mean, sd] = run("m = draw_means(distribution('exponential', 2), 25, count=20000)\n[m.mean(), m.std(ddof=1)]").value as number[]
    expect(mean).toBeCloseTo(2, 1)
    expect(Math.abs(sd - 2 / 5)).toBeLessThan(0.01)
    const wide = (size: number) => run(`m = draw_means(distribution('cauchy'), ${size}, count=20000)\nfloat(np.subtract(*np.percentile(m, [75, 25])))`).value as number
    // The quartiles of one value are at -1 and 1
    for (const size of [1, 10, 200]) expect(Math.abs(wide(size) - 2)).toBeLessThan(0.1)
    expect(textsOf("draw_means(distribution('cauchy'), 100)").join()).toMatch(/as for a single value.*lie outside/)
    expect(textsOf("draw_means(distribution('t', 2), 100)").join()).toMatch(/variance is not finite: no normal curve/)
    expect(textsOf("draw_means(distribution('uniform', 0, 12**0.5), 100)")[1]).toBe('normal, SD = 0.1')
  })

  it('lets as many intervals miss the mean as the level says', () => {
    const share = (code: string) => (run(`sum(draw_intervals(${code}, seed=s, count=1000) for s in range(10)) / 10000`).value as number)
    expect(share("distribution('normal', 5, 2), size=5")).toBeCloseTo(0.95, 2)
    expect(share("distribution('normal', 5, 2), size=5, level=0.5")).toBeCloseTo(0.5, 1)
    // The values are far from normal, and there are few of them
    expect(share("distribution('lognormal', 0, 1.5), size=5")).toBeLessThan(0.85)
  })
})

describe('groups and models', () => {
  it('always divide the rows into parts without a common one, and keep the lists together', () => {
    const [learned, tested, first, second] = run('split_data(list(range(20)), [n * n for n in range(20)], test=0.25, seed=3)').value as number[][]
    expect([learned.length, tested.length]).toEqual([15, 5])
    expect([...learned, ...tested].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, index) => index))
    expect([first, second]).toEqual([learned, tested].map(part => part.map(value => value * value)))
  })
  it('k-means gets better with every step, and a bad start can end in a bad result', () => {
    const points = 'r = np.random.default_rng(1)\np = np.concatenate([r.normal(c, 0.3, (30, 2)) for c in ([0, 0], [0, 4], [6, 2])])'
    const spreads = run(`${points}\n[draw_k_means(p, 3, step=s, start=[[0, 1], [5, 2], [6, 3]]).spread for s in range(12)]`).value as number[]
    spreads.slice(1).forEach((spread, index) => expect(spread).toBeLessThanOrEqual(spreads[index] + 1e-9))
    const [bad, good] = run(`${points}\n[draw_k_means(p, 3, start=[[0, 2], [5.5, 2], [6.5, 2]]).spread, draw_k_means(p, 3).spread]`).value as number[]
    expect(bad).toBeGreaterThan(5 * good)
  })
  it('k-means can stop before its end, and shows all points grey before the first step', () => {
    const { scene } = run('draw_k_means([[0, 0], [0, 1], [5, 5], [6, 5]], 2, step=0)\n0')
    expect(only(scene, 'points')[0]).toMatchObject({ color: '#8a93a6' })
    expect(only(scene, 'legend')[0].title).toMatch(/^Step 0 of [2-9]/)
  })
  it('goes downhill as the formula says, and says when the rate is too large', () => {
    // Each step multiplies x by 1 - rate and y by 1 - 4 * rate
    expectNear(run("draw_descent('x**2/2 + 2*y**2', [4, 1], rate=0.1, steps=3)").value, [[4, 1], [3.6, 0.6], [3.24, 0.36], [2.916, 0.216]], 1e-9, 'descent')
    const { warnings, value } = run("draw_descent('x**2/2 + 2*y**2', [4, 1], rate=0.6, steps=100)")
    expect(warnings[0]).toMatch(/left the picture after \d+ steps\. The rate 0\.6 is too large/)
    expect((value as number[][]).at(-1)!.every(one => Math.abs(one) < 1e6)).toBe(true)
  })
  it('a network learns what no straight line can divide, and only with an inner layer', () => {
    const right = (hidden: string) => run(`
r = np.random.default_rng(0)
p = r.uniform(-1, 1, (200, 2))
g = np.where(p[:, 0] * p[:, 1] > 0, 'same', 'other')
float((train_network(p, g, hidden=${hidden}, steps=400).predict(p) == g).mean())`).value as number
    expect(right('[8]')).toBeGreaterThan(0.95)
    expect(right('[]')).toBeLessThan(0.7)
  })
  it.each(['[0, 1]', '[1.5, 2]', "['a', 'b']", '[False, True]'])('a network gives the groups %s back as they were', groups => {
    expect(run(`
p, g = [[-1, 0], [-2, 0], [1, 0], [2, 0]], np.repeat(${groups}, 2)
found = train_network(p, g, steps=100).predict(p)
bool((found == g).all() and found.dtype == g.dtype)`).value).toBe(true)
  })
  it('colors the plane like the points of the same group', () => {
    const { scene } = run("draw_regions(lambda p: np.where(p[:, 0] > 0, 'right', 'left'), -1, 1, -1, 1, count=4)\nscatter([1, -1], [0, 0], group=['right', 'left'])\n0")
    const [cells] = only(scene, 'cells')
    expect(cells).toMatchObject({ columns: 4, rows: 4, corner: [-1, -1], size: [2, 2] })
    const colourAt = (cell: number) => `#${[...cells.colors.slice(4 * cell, 4 * cell + 3)].map(one => one.toString(16).padStart(2, '0')).join('')}`
    const points = only(scene, 'points')
    expect(points.map(({ points: [x] }) => x)).toEqual([-1, 1])
    expect([colourAt(0), colourAt(3)]).toEqual(points.map(({ color }) => color))
    expect(new Set(points.map(({ sign }) => sign)).size).toBe(2)
  })
})

describe('data', () => {
  it('has the five tables, with the counts of their documentation', () => {
    expect(run("[dataset(n).rows for n in ('penguins', 'co2', 'wine', 'tumors', 'anscombe')]").value).toEqual([344, 67, 178, 569, 44])
    expect(run("p = dataset('penguins')\n[int(np.isnan(p['body mass']).sum()), int((p['sex'] == '').sum()), sorted(set(p['species'])), p['bill length'][0]]").value)
      .toEqual([2, 11, ['Adelie', 'Chinstrap', 'Gentoo'], 39.1])
    expect(run("t = dataset('tumors')\n[int((t['diagnosis'] == 'malignant').sum()), t.matrix('radius', 'texture').shape]").value).toEqual([212, [569, 2]])
  })
  it('the four sets of Anscombe have the same numbers', () => {
    for (const set of ['I', 'II', 'III', 'IV']) {
      const numbers = run(`d = dataset('anscombe')\nd = d.where(d['set'] == '${set}')\nr = draw_regression(d['x'], d['y'])\n[d['x'].mean(), d['x'].var(ddof=1), d['y'].mean(), d['y'].var(ddof=1), correlation(d['x'], d['y']), r.slope, r.intercept]`).value as number[]
      numbers.forEach((value, index) => expect(Math.abs(value - [9, 11, 7.5, 4.125, 0.816, 0.5, 3][index]), set).toBeLessThan(0.004))
    }
  })
  it('leaves out rows with a missing value and says so, and never takes them for 0', () => {
    const { scene, warnings } = run("scatter([1, 2, float('nan')], [3, None, 5])\n0")
    expect(only(scene, 'points')[0].points).toEqual(Float64Array.of(1, 3))
    expect(warnings).toEqual([expect.stringMatching(/scatter\(\) left out 2 rows with a missing value/) as string])
    expect(run("s = summary([1, float('nan'), 3])\n[s['count'], s['missing'], s['mean']]").value).toEqual([2, 1, 2])
  })
  it('takes a missing group for one without a name, and never for a group of its own in a model', () => {
    expect(textsOf("scatter([1, 2, 3], [1, 2, 3], group=['a', float('nan'), None])")).toEqual(['(no name)', 'a'])
    expect(textsOf('scatter([1, 2, 3], [1, 2, 3], group=np.array([2.0, np.nan, 1.0]))')).toEqual(['1', '2', '(no name)'])
    const learned = run("n = train_network([[0], [1], [5], [6], [9]], ['a', 'a', 'b', 'b', ''], steps=5)\n[n.groups, n.chances([[1]]).shape, n.loss([[0], [6]], ['a', '']) > 0]")
    expect(learned.value).toEqual([['a', 'b'], [1, 2], true])
    expect(learned.warnings).toEqual(['train_network', 'loss'].map(name => expect.stringContaining(`${name}() left out 1 row with a missing value`) as string))
    const { value, warnings } = run("confusion_matrix(['a', 'b', '', 'b'], ['a', 'a', 'b', 'b']).tolist()")
    expect(value).toEqual([[1, 0], [1, 1]])
    expect(warnings).toEqual([expect.stringContaining('confusion_matrix() left out 1 row with a missing value')])
  })
  it('tells long names apart that begin in the same way', () => {
    const [first, second] = ['one', 'two'].map(end => `${'The same long beginning of a name, and '.repeat(2)}${end}`)
    const { scene, value } = run(`scatter([1, 2], [1, 2], group=['${first}', '${second}'])\nconfusion_matrix(['${first}', '${second}'], ['${first}', '${first}']).tolist()`)
    expect(only(scene, 'points')).toHaveLength(2)
    expect(only(scene, 'legend')[0].entries.map(({ text }) => text.length)).toEqual([40, 40])
    expect(value).toEqual([[1, 0], [1, 0]])
  })
  it('writes the names of boxes below the lowest value, and those of bars below 0', () => {
    const heightOf = (code: string) => only(run(`${code}\n0`).scene, 'formula')[0].position[1]
    expect(heightOf("box_plot({'a': [100, 101, 102, 103, 104]})")).toBe(100)
    expect(heightOf("box_plot({'a': [10, 101, 102, 103, 104]})")).toBe(10)
    expect(heightOf("bar_chart({'a': 3})")).toBe(0)
    expect(heightOf("bar_chart({'a': 3, 'b': -2})")).toBe(-2)
  })
  it('gives a table that the code can change, without a change for the next run', () => {
    run("d = dataset('co2')\nd['ppm'][:] = 0\n0")
    expect(run("dataset('co2')['ppm'][0]").value).toBe(315.98)
  })
  it('shows a name from a file as this text, also in LaTeX', () => {
    const { scene } = run("bar_chart({'<b>50%_$x^2$\\\\frac{1}{2}</b>': 1})\n0")
    expect(only(scene, 'formula')[0].formula).toContain('\\text{<b>50\\%\\_\\$x\\textasciicircum{}2\\$\\textbackslash{}frac\\{1\\}\\{2\\}</b>}')
    expect(textsOf("scatter([1], [1], group=['<img src=x>'])")).toEqual(['<img src=x>'])
  })
})

describe('says what is wrong', () => {
  it.each([
    ["dataset('foo')", /There is no data with the name "foo"\. There are "penguins"/],
    ["dataset('co2')['PPM']", /has no column 'PPM'\. It has 'year', 'ppm'/],
    ['scatter([1, 2], [1])', /same length, not 2 values for x, 1 values for y/],
    ["scatter(['a'], [1])", /x must be a list of numbers/],
    ['scatter([1, 2], [1, 2], group=[1])', /a group for each point/],
    ['scatter(range(8), range(8), group=range(8))', /8 different values, and people can tell at most 6/],
    ['scatter([], [])', /at least 1 value, not 0/],
    ['error_bars([1], [1], 1)', /needs the meaning of the errors/],
    ['histogram([1, 2], bins=0)', /from 1 to 1000/],
    ['plot_density([1, 1])', /needs a width, because all values are the same/],
    ["distribution('normal', 0, -1)", /standard deviation must be more than 0/],
    ["distribution('t')", /needs its degrees of freedom/],
    ["draw_intervals(distribution('cauchy'), 10)", /has none/],
    ["draw_means(distribution('normal'), 100000, count=20000)", /at most 5,000,000 random numbers/],
    ['draw_regression([1, 1, 1], [1, 2, 3])', /different values for x/],
    ['draw_regression([1, 2], [1, 2])', /at least 3 values/],
    ['correlation([1, 1], [2, 3])', /differ from each other/],
    ['t_test([1, 1], [2, 2])', /differ from each other/],
    ['fit_polynomial([1, 2, 2], [1, 2, 3], 2)', /more than 2 different values of x/],
    ['draw_pca([[1, 2, 3], [2, 3, 5]])', /cannot draw 3 numbers for each point in a frame in 2D/],
    ['pca([[1, 1], [1, 1]])', /differ from each other/],
    ['draw_k_means([[1, 1]], 2)', /as many points as groups/],
    ["train_network(np.zeros((5000, 2)), [0, 1] * 2500, hidden=[200, 200], steps=5000)", /would need too long/],
    ['draw_regions(lambda p: 1, 0, 1, 0, 1)', /one group for each row/],
    ['heat_map([[1, 2], [3]])', /same length/],
    ['heat_map(np.zeros((1, 9000)))', /at most 8,192 rows and as many columns, not 1 and 9,000/],
    ["train_network([[0], [1], [2]], ['a', 'b', 'c'], steps=1).loss([[0]], ['d'])", /the group 'd', which this network has not learned/],
    ["confusion_matrix([''], ['a'])", /at least 1 row in which no group is missing/],
  ])('%s', (code, message) => expect(errorOf(code)).toMatch(message))
})
