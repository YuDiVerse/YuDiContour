import type { Scene, SceneObject, SceneObjectOf } from '../core/board/scene'
import { apply, type Affine } from '../core/math/affine'
import { clipPolygon, clipSegment, enlarged, traceLines, type PathSink } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import { length, subtract, type Vec, type Vec2 } from '../core/math/vec'

/** Draws what the code of a frame made: one renderer for each type, in one table. */

export interface Place {
  toScreen: Affine<Vec2>
  visible: Box<Vec2>
  /** The size of a pixel of the screen, in the pixels of the page. */
  pixel: number
}

type Context = CanvasRenderingContext2D

export const LINE_WIDTH = 2

export function tracePolygon(ctx: Context, points: readonly Vec2[]): void {
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.closePath()
}

function drawDot(ctx: Context, x: number, y: number, radius: number) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2 * Math.PI)
  ctx.fill()
}

/** An arrow whose tip is exactly at `end`. A vector without a length is a dot. */
export function drawArrow(ctx: Context, start: Vec2, end: Vec2, colour: string, width: number, visible: Box<Vec2>): void {
  ctx.strokeStyle = ctx.fillStyle = colour
  const [dx, dy] = subtract(end, start)
  const size = length([dx, dy])
  if (!Number.isFinite(size)) return
  if (size < 0.5) return drawDot(ctx, ...start, 1.25 * width)
  const [ux, uy] = [dx / size, dy / size]
  const head = Math.min(4 + 3 * width, 0.6 * size)
  // The line ends inside the head, so its end does not show beside the tip
  const line = clipSegment(start, [end[0] - 0.8 * head * ux, end[1] - 0.8 * head * uy], enlarged(visible, 4 * width))
  if (line) {
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(...line[0])
    ctx.lineTo(...line[1])
    ctx.stroke()
  }
  if (!clipSegment(end, end, enlarged(visible, head))) return
  const [baseX, baseY] = [end[0] - head * ux, end[1] - head * uy]
  const half = 0.42 * head
  ctx.beginPath()
  tracePolygon(ctx, [end, [baseX - half * uy, baseY + half * ux], [baseX + half * uy, baseY - half * ux]])
  ctx.fill()
}

/** The parallelogram of two vectors from `[0, 0]`. */
export function drawParallelogram(ctx: Context, [a, b]: readonly Vec[], colour: string, { toScreen, visible }: Place): void {
  const corners: Vec2[] = [[0, 0], [a[0], a[1]], [a[0] + b[0], a[1] + b[1]], [b[0], b[1]]]
  const shown = clipPolygon(corners.map(corner => apply(toScreen, corner)), enlarged(visible, 4))
  if (shown.length < 2) return
  ctx.beginPath()
  tracePolygon(ctx, shown)
  ctx.fillStyle = ctx.strokeStyle = colour
  ctx.fill()
  ctx.lineWidth = 1
  ctx.stroke()
}

/** What lies under what. Within one of these, the order of the code decides. */
export type Stage = 'areas' | 'curves' | 'rest'

interface Renderer<T extends SceneObject['type']> {
  stage: Stage
  draw(ctx: Context, object: SceneObjectOf<T>, place: Place): void
}

/** The parts of a curve that are only a point. */
export interface Dots { colour: string; at: Vec2[] }

/** Writes a curve into a path, and gives what a path cannot show. */
export function traceCurve(curve: SceneObjectOf<'curve'>, { toScreen, visible, pixel }: Place, path: PathSink): Dots {
  const at: Vec2[] = []
  traceLines(curve, toScreen, enlarged(visible, 2 * LINE_WIDTH), 0.5 * pixel, path, (x, y) => at.push([x, y]))
  return { colour: curve.color, at }
}

export function drawDots(ctx: Context, { colour, at }: Dots): void {
  ctx.fillStyle = colour
  for (const [x, y] of at) drawDot(ctx, x, y, 1.5 * LINE_WIDTH)
}

/** Null: this type is not on the canvas. */
const RENDERERS: { [T in SceneObject['type']]: Renderer<T> | null } = {
  vector: {
    stage: 'rest',
    // A 3D vector is seen from above
    draw: (ctx, { start, end, color }, { toScreen, visible }) =>
      drawArrow(ctx, apply(toScreen, [start[0], start[1]]), apply(toScreen, [end[0], end[1]]), color, LINE_WIDTH, visible),
  },
  determinant: {
    stage: 'areas',
    draw(ctx, { dimension, vectors, color }, place) {
      if (dimension === 2) drawParallelogram(ctx, vectors, color, place)
    },
  },
  curve: {
    stage: 'curves',
    draw(ctx, curve, place) {
      ctx.strokeStyle = curve.color
      ctx.lineWidth = LINE_WIDTH
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const dots = traceCurve(curve, place, ctx)
      ctx.stroke()
      drawDots(ctx, dots)
    },
  },
  points: {
    stage: 'rest',
    draw(ctx, { points, dimension, size, color }, { toScreen: { origin, basis: [i, j] }, visible }) {
      const { min, max } = enlarged(visible, size)
      const radius = size / 2
      ctx.fillStyle = color
      ctx.beginPath()
      for (let at = 0; at < points.length; at += dimension) {
        const x = origin[0] + points[at] * i[0] + points[at + 1] * j[0]
        const y = origin[1] + points[at] * i[1] + points[at + 1] * j[1]
        if (x < min[0] || x > max[0] || y < min[1] || y > max[1]) continue
        ctx.moveTo(x + radius, y)
        ctx.arc(x, y, radius, 0, 2 * Math.PI)
      }
      ctx.fill()
    },
  },
  // Text of the page above the canvas, see `formulas.ts`
  formula: null,
  // Python refuses surfaces in a 2D frame
  mesh: null,
}

const rendererOf = <T extends SceneObject['type']>({ type }: { type: T }) => RENDERERS[type] as Renderer<T> | null

export function drawObjects(ctx: Context, scene: Scene, stage: Stage, place: Place): void {
  for (const object of scene) {
    const renderer = rendererOf(object)
    if (renderer?.stage === stage) renderer.draw(ctx, object, place)
  }
}
