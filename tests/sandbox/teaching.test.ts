import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { isScene } from '../../src/core/board/scene'
import reference from '../fixtures/teaching-reference.json'
import { startPython, VIEW_2D, VIEW_3D } from './python'

/** The functions that teach maths against exact results, see `tests/fixtures/make_teaching_reference.py`. */

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

type Value = number | string | null | Value[] | { [key: string]: Value }

/** Runs code for a frame. `value` is the expression in its last line. */
function run(code: string, mode: '2d' | '3d' = '2d') {
  const lines = code.split('\n')
  const last = lines.pop()
  const reader = `
import json
def plain(value):
    if value is None or isinstance(value, (str, bool)): return value
    if isinstance(value, dict): return {key: plain(one) for key, one in value.items()}
    if hasattr(value, 'tolist'): value = value.tolist()
    if isinstance(value, (list, tuple)): return [plain(one) for one in value]
    return 'nan' if value != value else float(value)
`
  const view = mode === '2d' ? VIEW_2D : VIEW_3D
  const { error, output, scene, warnings } = session.run({ id: 1, frame: 'f', code: `${reader}\n${lines.join('\n')}\nprint(json.dumps(plain(${last})))`, sliders: {}, axes: axesOf(view), view, draft: false })
  expect(error, code).toBeNull()
  return { value: JSON.parse(output) as Value, scene, warnings }
}

/** Compares numbers with an error that is allowed, also inside of lists. */
function expectNear(found: Value, wanted: Value, allowed: number, code: string) {
  if (typeof wanted === 'number') {
    expect(typeof found, code).toBe('number')
    expect(Math.abs(found as number - wanted), `${code}: ${found as number} and not ${wanted}`).toBeLessThanOrEqual(allowed * Math.max(1, Math.abs(wanted)))
  } else if (Array.isArray(wanted)) {
    expect(found, code).toHaveLength(wanted.length)
    wanted.forEach((one, index) => expectNear((found as Value[])[index], one, allowed, code))
  } else if (wanted !== null && typeof wanted === 'object') {
    for (const [key, one] of Object.entries(wanted)) expectNear((found as Record<string, Value>)[key], one, allowed, `${code} ${key}`)
  } else expect(found, code).toBe(wanted)
}

describe('exact results', () => {
  it.each(reference.map(one => [one.code, one] as const))('%s', (code, { expected, mode, tolerance }) => {
    const { value, scene } = run(code, mode as '2d' | '3d')
    expectNear(value, expected as Value, tolerance, code)
    expect(isScene(scene)).toBe(true)
  })
})

// What is drawn, and not only the result

type Drawn = ReturnType<typeof run>['scene'][number]
const only = <T extends Drawn['type']>(scene: readonly Drawn[], type: T) => scene.filter((one): one is Extract<Drawn, { type: T }> => one.type === type)
function pointsOf({ points, dimension }: { points: Float64Array; dimension: 2 | 3 }): number[][] {
  return Array.from({ length: points.length / dimension }, (_, index) => [...points.slice(index * dimension, (index + 1) * dimension)])
}
/** The area of polygons, with a sign. */
function areaOf({ points, ends }: { points: Float64Array; ends: Uint32Array }): number {
  let [sum, first] = [0, 0]
  for (const end of ends) {
    for (let at = first; at < end; at++) {
      const next = at + 1 < end ? at + 1 : first
      sum += (points[2 * at] * points[2 * next + 1] - points[2 * next] * points[2 * at + 1]) / 2
    }
    first = end
  }
  return sum
}
/** The volume inside a closed mesh, whose triangles all turn the same way. */
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const minus = (a: number[], b: number[]) => a.map((value, axis) => value - b[axis])
function volumeOf({ positions, triangles }: Extract<Drawn, { type: 'mesh' }>): number {
  let sum = 0
  for (let at = 0; at < triangles.length; at += 3) {
    const [a, b, c] = [0, 1, 2].map(corner => [...positions.slice(3 * triangles[at + corner], 3 * triangles[at + corner] + 3)])
    sum += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
  }
  return sum
}
const note = (code: string, mode: '2d' | '3d' = '2d') => run(code, mode).warnings

