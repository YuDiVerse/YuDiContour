import { canDrawIn, withPoint } from '../core/board/draft'
import { draftPoint, problemWith } from '../core/board/draftPoint'
import { LIMITS } from '../core/board/limits'
import type { Vec2 } from '../core/math/vec'
import { draftFor, draftParent, finishDraft, setDraft, useDraft } from '../store/draft'
import { useApp } from '../store/state'
import { inPicture } from './input'
import type { ScreenSpace } from './screen'

/** Drawing a frame in a 3D frame. Its code comes after the first picture of the board. */

/** Points of a new frame snap to steps of at least this many pixels. */
const SNAP_PIXELS = 18

/** The point under the pointer for the frame that the user draws, or null when it cannot be here. */
function pointFor(space: ScreenSpace, at: Vec2) {
  const parent = draftParent(useApp.getState())
  const lies = space.frames.find(({ frame }) => frame.id === parent?.id)
  if (!parent || !lies || !canDrawIn(lies.toWorld)) return null
  const draft = draftFor(parent)
  const point = draftPoint(draft, space.camera.ray(...inPicture(space, at)), lies.toWorld, space.camera.pixelsAt, parent.gridStep, SNAP_PIXELS)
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
