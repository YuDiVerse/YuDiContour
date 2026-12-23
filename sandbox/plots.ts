import type { CurveObject, MeshObject } from '../src/core/board/scene'
import { traceContour } from '../src/core/math/contour'
import { sampleCurve, sampleGraph } from '../src/core/math/curve'
import type { Range } from '../src/core/math/evaluate'
import { traceIsosurface } from '../src/core/math/isosurface'
import { linesOf } from '../src/core/math/lines'
import { meshSurface } from '../src/core/math/surface'
import type { Vec2, Vec3 } from '../src/core/math/vec'
import type { Seen, SeenIn } from '../src/runtime/protocol'

/** What the Python package asks for. `sandbox/python/yudimath/_plot.py` makes these and checks the numbers. */
export type PlotOrder = { color: string; line: number | null } & (
  | { type: 'graph'; x: Range }
  | { type: 'parametric'; t: Range; dimension: 2 | 3 }
  | { type: 'implicit'; x: Range; y: Range; cells: number }
  | { type: 'surface'; x: Range; y: Range; cells: number }
  | { type: 'implicit3d'; x: Range; y: Range; z: Range; cells: number }
)

/** The user's function: an array for each variable gives an array for each value. */
export type Evaluate = (inputs: readonly Float64Array[]) => Float64Array[]

export interface Plotted {
  object: CurveObject | MeshObject
  /** Something of the curve is missing in the picture, and what. */
  missing: string | null
}

export const NAMES = {
  graph: 'plot', parametric: 'plot_parametric', implicit: 'plot_implicit', surface: 'plot_surface', implicit3d: 'plot_implicit_3d',
} as const

/** The most cells for a draft. The usual numbers are fast enough, so only finer pictures get coarser. */
const DRAFT_CELLS = { implicit: 256, surface: 100, implicit3d: 50 } as const
const cellsFor = ({ type, cells }: { type: keyof typeof DRAFT_CELLS; cells: number }, draft: boolean) =>
  (draft ? Math.min(cells, DRAFT_CELLS[type]) : cells)

const TOO_FINE = 'has more detail than a screen can show, so a part of it is missing'
const TOUCHES = 'also has places where the function is zero without a change of sign. They are not drawn'

/** The curve or surface of an order. Null when a frame of this mode cannot show it. */
export function calculate(order: PlotOrder, evaluate: Evaluate, view: SeenIn, draft: boolean): Plotted | null {
  const { color } = order
  const one = (...inputs: Float64Array[]) => evaluate(inputs)[0]

  switch (order.type) {
    case 'graph': {
      if (view.mode !== '2d') return null
      const { parts, complete } = sampleGraph(one, { range: order.x, ...view.seen, isRough: draft })
      return { object: { type: 'curve', source: 'plot', color, ...linesOf(parts, 2) }, missing: complete ? null : TOO_FINE }
    }
    case 'parametric': {
      const { t: range, dimension } = order
      if (view.mode !== (dimension === 2 ? '2d' : '3d')) return null
      const { parts, complete } = sampleCurve<Vec2 | Vec3>(t => evaluate([t]), { range, ...view.seen as Seen<Vec2 | Vec3>, isRough: draft })
      return { object: { type: 'curve', source: 'plot_parametric', color, ...linesOf(parts, dimension) }, missing: complete ? null : TOO_FINE }
    }
    case 'implicit': {
      if (view.mode !== '2d') return null
      const cells = cellsFor(order, draft)
      const { lines, isolated, touches } = traceContour(one, { x: order.x, y: order.y, columns: cells, rows: cells, isRough: draft })
      const parts = [...lines.map(({ points, closed }) => (closed ? [...points, points[0]] : points)), ...isolated.map(point => [point])]
      return { object: { type: 'curve', source: 'plot_implicit', color, ...linesOf(parts, 2) }, missing: touches ? TOUCHES : null }
    }
    case 'surface': {
      if (view.mode !== '3d') return null
      const cells = cellsFor(order, draft)
      const mesh = meshSurface(one, { x: order.x, y: order.y, columns: cells, rows: cells })
      return { object: { type: 'mesh', source: 'plot_surface', color, ...mesh }, missing: null }
    }
    case 'implicit3d': {
      if (view.mode !== '3d') return null
      const cells = cellsFor(order, draft)
      const mesh = traceIsosurface(one, { x: order.x, y: order.y, z: order.z, cells: [cells, cells, cells], isRough: draft })
      return { object: { type: 'mesh', source: 'plot_implicit_3d', color, ...mesh }, missing: null }
    }
  }
}

export const isEmpty = ({ object }: Plotted) =>
  (object.type === 'curve' ? object.ends.length === 0 : object.triangles.length === 0)