describe('on the way from the identity to a matrix', () => {
  it.each([[30], [90], [179], [180]])('a turn of %s degrees keeps every area', degrees => {
    const code = `a = np.radians(${degrees})\n[np.linalg.det(draw_map([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]], t)) for t in np.linspace(0, 1, 21)]`
    for (const area of run(code).value as number[]) expect(area).toBeCloseTo(1, 12)
  })
  it('a turn in space keeps every volume', () => {
    const code = '[np.linalg.det(partway([[-1, 0, 0], [0, -1, 0], [0, 0, 1]], t)) for t in np.linspace(0, 1, 21)]'
    for (const volume of run(code, '3d').value as number[]) expect(volume).toBeCloseTo(1, 12)
  })
  it('the area gets 0 only when the matrix has a negative determinant', () => {
    const code = `
least = []
for number in range(300):
    m = np.random.normal(size=(2 + number % 2,) * 2)
    size = [np.linalg.det(partway(m, t)) for t in np.linspace(0, 1, 11)]
    if np.linalg.det(m) > 0: least.append(min(size) / min(1, size[-1]))
[len(least), min(least)]`
    const [count, least] = run(code).value as number[]
    expect(count).toBeGreaterThan(100)
    // The product of (1 - t) + t·s for the stretches s is never less than the smaller end or a part of it
    expect(least).toBeGreaterThan(0.1)
  })
  it('the straight way keeps eigenvectors on their lines', () => {
    const [x, y] = run('partway([[1, 2], [3, 2]], 0.4, straight=True) @ [2, 3]').value as number[]
    expect(x / y).toBeCloseTo(2 / 3, 12)
  })
  it('moves the lines of the grid', () => {
    const { scene } = run('draw_map([[2, 1], [1, 1]], reach=1)')
    const [grid] = only(scene, 'curve')
    // From (-1, -1), (-1, 0), … to (1, -1), (1, 0), …
    expect(pointsOf(grid).slice(0, 2)).toEqual([[-3, -2], [1, 0]])
    expect(only(scene, 'vector').map(({ end }) => end)).toEqual([[2, 1], [1, 1]])
  })
})

