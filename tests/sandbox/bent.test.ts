import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { planeSeen, type ShownCoordinates } from '../../src/core/board/coordinates'
import type { AreaObject, CurveObject, MeshObject, PointsObject, SceneObject } from '../../src/core/board/scene'
import type { Seen } from '../../src/core/math/bend'
import type { Vec2 } from '../../src/core/math/vec'
import { startPython, VIEW_2D, VIEW_3D } from './python'

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

const POLAR: ShownCoordinates = { type: 'polar' }
const SPHERICAL: ShownCoordinates = { type: 'spherical' }
const logarithmic = (x: boolean, y: boolean, base = 10): ShownCoordinates => ({ type: 'logarithmic', x, y, base })

let id = 0
const run = (code: string, coordinates: ShownCoordinates, { view = VIEW_2D, sliders = {} } = {}) =>
  session.run({ id: ++id, frame: 'f', code, sliders, axes: axesOf(view), view, draft: false, coordinates })
function draw(code: string, coordinates: ShownCoordinates, options?: Parameters<typeof run>[2]): SceneObject[] {
  const { error, scene } = run(code, coordinates, options)
  expect(error).toBeNull()
  return [...scene]
}
const curveOf = (code: string, coordinates: ShownCoordinates) => draw(code, coordinates)[0] as CurveObject

function lengthOf({ points, ends, dimension }: CurveObject) {
  let [sum, first] = [0, 0]
  for (const end of ends) {
    for (let index = first + 1; index < end; index++) sum += Math.hypot(...Array.from({ length: dimension }, (_, axis) => points[index * dimension + axis] - points[(index - 1) * dimension + axis]))
    first = end
  }
  return sum
}

function areaOf({ points, ends }: AreaObject) {
  let [sum, first] = [0, 0]
  for (const end of ends) {
    for (let index = first; index < end; index++) {
      const next = index + 1 < end ? index + 1 : first
      sum += (points[2 * index] * points[2 * next + 1] - points[2 * next] * points[2 * index + 1]) / 2
    }
    first = end
  }
  return sum
}

function volumeOf({ positions, triangles }: MeshObject) {
  let sum = 0
  for (let at = 0; at < triangles.length; at += 3) {
    const [a, b, c] = [0, 1, 2].map(corner => positions.subarray(3 * triangles[at + corner], 3 * triangles[at + corner] + 3))
    sum += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
  }
  return Math.abs(sum)
}

describe('polar coordinates', () => {
  it('draws a cardioid with its length and its area', () => {
    // r = 1 + cos θ has the length 8 and the area 3π/2
    const curve = curveOf("plot('1 + cos(theta)', 0, 2*np.pi)", POLAR)
    expect(curve.ends).toHaveLength(1)
    expect(lengthOf(curve)).toBeCloseTo(8, 2)
    const area = draw("fill_between('1 + cos(theta)', 0, 0, 2*np.pi)", POLAR)[0] as AreaObject
    expect(areaOf(area)).toBeCloseTo(1.5 * Math.PI, 3)
  })

  it.each([[2, 4], [3, 3], [4, 8], [5, 5]])('draws a rose cos(%iθ) with %i leaves', (factor, leaves) => {
    const { points } = curveOf(`plot('3*cos(${factor}*theta)', 0, 2*np.pi)`, POLAR)
    // The tip of a leaf is where the curve is farthest from the middle
    const tips = new Set<string>()
    for (let index = 0; index < points.length; index += 2) {
      const [x, y] = [points[index], points[index + 1]]
      if (Math.hypot(x, y) > 3 - 1e-3) tips.add(String(Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) / 15) % 24))
    }
    expect(tips.size).toBe(leaves)
  })
})

describe('logarithmic axes', () => {
  it('makes a line of an exponential function and of a power', () => {
    const exponential = curveOf("plot('10**(x/2)', -5, 5)", logarithmic(false, true))
    for (let index = 0; index < exponential.points.length; index += 2) expect(exponential.points[index + 1]).toBeCloseTo(exponential.points[index] / 2, 9)
    const power = curveOf("plot('5*x**3', 0.001, 1000)", logarithmic(true, true))
    for (let index = 0; index < power.points.length; index += 2) expect(power.points[index + 1]).toBeCloseTo(3 * power.points[index] + Math.log10(5), 9)
  })
})

/** Every straight piece of a curve, in the plane. */
const piecesOf = ({ points, ends }: CurveObject) => [...ends].flatMap((end, line) =>
  Array.from({ length: Math.max(0, end - (ends[line - 1] ?? 0) - 1) }, (_, at) => [...points.slice(2 * ((ends[line - 1] ?? 0) + at), 2 * ((ends[line - 1] ?? 0) + at) + 4)]))

