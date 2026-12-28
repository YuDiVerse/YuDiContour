import type { CurveObject, MeshObject, Scene, SceneObject, SceneObjectOf } from '../src/core/board/scene.ts'
import type { Coordinates } from '../src/core/board/schema.ts'
import type { RunRequest, SeenIn } from '../src/runtime/protocol.ts'

/**
 * The cases of `docs/speed.md`, with the number of parts that each picture must have. `npm run bench`
 * measures them, and the unit tests check the breaks and the rounds, which are the same on every computer.
 */

export interface Case {
  name: string
  code: string
  view: SeenIn
  /** What the numbers of the code mean. */
  coordinates?: Coordinates
  /** Milliseconds with Python, from the start of the run until the scene is there. */
  target?: number
  /** Connected parts. */
  parts?: number
  /** The pieces of the plane or the space that no line and no triangle may leave. */
  piece?: (...point: number[]) => number
  /** Points of the picture lie this near the right place. Gives the distance in units. */
  error?: (...point: number[]) => number
  /** The surface covers this part of its range at least. */
  covers?: number
  /** The picture cannot show everything, and the user must be told. */
  isIncomplete?: true
  /** What is wrong with a picture of several objects. Without it the picture is one curve or one surface. */
  check?: (scene: Scene) => string[]
}

/** 60 pixels for each unit: x from -10 to 10 in 1200 pixels. */
const VIEW_2D: SeenIn = {
  mode: '2d',
  seen: { toScreen: { origin: [600, 400], basis: [[60, 0], [0, -60]] }, visible: { min: [0, 0], max: [1200, 800] } },
}
const VIEW_3D: SeenIn = {
  mode: '3d',
  seen: { toScreen: { origin: [0, 0, 0], basis: [[60, 0, 0], [0, 60, 0], [0, 0, 60]] }, visible: { min: [-2400, -2400, -2400], max: [2400, 2400, 2400] } },
}

/** The usual base vectors. */
export const axesOf = ({ mode }: SeenIn): RunRequest['axes'] => (mode === '2d'
  ? { origin: [0, 0], basis: [[1, 0], [0, 1]] }
  : { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] })

const { PI, floor, tan } = Math

/** Which side of the poles of tan(k·x) or cot(k·x) a point is on. */
const betweenTan = (k = 1) => (x: number) => floor((k * x) / PI + 0.5)
const betweenCot = (k = 1) => (x: number) => floor((k * x) / PI)
/** Parts of a graph from -10 to 10 that has a break between two pieces. */
const partsOf = (piece: (x: number) => number, end = 10) => piece(end) - piece(-end) + 1

const graph = (formula: string, piece: (x: number) => number, parts = partsOf(piece), rest: Partial<Case> = {}): Case =>
  ({ name: `y = ${formula}`, code: `plot('${formula}', -10, 10)`, view: VIEW_2D, parts, piece, ...rest })
const implicit = (name: string, formula: string, cells: number, rest: Partial<Case>): Case =>
  ({ name: `${name}, grid ${cells}`, code: `plot_implicit('${formula}', -10, 10, -10, 10, resolution=${cells})`, view: VIEW_2D, ...rest })
const surface = (formula: string, cells: number, rest: Partial<Case>, end = 5): Case =>
  ({ name: `z = ${formula}, grid ${cells}`, code: `plot_surface('${formula}', -${end}, ${end}, -${end}, ${end}, resolution=${cells})`, view: VIEW_3D, ...rest })
const isosurface = (name: string, formula: string, end: number, cells: number, rest: Partial<Case>): Case =>
  ({ name: `${name}, grid ${cells}`, code: `plot_implicit_3d('${formula}', ${Array(3).fill(`-${end}, ${end}`).join(', ')}, resolution=${cells})`, view: VIEW_3D, ...rest })

const sum = (x: number, y: number) => x + y
/** Which of the curves x·y = first + n·π a point belongs to, and how far away it is, along the gradient. */
const hyperbolas = (first: number): Pick<Case, 'piece' | 'error'> => ({
  piece: (x, y) => 2 * Math.round((x * y - first) / PI) + (x > 0 ? 1 : 0),
  error: (x, y) => Math.abs(x * y - first - PI * Math.round((x * y - first) / PI)) / Math.max(1e-9, Math.hypot(x, y)),
})
/** Hyperbolas x·y = c with |c| below 100 have two branches each. */
const branches = (first: number) => {
  let count = 0
  for (let n = -40; n <= 40; n++) if (Math.abs(first + n * PI) < 100 && first + n * PI !== 0) count += 2
  return count
}

