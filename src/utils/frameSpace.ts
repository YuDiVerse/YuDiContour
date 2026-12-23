import { apply, reverse, type Affine } from '../core/math/affine'
import { boardToScreen } from '../core/math/camera'
import { chainTransform, childSpace, type Frame } from '../core/math/frames'
import { length, type Vec2, type Vec3 } from '../core/math/vec'
import type { CoordinateFrame, ViewportState } from '../types'
import { isPointInPolygon } from './coordinates'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'

/**
 * Where the frames of the board lie, on the screen and in a 3D view. The calculation is in
 * `core/math`. This file only connects it to the frames as they are stored.
 *
 * The origin and the bounds of a nested frame are stored in the same space as those of its parent,
 * and not in the parent's coordinates. The pan and the zoom of every parent move them.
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

/** From the space in which the frames inside `parent` are placed to the screen. Without a parent it is the board. */
export function childrenToScreen(
  parent: CoordinateFrame | null, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): Affine<Vec2> {
  return childSpace(chainOf(parent, allFrames).map(frame2D), boardToScreen(viewport, { width, height }))
}

/** From the coordinates of a frame, without its pan and zoom, to the space in which it is placed. */
export function placeInFrame(point: Vec2, frame: CoordinateFrame): Vec2 {
  return apply(placement2D(frame), point)
}

/** From the coordinates of a 3D frame to the space of the 3D view. */
export function frameToWorld(frame: CoordinateFrame, allFrames: CoordinateFrame[]): Affine<Vec3> {
  return chainTransform(chainOf(frame, allFrames).map(frame3D), WORLD)
}

/** From the space in which the frames inside `parent` are placed to the space of the 3D view. */
export function childrenToWorld(parent: CoordinateFrame | null, allFrames: CoordinateFrame[]): Affine<Vec3> {
  const inside = parent?.frameType === '3d-viewport' ? null : parent
  return childSpace(chainOf(inside, allFrames).map(frame3D), WORLD)
}

/** The corners of the rectangle between two points in the coordinates of `parent`, on the screen. */
export function rectangleInFrame(
  [u1, v1]: Vec2, [u2, v2]: Vec2,
  parent: CoordinateFrame, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): Vec2[] {
  const toScreen = frameToScreen(parent, allFrames, viewport, width, height)
  return corners(u1, v1, u2, v2).map(corner => apply(toScreen, corner))
}

const corners = (x1: number, y1: number, x2: number, y2: number): Vec2[] => [[x1, y2], [x2, y2], [x2, y1], [x1, y1]]

/** The border of a frame on the screen. It is a parallelogram when the parent has skewed base vectors. */
export function frameCorners(
  frame: CoordinateFrame, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
): Vec2[] {
  const { x, y, width: w, height: h, frameCoords } = frame.bounds
  const parent = parentOf(frame, allFrames)
  if (parent && frameCoords) {
    const { minU, minV, maxU, maxV } = frameCoords
    return rectangleInFrame([minU, minV], [maxU, maxV], parent, allFrames, viewport, width, height)
  }
  const toScreen = childrenToScreen(parent, allFrames, viewport, width, height)
  return corners(x, y, x + w, y + h).map(corner => apply(toScreen, corner))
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