describe('the breaks of tan', () => {
  it.each([1, 3, 10])('are right in a polar frame, for tan(%d θ)', many => {
    const curve = curveOf(`plot('tan(${many}*theta)', 0, 2*np.pi)`, POLAR)
    const ofPole = (index: number) => ((index + 0.5) * Math.PI) / many
    for (const [ax, ay, bx, by] of piecesOf(curve)) {
      // Each piece is on the curve: r = tan(kθ), on the opposite side when that is negative
      const [x, y] = [(ax + bx) / 2, (ay + by) / 2]
      const [r, angle] = [Math.hypot(x, y), Math.atan2(y, x)]
      const off = Math.min(...[0, Math.PI].map(turn => Math.abs(Math.tan(many * (angle + turn)) - (turn === 0 ? r : -r))))
      if (r < 5) expect(off).toBeLessThan(0.05 * (1 + r * r) * many)
      // A line through infinity would be as long as the view, and would pass the middle
      if (Math.hypot(ax, ay) > 5 && Math.hypot(bx, by) > 5) expect(ax * bx + ay * by).toBeGreaterThan(0)
    }
    // Both sides of every pole leave the view
    for (let index = 0; index < 2 * many; index++) {
      for (const sign of [1, -1]) {
        const [x, y] = [sign * Math.cos(ofPole(index)), sign * Math.sin(ofPole(index))]
        expect(piecesOf(curve).some(([, , bx, by]) => (bx * x + by * y) > 0.98 * Math.hypot(bx, by) && Math.hypot(bx, by) > 9)).toBe(true)
      }
    }
  })
  it.each([1, 3, 10])('are right on a logarithmic axis, for tan(%d x)', many => {
    const curve = curveOf(`plot('tan(${many}*x)', -4, 4)`, logarithmic(false, true))
    // One line for each interval where it is positive
    const positive = Array.from({ length: 4 * many + 2 }, (_, index) => (index - 2 * many - 1) * Math.PI / many).filter(low => low < 4 && low + Math.PI / 2 / many > -4)
    expect(curve.ends.length).toBe(positive.length)
    for (const [ax, ay, bx, by] of piecesOf(curve)) {
      // It only grows, from below the view to above it, and never goes back
      expect(by).toBeGreaterThanOrEqual(ay)
      expect(bx).toBeGreaterThanOrEqual(ax)
      if (Math.abs(ay) < 3) expect(10 ** ay).toBeCloseTo(Math.tan(many * ax), 6 - Math.ceil(2 * Math.abs(ay)))
    }
  })
  it('are right on two logarithmic axes', () => {
    const curve = curveOf("plot('tan(x)', 0.1, 10)", logarithmic(true, true))
    expect(curve.ends.length).toBe(4)
    for (const [ax, ay, bx, by] of piecesOf(curve)) expect(by >= ay && bx >= ax).toBe(true)
  })
})

describe('space', () => {
  it('draws a sphere with its volume', () => {
    const [ball] = draw("plot_surface('2', resolution=200)", SPHERICAL, { view: VIEW_3D }) as MeshObject[]
    expect(volumeOf(ball)).toBeCloseTo((4 / 3) * Math.PI * 8, 1)
    for (let index = 0; index < ball.positions.length; index += 3) {
      const [x, y, z] = ball.positions.subarray(index, index + 3)
      expect(Math.hypot(x, y, z)).toBeCloseTo(2, 12)
      // Its normals point away from the middle, or into it
      const [nx, ny, nz] = ball.normals.subarray(index, index + 3)
      expect(Math.abs(x * nx + y * ny + z * nz) / 2).toBeGreaterThan(0.999)
    }
  })
})

describe('an own mapping', () => {
  const own: ShownCoordinates = { type: 'own', x: 'a*u + v', y: 'v', u: [-3, 3], v: [-2, 2] }
  it('uses the sliders, and has a grid', () => {
    const scene = draw('draw_points([[1, 2]])', own, { sliders: { a: 3 } })
    expect([...(scene[0] as PointsObject).points]).toEqual([5, 2])
    const grid = scene[1]
    if (grid.type !== 'grid') throw new Error('no grid')
    expect(grid.ends.length).toBe(grid.axes.length)
    expect(grid.labels.map(({ text }) => text)).toContain('2.0')
  })
  it('shows its grid also without code, and beside a mistake', () => {
    expect(draw('', own, { sliders: { a: 1 } }).map(({ type }) => type)).toEqual(['grid'])
    const { error, scene } = run('draw(', own, { sliders: { a: 1 } })
    expect(error).not.toBeNull()
    expect(scene.map(({ type }) => type)).toEqual(['grid'])
  })
  it('finds the coordinates of a place, all of them where it folds', () => {
    draw('', own, { sliders: { a: 3 } })
    const answers = (at: number[]) => { const reply = session.locate({ id: 1, frame: 'f', at }); return reply.type === 'located' ? reply.answers : reply.type }
    expect(answers([5, 2])).toEqual([[expect.closeTo(1, 6), expect.closeTo(2, 6)]])
    draw('', { type: 'own', x: '(u**2 - v**2)/2', y: 'u*v', u: [-3, 3], v: [-3, 3] })
    expect(answers([0, 1])).toEqual([[expect.closeTo(-1, 6), expect.closeTo(-1, 6)], [expect.closeTo(1, 6), expect.closeTo(1, 6)]])
    expect(answers([90, 0])).toEqual([])
    // The app knows the way back of the others
    draw('', POLAR)
    expect(answers([1, 0])).toBe('changed')
  })
  it('says that a formula has no real numbers, with code and without, and Python goes on', () => {
    const complex: ShownCoordinates = { ...own, x: 'a**0.5*u' } as ShownCoordinates
    for (const code of ['', 'draw([1, 1])', "plot('u')", 'draw_points([[1, 1]])']) {
      const { error, scene } = run(code, complex, { sliders: { a: -1 } })
      expect(error?.message).toMatch(/^The mapping needs real numbers/)
      expect(scene).toEqual([])
    }
    expect(draw('draw([1, 1])', complex, { sliders: { a: 4 } })[0]).toMatchObject({ end: [2, 1] })
  })
  it('says what is wrong with a formula', () => {
    expect(run('', { ...own, x: 'q*u' }).error?.message).toMatch(/uses 'q'.*The mapping of a frame has the variables u, v/s)
  })
})

