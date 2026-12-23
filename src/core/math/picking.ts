import { reverse, type Affine } from './affine'
import { add, cross, distance, dot, length, scale, subtract, type Vec3 } from './vec'

export interface Ray {
  readonly origin: Vec3
  readonly direction: Vec3
}

/** Where a ray meets something. `t` counts in lengths of the direction, so smaller is nearer. */
export interface Hit {
  readonly t: number
  readonly point: Vec3
}

/** Angles below this, in radians, count as parallel. */
const PARALLEL = 1e-12

const pointAt = ({ origin, direction }: Ray, t: number) => add(origin, scale(direction, t))

/**
 * Ray against the plane through `origin` with the directions `u` and `v`. They do not need to be
 * perpendicular. `u` and `v` in the result are the coordinates of the hit: `point = origin + u·U + v·V`.
 */
export function rayPlane(ray: Ray, origin: Vec3, u: Vec3, v: Vec3): (Hit & { u: number; v: number }) | null {
  const normal = cross(u, v)
  const slope = dot(ray.direction, normal)
  if (!(Math.abs(slope) > PARALLEL * length(ray.direction) * length(normal))) return null
  const t = dot(subtract(origin, ray.origin), normal) / slope
  if (t < 0) return null
  const point = pointAt(ray, t)
  const coordinates = reverse({ origin, basis: [u, v, normal] })?.point(point)
  return coordinates ? { t, point, u: coordinates[0], v: coordinates[1] } : null
}

/** Ray against a triangle, from both sides (Möller and Trumbore). The border belongs to it. */
export function rayTriangle(ray: Ray, a: Vec3, b: Vec3, c: Vec3): Hit | null {
  const ab = subtract(b, a)
  const ac = subtract(c, a)
  const p = cross(ray.direction, ac)
  const determinant = dot(ab, p)
  const size = length(cross(ab, ac)) * length(ray.direction)
  if (!(Math.abs(determinant) > PARALLEL * size)) return null
  const offset = subtract(ray.origin, a)
  const u = dot(offset, p) / determinant
  const q = cross(offset, ab)
  const v = dot(ray.direction, q) / determinant
  // Rounding must not open a gap between two triangles that share an edge
  if (u < -PARALLEL || v < -PARALLEL || u + v > 1 + PARALLEL) return null
  const t = dot(ac, q) / determinant
  return t < 0 ? null : { t, point: pointAt(ray, t) }
}

/** The nearest approach of a ray and a line: `point + s·direction` is the nearest point of the line. */
export interface Approach extends Hit {
  readonly s: number
  readonly distance: number
}

function approach(ray: Ray, start: Vec3, direction: Vec3, from: number, to: number): Approach {
  const offset = subtract(ray.origin, start)
  const rr = dot(ray.direction, ray.direction)
  const ll = dot(direction, direction)
  const rl = dot(ray.direction, direction)
  const nearestOnRay = (s: number) => Math.max(0, (s * rl - dot(offset, ray.direction)) / rr)
  const nearestOnLine = (t: number) => (ll > 0 ? Math.min(to, Math.max(from, (dot(offset, direction) + t * rl) / ll)) : 0)

  // |r × l|² tells how far the two are from parallel. Parallel lines have the same distance everywhere
  const across = cross(ray.direction, direction)
  const area = dot(across, across)
  const free = area > PARALLEL * PARALLEL * rr * ll
    ? dot(cross(direction, offset), across) / area
    : 0
  // First the best point of the ray, then the best point of the line for it, then the ray again,
  // because one of the two may have been stopped at an end
  const s = nearestOnLine(Math.max(0, free))
  const t = nearestOnRay(s)
  const point = pointAt(ray, t)
  const bestS = nearestOnLine(t)
  return { t, point, s: bestS, distance: distance(point, add(start, scale(direction, bestS))) }
}

export const rayLine = (ray: Ray, point: Vec3, direction: Vec3) => approach(ray, point, direction, -Infinity, Infinity)

/** Ray against the segment from `a` (s = 0) to `b` (s = 1). The caller decides which distance is a hit. */
export const raySegment = (ray: Ray, a: Vec3, b: Vec3) => approach(ray, a, subtract(b, a), 0, 1)

/**
 * Ray against a parallelepiped: the image of the unit cube under `box`. It tests the real shape and
 * not a box around it. When the ray starts inside, the hit is where it leaves.
 */
export function rayParallelepiped(ray: Ray, box: Affine<Vec3>): Hit | null {
  const back = reverse(box)
  if (!back) return null
  const start = back.point(ray.origin)
  const direction = back.direction(ray.direction)
  let enter = -Infinity
  let leave = Infinity
  for (let axis = 0; axis < 3; axis++) {
    if (direction[axis] === 0) {
      if (start[axis] < 0 || start[axis] > 1) return null
      continue
    }
    const t0 = -start[axis] / direction[axis]
    const t1 = (1 - start[axis]) / direction[axis]
    enter = Math.max(enter, Math.min(t0, t1))
    leave = Math.min(leave, Math.max(t0, t1))
  }
  if (leave < 0 || enter > leave) return null
  const t = enter >= 0 ? enter : leave
  return { t, point: pointAt(ray, t) }
}
