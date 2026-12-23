import { apply, compose, reverse, type Affine } from '../core/math/affine'
import { boardToScreen } from '../core/math/camera'
import { chainTransform, type Frame } from '../core/math/frames'
import { length, type Vec2, type Vec3 } from '../core/math/vec'
import type { CoordinateFrame, ViewportState } from '../types'
import { isPointInPolygon } from './coordinates'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'

/**
 * Where the frames of the board lie, on the screen and in a 3D view. The calculation is in
 * `core/math`. This file only connects it to the frames as they are stored.
 *
 * The origin, the base vectors and the bounds of a frame are in the coordinates of its parent. So
 * everything about a frame moves with its parent: the base vectors, the pan and the zoom.
 */

const WORLD: Affine<Vec3> = { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }

const placement2D = (frame: CoordinateFrame): Affine<Vec2> => ({ origin: frame.origin, basis: [frame.baseI, frame.baseJ] })

const frame2D = (frame: CoordinateFrame): Frame<Vec2> => ({
  placement: placement2D(frame),
  view: { center: [frame.viewport.x, frame.viewport.y], zoom: frame.viewport.zoom },
})

function frame3D(frame: CoordinateFrame): Frame<Vec3> {
  const { i, j, k } = getBaseVectors3D(frame)
  return {
    placement: { origin: frame.origin3D ?? point2DTo3D(frame.origin), basis: [i, j, k] },
    view: { center: [frame.viewport.x, frame.viewport.y, 0], zoom: frame.viewport.zoom },
  }
}

/** The frame and the frames around it, outermost first. A 3D view is a space of its own, so it ends the list. */
function chainOf(frame: CoordinateFrame | null, allFrames: CoordinateFrame[]): CoordinateFrame[] {
  const chain: CoordinateFrame[] = []
  let next = frame
  while (next && !chain.includes(next)) {
    chain.unshift(next)
    const parent = parentOf(next, allFrames)
    next = parent?.frameType === '3d-viewport' ? null : parent
  }
  return chain
}

export function parentOf(frame: CoordinateFrame, allFrames: CoordinateFrame[]): CoordinateFrame | null {
  return allFrames.find(({ id }) => id === frame.parentFrameId) ?? null
}

/** From the coordinates of a 2D frame to the screen. */
export function frameToScreen(
  frame: CoordinateFrame, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): Affine<Vec2> {
  return chainTransform(chainOf(frame, allFrames).map(frame2D), boardToScreen(viewport, { width, height }))
}

/**
 * A maximized frame as it is drawn: alone in the middle of a board with one pixel per unit, where only
 * its own view pans and zooms. The base vectors of the frames around it still give it its shape.
 */
export function maximizedAsRoot(frame: CoordinateFrame, allFrames: CoordinateFrame[], width: number, height: number): CoordinateFrame {
  const [baseI, baseJ] = basisOnBoard(frame, allFrames)
  return {
    ...frame, baseI, baseJ, origin: [0, 0], parentFrameId: null, isMaximized: true,
    // The frame fills the view
    bounds: { x: -width / 2, y: -height / 2, width, height },
    viewport: frame.maximizedViewport ?? frame.viewport,
  }
}

/** From the coordinates of `parent`, in which the frames inside it lie, to the screen. Without a parent it is the board. */
function childrenToScreen(
  parent: CoordinateFrame | null, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): Affine<Vec2> {
  return parent ? frameToScreen(parent, allFrames, viewport, width, height) : boardToScreen(viewport, { width, height })
}

/** The base vectors of a frame on the board, without the pan and zoom of the frames around it. */
export function basisOnBoard(frame: CoordinateFrame, allFrames: CoordinateFrame[]): [Vec2, Vec2] {
  const { basis: [i, j] } = chainOf(frame, allFrames).map(placement2D).reduce(compose)
  return [i, j]
}

/** From the coordinates of a 3D frame to the space of the 3D view. */
export function frameToWorld(frame: CoordinateFrame, allFrames: CoordinateFrame[]): Affine<Vec3> {
  return chainTransform(chainOf(frame, allFrames).map(frame3D), WORLD)
}

