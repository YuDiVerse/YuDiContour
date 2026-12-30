import { placedFrame, type Layout } from '../core/board/layout'
import type { Frame } from '../core/board/schema'
import { FIELD_OF_VIEW, rootOf, spaceOf } from '../core/board/space'
import { apply, compose, reverse, type Affine } from '../core/math/affine'
import type { Box } from '../core/math/curve'
import { distance, length, scale, type Vec, type Vec2, type Vec3 } from '../core/math/vec'
import type { Seen, SeenIn } from '../runtime/protocol'
import { areaSize } from './area'
import { layoutIn, shownIn } from './layout'
import type { AppState } from './state'

/** Where a frame lies in the window. Curves are sampled for this, so they are as fine as the screen shows them. */

/** A curve is also there this far outside the visible part, so a small pan needs no new one. */
const MARGIN = 0.25
/** The curve is sampled again when a unit gets this much larger or smaller on the screen. */
const LARGER = 1.3
const SMALLER = 0.4

/** The visible part of a frame in the window. When nothing is visible, a part as large as the window in its middle. */
function visiblePart({ min, max }: Box<Vec2>, clip: Box<Vec2> | null, size: Vec2): Box<Vec2> {
  if (clip) return clip
  const range = ([0, 1] as const).map(axis => {
    const middle = (min[axis] + max[axis]) / 2
    const half = Math.min(max[axis] - min[axis], size[axis]) / 2
    return [middle - half, middle + half]
  })
  return { min: [range[0][0], range[1][0]], max: [range[0][1], range[1][1]] }
}

/** A curve goes on until this many times the distance between the camera and what it looks at. */
const DEPTH = 50
/** What is nearer to the camera than its target is larger. */
const NEARER = 2

function seen3D(frames: readonly Frame[], root: Frame, frame: Frame, { min, max }: Box<Vec2>): Seen<Vec3> {
  const target = root.camera.target as Vec3
  const away = distance(root.camera.position, target)
  // Pixels for one unit at the target. The same from every side, so turning the camera needs no new curves
  const pixels = (NEARER * (max[1] - min[1])) / (2 * away * Math.tan((FIELD_OF_VIEW * Math.PI) / 360))
  const toPixels: Affine<Vec3> = { origin: scale(target, -pixels), basis: [[pixels, 0, 0], [0, pixels, 0], [0, 0, pixels]] }
  const half = DEPTH * away * pixels
  const { toWorld } = spaceOf(frames, root).find(one => one.frame.id === frame.id)!
  return { toScreen: compose(toPixels, toWorld), visible: { min: [-half, -half, -half], max: [half, half, half] } }
}

/** The frame that has a place in a layout: a frame inside a 3D frame is a part of its picture. */
const placeOf = (frames: readonly Frame[], frame: Frame) => (frame.mode === '2d' ? frame : rootOf(frames, frame)!)

function seenOn(layout: Layout, frames: readonly Frame[], frame: Frame): SeenIn {
  const root = placeOf(frames, frame)
  const { toScreen, box, clip } = placedFrame(layout, root.id)!
  return frame.mode === '2d'
    ? { mode: '2d', seen: { toScreen, visible: visiblePart(box, clip, [layout.size.width, layout.size.height]) } }
    : { mode: '3d', seen: seen3D(frames, root, frame, box) }
}

/** What the user has in the middle of a frame, in its coordinates. Null for a frame in the picture of another one. */
export function centerOf(frames: readonly Frame[], { view, camera }: Pick<Frame, 'view' | 'camera'>, frame: Frame): readonly number[] | null {
  if (frame.mode === '2d') return [view.x, view.y]
  if (rootOf(frames, frame)?.id !== frame.id) return null
  return reverse<Vec3>({ origin: [0, 0, 0], basis: frame.basis as Vec3[] })?.point(camera.target as Vec3) ?? camera.target
}

export function seenIn(state: AppState, frame: Frame, size = areaSize()): SeenIn {
  const { frames } = state.history.board
  return seenOn(layoutIn(state, shownIn(state, placeOf(frames, frame).id), size), frames, frame)
}

/** Some of the frame is in the window now. */
export const isShown = (state: AppState, frame: Frame): boolean =>
  Boolean(placedFrame(layoutIn(state, 'maximized', areaSize()), placeOf(state.history.board.frames, frame).id)?.clip)

/** The same for every frame that a picture with this layout shows. */
export const seenInPicture = (layout: Layout, frames: readonly Frame[]): Map<string, SeenIn> =>
  new Map(frames.filter(frame => placedFrame(layout, placeOf(frames, frame).id)?.clip).map(frame => [frame.id, seenOn(layout, frames, frame)]))

/** True when curves that were sampled for one view are also good for another one. */
export function isStillGood(sampled: SeenIn, now: SeenIn): boolean {
  return sampled.mode === now.mode && covers<Vec>(sampled.seen as Seen<Vec>, now.seen as Seen<Vec>)
}

function covers<V extends Vec>(sampled: Seen<V>, now: Seen<V>): boolean {
  const isSameScale = now.toScreen.basis.every((vector, axis) => {
    const ratio = length(vector) / length(sampled.toScreen.basis[axis])
    return ratio <= LARGER && ratio >= SMALLER
  })
  const back = reverse(now.toScreen)
  if (!isSameScale || !back) return !back
  const { min, max } = now.visible
  const corners = Array.from({ length: 2 ** min.length }, (_, corner) =>
    min.map((value, axis) => (corner & (1 << axis) ? max[axis] : value)) as V)
  return corners.every(corner => {
    const at = apply(sampled.toScreen, back.point(corner))
    return at.every((value, axis) => {
      const [from, to] = [sampled.visible.min[axis]!, sampled.visible.max[axis]!]
      const margin = (to - from) * MARGIN + 1
      return value! >= from - margin && value! <= to + margin
    })
  })
}
