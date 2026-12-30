import type { CurveObject, MeshObject } from '../src/core/board/scene'
import { reverse } from '../src/core/math/affine'
import { bendLines, inOrder, seenRanges, type Bending } from '../src/core/math/bend'
import { bendMesh } from '../src/core/math/bendMesh'
import { boxAround, cornersOf } from '../src/core/math/clip'
import { traceContours } from '../src/core/math/contour'
import { logarithm } from '../src/core/math/coordinates'
import { sampleCurve, sampleGraph } from '../src/core/math/curve'
import type { Range } from '../src/core/math/evaluate'
import { traceIsosurface } from '../src/core/math/isosurface'
import { linesOf } from '../src/core/math/lines'
import { meshSurface } from '../src/core/math/surface'
import { endless } from '../src/core/math/steep'
import type { Vec2, Vec3 } from '../src/core/math/vec'
import type { Seen, SeenIn } from '../src/runtime/protocol'

/** What the Python package asks for. `sandbox/python/yudimath/_plot.py` makes these and checks the numbers. */
export type PlotOrder = {
  line: number | null
  /** The function that the user called, when it is another one than the kind of the plot says. */
  call?: string
  /** As in `SceneObject`. */
  about?: string
  endless?: true
} & (
  | { color: string } & (
    | { type: 'graph'; x: Range }
    | { type: 'parametric'; t: Range; dimension: 2 | 3 }
  )
  /** A curve for each level, on which the function has this value. */
  | { type: 'implicit'; x: Range; y: Range; cells: number; levels: { value: number; color: string }[] }
  /** Without a colour a surface is coloured by height. */
  | { color: string | null; grid: boolean } & (
    | { type: 'surface'; x: Range; y: Range; cells: number }
    | { type: 'implicit3d'; x: Range; y: Range; z: Range; cells: number }
  )
)

/** The user's function: an array for each variable gives an array for each value. */
export type Evaluate = (inputs: readonly Float64Array[]) => Float64Array[]

export interface Plotted {
  object: CurveObject | MeshObject
  /** Something of the curve is missing in the picture, and what. */
  missing: string | null
}

/** What a bent frame says when a part of a plot has no place. */
const NO_PLACE = 'has a part without a place in these coordinates, which is left out. On a logarithmic axis only positive numbers have one'

/** Around the visible part, so that a small pan needs no new curve. */
const MARGIN = 0.25

/**
 * The part of the ranges on which an implicit curve is traced. After a zoom it is the visible one, so
 * the same number of cells shows more detail. Otherwise it is everything.
 */
export function tracedRanges({ x, y }: { x: Range; y: Range }, seen: Seen<Vec2>, bending?: Bending): { x: Range; y: Range; isPart: boolean; lost?: boolean } {
  if (bending) return tracedSteps({ x, y }, seen, bending)
  const { toScreen, visible } = seen
  const back = reverse(toScreen)
  if (!back) return { x, y, isPart: false }
  const { min, max } = boxAround(cornersOf(visible).map(back.point))
  const [partX, partY] = [x, y].map(([from, to], axis): Range => {
    const margin = MARGIN * (max[axis] - min[axis])
    const [low, high] = [Math.max(from, min[axis] - margin), Math.min(to, max[axis] + margin)]
    // Nothing of it is visible, or so much that another grid would hardly be finer
    return low < high && high - low < (to - from) / 2 ? [low, high] : [from, to]
  })
  return { x: partX, y: partY, isPart: partX[0] !== x[0] || partX[1] !== x[1] || partY[0] !== y[0] || partY[1] !== y[1] }
}

/** A logarithmic axis is traced in steps of its logarithm, so that all cells look the same. */
const stepsOf = ([low, high]: Range, base: number | null, window: Range): Range | null => {
  if (base === null) return [low, high]
  const steps: Range = [logarithm(Math.max(low, window[0]), base), logarithm(Math.min(high, window[1]), base)]
  return high > 0 && steps[0] < steps[1] ? steps : null
}
const fromSteps = (steps: Float64Array, base: number | null) => (base === null ? steps : steps.map(step => base ** step))

