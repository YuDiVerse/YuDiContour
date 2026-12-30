import type { Part } from '../code/movable'
import { apply, type Affine } from '../math/affine'
import { isInPolygon } from '../math/clip'
import type { Camera } from '../math/camera'
import type { Box } from '../math/curve'
import { distance, dot, subtract, type Vec, type Vec2 } from '../math/vec'
import { cornersOfArea, inSpace } from './bounds'
import { placeFor } from './layout'
import { pickInSpace } from './pick'
import { placeInSpace, type SpaceFrame } from './space'
import type { Scene, SceneObject, TextObject } from './scene'

/** Which object of a frame is under the pointer, and which point of it one takes hold of. */

export interface Handle { readonly part: Part; readonly index: number }

export interface Grabbed {
  /** The place of the object in the scene. */
  index: number
  /** Null for the rest of the object, such as the line of an arrow. */
  handle: Handle | null
}

/** The points of an object that can be moved, in its frame. The one that is moved most often comes first. */
export function handlesIn(object: SceneObject): { handle: Handle; at: Vec }[] {
  switch (object.type) {
    case 'vector': return [{ handle: { part: 'tip', index: 0 }, at: object.end }, { handle: { part: 'start', index: 0 }, at: object.start }]
    case 'points': return Array.from({ length: object.points.length / object.dimension }, (_, index) =>
      ({ handle: { part: 'point', index }, at: [...object.points.subarray(index * object.dimension, (index + 1) * object.dimension)] as Vec }))
    case 'determinant': return object.vectors.map((vector, index) => ({ handle: { part: 'column', index }, at: vector.map((value, axis) => value + (object.origin?.[axis] ?? 0)) as unknown as Vec }))
    case 'formula': case 'text': return object.position ? [{ handle: { part: 'place', index: 0 }, at: object.position }] : []
    default: return []
  }
}

/** Nobody wrote the numbers of a large cloud by hand, so the code cannot move its points. */
const MOST_POINTS = 2000
export const isCloud = (object: SceneObject): boolean => object.type === 'points' && object.points.length > MOST_POINTS * object.dimension

/** From a point to a line between two others. */
export function distanceToSegment(point: Vec2, a: Vec2, b: Vec2): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const size = dx * dx + dy * dy
  const part = size > 0 ? Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / size)) : 0
  return distance(point, [a[0] + part * dx, a[1] + part * dy])
}

const isInBox = ([x, y]: Vec2, { min, max }: Box<Vec2>, by: number) => x >= min[0] - by && x <= max[0] + by && y >= min[1] - by && y <= max[1] + by

/**
 * Points come before lines, and lines before areas, because one can take hold of an area everywhere else. Among equals the nearest one
 * is taken, and on the same place the one that lies on top. `near` is the reach in pixels, and `boxOf` says where a text stands.
 * `onlyHandles` leaves curves out, which only a click has to find.
 */
export function objectAt(scene: Scene, now: Affine<Vec2>, point: Vec2, near: number, boxOf: (object: TextObject) => Box<Vec2> | undefined, onlyHandles = false, still: Affine<Vec2> | null = null): Grabbed | null {
  let toScreen = now
  const onScreen = ([x, y]: Vec | readonly number[]) => apply(toScreen, [x, y])
  let best: (Grabbed & { rank: number; away: number }) | null = null
  const take = (index: number, handle: Handle | null, rank: number, away: number) => {
    if (away <= near && (!best || rank < best.rank || (rank === best.rank && away <= best.away))) best = { index, handle, rank, away }
  }
  let { origin: [left, top], basis: [i, j] } = toScreen
  /** Without an object for each point, because curves have many. `from` and `to` count points. */
  const alongLines = (index: number, points: Float64Array, size: number, from: number, to: number) => {
    let least = Infinity
    let [px, py] = [NaN, NaN]
    for (let at = from; at < to; at++) {
      const [u, v] = [points[at * size], points[at * size + 1]]
      const x = left + u * i[0] + v * j[0] - point[0]
      const y = top + u * i[1] + v * j[1] - point[1]
      const [dx, dy] = [x - px, y - py]
      const long = dx * dx + dy * dy
      const part = long > 0 ? Math.min(1, Math.max(0, -(px * dx + py * dy) / long)) : 0
      const away = Math.hypot(px + part * dx, py + part * dy)
      if (away < least) least = away
      ;[px, py] = [x, y]
    }
    take(index, null, 1, least)
  }
  scene.forEach((object, index) => {
    if (onlyHandles && (object.type === 'curve' || object.type === 'arrows' || isCloud(object))) return
    if (still) ({ origin: [left, top], basis: [i, j] } = toScreen = placeFor({ toScreen: now, still }, object))
    switch (object.type) {
      case 'vector':
        // The tip of a short arrow has priority over its start
        handlesIn(object).forEach(({ handle, at }) => take(index, handle, 0, distance(onScreen(at), point) + (handle.part === 'start' ? 1 : 0)))
        take(index, null, 1, distanceToSegment(point, onScreen(object.start), onScreen(object.end)))
        break
      case 'points': {
        const { points, dimension } = object
        if (isCloud(object)) {
          let least = Infinity
          for (let at = 0; at < points.length; at += dimension) {
            const [u, v] = [points[at], points[at + 1]]
            least = Math.min(least, Math.hypot(left + u * i[0] + v * j[0] - point[0], top + u * i[1] + v * j[1] - point[1]))
          }
          take(index, null, 0, least)
          break
        }
        for (let at = 0; at < points.length / dimension; at++) take(index, { part: 'point', index: at }, 0, distance(onScreen([points[at * dimension], points[at * dimension + 1]]), point))
        break
      }
      case 'determinant': {
        handlesIn(object).forEach(({ handle, at }) => take(index, handle, 0, distance(onScreen(at), point)))
        if (object.dimension === 2 && isInPolygon(point, cornersOfArea(object).map(onScreen))) take(index, null, 2, 0)
        break
      }
      case 'formula': case 'text': {
        const box = boxOf(object)
        if (box && isInBox(point, box, 0)) take(index, object.position ? { part: 'place', index: 0 } : null, 0.5, 0)
        break
      }
      case 'curve': {
        let from = 0
        for (const end of object.ends) {
          alongLines(index, object.points, object.dimension, from, end)
          from = end
        }
        break
      }
      case 'arrows': for (let at = 0; at < object.points.length / object.dimension; at += 2) alongLines(index, object.points, object.dimension, at, at + 2)
    }
  })
  return best && { index: (best as Grabbed).index, handle: (best as Grabbed).handle }
}