describe('what has no end', () => {
  const far = { ...VIEW_2D, seen: { ...VIEW_2D.seen, toScreen: { ...VIEW_2D.seen.toScreen, basis: [[20, 0], [0, -20]] } } } as typeof VIEW_2D
  const highest = (points: Float64Array) => Math.max(...points.filter((_, index) => index % 2 === 1))
  it('goes on over a logarithmic axis as far as one sees, also after a zoom', () => {
    const place = (view: typeof VIEW_2D) => planeSeen(view.seen as Seen<Vec2>)!.max[1]
    expect(place(far)).toBeGreaterThan(20)
    const code = 'draw_line([1, 1], [0, 1])\nplot_limit("1/x", 2, 0.5)'
    expect(run(code, logarithmic(false, true)).error).toBeNull()
    const reply = session.sample({ id: 1, frame: 'f', view: far })
    if (reply.type !== 'sampled') throw new Error(reply.type)
    const [line] = reply.objects.map(({ object }) => object) as CurveObject[]
    expect(highest(line.points)).toBeGreaterThan(place(far))
    const bands = reply.objects.map(({ object }) => object).filter((object): object is AreaObject => object.type === 'area')
    expect(Math.max(...bands.map(({ points }) => highest(points)))).toBeGreaterThan(place(far))
  })
  it('keeps a line through zero straight on two logarithmic axes, also where the numbers are tiny', () => {
    const [line] = run('draw_line([1, 2], [1, 2])', logarithmic(true, true), { view: far }).scene as CurveObject[]
    // y = 2x is y = x + log 2 there
    for (let index = 0; index < line.points.length; index += 2) expect(line.points[index + 1] - line.points[index]).toBeCloseTo(Math.log10(2), 9)
    expect(Math.min(...line.points)).toBeLessThan(-20)
  })
  it('fills a band around an angle on both sides of it', () => {
    const bands = draw("plot_taylor('cos(theta)', 0, 4, -np.pi, np.pi, radius=1)", POLAR).filter((object): object is AreaObject => object.type === 'area')
    expect(bands).toHaveLength(1)
    const angles = Array.from({ length: bands[0].points.length / 2 }, (_, index) => [bands[0].points[2 * index], bands[0].points[2 * index + 1]])
      .filter(([x]) => x > 0.1).map(([x, y]) => Math.atan2(y, x))
    expect(Math.min(...angles)).toBeCloseTo(-1, 6)
    expect(Math.max(...angles)).toBeCloseTo(1, 6)
  })
})

describe('what is left out or cannot be written', () => {
  it('is told for an implicit curve on a logarithmic axis', () => {
    const { warnings } = run("plot_implicit('x - y', -5, 5, -5, 5)", logarithmic(false, true))
    expect(warnings.join()).toContain('without a place')
    const nothing = run("plot_implicit('x - y', -5, -1, -5, -1)", logarithmic(false, true))
    expect(nothing.warnings.join()).toContain('only positive numbers')
    expect(run("plot_implicit('x - y', 1, 5, 1, 5)", logarithmic(false, true)).warnings).toEqual([])
  })
  it('shows the names of bars above them', () => {
    const names = draw("bar_chart({'apples': 3, 'pears': 50, 'plums': 2000})", logarithmic(false, true)).filter(object => object.type === 'text')
    expect(names.map(({ text, position }) => [text, position!.map(value => Number(value.toFixed(6)))])).toEqual([['apples', [1, 0.477121]], ['pears', [2, 1.69897]], ['plums', [3, 3.30103]]])
  })
  it('counts the picture of bent cells as few points', () => {
    const code = "draw_regions(lambda points: points[:, 0] > points[:, 1], 0.1, 4, 0.1, 4)\n".repeat(5)
    expect(run(code, logarithmic(false, true)).error).toBeNull()
  })
})