/** The same for bent axes. The ranges are in steps of the axes. */
function tracedSteps({ x, y }: { x: Range; y: Range }, seen: Seen<Vec2>, bending: Bending): { x: Range; y: Range; isPart: boolean; lost: boolean } {
  const [whole, other] = [x, y].map((range, axis) => stepsOf(range, bending.logs[axis], bending.window[axis]))
  // A range that the user gave and that has numbers without a place, as in `sampleBentGraph`
  const lost = [x, y].some(([low], axis) => bending.logs[axis] !== null && low <= 0)
  if (!whole || !other) return { x: [0, 1], y: [0, 1], isPart: true, lost }
  const place = (steps: readonly Float64Array[]) => bending.map(steps.map((one, axis) => fromSteps(one, bending.logs[axis])))
  const found = seenRanges([whole, other], place, seen)
  if (!found) return { x: whole, y: other, isPart: false, lost }
  const [partX, partY] = found.map((part, axis): Range => {
    const all = [whole, other][axis]
    return part[1] - part[0] < (all[1] - all[0]) / 2 ? part : all
  })
  return { x: partX, y: partY, isPart: partX !== whole || partY !== other, lost }
}

const NAMES = {
  graph: 'plot', parametric: 'plot_parametric', implicit: 'plot_implicit', surface: 'plot_surface', implicit3d: 'plot_implicit_3d',
} as const

/** The function that made the order, for messages. */
export const nameOf = ({ type, call }: PlotOrder) => `${call ?? NAMES[type]}()`

/** The most cells for a draft. The usual numbers are fast enough, so only finer pictures get coarser. */
const DRAFT_CELLS = { implicit: 256, surface: 100, implicit3d: 50 } as const
/** The same for each of many levels. */
const DRAFT_LEVEL_CELLS = 100
const FEW_LEVELS = 3
const cellsFor = ({ type, cells }: { type: keyof typeof DRAFT_CELLS; cells: number }, draft: boolean) =>
  (draft ? Math.min(cells, DRAFT_CELLS[type]) : cells)

const lookOf = ({ color, grid }: { color: string | null; grid: boolean }) => ({ grid, ...(color !== null && { color }) })

const TOO_FINE = 'has more detail than a screen can show, so a part of it is missing'
const TOUCHES = 'also has places where the function is zero without a change of sign. They are not drawn'
const NARROW = 'has lines that are nearer to each other than its cells, so a part of them is missing. Zoom in, or use a higher resolution'

/** What an order draws, which is one thing for most of them. Null when a frame of this mode cannot show it. */
export function calculate(order: PlotOrder, evaluate: Evaluate, view: SeenIn, draft: boolean, bending?: Bending): Plotted[] | null {
  if (order.type !== 'implicit') {
    const plotted = calculateOne(order, evaluate, view, draft, bending)
    return plotted && [plotted]
  }
  if (view.mode !== '2d') return null
  const cells = draft && order.levels.length > FEW_LEVELS ? Math.min(order.cells, DRAFT_LEVEL_CELLS) : cellsFor(order, draft)
  const { lost = false, ...traced } = tracedRanges(order, view.seen, bending)
  const options = { ...traced, columns: cells, rows: cells, isRough: draft }
  const [baseX, baseY] = bending?.logs ?? [null, null]
  return traceContours((x, y) => evaluate([fromSteps(x, baseX), fromSteps(y, baseY)])[0], order.levels.map(({ value }) => value), options).map(({ lines, isolated, touches, isNarrow }, index) => {
    const found = [...lines.map(({ points, closed }) => (closed ? [...points, points[0]] : points)), ...isolated.map(point => [point])]
    const inNumbers = ([x, y]: Vec2): Vec2 => [baseX === null ? x : baseX ** x, baseY === null ? y : baseY ** y]
    const parts = bending ? bendLines(linesOf(found.map(part => part.map(inNumbers)), 2), bending, { seen: view.seen, isRough: draft }).parts : found
    return { object: { type: 'curve', source: 'plot_implicit', color: order.levels[index].color, ...linesOf(parts, 2) }, missing: isNarrow ? NARROW : touches ? TOUCHES : lost ? NO_PLACE : null }
  })
}

