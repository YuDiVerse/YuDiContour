import type { Camera } from './camera'
import { add, cross, distance, dot, length, normalize, scale, subtract, type Vec2, type Vec3 } from './vec'

/** Looking around in space: turn around a point, pan, zoom to the pointer, and views from the sides. */

/** Where the camera is and what it looks at. */
export interface Look {
  readonly position: Vec3
  readonly target: Vec3
}

/** The camera never looks exactly along `up`, because then nothing says which way is up on the screen. */
const NEAREST_TO_UP = 1e-4

/** Two directions at right angles to `up`, so that all three are right-handed in this order. */
function groundOf(up: Vec3): [Vec3, Vec3] {
  // x stays x, for z up and for y up
  const first = normalize(Math.abs(up[0]) < 0.9 ? subtract([1, 0, 0], scale(up, up[0])) : subtract([0, 1, 0], scale(up, up[1])))
  return [first, cross(up, first)]
}

/** Turns the camera around its target: `turn` around `up`, and `tilt` upwards, in radians. It stops above and below the target. */
export function orbited({ position, target }: Look, up: Vec3, turn: number, tilt: number): Look {
  const [x, y] = groundOf(up)
  const away = subtract(position, target)
  const size = length(away)
  const height = Math.atan2(dot(away, up), Math.hypot(dot(away, x), dot(away, y)))
  const angle = Math.atan2(dot(away, y), dot(away, x)) + turn
  const most = Math.PI / 2 - NEAREST_TO_UP
  const next = Math.min(most, Math.max(-most, height + tilt))
  const flat = add(scale(x, Math.cos(angle)), scale(y, Math.sin(angle)))
  return { target, position: add(target, add(scale(flat, size * Math.cos(next)), scale(up, size * Math.sin(next)))) }
}

/** The point at a pixel, as deep as the target. */
function besideTarget(target: Vec3, camera: Camera, [x, y]: Vec2): Vec3 {
  const { origin, direction } = camera.ray(x, y)
  const [, , back] = camera.axes
  return add(origin, scale(direction, dot(subtract(target, origin), back) / dot(direction, back)))
}

/** Moves the camera so that what is as deep as the target follows the pointer. */
export function pannedInSpace({ position, target }: Look, camera: Camera, from: Vec2, to: Vec2): Look {
  const way = subtract(besideTarget(target, camera, from), besideTarget(target, camera, to))
  return { position: add(position, way), target: add(target, way) }
}

/** Everything looks `factor` times larger, and the point at the pixel stays there. The distance to the target stays in the limits. */
export function zoomedInSpace({ position, target }: Look, camera: Camera, at: Vec2, factor: number, [least, most]: readonly [number, number]): Look {
  const now = distance(position, target)
  const part = Math.min(most, Math.max(least, now / factor)) / now
  const fixed = besideTarget(target, camera, at)
  const nearer = (point: Vec3) => add(fixed, scale(subtract(point, fixed), part))
  return { position: nearer(position), target: nearer(target) }
}

export type Side = 'top' | 'front' | 'side'

/** The same target and distance from another side. x points to the right from the top and the front. */
export function seenFrom({ position, target }: Look, side: Side, up: Vec3): Look {
  const [x, y] = groundOf(up)
  const from: Vec3 = side === 'side' ? x : side === 'front' ? scale(y, -1) : add(up, scale(y, -NEAREST_TO_UP))
  return { target, position: add(target, scale(normalize(from), distance(position, target))) }
}

/** From the same direction, but so far away that a ball around `center` is just visible. `fov` is the vertical angle in degrees. */
export function fittedTo({ position, target }: Look, center: Vec3, radius: number, fov: number, aspect: number): Look {
  const half = Math.atan(Math.tan((fov * Math.PI) / 360) * Math.min(1, aspect))
  return { target: center, position: add(center, scale(normalize(subtract(position, target)), radius / Math.sin(half))) }
}
