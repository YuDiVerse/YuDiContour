import { perspectiveCamera } from '../core/math/camera'
import { rayLine, rayPlane, type Ray } from '../core/math/picking'
import { add, scale } from '../core/math/vec'
import type { CameraState, CoordinateFrame, Point2D, Point3D } from '../types'
import { frameToWorld } from './frameSpace'

/** A point near the horizon is very far away. Beyond this distance a click does not place anything. */
const GROUND_RANGE = 100

function rayAt([x, y]: Point2D, camera: CameraState, width: number, height: number): Ray {
  return perspectiveCamera(camera, { width, height }).ray(x, y)
}

/**
 * Where the pointer meets the plane to draw on, in the space of the 3D view: the i-j plane of the
 * parent, or the ground when the parent is the 3D view itself. Null when it points past the plane.
 */
export function projectToPlane(
  screenPoint: Point2D, parentFrame: CoordinateFrame | null, allFrames: CoordinateFrame[],
  camera: CameraState, width: number, height: number
): Point3D | null {
  const ray = rayAt(screenPoint, camera, width, height)
  if (parentFrame?.frameType === '3d') {
    const { origin, basis: [i, j] } = frameToWorld(parentFrame, allFrames)
    return rayPlane(ray, origin, i, j)?.point ?? null
  }
  // The 3D view still has y up, so its ground is the x-z plane. Phase 6 changes this
  const hit = rayPlane(ray, [0, 0, 0], [1, 0, 0], [0, 0, 1])
  return hit && Math.max(Math.abs(hit.u), Math.abs(hit.v)) <= GROUND_RANGE ? hit.point : null
}

/** The point of the line through `origin` along `direction` that is nearest to the pointer. */
export function projectToLine(
  screenPoint: Point2D, origin: Point3D, direction: Point3D, camera: CameraState, width: number, height: number
): Point3D {
  const { s } = rayLine(rayAt(screenPoint, camera, width, height), origin, direction)
  return add(origin, scale(direction, s))
}
