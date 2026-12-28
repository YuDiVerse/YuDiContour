import { pointCount, type Scene } from '../core/board/scene'
import { apply, reverse, type Affine } from '../core/math/affine'
import { clipPolygon, cornersOf } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import type { Vec2 } from '../core/math/vec'
import { LARGE_TYPES, pointsOf, type Large } from './large'
import { drawObjects, tracePolygon, type Place, type Stage } from './objects'

/**
 * Without a graphics card a million points take seconds. So the picture of a frame with many points is built in small parts,
 * and the page can do something else after each of them. Until it is ready, a dashed line shows where the object comes and a
 * number how much of it is there. After a zoom or a pan, the last picture moves along until the new one is ready.
 */

/** Points in one part. They take about 10 ms. */
const PART_POINTS = 2_000
/** For all frames of one picture of the screen, with the rest of the picture on top. */
const BUDGET_MS = 30
/** What `drawObjects` calls the types of `LARGE_TYPES`. */
const STAGES: readonly Stage[] = ['curves', 'arrows', 'points']

/** The same object in parts of about so many points. A line that is cut goes on from its last point. */
export function* inParts(object: Large, size = PART_POINTS): Generator<Large> {
  const { points, dimension } = object
  const count = pointCount(object)
  if (object.type !== 'curve') {
    // Two points make an arrow
    const step = object.type === 'arrows' ? 2 * Math.ceil(size / 2) : size
    for (let from = 0; from < count; from += step) {
      const part = { ...object, points: points.subarray(from * dimension, (from + step) * dimension) }
      if (part.type === 'points' && part.colors) part.colors = part.colors.subarray(4 * from, 4 * (from + step))
      yield part
    }
    return
  }
  let first = 0
  let ends: number[] = []
  const take = () => ({ ...object, points: points.subarray(first * dimension, (first + ends[ends.length - 1]) * dimension), ends: Uint32Array.from(ends) })
  for (const end of object.ends) {
    let start = first + (ends.at(-1) ?? 0)
    while (end - start > size + 1) {
      ends.push(start + size - first)
      yield take()
      first = start = start + size - 1
      ends = []
    }
    ends.push(end - first)
    if (end - first < size) continue
    yield take()
    first = end
    ends = []
  }
  if (ends.length > 0) yield take()
}

const boxes = new WeakMap<Large, Box<Vec2> | null>()
/** Around all points of the object, in the coordinates of the frame. */
function boxOf(object: Large): Box<Vec2> | null {
  let box = boxes.get(object)
  if (box !== undefined) return box
  const { points, dimension } = object
  const [min, max]: [Vec2, Vec2] = [[Infinity, Infinity], [-Infinity, -Infinity]]
  for (let at = 0; at < points.length; at += dimension) {
    for (const axis of [0, 1] as const) {
      const value = points[at + axis]
      if (value < min[axis]) min[axis] = value
      if (value > max[axis]) max[axis] = value
    }
  }
  box = min[0] <= max[0] && min[1] <= max[1] ? { min, max } : null
  boxes.set(object, box)
  return box
}

interface Job {
  /** Everything that the picture depends on. */
  key: readonly unknown[]
  scene: Scene
  canvas: HTMLCanvasElement
  pixelRatio: number
  left: number
  top: number
  toScreen: Affine<Vec2>
  parts: Generator<{ part: Large; whole: Large; stage: Stage }>
  current: Large | null
  done: number
  all: number
}

function* partsOf(scene: Scene) {
  for (const [index, stage] of STAGES.entries()) {
    for (const whole of scene) if (whole.type === LARGE_TYPES[index]) for (const part of inParts(whole)) yield { part, whole, stage }
  }
}

export const isSame = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((value, index) => value === b[index])

export interface SlowColours { text: string; panel: string; line: string }

export class SlowPictures {
  private readonly jobs = new Map<string, Job>()
  private readonly ready = new Map<string, Job>()
  private readonly redraw: () => void
  private until = 0

  constructor(redraw: () => void) { this.redraw = redraw }

  /** Before each picture of the screen, with the frames that can be seen. */
  begin(shown: ReadonlySet<string>): void {
    this.until = performance.now() + BUDGET_MS
    for (const all of [this.jobs, this.ready]) for (const id of all.keys()) if (!shown.has(id)) all.delete(id)
  }

