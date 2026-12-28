import { apply } from '../math/affine'
import type { Box } from '../math/curve'
import { boxAround } from '../math/clip'
import { usualRange } from '../math/usualRange'
import type { Vec, Vec2, Vec3 } from '../math/vec'
import type { DeterminantObject, Scene, SceneObject } from './scene'
import { floorSize, placeInSpace, type SpaceFrame } from './space'

/** How far what a frame shows reaches, for a view that shows all of it. */

type Scenes = Readonly<Record<string, Scene>>

/** The corners of the floor of a frame, in its own coordinates. */
export function floorCorners({ frame }: SpaceFrame): [Vec3, Vec3, Vec3, Vec3] {
  const size = floorSize(frame)
  return [[-size, -size, 0], [size, -size, 0], [size, size, 0], [-size, size, 0]]
}

export const inSpace = (point: Vec): Vec3 => [point[0], point[1], point[2] ?? 0]

/** Points around an object, in the coordinates of its frame. What goes to a pole counts as far as it is usual, and what has no end does not count. */
export function outlineOf(object: SceneObject): Vec3[] {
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
      (corners, [x, y, z]) => corners.flatMap((corner): Vec3[] => [corner, [corner[0] + x, corner[1] + y, corner[2] + z]]), [object.origin ? inSpace(object.origin) : [0, 0, 0]])
  }
}

/** The corners of an area between two vectors, in order. */
export function cornersOfArea({ origin, vectors: [a, b] }: DeterminantObject): Vec2[] {
  const [x, y] = origin ?? [0, 0]
  return [[x, y], [x + a[0], y + a[1]], [x + a[0] + b[0], y + a[1] + b[1]], [x + b[0], y + b[1]]]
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
    const points = (scenes[one.frame.id] ?? []).flatMap(object => outlineOf(object).map(point => apply(placeInSpace(one, object), point)))
    for (const point of one.parent ? [...floorCorners(one).map(corner => apply(one.toWorld, corner)), ...points] : points) {
      point.forEach((value, axis) => {
        min[axis] = Math.min(min[axis], value)
        max[axis] = Math.max(max[axis], value)
      })
    }
  }
  return min[0] <= max[0] ? { min, max } : null
}

/** The numbers of one arrow, which count from its start, of one point or of a text at a point. Null for everything else. */
export function numbersOf(object: SceneObject): readonly number[] | null {
  switch (object.type) {
    case 'vector': return object.end.map((value, axis) => value - (object.start[axis] ?? 0))
    case 'points': return object.points.length === object.dimension ? [...object.points] : null
    case 'text': case 'formula': return object.position ?? null
    default: return null
  }
}
