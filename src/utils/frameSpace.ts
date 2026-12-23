import type { Affine } from '../core/math/affine'
import { chainTransform, type Frame } from '../core/math/frames'
import { length, type Vec3 } from '../core/math/vec'
import type { CoordinateFrame } from '../types'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'

/**
 * Where frames lie in a 3D view. For the 2D board see `core/board/layout.ts`. The calculation is in
 * `core/math`. This file only connects it to the frames as they are stored.
 *
 * The origin, the base vectors and the bounds of a frame are in the coordinates of its parent. So
 * everything about a frame moves with its parent: the base vectors, the pan and the zoom.
 */

const WORLD: Affine<Vec3> = { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }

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

/** From the coordinates of a 3D frame to the space of the 3D view. */
export function frameToWorld(frame: CoordinateFrame, allFrames: CoordinateFrame[]): Affine<Vec3> {
  return chainTransform(chainOf(frame, allFrames).map(frame3D), WORLD)
}

/** From the coordinates of `parent`, in which the frames inside it lie, to the space of the 3D view. */
export function childrenToWorld(parent: CoordinateFrame | null, allFrames: CoordinateFrame[]): Affine<Vec3> {
  return parent && parent.frameType !== '3d-viewport' ? frameToWorld(parent, allFrames) : WORLD
}

/** How many grid lines a 3D frame shows on each side of its origin. */
export const gridRange3D = ({ basis }: Affine<Vec3>) => Math.max(3, Math.min(10, Math.ceil(2 * Math.max(...basis.map(length)))))