export const CASES: Case[] = [
  graph('tan(x)', betweenTan(), undefined, { target: 30 }),
  graph('cot(x)', betweenCot(), undefined, { target: 30 }),
  graph('tan(10*x)', betweenTan(10), undefined, { target: 40 }),
  graph('cot(10*x)', betweenCot(10)),
  graph('tan(30*x)', betweenTan(30)),
  graph('cot(30*x)', betweenCot(30)),
  graph('tan(50*x)', betweenTan(50), undefined, { target: 80 }),
  graph('cot(50*x)', betweenCot(50)),
  graph('sec(x)', betweenTan()),
  graph('1/x', Math.sign, 2),
  graph('1/x**2', Math.sign, 2),
  { ...graph('floor(10*x)', x => floor(10 * x + 1e-6 * (floor(10 * x + 0.5) > 10 * x ? 0 : 1)), 18), code: "plot('floor(10*x)', -0.85, 0.85)" },
  { ...graph('tan(1/x)', x => floor(1 / x / PI + 0.5), undefined, { isIncomplete: true }), parts: undefined, code: "plot('tan(1/x)', -1, 1)" },

  { name: 'parametric (t, tan t)', code: "plot_parametric('t', 'tan(t)', -10, 10)", view: VIEW_2D, parts: 7, piece: betweenTan() },
  {
    name: 'parametric (tan t, cot t)', code: "plot_parametric('tan(t)', 'cot(t)', -10, 10)", view: VIEW_2D, target: 30, parts: 14,
    piece: x => Math.sign(x), error: (x, y) => Math.abs(x * y - 1) / Math.hypot(x, y),
  },

  implicit('circle', 'x**2 + y**2 - 25', 200, { target: 50, parts: 1, error: (x, y) => Math.abs(Math.hypot(x, y) - 5) }),
  implicit('y = tan(x)', 'y - tan(x)', 200, { target: 100, parts: 7, piece: betweenTan() }),
  implicit('y = cot(x)', 'y - cot(x)', 200, { target: 100, parts: 8, piece: betweenCot() }),
  // The two axes cross at the origin. Everything else are hyperbolas
  implicit('sin(x*y) = 0', 'sin(x*y)', 400, { target: 300, parts: branches(0) + 2, error: hyperbolas(0).error }),
  implicit('tan(x*y) = 1', 'tan(x*y) - 1', 400, { target: 500, parts: branches(PI / 4), ...hyperbolas(PI / 4) }),

  surface('sin(x)*cos(y)', 100, { target: 80, parts: 1, covers: 1 }),
  surface('tan(x + y)', 100, { target: 100, parts: partsOf(betweenTan()), piece: (x, y) => betweenTan()(sum(x, y)), covers: 0.9 }),
  surface('sin(x)*cos(y)', 200, { target: 250, parts: 1, covers: 1 }),
  surface('tan(x)*cot(y)', 100, { parts: 20, piece: (x, y) => 100 * betweenTan()(x) + betweenCot()(y), covers: 0.85 }),
  surface('1/(x*y)', 100, { parts: 4, piece: (x, y) => 2 * Math.sign(x) + Math.sign(y), covers: 0.95 }),
  surface('floor(x) + floor(y)', 100, { parts: 36, piece: (x, y) => 100 * floor(x) + floor(y), covers: 1 }, 2.5),

  isosurface('sphere', 'x**2 + y**2 + z**2 - 4', 3, 50, { target: 150, parts: 1, error: (x, y, z) => Math.abs(Math.hypot(x, y, z) - 2) }),
  isosurface('z = tan(x)', 'z - tan(x)', 5, 50, { target: 300, parts: 5, piece: betweenTan(), error: (x, _, z) => Math.abs(z - tan(x)) / Math.hypot(1, 1 + tan(x) ** 2) }),
  isosurface('gyroid', 'sin(x)*cos(y) + sin(y)*cos(z) + sin(z)*cos(x)', 6, 80, { target: 600, parts: 1 }),
]

