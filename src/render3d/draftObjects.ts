import type { Object3D } from 'three'
import { draftBasis, onPlane, planePlace, shownPoints, withPoint, type Draft } from '../core/board/draft'
import type { SpaceFrame } from '../core/board/space'
import { add, scale, type Vec3 } from '../core/math/vec'
import type { Colours } from '../render2d/colours'
import { curveMaterial } from './materials'
import { arrows, dots, floorObject, segments, setFloor } from './objects'

/** The plane goes this many steps to each side. */
const PLANE_STEPS = 5

/** What the user sees while drawing a frame: the plane, the origin and the base vectors so far. */
export function draftObjects(draft: Draft, frames: readonly SpaceFrame[], colours: Colours): Object3D[] {
  const parent = frames.find(({ frame }) => frame.id === draft.parentId)
  if (!parent) return []
  const { toWorld, frame: { gridStep } } = parent
  const { center, axes: [u, v] } = planePlace(draft)
  const size = PLANE_STEPS * Math.max(1, gridStep)
  const floor = floorObject(colours.primary)
  setFloor(floor, { toWorld, center, u: scale(u, size), v: scale(v, size), step: gridStep })
  const corners = [[-size, -size], [size, -size], [size, size], [-size, size]].map(([a, b]) => onPlane(center, u, v, a, b))
  const objects: Object3D[] = [floor, segments(corners.map((from, index) => ({ from, to: corners[(index + 1) % 4], colour: colours.primary })), toWorld)]

  const points = shownPoints(draft)
  const [origin] = points
  if (!origin) return objects
  const base = draftBasis(draft.next ? withPoint(draft, draft.next) : draft)
  const colour = [colours.baseI, colours.baseJ, colours.baseK]
  const chosen = base.slice(0, points.length - 1).map((vector, axis) => ({ start: origin, end: add(origin, vector), colour: colour[axis], width: 3 }))
    .filter(({ start, end }) => start.some((value, axis) => value !== end[axis]))
  if (chosen.length > 0) objects.push(...arrows(chosen, toWorld))
  objects.push(dots([{ points: Float64Array.from(origin), dimension: 3, size: 9, colour: colours.primary }], toWorld))
  if (points.length === 4) {
    // The line that k moves on
    const [, , away] = planePlace(draft).axes
    const line = (part: number): Vec3 => add(origin, scale(away, part * size))
    objects.push(segments([{ from: line(-1), to: line(1), colour: `${colours.baseK}80` }], toWorld, curveMaterial))
  }
  return objects
}
