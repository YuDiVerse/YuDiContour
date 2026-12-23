import type { Frame } from '../core/board/schema'
import { apply, compose, reverse, type Affine } from '../core/math/affine'
import type { Box } from '../core/math/curve'
import { distance, length, scale, type Vec, type Vec2, type Vec3 } from '../core/math/vec'
import type { Seen, SeenIn } from '../runtime/protocol'
import type { CoordinateFrame, ViewportState } from '../types'
import { frameCorners, frameToScreen, frameToWorld, maximizedAsRoot, parentOf } from '../utils/frameSpace'
import { coordinateFrames } from './coordinateFrames'
import type { AppState } from './state'

/** Where a frame lies in the window. Curves are sampled for this, so they are as fine as the screen shows them. */

/** A curve is also there this far outside the visible part, so a small pan needs no new one. */
const MARGIN = 0.25
/** The curve is sampled again when a unit gets this much larger or smaller on the screen. */
const LARGER = 1.3
const SMALLER = 0.4
const boxOf = (points: Vec2[]): Box<Vec2> => ({
  min: [Math.min(...points.map(([x]) => x)), Math.min(...points.map(([, y]) => y))],
  max: [Math.max(...points.map(([x]) => x)), Math.max(...points.map(([, y]) => y))],
})

/** The part of the frame in the window. When it is not in the window, a part as large as that in its middle. */
function visiblePart({ min, max }: Box<Vec2>, size: Vec2): Box<Vec2> {
  const isAway = min.some((value, axis) => value >= size[axis] || max[axis] <= 0)
  const range = ([0, 1] as const).map(axis => {
    if (!isAway) return [Math.max(0, min[axis]), Math.min(size[axis], max[axis])]
    const middle = (min[axis] + max[axis]) / 2
    const half = Math.min(max[axis] - min[axis], size[axis]) / 2
    return [middle - half, middle + half]
  })
  return { min: [range[0][0], range[1][0]], max: [range[0][1], range[1][1]] }
}

function seen2D(state: AppState, frame: CoordinateFrame, frames: CoordinateFrame[], [width, height]: Vec2): Seen<Vec2> {
  const { board: { view, settings } } = state.history
  let viewport: ViewportState = { ...view, ...settings }
  let around = frames
  // The maximized frame and the frames in it are seen in the large view
  for (let next: CoordinateFrame | null = frame; next; next = parentOf(next, frames)) {
    if (next.id !== state.maximized?.id) continue
    const root = maximizedAsRoot(next, frames, width, height)
    around = frames.map(one => (one.id === root.id ? root : one))
    viewport = { x: 0, y: 0, zoom: 1, gridStep: 1 }
    break
  }
  const shown = around.find(({ id }) => id === frame.id)!
  return {
    toScreen: frameToScreen(shown, around, viewport, width, height),
    visible: visiblePart(boxOf(frameCorners(shown, around, viewport, width, height)), [width, height]),
  }
}

function seen3D(frame: CoordinateFrame, frames: CoordinateFrame[], size: Vec2): Seen<Vec3> {
  // The outermost 3D frame shows all the others with its camera. It can lie in a 2D frame
  let view: CoordinateFrame = frame
  for (let next = parentOf(frame, frames); next?.mode === '3d'; next = parentOf(next, frames)) view = next
  const camera = view.viewport.camera3D!
  // Pixels for one unit at the target of the camera
  const pixels = Math.max(...size) / (2 * distance(camera.position, camera.target) * Math.tan((camera.fov * Math.PI) / 360))
  const toPixels: Affine<Vec3> = { origin: scale(camera.target, -pixels), basis: [[pixels, 0, 0], [0, pixels, 0], [0, 0, pixels]] }
  // A view with perspective shows far more in the distance than around the target
  const half = camera.far * pixels
  return { toScreen: compose(toPixels, frameToWorld(frame, frames)), visible: { min: [-half, -half, -half], max: [half, half, half] } }
}

export function seenIn(state: AppState, { id }: Frame, width = window.innerWidth, height = window.innerHeight): SeenIn {
  const frames = coordinateFrames(state)
  const frame = frames.find(one => one.id === id)!
  return frame.mode === '3d'
    ? { mode: '3d', seen: seen3D(frame, frames, [width, height]) }
    : { mode: '2d', seen: seen2D(state, frame, frames, [width, height]) }
}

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
