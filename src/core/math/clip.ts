import type { Affine } from './affine'
import type { Box } from './curve'
import type { Lines } from './lines'
import type { Vec2 } from './vec'

/**
 * Cuts lines and areas to the part that can be seen. After a zoom of a million a curve lies far
 * outside the screen, where a canvas is slow and no longer exact.
 */

/** Takes a path point by point. A canvas and a `Path2D` are ones. */
export interface PathSink {
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
}

export const boxAround = (points: readonly Vec2[]): Box<Vec2> => ({
  min: [Math.min(...points.map(([x]) => x)), Math.min(...points.map(([, y]) => y))],
  max: [Math.max(...points.map(([x]) => x)), Math.max(...points.map(([, y]) => y))],
})

/** The part that two boxes share, or null. */
export function intersection(a: Box<Vec2>, b: Box<Vec2>): Box<Vec2> | null {
  const min: Vec2 = [Math.max(a.min[0], b.min[0]), Math.max(a.min[1], b.min[1])]
  const max: Vec2 = [Math.min(a.max[0], b.max[0]), Math.min(a.max[1], b.max[1])]
  return min[0] < max[0] && min[1] < max[1] ? { min, max } : null
}

export const enlarged = ({ min, max }: Box<Vec2>, by: number): Box<Vec2> =>
  ({ min: [min[0] - by, min[1] - by], max: [max[0] + by, max[1] + by] })

export const cornersOf = ({ min, max }: Box<Vec2>): [Vec2, Vec2, Vec2, Vec2] =>
  [[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]]

/** The part from `t0` to `t1` of the line from `(x, y)` along `(dx, dy)` that is in the box, or null. */
function inside(x: number, y: number, dx: number, dy: number, { min, max }: Box<Vec2>, from: number, to: number): [number, number] | null {
  let [t0, t1] = [from, to]
  for (const [at, step, low, high] of [[x, dx, min[0], max[0]], [y, dy, min[1], max[1]]]) {
    if (step === 0) {
      if (at < low || at > high) return null
      continue
    }
    const [a, b] = [(low - at) / step, (high - at) / step]
    t0 = Math.max(t0, Math.min(a, b))
    t1 = Math.min(t1, Math.max(a, b))
  }
  return t0 <= t1 ? [t0, t1] : null
}

/** The visible part of the segment from `a` to `b`. Its ends stay exact when they are in the box. */
export function clipSegment(a: Vec2, b: Vec2, box: Box<Vec2>): [Vec2, Vec2] | null {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const range = inside(a[0], a[1], dx, dy, box, 0, 1)
  if (!range) return null
  const [t0, t1] = range
  return [t0 === 0 ? a : [a[0] + t0 * dx, a[1] + t0 * dy], t1 === 1 ? b : [a[0] + t1 * dx, a[1] + t1 * dy]]
}

/** The visible part of the endless line through `point`. */
export function clipLine([x, y]: Vec2, [dx, dy]: Vec2, box: Box<Vec2>): [Vec2, Vec2] | null {
  if (dx === 0 && dy === 0) return null
  const range = inside(x, y, dx, dy, box, -Infinity, Infinity)
  return range && [[x + range[0] * dx, y + range[0] * dy], [x + range[1] * dx, y + range[1] * dy]]
}

/** The part of a convex or concave area that is in the box (Sutherland and Hodgman). Empty when nothing is. */
export function clipPolygon(polygon: readonly Vec2[], { min, max }: Box<Vec2>): Vec2[] {
  let points = [...polygon]
  for (const [axis, limit, sign] of [[0, min[0], 1], [0, max[0], -1], [1, min[1], 1], [1, max[1], -1]] as const) {
    const before = points
    points = []
    before.forEach((point, index) => {
      const previous = before[(index + before.length - 1) % before.length]
      const [isIn, wasIn] = [sign * (point[axis] - limit) >= 0, sign * (previous[axis] - limit) >= 0]
      if (isIn !== wasIn) {
        const t = (limit - previous[axis]) / (point[axis] - previous[axis])
        const other = previous[1 - axis] + t * (point[1 - axis] - previous[1 - axis])
        points.push(axis === 0 ? [limit, other] : [other, limit])
      }
      if (isIn) points.push(point)
    })
  }
  return points
}

export function isInPolygon([x, y]: Vec2, polygon: readonly Vec2[]): boolean {
  let isInside = false
  for (let index = 0, before = polygon.length - 1; index < polygon.length; before = index++) {
    const [[xi, yi], [xj, yj]] = [polygon[index], polygon[before]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) isInside = !isInside
  }
  return isInside
}

/** A point that lies this part of the detail beside a straight line belongs to the line. */
const STRAIGHT = 0.2

/**
 * Writes the visible part of lines as a path in pixels. Points nearer than `detail` to the one before
 * are left out, and those in the middle of a straight piece too. So a curve costs as much as the screen can show
 * and not as much as it has points.
 * `onPoint` gets the lines that are a single point.
 */