  /** Draws the curves, the arrows and the points of a frame, as far as they are ready. */
  draw(ctx: CanvasRenderingContext2D, id: string, scene: Scene, place: Place, pixelRatio: number, colours: SlowColours): void {
    const { min, max } = place.visible
    const { origin, basis } = place.toScreen
    const key = [scene, pixelRatio, ...min, ...max, ...origin, ...basis.flat()]
    let job = this.jobs.get(id)
    const old = this.ready.get(id)
    if (old && !job && isSame(key, old.key)) return copy(ctx, old, pixelRatio)
    if (!job || !isSame(job.key, key)) {
      const [left, top] = [Math.floor(min[0] * pixelRatio), Math.floor(min[1] * pixelRatio)]
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(max[0] * pixelRatio) - left), height: Math.max(1, Math.ceil(max[1] * pixelRatio) - top) })
      job = { key, scene, canvas, pixelRatio, left, top, toScreen: place.toScreen, parts: partsOf(scene), current: null, done: 0, all: pointsOf(scene) }
      this.jobs.set(id, job)
    }
    const isReady = this.build(job, place, pixelRatio)
    if (isReady) {
      this.jobs.delete(id)
      this.ready.set(id, job)
      return copy(ctx, job, pixelRatio)
    }
    // A picture of the same objects says more than a part of the new one
    if (old?.scene === scene) copyMoved(ctx, old, place.toScreen)
    else copy(ctx, job, pixelRatio)
    drawProgress(ctx, job, place, colours)
    this.redraw()
  }

  /** Goes on until the time is over. True when nothing is left. At least one part comes each time, so it always ends. */
  private build(job: Job, place: Place, pixelRatio: number): boolean {
    const target = job.canvas.getContext('2d')!
    target.setTransform(pixelRatio, 0, 0, pixelRatio, -job.left, -job.top)
    do {
      const next = job.parts.next()
      if (next.done) return true
      const { part, whole, stage } = next.value
      job.current = whole
      drawObjects(target, [part], stage, place)
      job.done = Math.min(job.all, job.done + pointCount(part))
    } while (performance.now() < this.until)
    return false
  }
}

function copy(ctx: CanvasRenderingContext2D, { canvas, left, top }: Job, pixelRatio: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(canvas, left, top)
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
}

/** The old picture where its points are now. The page can have another zoom since then, so its own pixels count. */
function copyMoved(ctx: CanvasRenderingContext2D, { canvas, pixelRatio, left, top, toScreen }: Job, now: Affine<Vec2>) {
  const back = reverse(toScreen)
  if (!back) return
  const at = ([x, y]: Vec2) => apply(now, back.point([x, y]))
  const [origin, right, down] = [at([0, 0]), at([1, 0]), at([0, 1])]
  ctx.save()
  ctx.transform(right[0] - origin[0], right[1] - origin[1], down[0] - origin[0], down[1] - origin[1], origin[0], origin[1])
  ctx.drawImage(canvas, left / pixelRatio, top / pixelRatio, canvas.width / pixelRatio, canvas.height / pixelRatio)
  ctx.restore()
}

/** Where the object comes that is being built, and how much of everything is there. */
function drawProgress(ctx: CanvasRenderingContext2D, { current, done, all }: Job, { toScreen, visible }: Place, { text, panel, line }: SlowColours) {
  const box = current && boxOf(current)
  ctx.save()
  if (current && box) {
    const inside = { min: visible.min.map(value => value + 3) as Vec2, max: visible.max.map(value => value - 3) as Vec2 }
    const corners = clipPolygon(cornersOf(box).map(corner => apply(toScreen, corner)), inside)
    if (corners.length > 1) {
      ctx.beginPath()
      tracePolygon(ctx, corners)
      ctx.strokeStyle = current.color.slice(0, 7)
      ctx.lineWidth = 1.5
      ctx.setLineDash([6, 5])
      ctx.stroke()
      ctx.setLineDash([])
    }
  }
  const [width, height] = [visible.max[0] - visible.min[0], visible.max[1] - visible.min[1]]
  if (width > 150 && height > 60) {
    const [x, y, half] = [(visible.min[0] + visible.max[0]) / 2, visible.max[1] - 26, 66]
    ctx.beginPath()
    ctx.roundRect(x - half, y - 14, 2 * half, 28, 14)
    ctx.fillStyle = panel
    ctx.fill()
    ctx.fillStyle = text
    ctx.fillText(`Drawing: ${Math.floor((100 * done) / all)}%`, x, y - 3)
    ctx.fillStyle = line
    ctx.fillRect(x - half + 16, y + 7, (2 * half - 32) * (done / all), 2)
  }
  ctx.restore()
}
