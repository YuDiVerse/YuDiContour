import { applyToDirection, compose, type Affine } from './affine'
import { add, cross, dot, scale, subtract, type Vec, type Vec3 } from './vec'

/** Where a thing went after it was drawn: moved, turned and made larger, always in three dimensions. */
export type Place = Affine<Vec3>

export const STAYS: Place = { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }

/** Something that keeps one point where it is. */
const around = (center: Vec3, basis: Vec3[]): Place => ({ origin: subtract(center, applyToDirection({ origin: center, basis }, center)), basis })

/** Turns around a line through `center`, against the clock when the axis, which has the length 1, points to the viewer (Rodrigues). */
export function turned(angle: number, axis: Vec3, center: Vec3): Place {
  const [cosine, sine] = [Math.cos(angle), Math.sin(angle)]
  return around(center, STAYS.basis.map(vector => add(add(scale(vector, cosine), scale(cross(axis, vector), sine)), scale(axis, dot(axis, vector) * (1 - cosine)))))
}

export const enlargedBy = (factor: number, center: Vec3): Place => around(center, STAYS.basis.map(vector => scale(vector, factor)))

export const movedBy = (by: Vec3, { origin, basis }: Place): Place => ({ origin: add(origin, by), basis })

/** The turn in one change. Its center can move at the same time. */
export interface Turn { angle: number; axis: Vec3; center: Vec3; by: Vec3 }

const mixed = (a: Vec3, b: Vec3, part: number): Vec3 => [a[0] + part * (b[0] - a[0]), a[1] + part * (b[1] - a[1]), a[2] + part * (b[2] - a[2])]

/** The place on the way between two others. A turn goes along a circle, and everything else straight. */
export function placeBetween(a: Place, b: Place, part: number, turn?: Turn): Place {
  if (part <= 0) return a
  if (part >= 1) return b
  const straight = (from: Place, to: Place): Place => ({ origin: mixed(from.origin, to.origin, part), basis: from.basis.map((vector, axis) => mixed(vector, to.basis[axis], part)) })
  if (!turn) return straight(a, b)
  const { angle, axis, center, by } = turn
  // Without its move and its turn, only the growth is left
  const end = compose(turned(-angle, axis, center), movedBy(scale(by, -1), b))
  return movedBy(scale(by, part), compose(turned(part * angle, axis, center), straight(a, end)))
}

/** What lies in the plane of the first two axes stays in it. */
export const isInPlane = ({ origin, basis: [i, j] }: Place) => origin[2] === 0 && i[2] === 0 && j[2] === 0

/** A point at its new place. It has two coordinates as long as it stays in the plane. */
export function atPlace(place: Place, point: Vec, isFlat = point.length === 2 && isInPlane(place)): Vec {
  const [x, y, z] = add(place.origin, applyToDirection(place, [point[0], point[1], point[2] ?? 0]))
  return isFlat ? [x, y] : [x, y, z]
}

/** The same for many points in a flat array. */
export function pointsAtPlace(place: Place, points: Float64Array, dimension: 2 | 3): { points: Float64Array; dimension: 2 | 3 } {
  const { origin, basis: [i, j, k] } = place
  const size = dimension === 2 && isInPlane(place) ? 2 : 3
  const count = points.length / dimension
  const moved = new Float64Array(count * size)
  for (let index = 0; index < count; index++) {
    const [x, y, z] = [points[index * dimension], points[index * dimension + 1], dimension === 3 ? points[index * dimension + 2] : 0]
    for (let axis = 0; axis < size; axis++) moved[index * size + axis] = origin[axis] + x * i[axis] + y * j[axis] + z * k[axis]
  }
  return { points: moved, dimension: size }
}
