import type { CurveObject, MeshObject } from '../src/core/board/scene'
import { reverse } from '../src/core/math/affine'
import { boxAround, cornersOf } from '../src/core/math/clip'
import { traceContours } from '../src/core/math/contour'
import { sampleCurve, sampleGraph } from '../src/core/math/curve'
import type { Range } from '../src/core/math/evaluate'
import { traceIsosurface } from '../src/core/math/isosurface'
import { linesOf } from '../src/core/math/lines'
import { meshSurface } from '../src/core/math/surface'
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

/** Around the visible part, so that a small pan needs no new curve. */
const MARGIN = 0.25

/**
 * The part of the ranges on which an implicit curve is traced. After a zoom it is the visible one, so
 * the same number of cells shows more detail. Otherwise it is everything.
 */
export function tracedRanges({ x, y }: { x: Range; y: Range }, { toScreen, visible }: Seen<Vec2>): { x: Range; y: Range; isPart: boolean } {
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
export function calculate(order: PlotOrder, evaluate: Evaluate, view: SeenIn, draft: boolean): Plotted[] | null {
  if (order.type !== 'implicit') {
    const plotted = calculateOne(order, evaluate, view, draft)
    return plotted && [plotted]
  }
  if (view.mode !== '2d') return null
  const cells = draft && order.levels.length > FEW_LEVELS ? Math.min(order.cells, DRAFT_LEVEL_CELLS) : cellsFor(order, draft)
  const options = { ...tracedRanges(order, view.seen), columns: cells, rows: cells, isRough: draft }
  return traceContours((x, y) => evaluate([x, y])[0], order.levels.map(({ value }) => value), options).map(({ lines, isolated, touches, isNarrow }, index) => {
    const parts = [...lines.map(({ points, closed }) => (closed ? [...points, points[0]] : points)), ...isolated.map(point => [point])]
    return { object: { type: 'curve', source: 'plot_implicit', color: order.levels[index].color, ...linesOf(parts, 2) }, missing: isNarrow ? NARROW : touches ? TOUCHES : null }
  })
}

function calculateOne(order: Exclude<PlotOrder, { type: 'implicit' }>, evaluate: Evaluate, view: SeenIn, draft: boolean): Plotted | null {
  const one = (...inputs: Float64Array[]) => evaluate(inputs)[0]

  switch (order.type) {
    case 'graph': {
      if (view.mode !== '2d') return null
      const { parts, complete } = sampleGraph(one, { range: order.x, ...view.seen, isRough: draft })
      return { object: { type: 'curve', source: 'plot', color: order.color, ...linesOf(parts, 2) }, missing: complete ? null : TOO_FINE }
    }
    case 'parametric': {
      const { t: range, dimension } = order
      if (view.mode !== (dimension === 2 ? '2d' : '3d')) return null
      const { parts, complete } = sampleCurve<Vec2 | Vec3>(t => evaluate([t]), { range, ...view.seen as Seen<Vec2 | Vec3>, isRough: draft })
      return { object: { type: 'curve', source: 'plot_parametric', color: order.color, ...linesOf(parts, dimension) }, missing: complete ? null : TOO_FINE }
    }
    case 'surface': {
      if (view.mode !== '3d') return null
      const cells = cellsFor(order, draft)
      const mesh = meshSurface(one, { x: order.x, y: order.y, columns: cells, rows: cells })
      return { object: { type: 'mesh', source: 'plot_surface', ...lookOf(order), ...mesh }, missing: null }
    }
    case 'implicit3d': {
      if (view.mode !== '3d') return null
      const cells = cellsFor(order, draft)
      const mesh = traceIsosurface(one, { x: order.x, y: order.y, z: order.z, cells: [cells, cells, cells], isRough: draft })
      return { object: { type: 'mesh', source: 'plot_implicit_3d', ...lookOf(order), ...mesh }, missing: null }
    }
  }
}

export const isEmpty = ({ object }: Plotted) =>
  (object.type === 'curve' ? object.ends.length === 0 : object.triangles.length === 0)
