import type { Vec, Vec3 } from '../math/vec'
import { inSpace } from './bounds'
import { handlesIn, type Handle } from './grab'
import type { SceneObject } from './scene'

/** Lines from an object in space down to the floor of its frame, and its shadow there. Without them nobody sees where it is. */

const COLOUR = '#808080'

const onFloor = ([x, y]: Vec): Vec3 => [x, y, 0]

/** Of many points only the one in hand has a line. */
export function dropLines(object: SceneObject, handle: Handle | null): SceneObject[] {
  const all = handlesIn(object).filter(({ handle: one }) => object.type !== 'points' || handle === null || one.index === handle.index)
  const high = all.map(({ at }) => inSpace(at)).filter(([, , z]) => Math.abs(z) > 1e-9)
  if (high.length === 0 || high.length > 20) return []
  const lines = high.map(at => [at, onFloor(at)])
  if (object.type === 'vector') lines.push([onFloor(object.start), onFloor(object.end)])
  return [
    { type: 'curve', source: 'drawn', dimension: 3, points: Float64Array.from(lines.flat(2)), ends: Uint32Array.from(lines, (_, index) => 2 * (index + 1)), color: COLOUR },
    { type: 'points', dimension: 3, points: Float64Array.from(high.flatMap(onFloor)), size: 6, color: COLOUR },
  ]
}
