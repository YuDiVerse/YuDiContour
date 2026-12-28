import { applyToDirection } from '../math/affine'
import { orbited, type Look } from '../math/orbit'
import { placeBetween, STAYS, type Place, type Turn } from '../math/place'
import { add, distance, mix, scale, subtract, type Vec3 } from '../math/vec'
import { eased } from './ease'
import { LIMITS } from './limits'
import type { ShownFrame } from './moved'
import type { Camera, Frame, View } from './schema'
import { upVector, type UpAxis } from './space'
import type { ShownCoordinates } from './coordinates'
import type { GridObject, Scene } from './scene'
import type { Ease, FrameTracks, LookState, SpaceState } from './timeline'

/**
 * What an animation does with the frame itself: it moves the space with everything in it, and it changes how one looks at it.
 * Both only depend on the moment, like the picture in `film.ts`.
 */

/** The state before a moment, the one after it when it is on its way there, and how far it is. */
function momentIn<T extends { at: number; way?: { from: number; ease: Ease } }>(track: readonly T[], time: number): { before: T; after?: T; part: number } {
  let index = 0
  while (index + 1 < track.length && track[index + 1].at <= time) index++
  const [before, after] = [track[index], track[index + 1] as T | undefined]
  if (!after?.way || time <= after.way.from) return { before, part: 0 }
  return { before, after, part: eased((time - after.way.from) / (after.at - after.way.from), after.way.ease) }
}

const placeOf = ({ basis }: SpaceState): Place => ({ origin: [0, 0, 0], basis })

/** Where the base vectors are at a moment. A turn is a turn all the way, and the rest of a matrix stretches meanwhile. */
export function spaceAt(track: readonly SpaceState[] | undefined, time: number): Place {
  if (!track) return STAYS
  const { before, after, part } = momentIn(track, time)
  if (!after) return placeOf(before)
  const { turn } = after.way!
  const whole: Turn | undefined = turn && { ...turn, center: [0, 0, 0], by: [0, 0, 0] }
  return placeBetween(placeOf(before), placeOf(after), part, whole)
}

/** How one looks at a frame, seen from how the user does. */
export type Glance = Pick<LookState, 'by' | 'zoom' | 'turn' | 'tilt'>
const AS_IT_IS: Glance = { by: [0, 0, 0], zoom: 1, turn: 0, tilt: 0 }

/** The zoom grows by the same factor in each moment, and the middle follows it. So a point that stays where it is does not swing. */
export function glanceAt(track: readonly LookState[] | undefined, time: number): Glance {
  if (!track) return AS_IT_IS
  const { before, after, part } = momentIn(track, time)
  if (!after) return before
  const ratio = after.zoom / before.zoom
  const way = Math.abs(ratio - 1) < 1e-6 ? part : (1 - ratio ** -part) / (1 - 1 / ratio)
  const between = (a: number, b: number) => a + part * (b - a)
  return { by: mix(before.by, after.by, way), zoom: before.zoom * ratio ** part, turn: between(before.turn, after.turn), tilt: between(before.tilt, after.tilt) }
}

const inside = (value: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, value))

/** The view with what the animation does to it. */
export const viewWith = ({ x, y, zoom }: View, { by, zoom: factor }: Glance, limits: readonly [number, number] = LIMITS.frameZoom): View =>
  ({ x: x + by[0], y: y + by[1], zoom: inside(zoom * factor, limits) })

/** The view that the user has, when this one is on the screen. */
export const viewWithout = (view: View, { by, zoom }: Glance, limits?: readonly [number, number]): View => viewWith(view, { ...AS_IT_IS, by: scale(by, -1), zoom: 1 / zoom }, limits)