const all = <T extends SceneObject['type']>(scene: Scene, type: T) => scene.filter((one): one is SceneObjectOf<T> => one.type === type)
/** Groups of numbers, for example an arrow with its start and its end. */
const groups = (values: Float64Array, size: number) => Array.from({ length: values.length / size }, (_, index) => values.subarray(index * size, (index + 1) * size))
const unless = (isRight: boolean, problem: string) => (isRight ? [] : [problem])

/** The area of polygons beside each other. */
function areaOf({ points, ends }: SceneObjectOf<'area'>): number {
  let [area, from] = [0, 0]
  for (const end of ends) {
    let twice = 0
    for (let at = from, before = end - 1; at < end; before = at++) twice += points[2 * before] * points[2 * at + 1] - points[2 * at] * points[2 * before + 1]
    area += Math.abs(twice / 2)
    from = end
  }
  return area
}

/** Arrows of a field around the z axis: they have a right angle with their place, and their length grows with the distance. */
function turns(scene: Scene, dimension: 2 | 3, count: number): string[] {
  const arrows = all(scene, 'arrows').flatMap(({ points }) => groups(points, 2 * dimension))
  const factors = arrows.map(arrow => {
    const [x, y, u, v] = [arrow[0], arrow[1], arrow[dimension] - arrow[0], arrow[dimension + 1] - arrow[1]]
    return Math.abs(x * u + y * v) < 1e-9 ? (x * v - y * u) / (x * x + y * y) : NaN
  })
  return [
    // At the origin the field is 0, so there may be no arrow
    ...unless(arrows.length >= count - 1, `${arrows.length} arrows instead of ${count}`),
    ...unless(factors.every(factor => Math.abs(factor / factors[0] - 1) < 1e-6), 'an arrow has a wrong direction or length'),
  ]
}

const teaching = (name: string, code: string, target: number, check: Case['check'], view: SeenIn = VIEW_2D): Case => ({ name, code, view, target, check })