export function traceLines(
  { points, ends, dimension }: Lines, { origin, basis: [i, j] }: Affine<Vec2>, box: Box<Vec2>, detail: number,
  path: PathSink, onPoint: (x: number, y: number) => void,
): void {
  const [ox, oy, ix, iy, jx, jy] = [...origin, ...i, ...j]
  const [[left, top], [right, bottom]] = [box.min, box.max]
  const sides = (x: number, y: number) => (x < left ? 1 : x > right ? 2 : 0) | (y < top ? 4 : y > bottom ? 8 : 0)
  const away = STRAIGHT * detail

  let from = 0
  for (const end of ends) {
    const at = from * dimension
    let [x, y] = [ox + points[at] * ix + points[at + 1] * jx, oy + points[at] * iy + points[at + 1] * jy]
    let side = sides(x, y)
    if (end - from === 1) {
      if (side === 0) onPoint(x, y)
      from = end
      continue
    }
    // Where the path is now. Without a pen the next visible line starts a new piece
    let [penX, penY, hasPen] = [x, y, side === 0]
    if (hasPen) path.moveTo(x, y)
    // `last` is the end of the straight piece that begins at the pen. A next point makes it longer when it lies farther away and between
    // two directions. These are so narrow that no point that was left out lies beside the piece
    // The inner loop has no arrays, because making them takes longer than everything else in it
    let isWaiting = false
    let lastX = x, lastY = y, farthest = 0, lowX = 0, lowY = 0, highX = 0, highY = 0
    for (let index = from + 1; index < end; index++) {
      const u = points[index * dimension]
      const v = points[index * dimension + 1]
      const nextX = ox + u * ix + v * jx
      const nextY = oy + u * iy + v * jy
      const nextSide = sides(nextX, nextY)
      if ((side | nextSide) === 0) {
        const isLast = index === end - 1
        if (isLast || Math.abs(nextX - lastX) >= detail || Math.abs(nextY - lastY) >= detail) {
          let wayX = nextX - penX
          let wayY = nextY - penY
          let far = wayX * wayX + wayY * wayY
          if (isWaiting && !(lowX * wayY >= lowY * wayX && wayX * highY >= wayY * highX && far >= farthest)) {
            path.lineTo(lastX, lastY)
            penX = lastX
            penY = lastY
            isWaiting = false
            wayX = nextX - penX
            wayY = nextY - penY
            far = wayX * wayX + wayY * wayY
          }
          if (isLast) path.lineTo(nextX, nextY)
          else if (far > 0) {
            const part = away / Math.sqrt(far)
            const besideX = -part * wayY
            const besideY = part * wayX
            if (!isWaiting || lowX * (wayY - besideY) > lowY * (wayX - besideX)) {
              lowX = wayX - besideX
              lowY = wayY - besideY
            }
            if (!isWaiting || (wayX + besideX) * highY > (wayY + besideY) * highX) {
              highX = wayX + besideX
              highY = wayY + besideY
            }
            isWaiting = true
            farthest = far
            lastX = nextX
            lastY = nextY
          }
        }
      } else if ((side & nextSide) === 0) {
        if (isWaiting) {
          path.lineTo(lastX, lastY)
          penX = lastX
          penY = lastY
          isWaiting = false
        }
        const part = clipSegment([x, y], [nextX, nextY], box)
        if (part) {
          const [[startX, startY], [endX, endY]] = part
          // Points that were left out can be between the pen and here
          if (!hasPen) path.moveTo(startX, startY)
          else if (startX !== penX || startY !== penY) path.lineTo(startX, startY)
          path.lineTo(endX, endY)
          penX = lastX = endX
          penY = lastY = endY
        }
        hasPen = nextSide === 0
      }
      x = nextX
      y = nextY
      side = nextSide
    }
    from = end
  }
}

const EVERYWHERE: Box<Vec2> = { min: [-Infinity, -Infinity], max: [Infinity, Infinity] }
const AS_IT_IS: Affine<Vec2> = { origin: [0, 0], basis: [[1, 0], [0, 1]] }

/** The same lines in the plane without the points that `traceLines` leaves out for this detail, which is in the units of the lines. */
export function thinned(lines: Lines, detail: number): Lines {
  const points: number[] = []
  const ends: number[] = []
  const add = (x: number, y: number) => { points.push(x, y) }
  const end = () => { if (points.length > 2 * (ends.at(-1) ?? 0)) ends.push(points.length / 2) }
  traceLines(lines, AS_IT_IS, EVERYWHERE, detail, { moveTo: (x, y) => { end(); add(x, y) }, lineTo: add }, (x, y) => { end(); add(x, y) })
  end()
  return { dimension: 2, points: Float64Array.from(points), ends: Uint32Array.from(ends) }
}
