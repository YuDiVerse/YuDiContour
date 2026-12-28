import { niceAngle, niceStep, snapToStep, type AngleUnit } from '../math/ticks'
import { distance, type Vec2 } from '../math/vec'
import { pixelsPerUnit, type Ground } from './ground'

/** Where a point stops that the pointer moves: at another point, on the grid, or at a round angle. */

/** Steps are at least so many pixels apart. */
const STEP_PIXELS = 18
/** Another point pulls from this far. */
const POINT_PIXELS = 9
/** A direction pulls from this far, and only when it is nearer than the grid. */
const ANGLE_PIXELS = 5

export interface SnapOrder {
  ground: Ground
  gridStep: number
  angleUnit: AngleUnit
  /** Points of other objects, in the coordinates of the code. */
  others: readonly (readonly number[])[]
  /** The other end of the arrow. Its direction can be a round angle. */
  from?: readonly number[]
  /** The axes are at a right angle and have the same unit, so that the direction means what one sees. */
  hasAngles?: boolean
  /** Nothing pulls, and the number has as many digits as a pixel can show. */
  isFree?: boolean
}

const nearest = (value: number, step: number) => Math.round(value / step) * step
const digits = (value: number, count = 12) => Number(value.toPrecision(count)) + 0

/** With as many digits as a pixel can show. */
function asSeen(value: number, pixels: number): number {
  if (!(pixels > 0) || !Number.isFinite(pixels)) return digits(value, 3)
  const last = Math.floor(Math.log10(1 / pixels))
  return digits(nearest(value, 10 ** last))
}

/** The step of a coordinate near a place, on which its numbers are round. */
function stepAt({ ground, gridStep, angleUnit }: Pick<SnapOrder, 'ground' | 'gridStep' | 'angleUnit'>, at: readonly number[], axis: number): (value: number) => number {
  const pixels = pixelsPerUnit(ground, at, axis)
  if (!(pixels > 0) || !Number.isFinite(pixels)) return value => digits(value, 3)
  const least = STEP_PIXELS / pixels
  if (ground.angles.includes(axis)) {
    const step = niceAngle(least, angleUnit)
    return value => nearest(value, step)
  }
  // On a logarithmic axis the steps grow with the number, so they do not count from the grid step
  const step = niceStep(least, ground.logs[axis] === null ? gridStep : 1)
  return value => snapToStep(value, step)
}

export function snapped(point: Vec2, order: SnapOrder): Vec2 | null {
  const { ground, others, from, hasAngles, isFree } = order
  const at = ground.at(point)
  if (!at) return null
  if (isFree) return at.map((value, axis) => asSeen(value, pixelsPerUnit(ground, at, axis))) as Vec2
  const awayOf = (place: readonly number[]) => distance(ground.screenOf(place), point)
  let best: { at: Vec2; away: number } | null = null
  for (const [x, y] of others) {
    const away = awayOf([x, y])
    if (away <= POINT_PIXELS && away < (best?.away ?? Infinity)) best = { at: [x, y], away }
  }
  if (best) return best.at
  const onGrid = at.map((value, axis) => stepAt(order, at, axis)(value)) as Vec2
  if (!from || !hasAngles) return onGrid
  const direction = nearest(Math.atan2(at[1] - from[1], at[0] - from[0]), Math.PI / 6)
  const pixels = pixelsPerUnit(ground, at, 0)
  const size = snapToStep(Math.hypot(at[0] - from[0], at[1] - from[1]), niceStep(STEP_PIXELS / pixels, order.gridStep))
  const onRay: Vec2 = [from[0] + size * Math.cos(direction), from[1] + size * Math.sin(direction)]
  const away = awayOf(onRay)
  // Three digits after what the grid has show the angle as well as a pixel can
  return away <= ANGLE_PIXELS && away < awayOf(onGrid) ? onRay.map(value => asSeen(value, 10 * pixels)) as Vec2 : onGrid
}
