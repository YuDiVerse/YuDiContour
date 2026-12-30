import { apply, type Affine } from '../math/affine'
import { rayLine, rayPlane, type Ray } from '../math/picking'
import { niceStep, snapToStep } from '../math/ticks'
import { add, cross, length, scale, subtract, type Vec3 } from '../math/vec'
import { AXES, type Draft } from './draft'

/** Where the pointer means the next point of a frame that the user draws in space. Nobody needs it for the first picture. */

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