/** Whatever is this much nearer hides what is behind it. A point on a surface is not behind it. */
const BEHIND = 0.99

/**
 * The same for the frames of a picture in space, without what has no point that one can take hold of. `boxOf` gives a box in the
 * picture. With `onlyHandles` it does not look whether a surface is in front, which takes too long for every move of the pointer.
 */
export function objectInSpace(space: readonly SpaceFrame[], scenes: Readonly<Record<string, Scene>>, camera: Camera, point: Vec2, near: number, boxOf: (object: TextObject) => Box<Vec2> | undefined, onlyHandles = false): { frame: SpaceFrame; grabbed: Grabbed } | null {
  const ray = camera.ray(...point)
  let best: { frame: SpaceFrame; grabbed: Grabbed; rank: number; away: number; t: number } | null = null
  for (const frame of space) {
    let lies = frame.toWorld
    const take = (grabbed: Grabbed, rank: number, away: number, place: Vec) => {
      if (!(away <= near)) return
      const t = dot(subtract(apply(lies, inSpace(place)), ray.origin), ray.direction) / dot(ray.direction, ray.direction)
      // On the same place of the screen the nearer one wins
      if (!best || rank < best.rank || (rank === best.rank && (away < best.away - 1 || (away <= best.away + 1 && t < best.t)))) best = { frame, grabbed, rank, away, t }
    }
    const seen = (place: Vec): Vec2 => {
      const at = camera.project(apply(lies, inSpace(place)))
      return at ? [at.x, at.y] : [NaN, NaN]
    }
    scenes[frame.frame.id]?.forEach((object, index) => {
      lies = placeInSpace(frame, object)
      if (object.type === 'formula' || object.type === 'text') {
        const box = object.position && boxOf(object)
        if (box && isInBox(point, box, 0)) take({ index, handle: { part: 'place', index: 0 } }, 0.5, 0, object.position!)
        return
      }
      if (isCloud(object)) return
      for (const { handle, at } of handlesIn(object)) take({ index, handle }, 0, distance(seen(at), point) + (handle.part === 'start' ? 1 : 0), at)
      if (object.type === 'vector') take({ index, handle: null }, 1, distanceToSegment(point, seen(object.start), seen(object.end)), object.start)
    })
  }
  const found = best as { frame: SpaceFrame; grabbed: Grabbed; t: number } | null
  if (!found || onlyHandles) return found
  const front = pickInSpace(space, scenes, camera, point)
  const hides = front.object !== null && front.t < BEHIND * found.t ? scenes[front.frame][front.object] : null
  return hides?.type === 'mesh' && (hides.color?.length ?? 7) === 7 ? null : found
}

/** The object with one of its points at another place in its frame. */
export function withHandleAt(object: SceneObject, { part, index }: Handle, at: Vec): SceneObject {
  switch (object.type) {
    case 'vector': return part === 'tip' ? { ...object, end: at } : { ...object, start: at }
    case 'points': {
      const points = object.points.slice()
      points.set(at.slice(0, object.dimension), index * object.dimension)
      return { ...object, points }
    }
    case 'determinant': {
      const vectors = object.vectors.map((vector, column) => (column === index ? at : vector))
      return { ...object, vectors }
    }
    case 'formula': case 'text': return { ...object, position: at }
    default: return object
  }
}