/** From the coordinates of `parent`, in which the frames inside it lie, to the space of the 3D view. */
export function childrenToWorld(parent: CoordinateFrame | null, allFrames: CoordinateFrame[]): Affine<Vec3> {
  return parent && parent.frameType !== '3d-viewport' ? frameToWorld(parent, allFrames) : WORLD
}

/** The corners of the rectangle between two points in the coordinates of `parent` or of the board, on the screen. */
export function rectangleInFrame(
  [u1, v1]: Vec2, [u2, v2]: Vec2,
  parent: CoordinateFrame | null, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): Vec2[] {
  const toScreen = childrenToScreen(parent, allFrames, viewport, width, height)
  return ([[u1, v2], [u2, v2], [u2, v1], [u1, v1]] as Vec2[]).map(corner => apply(toScreen, corner))
}

/** The border of a frame on the screen. It is a parallelogram when the parent has skewed base vectors. */
export function frameCorners(
  frame: CoordinateFrame, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): Vec2[] {
  const { x, y, width: w, height: h } = frame.bounds
  return rectangleInFrame([x, y], [x + w, y + h], parentOf(frame, allFrames), allFrames, viewport, width, height)
}

/** The smallest frame of one of the given types at a point of the screen. */
export function frameAt(
  point: Vec2, types: CoordinateFrame['frameType'][],
  allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): CoordinateFrame | null {
  let found: CoordinateFrame | null = null
  let smallest = Infinity
  for (const frame of allFrames) {
    if (!types.includes(frame.frameType)) continue
    const border = frameCorners(frame, allFrames, viewport, width, height)
    if (!isPointInPolygon(point, border)) continue
    const [xs, ys] = [border.map(([x]) => x), border.map(([, y]) => y)]
    const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))
    if (area < smallest) [found, smallest] = [frame, area]
  }
  return found
}

/** The coordinates of a frame that its grid and labels cover: all that can be seen, and a wide margin. */
export function drawnRange(
  frame: CoordinateFrame, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): { minU: number; maxU: number; minV: number; maxV: number } {
  const border = frameCorners(frame, allFrames, viewport, width, height)
  const toScreen = frameToScreen(frame, allFrames, viewport, width, height)
  const toFrame = reverse(toScreen)
  // Base vectors on one line have no way back, so the range is around the origin
  const seen = toFrame ? border.map(toFrame.point) : [[0, 0]]
  const [us, vs] = [seen.map(([u]) => u), seen.map(([, v]) => v)]
  const [minU, maxU, minV, maxV] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]

  const [xs, ys] = [border.map(([x]) => x), border.map(([, y]) => y)]
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  // Each direction has its own margin, because a very short base vector needs a very large range
  const [marginU, marginV] = [maxU - minU, maxV - minV].map((range, axis) => {
    const unit = length(toScreen.basis[axis])
    return Math.max(3 * Math.max(range, unit > 0 ? size / unit : 10), 20)
  })
  return { minU: minU - marginU, maxU: maxU + marginU, minV: minV - marginV, maxV: maxV + marginV }
}

/** More lines than this are a solid area on every screen. */
const MAX_LINES = 2000

/**
 * The multiples of `step` that cover the range from `min` to `max`. The step becomes larger when
 * there would be too many: with a base vector of 1e-11 a frame shows 1e12 units.
 */
export function gridPositions(min: number, max: number, step: number): number[] {
  const size = step * Math.max(1, Math.ceil((max - min) / step / MAX_LINES))
  const [first, last] = [Math.floor(min / size), Math.ceil(max / size)]
  // Not finite, or so far away that numbers cannot tell two lines apart
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return []
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => (first + index) * size)
}

/** How many pixels one unit of the frame takes, as the average of both directions. */
export const pixelsPerUnit = ({ basis: [i, j] }: Affine<Vec2>) => (length(i) + length(j)) / 2

/** How many grid lines a 3D frame shows on each side of its origin. */
export const gridRange3D = ({ basis }: Affine<Vec3>) => Math.max(3, Math.min(10, Math.ceil(2 * Math.max(...basis.map(length)))))