describe('what is drawn', () => {
  it('the way from the first column to the second, for the sign of a determinant', () => {
    const turnOf = (matrix: string) => {
      const [arc] = only(run(`fill_determinant(${matrix}, sign=True)`).scene, 'curve').map(pointsOf)
      return Math.sign(arc[0][0] * arc[1][1] - arc[0][1] * arc[1][0])
    }
    expect([turnOf('[[1, 0], [0, 1]]'), turnOf('[[0, 1], [1, 0]]'), turnOf('[[-1, 1], [-1, -1]]')]).toEqual([1, -1, 1])
    expect(run('fill_determinant([[0, 1], [1, 0]], sign=True)').scene[0]).toMatchObject({ determinant: -1, color: '#ef444480' })
  })
  it('a vector that starts somewhere else', () => {
    expect(run('draw([1, 2], start=[3, 4])').scene[0]).toMatchObject({ start: [3, 4], end: [4, 6] })
  })
  it('eigenvectors, and not more than there are', () => {
    expect(only(run('draw_eigenvectors([[3, 1], [0, 3]])').scene, 'vector').map(({ end }) => end)).toEqual([[1, 0]])
    expect(run('draw_eigenvectors([[0, -1], [1, 0]])').scene).toHaveLength(0)
  })
  it('the graph of the derivative, with a gap at a corner', () => {
    const sine = only(run("plot_derivative('sin(x)', -5, 5)").scene, 'curve')
    for (const [x, y] of pointsOf(sine[0])) expect(y).toBeCloseTo(Math.cos(x), 9)
    const [corner] = only(run("plot_derivative('abs(x)', -5, 5)").scene, 'curve')
    expect(corner.ends).toHaveLength(2)
    for (const [x, y] of pointsOf(corner)) if (Math.abs(x) > 1e-6) expect(y).toBeCloseTo(Math.sign(x), 6)
  })
  it('the tangent, which has the slope and goes through the point', () => {
    const [from, to] = pointsOf(only(run("plot_tangent('x**2/4', 2)").scene, 'curve')[0])
    expect((to[1] - from[1]) / (to[0] - from[0])).toBeCloseTo(1, 12)
    expect((from[1] + to[1]) / 2).toBeCloseTo(1, 9)
  })
  it.each(['left', 'right', 'midpoint', 'trapezoid'])('areas whose sum is the %s sum', kind => {
    const { scene, value } = run(`plot_riemann('x**3 - 2*x', -2, 1.5, 7, '${kind}')`)
    const areas = only(scene, 'area')
    const [above, below] = ['#3b82f650', '#ef444450'].map(colour => areas.filter(({ color }) => color === colour).reduce((sum, one) => sum + areaOf(one), 0))
    // Up, right and down is clockwise. Below the axis the same way is counterclockwise
    expect(-above - below).toBeCloseTo((value as number[])[0], 9)
    expect(-above).toBeGreaterThan(0)
    expect(below).toBeGreaterThan(0)
  })
  it('the area between two graphs that cross', () => {
    const { scene, value } = run("fill_between('sin(x)', 'cos(x)', 0, 6)")
    const [area] = only(scene, 'area')
    expect(area.ends).toHaveLength(3)
    let [from, size] = [0, 0]
    for (const end of area.ends) {
      size += Math.abs(areaOf({ points: area.points.slice(2 * from, 2 * end), ends: Uint32Array.of(end - from) }))
      from = end
    }
    expect(size).toBeCloseTo(value as number, 5)
  })
  it('no area where a function has no value', () => {
    const [area] = only(run("fill_between('sqrt(x)', '0', -1, 4)").scene, 'area')
    expect(Math.min(...pointsOf({ points: area.points, dimension: 2 }).map(([x]) => x))).toBeCloseTo(0, 9)
  })
  it('the band of a limit', () => {
    const areas = only(run("plot_limit('3*x', 1, 3, 0.6)").scene, 'area').map(({ points }) => pointsOf({ points, dimension: 2 }))
    expect([Math.min(...areas[0].map(([, y]) => y)), Math.max(...areas[0].map(([, y]) => y))]).toEqual([2.4, 3.6])
    expect(Math.min(...areas[1].map(([x]) => x))).toBeCloseTo(0.8, 9)
    expect(Math.max(...areas[1].map(([x]) => x))).toBeCloseTo(1.2, 9)
    expect(only(run("plot_limit('3*x', 1, 4, 0.6)").scene, 'area')).toHaveLength(1)
  })
  it('a Taylor polynomial', () => {
    const [curve] = only(run("plot_taylor('sin(x)', 0, 3, -3, 3)").scene, 'curve')
    for (const [x, y] of pointsOf(curve)) expect(y).toBeCloseTo(x - x ** 3 / 6, 12)
  })
  it('level curves on which the function has the level', () => {
    const { scene, value } = run("plot_levels('x**2/4 + y**2', -5, 5, -5, 5)")
    const curves = only(scene, 'curve')
    expect(curves.length).toBeGreaterThan(5)
    // From blue to amber, as its description says
    expect([curves[0].color, curves.at(-1)!.color]).toEqual(['#3b82f6', '#f59e0b'])
    expect(only(run("plot_levels('x', -1, 1, -1, 1, [-0.5, 0, 0.5])").scene, 'curve')[1].color).toBe('#989080')
    curves.forEach((curve, index) => {
      for (const [x, y] of pointsOf(curve)) expect(x * x / 4 + y * y).toBeCloseTo((value as number[]).filter(level => level > 0)[index], 2)
    })
  })
  it.each([[1], [2], [3]])('about %s level curves, and never none', count => {
    const { value } = run(`plot_levels('x**2 + y**2', -5, 5, -5, 5, levels=${count})`)
    expect((value as number[]).length).toBeGreaterThan(0)
    expect((value as number[]).length).toBeLessThanOrEqual(2 * count)
  })
  it.each([['lambda x: math.sin(x)', Math.cos], ['lambda x: x*x if x > 0 else 0', (x: number) => (x > 0 ? 2 * x : 0)]])('the derivative of %s, which works only with single numbers', (formula, exact) => {
    const [curve] = only(run(`import math\nplot_derivative(${formula}, -5, 5)\n0`).scene, 'curve')
    const points = pointsOf(curve)
    expect(points.length).toBeGreaterThan(50)
    for (const [x, y] of points) expect(Math.abs(y - exact(x))).toBeLessThan(1e-4)
  })
  it.each([0, 1, 1000, 5000, 1e6])('the slope of a wave at x = %s without its formula', at => {
    const { value, warnings } = run(`import math\nplot_tangent(lambda x: math.sin(x), ${at})`)
    expect(warnings).toEqual([])
    expect(value).toBeCloseTo(Math.cos(at), 5)
    expect(run(`import math\nplot_tangent(lambda x: math.pow(x, 2), ${at})`).value as number / Math.max(1, 2 * at)).toBeCloseTo(at === 0 ? 0 : 1, 5)
  })
  it('a corner far from 0', () => {
    expect(run('plot_tangent(lambda x: abs(x - 1000), 1000)').value).toBe('nan')
  })
  it('a Taylor polynomial of a high power', () => {
    expect(run("plot_taylor('x**65 + x', 0, 3, -1, 1).tolist()").value).toEqual([0, 1, 0, 0])
  })
  it('two eigenvectors for a repeated value beside another one', () => {
    const { scene } = run('draw_eigenvectors([[1, 0, 0], [0, 1, 0], [0, 0, 1.00001]])', '3d')
    // The plane of the repeated value is a piece of z = 0
    expect(only(scene, 'mesh')).toHaveLength(1)
    for (const [, , z] of pointsOf({ points: only(scene, 'mesh')[0].positions, dimension: 3 })) expect(z).toBeCloseTo(0, 9)
  })
  it('areas of the plane in a frame in 3D, not far larger than the rest', () => {
    for (const code of ['draw_span([[1, 0], [0, 1]])', 'draw_null_space([[0, 0], [0, 0]])', 'draw_angle([3, 0], [2, 2])']) {
      const { scene } = run(code, '3d')
      expect(only(scene, 'area')).toEqual([])
      const [mesh] = only(scene, 'mesh')
      for (const point of pointsOf({ points: mesh.positions, dimension: 3 })) {
        expect(point[2]).toBe(0)
        expect(Math.hypot(...point)).toBeLessThan(20)
      }
    }
  })
  it('arrows and slopes with the direction of the field', () => {
    const { scene, value } = run("plot_field(['-y', 'x'], -5, 5, -5, 5, 5)")
    const [field] = only(scene, 'arrows')
    const places = pointsOf(field)
    expect(places).toHaveLength(50)
    for (let at = 0; at < places.length; at += 2) {
      const [[x, y], [toX, toY]] = [places[at], places[at + 1]]
      expect(toX - x).toBeCloseTo(-y * (value as number), 12)
      expect(toY - y).toBeCloseTo(x * (value as number), 12)
    }
    const lines = pointsOf(only(run("plot_slopes('x/y', -5, 5, -2, 2, 5)\n0").scene, 'curve')[0])
    // Where y is 0 the slope is endless, except in the middle, where it has no value
    expect(lines).toHaveLength(48)
    for (let at = 0; at < lines.length; at += 2) {
      const [[x0, y0], [x1, y1]] = [lines[at], lines[at + 1]]
      const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2]
      expect((y1 - y0) * y).toBeCloseTo((x1 - x0) * x, 9)
      expect(Math.hypot((x1 - x0) / 2.5, y1 - y0)).toBeCloseTo(0.76, 9)
    }
  })
  it('a solution at every point of the curve', () => {
    const [curve] = only(run("plot_solution('x - y', [0, 2], -2, 5)").scene, 'curve')
    const points = pointsOf(curve)
    expect([points[0][0], points.at(-1)![0]]).toEqual([-2, 5])
    // y = x - 1 + 3·exp(-x)
    for (const [x, y] of points) expect(Math.abs(y - (x - 1 + 3 * Math.exp(-x)))).toBeLessThan(1e-6)
  })
  it('columns whose volume is the sum', () => {
    const { scene, value } = run("plot_columns('x*y + 1', -2, 1, 0, 2, 5)", '3d')
    // Some of the columns hang below the plane
    const volumes = only(scene, 'mesh').map(volumeOf)
    expect(volumes).toHaveLength(2)
    expect(volumes.every(volume => volume > 0)).toBe(true)
    expect(volumes[0] - volumes[1]).toBeCloseTo(value as number, 9)
  })
  it('no wall between columns of the same height, and only the step between others', () => {
    const areaOfWalls = (code: string) => only(run(code, '3d').scene, 'mesh').reduce((sum, { positions, normals, triangles }) => {
      let area = 0
      for (let at = 0; at < triangles.length; at += 3) {
        const [a, b, c] = [0, 1, 2].map(corner => [...positions.subarray(3 * triangles[at + corner], 3 * triangles[at + corner] + 3)])
        if (normals[3 * triangles[at] + 2] === 0) area += Math.hypot(...cross(minus(b, a), minus(c, a))) / 2
      }
      return sum + area
    }, 0)
    expect(areaOfWalls("plot_columns('3 + 0*x', 0, 2, 0, 2, 4)")).toBeCloseTo(4 * 2 * 3, 9)
    // Heights 1 and 3: the outer walls have 2·1 + 2·3 + 2·(1 + 3) for a width of 2 and a depth of 2 each, and the step is 2·2
    expect(areaOfWalls("plot_columns('where(x < 1, 1, 3)', 0, 2, 0, 2, 2)")).toBeCloseTo(2 * 1 + 2 * 3 + 2 * (1 + 3) + 2 * 2, 9)
  })
  it('a plane, and a tangent plane that touches the surface', () => {
    const flat = only(run('draw_plane([1, 2, 2], 3)', '3d').scene, 'mesh')[0]
    for (const [x, y, z] of pointsOf({ points: flat.positions, dimension: 3 })) expect(x + 2 * y + 2 * z).toBeCloseTo(3, 9)
    const tangent = only(run("plot_tangent_plane('4 - (x**2 + y**2)/4', [1, 1])", '3d').scene, 'mesh')[0]
    for (const [x, y, z] of pointsOf({ points: tangent.positions, dimension: 3 })) expect(z).toBeCloseTo(3.5 - (x - 1) / 2 - (y - 1) / 2, 9)
  })
  it('circles in the plane and in space', () => {
    for (const [x, y] of pointsOf(only(run('draw_circle([1, 1], 2)').scene, 'curve')[0])) expect(Math.hypot(x - 1, y - 1)).toBeCloseTo(2, 9)
    for (const [x, y, z] of pointsOf(only(run('draw_circle([1, 0, 0], 2, normal=[1, 1, 1])', '3d').scene, 'curve')[0])) {
      expect(Math.hypot(x - 1, y, z)).toBeCloseTo(2, 9)
      expect(x + y + z).toBeCloseTo(1, 9)
    }
  })
  it.each([
    ['5*x**2 + 6*x*y + 5*y**2 - 8', (x: number, y: number) => 5 * x * x + 6 * x * y + 5 * y * y - 8, 1],
    ['x*y - 1', (x: number, y: number) => x * y - 1, 2],
    ['(x + y)**2 - x + y', (x: number, y: number) => (x + y) ** 2 - x + y, 1],
  ])('the conic %s', (equation, left, parts) => {
    const { scene } = run(`plot_conic('${equation}')`)
    const curves = only(scene, 'curve').filter(({ source }) => source === 'plot_parametric')
    expect(curves).toHaveLength(parts)
    const seen = curves.flatMap(pointsOf).filter(([x, y]) => Math.abs(x) < 10 && Math.abs(y) < 10)
    expect(seen.length).toBeGreaterThan(40)
    for (const [x, y] of seen) expect(Math.abs(left(x, y))).toBeLessThan(1e-7)
  })
})

