import { compose, reverse, type Affine } from '../math/affine'
import type { Camera } from '../math/camera'
import { rayMesh, rayParallelepiped, rayPlane, type Ray } from '../math/picking'
import { cross, dot, normalize, subtract, type Vec2, type Vec3 } from '../math/vec'
import { floorCorners, inSpace } from './bounds'
import type { Scene } from './scene'
import { isKept } from './moved'
import { floorSize, type SpaceFrame } from './space'

/** What of a frame in space is under the pointer. */

type Scenes = Readonly<Record<string, Scene>>

/** Lines and points are hit this many pixels beside them. */
const NEAR = 5

/** Finds lines and points near a ray. They are seen along it, so that the distance is one in the plane. */
function thinHits(ray: Ray, camera: Camera, { origin, basis }: Affine<Vec3>) {
  const [right] = camera.axes
  const first = normalize(cross(ray.direction, Math.abs(dot(ray.direction, right)) < 0.9 ? right : camera.axes[1]))
  const second = cross(ray.direction, first)
  const start = subtract(origin, ray.origin)
  // The rows of the way from the frame to: beside the ray, above it, along it
  const [x, y, z] = [first, second, ray.direction].map(axis => [dot(axis, start), ...basis.map(vector => dot(axis, vector))])
  const at = (row: number[], a: number, b: number, c: number) => row[0] + row[1] * a + row[2] * b + row[3] * c
  // The size of a pixel grows evenly along the ray, or not at all
  const pixel = (t: number) => 1 / camera.pixelsAt([0, 1, 2].map(axis => ray.origin[axis] + t * ray.direction[axis]) as Vec3)
  const growth = pixel(2) - pixel(1)
  const atStart = pixel(1) - growth
  const isNear = (away: number, t: number, near: number) => t > 0 && away <= near * (atStart + growth * t)

  return {
    /** Where the ray passes a point, or null. */
    point(a: number, b: number, c: number, near: number): number | null {
      const t = at(z, a, b, c)
      return isNear(Math.hypot(at(x, a, b, c), at(y, a, b, c)), t, near) ? t : null
    },
    /** The nearest place where the ray passes one of the lines between these points. */
    lines(points: ArrayLike<number>, from: number, to: number, size: 2 | 3): number | null {
      let nearest = Infinity
      let [px, py, pz] = [0, 0, 0]
      for (let index = from; index < to; index++) {
        const [a, b, c] = [points[index * size], points[index * size + 1], size === 3 ? points[index * size + 2] : 0]
        const [qx, qy, qz] = [at(x, a, b, c), at(y, a, b, c), at(z, a, b, c)]
        if (index > from) {
          const [dx, dy] = [qx - px, qy - py]
          const size2 = dx * dx + dy * dy
          const part = size2 > 0 ? Math.min(1, Math.max(0, -(px * dx + py * dy) / size2)) : 0
          const t = pz + part * (qz - pz)
          if (t < nearest && isNear(Math.hypot(px + part * dx, py + part * dy), t, NEAR)) nearest = t
        }
        ;[px, py, pz] = [qx, qy, qz]
      }
      return nearest < Infinity ? nearest : null
    },
  }
}

export interface Picked {
  /** The id. */
  frame: string
  /** The place of the object in its scene. Null for the frame itself. */
  object: number | null
  /** How far it is along the ray through the point. */
  t: number
}

/**
 * What is at a point of the picture: the nearest thing under the pointer. One sees through a floor, so it only counts when
 * nothing else is there. The root is behind everything.
 */
export function pickInSpace(space: readonly SpaceFrame[], scenes: Scenes, camera: Camera, [x, y]: Vec2): Picked {
  const ray = camera.ray(x, y)
  let picked: Picked = { frame: space[0].frame.id, object: null, t: Infinity }
  let floorOf: string | null = null
  let nearestFloor = Infinity
  for (const one of space) {
    const { frame, parent, toWorld } = one
    const hit = (t: number | null | undefined, object: number | null = null) => {
      if (typeof t === 'number' && t < picked.t) picked = { frame: frame.id, object, t }
    }
    /** How the ray meets what lies there. */
    const meeting = (lies: Affine<Vec3>) => {
      const back = reverse(lies)
      // The same `t`, because the way back keeps parts of a line
      return { lies, thin: thinHits(ray, camera, lies), local: back && { origin: back.point(ray.origin), direction: back.direction(ray.direction) } }
    }
    const [now, still] = [meeting(toWorld), one.still && meeting(one.still)]

    if (parent) {
      const size = floorSize(frame)
      const floor = rayPlane(ray, toWorld.origin, toWorld.basis[0], toWorld.basis[1])
      if (floor && Math.abs(floor.u) <= size && Math.abs(floor.v) <= size && floor.t < nearestFloor) [floorOf, nearestFloor] = [frame.id, floor.t]
      const corners = floorCorners(one)
      hit(now.thin.lines([...corners, corners[0]].flat(), 0, 5, 3))
      for (const end of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) hit(now.thin.lines([0, 0, 0, ...end], 0, 2, 3))
    }
    for (const [index, object] of (scenes[frame.id] ?? []).entries()) {
      const { lies, thin, local } = still && isKept(object) ? still : now
      switch (object.type) {
        case 'vector': hit(thin.lines([...inSpace(object.start), ...inSpace(object.end)], 0, 2, 3), index); break
        case 'points':
          for (let at = 0; at < object.points.length; at += object.dimension) {
            hit(thin.point(object.points[at], object.points[at + 1], object.dimension === 3 ? object.points[at + 2] : 0, Math.max(NEAR, object.size / 2)), index)
          }
          break
        case 'arrows':
          for (let at = 0; at < object.points.length / object.dimension; at += 2) hit(thin.lines(object.points, at, at + 2, object.dimension), index)
          break
        case 'curve': {
          let from = 0
          for (const end of object.ends) {
            hit(thin.lines(object.points, from, end, object.dimension), index)
            from = end
          }
          break
        }
        case 'mesh': if (local) hit(rayMesh(local, object), index); break
        case 'determinant': {
          const [a, b, c] = object.vectors.map(inSpace)
          const shape = compose(lies, { origin: object.origin ? inSpace(object.origin) : [0, 0, 0], basis: [a, b, c ?? cross(a, b)] })
          if (c) hit(rayParallelepiped(ray, shape)?.t, index)
          else {
            const area = rayPlane(ray, shape.origin, shape.basis[0], shape.basis[1])
            if (area && area.u >= 0 && area.u <= 1 && area.v >= 0 && area.v <= 1) hit(area.t, index)
          }
          break
        }
      }
    }
  }
  return picked.t < Infinity || floorOf === null ? picked : { ...picked, frame: floorOf }
}