function calculateOne(order: Exclude<PlotOrder, { type: 'implicit' }>, evaluate: Evaluate, view: SeenIn, draft: boolean, bending?: Bending): Plotted | null {
  const one = (...inputs: Float64Array[]) => evaluate(inputs)[0]

  switch (order.type) {
    case 'graph': {
      if (view.mode !== '2d') return null
      const { parts, complete, lost } = bending ? sampleBentGraph(one, order.x, bending, view.seen, draft) : { ...sampleGraph(one, { range: order.x, ...view.seen, isRough: draft }), lost: false }
      return { object: { type: 'curve', source: 'plot', color: order.color, ...linesOf(parts, 2) }, missing: complete ? lost ? NO_PLACE : null : TOO_FINE }
    }
    case 'parametric': {
      const { t: range, dimension } = order
      if (view.mode !== (dimension === 2 ? '2d' : '3d')) return null
      const placed = watched(bending)
      const { parts, complete } = sampleCurve<Vec2 | Vec3>(t => placed.map(evaluate([t])), { range, ...view.seen as Seen<Vec2 | Vec3>, isRough: draft, ...(bending && { start: BENT_START }) })
      return { object: { type: 'curve', source: 'plot_parametric', color: order.color, ...linesOf(parts, dimension) }, missing: complete ? placed.hasLost() ? NO_PLACE : null : TOO_FINE }
    }
    case 'surface': {
      if (view.mode !== '3d') return null
      const cells = cellsFor(order, draft)
      const flat = meshSurface(one, { x: order.x, y: order.y, columns: cells, rows: cells })
      if (!bending) return { object: { type: 'mesh', source: 'plot_surface', ...lookOf(order), ...flat }, missing: null }
      const { mesh, lost } = bendMesh({ ...flat, positions: inOrder(flat.positions, 3, bending), normals: inOrder(flat.normals, 3, bending) }, bending)
      return { object: { type: 'mesh', source: 'plot_surface', ...lookOf(order), ...mesh }, missing: lost ? NO_PLACE : null }
    }
    case 'implicit3d': {
      if (view.mode !== '3d') return null
      const cells = cellsFor(order, draft)
      const flat = traceIsosurface(one, { x: order.x, y: order.y, z: order.z, cells: [cells, cells, cells], isRough: draft })
      const { mesh, lost } = bending ? bendMesh(flat, bending) : { mesh: flat, lost: false }
      return { object: { type: 'mesh', source: 'plot_implicit_3d', ...lookOf(order), ...mesh }, missing: lost ? NO_PLACE : null }
    }
  }
}

/** Intervals to begin with on a curve that is bent. A turn of an angle can have many waves. */
const BENT_START = 1000

/** The mapping, and whether a point that has coordinates had no place. */
function watched(bending: Bending | undefined) {
  let lost = false
  return {
    map(coordinates: Float64Array[]) {
      if (!bending) return coordinates
      const places = bending.map(coordinates)
      lost ||= coordinates[0].some((_, index) => coordinates.every(column => Number.isFinite(column[index])) && places.some(column => !Number.isFinite(column[index])))
      return places
    },
    hasLost: () => lost,
  }
}

/** A graph over a coordinate that is not on a straight axis. All distances are those after the mapping, so breaks are found there. */
function sampleBentGraph(f: (x: Float64Array) => Float64Array, range: Range, bending: Bending, seen: Seen<Vec2>, isRough: boolean) {
  const [input, value] = bending.graphOrder
  const base = bending.logs[input]
  // Each axis of these is still a line, so one knows which part of the range can be seen
  const isSeparate = bending.isStraight || bending.logs.some(one => one !== null)
  const window = bending.window[input]
  const steps = !isSeparate ? range : base !== null ? stepsOf(range, base, window) : [Math.max(range[0], window[0]), Math.min(range[1], window[1])] as const
  if (!steps || !(steps[0] < steps[1])) return { parts: [], complete: true, lost: range[1] <= 0 && base !== null }
  const placed = watched(bending)
  const curve = (t: Float64Array) => {
    const numbers = fromSteps(t, base)
    const coordinates = [numbers, numbers]
    coordinates[value] = f(numbers)
    return placed.map(coordinates)
  }
  let start = isRough ? BENT_START / 2 : BENT_START
  if (isSeparate) {
    const ends = bending.map(input === 0 ? [fromSteps(Float64Array.from(steps), base), new Float64Array(2).fill(1)] : [new Float64Array(2).fill(1), fromSteps(Float64Array.from(steps), base)])
    start = Math.min(4000, Math.max(256, Math.ceil(Math.abs(ends[input][1] - ends[input][0]) * Math.hypot(...seen.toScreen.basis[input]))))
  }
  const { parts: found, complete } = sampleCurve<Vec2>(curve, { range: steps, ...seen, start, isRough })
  const height = bending.logs[value]
  const { basis: [i, j] } = seen.toScreen
  const parts = height === null ? found : endless(found, [Math.hypot(...i), Math.hypot(...j)], [logarithm(bending.window[value][0], height), logarithm(bending.window[value][1], height)])
  return { parts, complete, lost: placed.hasLost() || (base !== null && range[0] <= 0) }
}

export const isEmpty = ({ object }: Plotted) =>
  (object.type === 'curve' ? object.ends.length === 0 : object.triangles.length === 0)