/** `basis` are the base vectors of the frame, because `by` is in its coordinates. */
export function cameraWith(camera: Camera, basis: Frame['basis'], { by, zoom, turn, tilt }: Glance, up: UpAxis): Camera {
  const look = { position: camera.position, target: camera.target } as Look
  const { position, target } = turn !== 0 || tilt !== 0 ? orbited(look, upVector(up), turn, tilt) : look
  const now = distance(position, target)
  const middle = add(target, applyToDirection({ origin: [0, 0, 0], basis: basis as Vec3[] }, by))
  return { ...camera, target: middle, position: add(middle, scale(subtract(position, target), inside(now / zoom, LIMITS.cameraDistance) / now)) }
}

export const cameraWithout = (camera: Camera, basis: Frame['basis'], { by, zoom, turn, tilt }: Glance, up: UpAxis): Camera =>
  cameraWith(camera, basis, { by: scale(by, -1), zoom: 1 / zoom, turn: -turn, tilt: -tilt }, up)

/** A frame as it is at a moment. The same one when nothing happens to it. */
export function frameAt({ space, look }: FrameTracks, time: number, frame: Frame, up: UpAxis): ShownFrame {
  const glance = glanceAt(look, time)
  return {
    ...frame, ...(space && { moved: spaceAt(space, time) }),
    ...(look && (frame.mode === '2d' ? { view: viewWith(frame.view, glance) } : { camera: cameraWith(frame.camera, frame.basis, glance, up) })),
  }
}

// Axes that bend

/** From 0 for straight axes to 1 for the shape of the coordinates. */
export function bendAt(states: NonNullable<FrameTracks['bend']>['states'], time: number): number {
  const { before, after, part } = momentIn(states, time)
  return after ? before.bend + part * (after.bend - before.bend) : before.bend
}

/** What the numbers of the frame mean at a moment. */
export function coordinatesAt({ states, straight }: NonNullable<FrameTracks['bend']>, time: number, coordinates: ShownCoordinates): ShownCoordinates {
  const bend = bendAt(states, time)
  const { straight: _, bend: _part, ...shape } = coordinates
  return bend >= 1 ? shape : { ...shape, straight: { shift: [...straight.shift], scale: [...straight.scale] }, ...(bend > 0 && { bend }) }
}

/** The grid of an own mapping at a moment. Its lines have the same number of points each time, as long as the mapping has no breaks. */
export function gridAt({ states, grids = [] }: NonNullable<FrameTracks['bend']>, time: number, scene: Scene): GridObject | null {
  if (grids.length === 0) return null
  const place = bendAt(states, time) * (grids.length - 1)
  const low = Math.min(grids.length - 2, Math.floor(place))
  const [a, b] = [scene[grids[low]], scene[grids[low + 1]]] as [GridObject, GridObject]
  const part = place - low
  if (part <= 0) return a
  if (part >= 1) return b
  if (a.points.length !== b.points.length || a.ends.length !== b.ends.length || !a.ends.every((end, index) => end === b.ends[index])) return part < 0.5 ? a : b
  return {
    ...(part < 0.5 ? a : b), points: a.points.map((value, index) => value + part * (b.points[index] - value)),
    labels: a.labels.length !== b.labels.length ? (part < 0.5 ? a : b).labels : a.labels.map((label, index) => ({ ...label, at: label.at.map((value, axis) => value + part * (b.labels[index].at[axis] - value)) })),
  }
}

/** So many moments of each change are looked at. */
const MOMENTS = 8

/**
 * Where the picture of something that rests in the frame goes, in the coordinates of the frame before the animation. Curves are
 * sampled for all of these places. `center` is what the user has in the middle.
 */
export function placesOf({ space, look }: FrameTracks, center: Vec3): Place[] {
  const times = [...space ?? [], ...look ?? []].flatMap(({ at, way }) =>
    (way ? Array.from({ length: MOMENTS }, (_, index) => way.from + (index + 1) / MOMENTS * (at - way.from)) : [at]))
  return [...new Set(times)].map(time => {
    const { basis } = spaceAt(space, time)
    const { by, zoom } = glanceAt(look, time)
    // What is at `center + by` comes to `center`, and everything around it is `zoom` times as far away
    return { origin: subtract(center, scale(add(center, by), zoom)), basis: basis.map(vector => scale(vector, zoom)) }
  })
}
