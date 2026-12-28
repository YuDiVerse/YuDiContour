import { niceAngle, niceStep, snapToStep, type AngleUnit } from '../math/ticks'
import { distance, type Vec2 } from '../math/vec'
import { pixelsPerUnit, type Ground } from './ground'

/** Where a point stops that the pointer moves: at another point, on the grid, or at a round angle. */

/** Steps are at least so many pixels apart. In space the lines of the floor are closer together than those of a flat frame. */
const STEP_PIXELS = { flat: 18, space: 10 }
const leastStep = (at: readonly number[], pixels: number) => STEP_PIXELS[at.length === 3 ? 'space' : 'flat'] / pixels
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
function stepNear({ ground, gridStep, angleUnit }: Pick<SnapOrder, 'ground' | 'gridStep' | 'angleUnit'>, at: readonly number[], axis: number): (value: number) => number {
  const pixels = pixelsPerUnit(ground, at, axis)
  if (!(pixels > 0) || !Number.isFinite(pixels)) return value => digits(value, 3)
  const least = leastStep(at, pixels)
  if (ground.angles.includes(axis)) {
    const step = niceAngle(least, angleUnit)
    return value => nearest(value, step)
  }
  // On a logarithmic axis the steps grow with the number, so they do not count from the grid step
  const step = niceStep(least, ground.logs[axis] === null ? gridStep : 1)
  return value => snapToStep(value, step)
}

/** The angle that a key turns by. */
const KEY_ANGLE = Math.PI / 12

/** The next round number for a key, which counts in steps of the grid and not in pixels. */
export function stepped(value: number, axis: number, way: 1 | -1, { ground: { angles, logs }, gridStep }: { ground: Pick<Ground, 'angles' | 'logs'>; gridStep: number }): number {
  // 1, 2, …, 9, 10, 20 on a logarithmic axis
  const size = logs[axis] ? 10 ** Math.floor(Math.log10(value) + (way < 0 ? -1e-9 : 1e-9)) : 0
  const step = angles.includes(axis) ? KEY_ANGLE : size || gridStep
  const count = value / step
  const next = (way > 0 ? Math.floor(count + 1e-9) : Math.ceil(count - 1e-9)) + way
  return digits(next * step)
}

export function snapped(point: Vec2, order: SnapOrder): number[] | null {
  const { ground, others, from, hasAngles, isFree } = order
  const at = ground.at(point)
  if (!at) return null
  const isFixed = (axis: number) => ground.fixed.includes(axis)
  const seen = (value: number, axis: number) => (isFixed(axis) ? value : asSeen(value, pixelsPerUnit(ground, at, axis)))
  if (isFree) return at.map(seen)
  const awayOf = (place: readonly number[]) => distance(ground.screenOf(place), point)
  let best: { at: number[]; away: number } | null = null
  for (const other of others) {
    // In space it can look near and be far behind
    if (ground.fixed.some(axis => Math.abs(other[axis] - at[axis]) > 1e-9)) continue
    const away = awayOf(other)
    if (away <= POINT_PIXELS && away < (best?.away ?? Infinity)) best = { at: [...other], away }
  }
  if (best) return best.at
  const onGrid = at.map((value, axis) => (isFixed(axis) || ground.loose.includes(axis) ? seen(value, axis) : stepNear(order, at, axis)(value)))
  if (!from || !hasAngles) return onGrid
  const direction = nearest(Math.atan2(at[1] - from[1], at[0] - from[0]), Math.PI / 6)
  const pixels = pixelsPerUnit(ground, at, 0)
  const size = snapToStep(Math.hypot(at[0] - from[0], at[1] - from[1]), niceStep(leastStep(at, pixels), order.gridStep))
  const onRay: Vec2 = [from[0] + size * Math.cos(direction), from[1] + size * Math.sin(direction)]
  const away = awayOf(onRay)
  // Three digits after what the grid has show the angle as well as a pixel can
  return away <= ANGLE_PIXELS && away < awayOf(onGrid) ? onRay.map(value => asSeen(value, 10 * pixels)) : onGrid
}