describe('what the app says', () => {
  it.each<[code: string, text: RegExp, mode?: '2d' | '3d']>([
    ['draw_eigenvectors([[0, -1], [1, 0]])', /no real eigenvalue/],
    ['draw_eigenvectors([[3, 0], [0, 3]])', /every vector is an eigenvector/],
    ['draw_cross([1, 2, 3], [2, 4, 6])', /parallel/, '3d'],
    ["plot_tangent('abs(x)', 0)", /has a corner/],
    ["plot_tangent('cbrt(x)', 0)", /vertical/],
    ["plot_tangent('log(x)', -1)", /no value/],
    ["plot_riemann('1/x', 0, 1)", /no sum/],
    ["plot_riemann('1/x', -1, 2, 4, 'midpoint')", /cannot find the integral/],
    ["plot_limit('sign(x)', 0, 1)", /found no delta/],
    ["plot_solution('y**2', [0, 1], -1, 3)", /only to x = 1,/],
    ["plot_solution('1/x', [-1, 0], -2, 2)", /only to x = /],
    ["plot_tangent_plane('sqrt(x**2 + y**2)', [0, 0])", /no gradient at \(0, 0\)/, '3d'],
    ["plot_gradient('where(x**2 + y**2 > 0, x*y*(x + y)/(x**2 + y**2), 0)', [0, 0])", /no plane touches/],
    ["plot_conic('x**2 + y**2 + 1')", /no point solves/],
    ['draw_intersection(draw_line([0, 0], [1, 1]), draw_line([0, 2], [1, 1]))', /lines are parallel/],
    ['draw_intersection(draw_line([0, 0], [1, 1]), draw_line([1, 1], [2, 2]))', /same line twice/],
    ['draw_intersection(draw_line([0, 0, 0], [1, 0, 0]), draw_line([0, 1, 1], [0, 1, 0]))', /pass each other/, '3d'],
    ['draw_intersection(draw_line([0, 0, 1], [1, 0, 0]), draw_plane([0, 0, 1], 1))', /lies in the plane/, '3d'],
    ["plot_levels('x*0 + 3', -1, 1, -1, 1)", /same value everywhere/],
    ["plot_levels('x**2 + y**2', -1, 1, -1, 1, [-4])", /never -4/],
  ])('%s', (code, text, mode) => {
    const [first] = note(code, mode)
    expect(first).toMatch(/^Line \d+: \w+\(\) /)
    expect(first).toMatch(text)
  })

  it.each<[code: string, text: RegExp, mode?: '2d' | '3d']>([
    ['draw_map([[1, 2, 3], [4, 5, 6]])', /2x2 or 3x3 matrix/],
    ['draw_map(np.eye(3))', /needs a frame in 3D/],
    ['partway([[1, 0], [0, 1]], 2)', /from 0 to 1/],
    ['draw_coordinates([1, 2], [[1, 2], [2, 4]])', /not a basis/],
    ['draw_least_squares([[1, 2], [1, 4]])', /2 different places/],
    ['draw_projection([1, 2], [1, 2, 3])', /needs 2 numbers in each vector/],
    ["plot_riemann('x', 0, 1, 4, 'middle')", /'left', 'right', 'midpoint' or 'trapezoid'/],
    ["plot_riemann('x', 0, 1, 0)", /whole number from 1 to 1000/],
    ["plot_taylor('abs(x)', 0, 3, -1, 1)", /because of a corner/],
    ["plot_taylor('1/x', 0, 3, -1, 1)", /all derivatives at x = 0/],
    ['plot_taylor(lambda x: math.sin(x), 0, 3, -1, 1)', /functions of NumPy/],
    ["plot_field('x', -1, 1, -1, 1)", /list with 2 formulas/],
    ["plot_field(['x', 'y', '1'], -1, 1, -1, 1)", /list with 2 formulas/],
    ["plot_solution('x', [5, 0], -1, 1)", /x from −1 to 1/],
    ["plot_columns('x', -1, 1, -1, 1)", /needs a frame in 3D/],
    ["plot_conic('x**3 + y')", /equation of degree 2/],
    ["plot_conic('1/x + y')", /equation of degree 2/],
    ['draw_line([0, 0], [0, 0])', /direction that is not 0/],
    ['draw_distance(None, [1, 2])', /not None/],
    ['draw_intersection([1, 2], draw_line([0, 0], [1, 1]))', /not a point/],
    ['draw_angle([1, 0], [0, 0])', /directions that are not 0/],
    ["plot_tangent('x', 'y')", /must be a number/],
    ["plot_tangent('q*x', 1)", /uses 'q'/],
  ])('an error for %s', (code, text, mode = '2d') => {
    const view = mode === '2d' ? VIEW_2D : VIEW_3D
    const { error } = session.run({ id: 1, frame: 'f', code, sliders: {}, axes: axesOf(view), view, draft: false })
    expect(error?.message).toMatch(text)
    expect(error?.line).toBe(1)
  })
})
