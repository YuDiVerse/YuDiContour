import { apply, reverse, type Affine } from '../math/affine'
import { rayLine, rayPlane, type Ray } from '../math/picking'
import { niceStep, snapToStep } from '../math/ticks'
import { add, cross, dot, length, scale, subtract, type Vec3 } from '../math/vec'
import { newFrame } from './create'
import type { Frame } from './schema'

/**
 * A 3D frame that the user is drawing inside another one: first its origin on a plane, then the ends of
 * its base vectors i and j on the same plane, then k away from it. Everything is in the coordinates of
 * the parent, and each point is on a step of the grid.
 */

export const PLANES = ['xy', 'xz', 'yz'] as const
export type Plane = typeof PLANES[number]

export interface Draft {
  parentId: string
  plane: Plane
  /** The origin and the ends of i, j and k, as far as the user chose them. */
  points: readonly Vec3[]
  /** Where the next one would be now. */
  next: Vec3 | null
}

/** The two axes in the plane and the one that leaves it. */
const AXES: Record<Plane, readonly [number, number, number]> = { xy: [0, 1, 2], xz: [0, 2, 1], yz: [1, 2, 0] }
const unit = (axis: number) => [0, 1, 2].map(one => (one === axis ? 1 : 0)) as Vec3

export const planeAxes = (plane: Plane): readonly [Vec3, Vec3, Vec3] => {
  const [u, v, away] = AXES[plane]
  return [unit(u), unit(v), unit(away)]
}

export const startDraft = (parentId: string, plane: Plane): Draft => ({ parentId, plane, points: [], next: null })

/**
 * The point that a line of sight means, or null when it does not meet the plane. `pixelsAt` says how large
 * a unit of the space is on the screen at a point.
 */
export function draftPoint({ plane, points }: Draft, ray: Ray, toWorld: Affine<Vec3>, pixelsAt: (point: Vec3) => number, gridStep: number, snapPixels: number): Vec3 | null {
  const [u, v, away] = AXES[plane]
  const { basis } = toWorld
  const start: Vec3 = points[0] ?? [0, 0, 0]
  const origin = apply(toWorld, start)
  const point = [...start] as Vec3
  /** Moves the point along some axes. The step is the one for the place under the pointer. */
  const moved = (ways: readonly (readonly [axis: number, by: number])[]) => {
    const pixels = pixelsAt(ways.reduce((at, [axis, by]) => add(at, scale(basis[axis], by)), origin))
    // The place is not in front of the camera
    if (!(pixels > 0 && Number.isFinite(pixels))) return null
    for (const [axis, by] of ways) point[axis] = snapToStep(start[axis] + by, niceStep(snapPixels / (pixels * length(basis[axis])), gridStep))
    return point
  }
  if (points.length === 3) return moved([[away, rayLine(ray, origin, basis[away]).s]])
  const hit = rayPlane(ray, origin, basis[u], basis[v])
  return hit && moved([[u, hit.u], [v, hit.v]])
}

/** Why the draft cannot have this point next, or null. */
export function problemWith({ points }: Draft, point: Vec3): string | null {
  const [origin, i] = points
  if (!origin) return null
  const vector = subtract(point, origin)
  if (length(vector) === 0) return 'A base vector needs a length. Choose another point than the origin.'
  if (points.length === 2) {
    const first = subtract(i, origin)
    if (length(cross(first, vector)) <= 1e-9 * length(first) * length(vector)) return 'i and j must not lie on one line. Choose a point beside i.'
  }
  return null
}

/** The base vectors, with usual ones in the place of those that the user did not choose. Always right-handed when k is a usual one. */
export function draftBasis({ plane, points: [origin, ...ends] }: Draft): [Vec3, Vec3, Vec3] {
  const [u, v, away] = planeAxes(plane)
  const i = ends[0] ? subtract(ends[0], origin) : u
  // Without a choice j is as long as i, and at a right angle to it in the coordinates of the parent
  const j = ends[1] ? subtract(ends[1], origin) : scale(cross(away, i), dot(cross(away, u), v))
  const k = ends[2] ? subtract(ends[2], origin) : scale(away, dot(cross(i, j), away) < 0 ? -1 : 1)
  return [i, j, k]
}

/** The frame that the points describe, as soon as there is an origin. */
export function frameFromDraft(draft: Draft, id: string): Frame | null {
  const [origin] = draft.points
  if (!origin) return null
  return newFrame({
    id, parentId: draft.parentId, mode: '3d', origin, basis: draftBasis(draft),
    bounds: { x: origin[0] - 5, y: origin[1] - 5, width: 10, height: 10 },
  })
}

/** The next point is at `next`. */
export const withPoint = (draft: Draft, point: Vec3): Draft => ({ ...draft, points: [...draft.points, point], next: null })

/** Everything that the picture shows: the points, and the one under the pointer. */
export const shownPoints = ({ points, next }: Draft): readonly Vec3[] => (next ? [...points, next] : points)

/** From the origin of the draft, or the one of the parent, along the plane. */
export const planePlace = ({ plane, points }: Draft): { center: Vec3; axes: readonly [Vec3, Vec3, Vec3] } =>
  ({ center: points[0] ?? [0, 0, 0], axes: planeAxes(plane) })

export const onPlane = (center: Vec3, u: Vec3, v: Vec3, a: number, b: number): Vec3 => add(center, add(scale(u, a), scale(v, b)))

/** True when the parent has coordinates to draw in. */
export const canDrawIn = (toWorld: Affine<Vec3>) => reverse(toWorld) !== null
