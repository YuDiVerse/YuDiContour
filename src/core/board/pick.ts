import { apply, compose, reverse, type Affine } from '../math/affine'
import type { Camera } from '../math/camera'
import type { Box } from '../math/curve'
import { rayMesh, rayParallelepiped, rayPlane, type Ray } from '../math/picking'
import { boxAround } from '../math/clip'
import { usualRange } from '../math/usualRange'
import { cross, dot, normalize, subtract, type Vec, type Vec2, type Vec3 } from '../math/vec'
import type { Scene, SceneObject } from './scene'
import { floorSize, type SpaceFrame } from './space'

/** What a frame in space shows, for picking with the mouse and for a view that shows all of it. */

type Scenes = Readonly<Record<string, Scene>>

/** Lines and points are hit this many pixels beside them. */
const NEAR = 5

/** The corners of the floor of a frame, in its own coordinates. */
export function floorCorners({ frame }: SpaceFrame): [Vec3, Vec3, Vec3, Vec3] {
  const size = floorSize(frame)
  return [[-size, -size, 0], [size, -size, 0], [size, size, 0], [-size, size, 0]]
}

const inSpace = (point: Vec): Vec3 => [point[0], point[1], point[2] ?? 0]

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

/**
 * The id of the frame at a point of the picture: the one with the nearest thing under the pointer. One sees through a floor, so it
 * only counts when nothing else is there. The root is behind everything.
 */
export function pickFrame(space: readonly SpaceFrame[], scenes: Scenes, camera: Camera, [x, y]: Vec2): string {
  const ray = camera.ray(x, y)
  let picked = space[0].frame.id
  let nearest = Infinity
  let floorOf: string | null = null
  let nearestFloor = Infinity
  for (const one of space) {
    const { frame, parent, toWorld } = one
    const hit = (t: number | null | undefined) => {
      if (typeof t === 'number' && t < nearest) [picked, nearest] = [frame.id, t]
    }
    const thin = thinHits(ray, camera, toWorld)
    const back = reverse(toWorld)
    // The same `t`, because the way back keeps parts of a line
    const local = back && { origin: back.point(ray.origin), direction: back.direction(ray.direction) }

    if (parent) {
      const size = floorSize(frame)
      const floor = rayPlane(ray, toWorld.origin, toWorld.basis[0], toWorld.basis[1])
      if (floor && Math.abs(floor.u) <= size && Math.abs(floor.v) <= size && floor.t < nearestFloor) [floorOf, nearestFloor] = [frame.id, floor.t]
      const corners = floorCorners(one)
      hit(thin.lines([...corners, corners[0]].flat(), 0, 5, 3))
      for (const end of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) hit(thin.lines([0, 0, 0, ...end], 0, 2, 3))
    }
    for (const object of scenes[frame.id] ?? []) {
      switch (object.type) {
        case 'vector': hit(thin.lines([...inSpace(object.start), ...inSpace(object.end)], 0, 2, 3)); break
        case 'points':
          for (let at = 0; at < object.points.length; at += object.dimension) {
            hit(thin.point(object.points[at], object.points[at + 1], object.dimension === 3 ? object.points[at + 2] : 0, Math.max(NEAR, object.size / 2)))
          }
          break
        case 'arrows':
          for (let at = 0; at < object.points.length / object.dimension; at += 2) hit(thin.lines(object.points, at, at + 2, object.dimension))
          break
        case 'curve': {
          let from = 0
          for (const end of object.ends) {
            hit(thin.lines(object.points, from, end, object.dimension))
            from = end
          }
          break
        }
        case 'mesh': if (local) hit(rayMesh(local, object)); break
        case 'determinant': {
          const [a, b, c] = object.vectors.map(inSpace)
          const shape = compose(toWorld, { origin: [0, 0, 0], basis: [a, b, c ?? cross(a, b)] })
          if (c) hit(rayParallelepiped(ray, shape)?.t)
          else {
            const area = rayPlane(ray, shape.origin, shape.basis[0], shape.basis[1])
            if (area && area.u >= 0 && area.u <= 1 && area.v >= 0 && area.v <= 1) hit(area.t)
          }
          break
        }
      }
    }
  }
  return nearest < Infinity ? picked : floorOf ?? picked
}

/** Points around an object, in the coordinates of its frame. What goes to a pole counts as far as it is usual, and what has no end does not count. */
function outlineOf(object: SceneObject): Vec3[] {
  const around = (values: Float64Array, size: 2 | 3): Vec3[] => {
    const ranges = [0, 1, 2].map(axis => (axis < size ? usualRange(values, axis, size) : [0, 0] as const))
    const [x, y, z] = ranges
    return x && y && z ? x.flatMap(a => y.flatMap(b => z.map((c): Vec3 => [a, b, c]))) : []
  }
  if ('endless' in object && object.endless) return []
  switch (object.type) {
    case 'vector': return [inSpace(object.start), inSpace(object.end)]
    case 'formula': case 'text': return object.position ? [inSpace(object.position)] : []
    case 'points': case 'arrows': case 'curve': return around(object.points, object.dimension)
    case 'area': return around(object.points, 2)
    case 'cells': {
      const { corner: [x, y], size: [width, height] } = object
      return [[x, y, 0], [x + width, y + height, 0]]
    }
    case 'legend': case 'grid': return []
    case 'mesh': return around(object.positions, 3)
    case 'determinant': return object.vectors.map(inSpace).reduce<Vec3[]>(
      (corners, [x, y, z]) => corners.flatMap((corner): Vec3[] => [corner, [corner[0] + x, corner[1] + y, corner[2] + z]]), [[0, 0, 0]])
  }
}

/** Curves of functions go as far as one sees, so they do not say where something is. */
const isAsSeen = (object: SceneObject) => object.type === 'curve' && (object.source === 'plot' || object.source === 'plot_implicit')

/** The box around what lies at a place of its own in a frame in the plane, or null when nothing does. `hasMore`: there is also something that goes on. */
export function contentOf(scene: Scene): { box: Box<Vec2> | null; hasMore: boolean } {
  const points = scene.filter(object => !isAsSeen(object)).flatMap(outlineOf).map(([x, y]): Vec2 => [x, y])
  return { box: points.length > 0 ? boxAround(points) : null, hasMore: scene.some(object => isAsSeen(object) || ('endless' in object && object.endless)) }
}

/** The box around everything in a space, or null when nothing is there. */
export function boundsOf(space: readonly SpaceFrame[], scenes: Scenes): Box<Vec3> | null {
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (const one of space) {
    const points = (scenes[one.frame.id] ?? []).flatMap(outlineOf)
    for (const point of one.parent ? [...floorCorners(one), ...points] : points) {
      apply(one.toWorld, point).forEach((value, axis) => {
        min[axis] = Math.min(min[axis], value)
        max[axis] = Math.max(max[axis], value)
      })
    }
  }
  return min[0] <= max[0] ? { min, max } : null
}