/** The functions that teach maths: they draw several objects, which belong together. */
CASES.push(
  { ...graph('derivative of tan(x)', betweenTan(), undefined, { target: 30 }), code: "plot_derivative('tan(x)', -10, 10)" },
  teaching('grid of a matrix, half of the way', 'draw_map([[2, 1], [1, 3]], 0.5)', 15, scene => {
    // Every line of the grid is still straight, and so are both arrows
    const { points, ends } = all(scene, 'curve')[0]
    return [...unless(ends.length >= 22, `only ${ends.length} lines`), ...unless(points.every(Number.isFinite), 'a point is nowhere')]
  }),
  teaching('field (-y, x), 60 by 60', "plot_field(['-y', 'x'], -10, 10, -10, 10, count=60)", 20, scene => turns(scene, 2, 3600)),
  teaching('field (-y, x, 0), 12 by 12 by 12', "plot_field(['-y', 'x', '0*x'], -5, 5, -5, 5, count=12, z=[-5, 5])", 20, scene => turns(scene, 3, 1728), VIEW_3D),
  teaching("slopes y' = x*y, 80 by 80", "plot_slopes('x*y', -10, 10, -10, 10, count=80)", 20, scene => {
    const lines = all(scene, 'curve').flatMap(({ points }) => groups(points, 4))
    const isRight = lines.every(([x, y, u, v]) => Math.abs((v - y) - ((x + u) / 2) * ((y + v) / 2) * (u - x)) < 1e-6 * Math.max(1, Math.abs(x * y)))
    return [...unless(lines.length === 6400, `${lines.length} lines instead of 6400`), ...unless(isRight, 'a line has a wrong slope')]
  }),
  teaching("solution of y' = -x*y", "plot_solution('-x*y', [0, 5], -10, 10)", 40, scene => {
    const points = all(scene, 'curve').flatMap(({ points }) => groups(points, 2))
    return [...unless(points.length > 100, 'there is no curve'), ...unless(points.every(([x, y]) => Math.abs(y - 5 * Math.exp(-x * x / 2)) < 0.01), 'a point is not on the solution')]
  }),
  teaching('sum of 1,000 rectangles', "plot_riemann('sin(x)', 0, 3, count=1000, kind='midpoint')", 40, scene => {
    const area = all(scene, 'area').reduce((sum, one) => sum + areaOf(one), 0)
    return unless(Math.abs(area - (1 - Math.cos(3))) < 1e-5, `the area is ${area}`)
  }),
  teaching('area between sin(x) and cos(x)', "fill_between('sin(x)', 'cos(x)', 0, 2*np.pi)", 30, scene => {
    const area = all(scene, 'area').reduce((sum, one) => sum + areaOf(one), 0)
    return unless(Math.abs(area - 4 * Math.SQRT2) < 0.01, `the area is ${area}`)
  }),
  teaching('10 level curves of x**2 + y**2', "plot_levels('x**2 + y**2', -10, 10, -10, 10, levels=[1, 4, 9, 16, 25, 36, 49, 64, 81, 99])", 120, scene => {
    const levels = [1, 4, 9, 16, 25, 36, 49, 64, 81, 99]
    const curves = all(scene, 'curve')
    const isRight = curves.every(({ points }, index) => groups(points, 2).every(([x, y]) => Math.abs(Math.hypot(x, y) - Math.sqrt(levels[index])) < 0.02))
    return [...unless(curves.length === 10, `${curves.length} curves instead of 10`), ...unless(isRight, 'a point is not on its curve')]
  }),
  teaching('3,600 columns under a paraboloid', "plot_columns('9 - x**2 - y**2', -2, 2, -2, 2, count=60)", 100, scene => {
    const { positions, normals } = all(scene, 'mesh')[0]
    const tops = groups(positions, 12).filter((_, index) => normals[12 * index + 2] > 0.5)
    // Each top has the height of the function at its middle
    const isRight = tops.every(corners => {
      const [x, y] = [0, 1].map(axis => (corners[axis] + corners[3 + axis] + corners[6 + axis] + corners[9 + axis]) / 4)
      return [2, 5, 8, 11].every(at => Math.abs(corners[at] - (9 - x * x - y * y)) < 1e-6)
    })
    return [...unless(tops.length === 3600, `${tops.length} columns instead of 3600`), ...unless(isRight, 'a column has a wrong height')]
  }, VIEW_3D),
)

/** The picture of one plot in a frame with other coordinates. Its lines are checked where one sees them. */
const bent = (name: string, coordinates: Coordinates, code: string, target: number, rest: Pick<Case, 'parts' | 'error'>, view: SeenIn = VIEW_2D): Case => ({
  name, code, view, target, coordinates, check: scene => {
    const [curve, mesh, grid] = [all(scene, 'curve')[0], all(scene, 'mesh')[0], all(scene, 'grid')[0]]
    const one = { name, code, view, ...rest }
    return [
      ...(curve ? curveProblems(curve, one) : mesh ? meshProblems(mesh, one, 1) : ['there is no picture']),
      // Only Python knows the grid of an own mapping
      ...(coordinates.type === 'own' ? unless(grid !== undefined && grid.ends.length >= 10 && grid.points.every(Number.isFinite), 'the grid is not there') : []),
    ]
  },
})

CASES.push(
  // The branches lie at x·√(x² + y²) = ±y and never meet, because θ = 90° and 270° have no value
  bent('polar r = tan(theta)', { type: 'polar' }, "plot('tan(theta)', 0, 2*np.pi)", 30, {
    parts: 3, error: (x, y) => Math.abs(Math.abs(x) * Math.hypot(x, y) - Math.abs(y)) / Math.max(1, Math.hypot(x, y)),
  }),
  bent('own mapping, v = tan(u), and its grid', { type: 'own', x: 'u + v**2/10', y: 'v', u: [-5, 5], v: [-5, 5] }, "plot('tan(u)', -5, 5)", 30, {
    parts: 5, error: (x, y) => Math.abs(y - tan(x - y * y / 10)) / (1 + y * y),
  }),
  bent('spherical surface, grid 100', { type: 'spherical' }, "plot_surface('2 + sin(3*theta)*sin(phi)', 0, 2*np.pi, 0, np.pi, resolution=100)", 80, {
    parts: 1, error: (x, y, z) => {
      const r = Math.hypot(x, y, z)
      return Math.abs(r - 2 - Math.sin(3 * Math.atan2(y, x)) * Math.hypot(x, y) / r)
    },
  }, VIEW_3D),
)

