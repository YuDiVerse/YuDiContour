import type { CurveObject, MeshObject, Scene } from '../src/core/board/scene.ts'
import type { RunRequest, SeenIn } from '../src/runtime/protocol.ts'

/**
 * The cases of `docs/speed.md`, with the number of parts that each picture must have. `npm run bench`
 * measures them, and the unit tests check the breaks and the rounds, which are the same on every computer.
 */

export interface Case {
  name: string
  code: string
  view: SeenIn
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
}

/** 60 pixels for each unit: x from -10 to 10 in 1200 pixels. */
export const VIEW_2D: SeenIn = {
  mode: '2d',
  seen: { toScreen: { origin: [600, 400], basis: [[60, 0], [0, -60]] }, visible: { min: [0, 0], max: [1200, 800] } },
}
export const VIEW_3D: SeenIn = {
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
  const [object] = scene
  if (scene.length !== 1 || (object.type !== 'curve' && object.type !== 'mesh')) return ['there is no picture']
  const isTold = warnings.some(text => text.includes('missing'))
  const problems = isTold === (one.isIncomplete === true) ? [] : [isTold ? 'says that it is incomplete' : 'does not say that it is incomplete']
  const end = Number(/-([\d.]+),/.exec(one.code)![1])
  return [...problems, ...(object.type === 'curve' ? curveProblems(object, one) : meshProblems(object, one, end))]
}
