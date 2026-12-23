import { draftPoint, problemWith, canDrawIn, withPoint } from '../core/board/draft'
import { LIMITS } from '../core/board/limits'
import { pickFrame } from '../core/board/pick'
import { rootOf, upVector } from '../core/board/space'
import { apply } from '../core/math/affine'
import { orbited, pannedInSpace, zoomedInSpace, type Look } from '../core/math/orbit'
import type { Vec2, Vec3 } from '../core/math/vec'
import { select } from '../store/actions'
import { setCamera } from '../store/cameras'
import { draftFor, draftParent, finishDraft, setDraft, useDraft } from '../store/draft'
import { useApp } from '../store/state'
import { upAxis } from '../store/upAxis'
import type { ScreenSpace } from './screen'

/** What the pointer does in a 3D frame. `render2d/input.ts` finds the frame and calls these. Points are pixels of the page. */

/** Half a turn for about 400 pixels. */
const RADIANS_PER_PIXEL = 0.008
/** Points of a new frame snap to steps of at least this many pixels. */
const SNAP_PIXELS = 18

const inPicture = ({ corner }: ScreenSpace, [x, y]: Vec2): Vec2 => [x - corner[0], y - corner[1]]
const lookOf = ({ placed: { frame: { camera } } }: ScreenSpace) => ({ position: camera.position, target: camera.target }) as Look

export const turnSpace = (space: ScreenSpace, from: Vec2, to: Vec2) =>
  setCamera(space.placed.frame.id, orbited(lookOf(space), upVector(upAxis()), (from[0] - to[0]) * RADIANS_PER_PIXEL, (to[1] - from[1]) * RADIANS_PER_PIXEL))

export const panSpace = (space: ScreenSpace, from: Vec2, to: Vec2) =>
  setCamera(space.placed.frame.id, pannedInSpace(lookOf(space), space.camera, inPicture(space, from), inPicture(space, to)))

export const zoomSpace = (space: ScreenSpace, at: Vec2, factor: number) =>
  setCamera(space.placed.frame.id, zoomedInSpace(lookOf(space), space.camera, inPicture(space, at), factor, LIMITS.cameraDistance))

/** True when the selected frame is in this picture. */
export function hasSelection({ placed: { frame } }: ScreenSpace): boolean {
  const { selectedId, history: { board: { frames } } } = useApp.getState()
  return rootOf(frames, frames.find(({ id }) => id === selectedId))?.id === frame.id
}

/** Selects what is under the pointer. */
export const selectInSpace = (space: ScreenSpace, at: Vec2) =>
  select(pickFrame(space.frames, useApp.getState().scenes, space.camera, inPicture(space, at)))

/** The point under the pointer for the frame that the user draws, or null when it cannot be here. */
function pointFor(space: ScreenSpace, at: Vec2) {
  const parent = draftParent(useApp.getState())
  const lies = space.frames.find(({ frame }) => frame.id === parent?.id)
  if (!parent || !lies || !canDrawIn(lies.toWorld)) return null
  const draft = draftFor(parent)
  const start: Vec3 = apply(lies.toWorld, draft.points[0] ?? [0, 0, 0])
  const point = draftPoint(draft, space.camera.ray(...inPicture(space, at)), lies.toWorld, space.camera.pixelsAt(start), parent.gridStep, SNAP_PIXELS)
  // Near the horizon a plane is seen from the side, and a point there would be anywhere
  return { draft, point: point?.every(value => Math.abs(value) < LIMITS.coordinate) ? point : null }
}

/** Shows where the next point would be. */
export function hoverDraft(space: ScreenSpace, at: Vec2): void {
  const found = pointFor(space, at)
  if (!found) return
  const { draft, point } = found
  const old = draft.next
  if (old === point || (old && point && old.every((value, axis) => value === point[axis]))) return
  setDraft({ ...draft, next: point }, useDraft.getState().problem)
}

/** Sets the next point. True when the frame is done. */
export function clickDraft(space: ScreenSpace, at: Vec2): boolean {
  const found = pointFor(space, at)
  if (!found) return false
  const { draft, point } = found
  if (!point) {
    setDraft(draft, 'The plane is not under the pointer. Choose another point, or turn the view.')
    return false
  }
  const problem = problemWith(draft, point)
  if (problem) {
    setDraft(draft, problem)
    return false
  }
  const next = withPoint(draft, point)
  setDraft(next)
  return next.points.length === 4 && finishDraft()
}