export const MOST_ROUNDS = 20
/** While a slider moves. */
export const DRAFT_TARGET = { '2d': 50, '3d': 100 }

const middle = (points: number[][]) => points[0].map((_, axis) => points.reduce((all, point) => all + point[axis], 0) / points.length)

function curveProblems({ points, ends, dimension }: CurveObject, { parts, piece, error }: Case): string[] {
  const problems: string[] = []
  if (parts !== undefined && ends.length !== parts) problems.push(`${ends.length} parts instead of ${parts}`)
  const at = (index: number) => [...points.subarray(index * dimension, (index + 1) * dimension)]
  let [crossings, worst, from] = [0, 0, 0]
  for (const end of ends) {
    for (let index = from; index < end; index++) {
      if (error) worst = Math.max(worst, error(...at(index)))
      if (index > from && piece && piece(...at(index - 1)) !== piece(...at(index))) crossings++
    }
    from = end
  }
  if (crossings > 0) problems.push(`${crossings} lines cross a break`)
  if (worst > 0.02) problems.push(`a point is ${worst.toFixed(3)} units away from the curve`)
  return problems
}

function meshProblems({ positions, triangles, source }: MeshObject, { parts, piece, error, covers }: Case, end: number): string[] {
  const problems: string[] = []
  const count = positions.length / 3
  const at = (vertex: number) => [...positions.subarray(3 * vertex, 3 * vertex + 3)]
  const leader = Array.from({ length: count }, (_, vertex) => vertex)
  const leaderOf = (vertex: number): number => {
    while (leader[vertex] !== vertex) vertex = leader[vertex] = leader[leader[vertex]]
    return vertex
  }
  let [crossings, worst, area] = [0, 0, 0]
  for (let index = 0; index < triangles.length; index += 3) {
    const [a, b, c] = triangles.subarray(index, index + 3)
    leader[leaderOf(b)] = leaderOf(a)
    leader[leaderOf(c)] = leaderOf(a)
    const corners = [a, b, c].map(at)
    const center = middle(corners)
    area += Math.abs((corners[1][0] - corners[0][0]) * (corners[2][1] - corners[0][1]) - (corners[2][0] - corners[0][0]) * (corners[1][1] - corners[0][1])) / 2
    // The corners may lie on a break, but only as its end: a tiny step inwards they are in the same piece
    if (piece && corners.some(corner => piece(...corner.map((value, axis) => value + 1e-5 * (center[axis] - value))) !== piece(...center))) crossings++
    if (error) worst = Math.max(worst, ...corners.map(corner => error(...corner)))
  }
  const used = new Set(Array.from(triangles, leaderOf))
  if (parts !== undefined && used.size !== parts) problems.push(`${used.size} parts instead of ${parts}`)
  if (crossings > 0) problems.push(`${crossings} triangles cross a break`)
  if (worst > 0.02) problems.push(`a corner is ${worst.toFixed(3)} units away from the surface`)
  const covered = area / (2 * end) ** 2
  if (source === 'plot_surface' && covers !== undefined && covered < covers - 1e-6) problems.push(`covers ${(100 * covered).toFixed(1)}% instead of ${100 * covers}%`)
  return problems
}

/** What is wrong with the picture. */
export function problemsOf(one: Case, scene: Scene, warnings: readonly string[]): string[] {
  if (one.check) return scene.length === 0 ? ['there is no picture'] : [...warnings, ...one.check(scene)]
  const [object] = scene
  if (scene.length !== 1 || (object.type !== 'curve' && object.type !== 'mesh')) return ['there is no picture']
  const isTold = warnings.some(text => text.includes('missing'))
  const problems = isTold === (one.isIncomplete === true) ? [] : [isTold ? 'says that it is incomplete' : 'does not say that it is incomplete']
  const end = Number(/-([\d.]+),/.exec(one.code)![1])
  return [...problems, ...(object.type === 'curve' ? curveProblems(object, one) : meshProblems(object, one, end))]
}
