import { perspectiveCamera } from '../core/math/camera'
import { rayPlane } from '../core/math/picking'
import type { CameraState, CoordinateFrame } from '../types'
import { frameToWorld, gridRange3D } from './frameSpace'

/** The id of the 3D frame at a point of the screen. A frame is hit where one of its three grids is drawn. */
export function selectFrame3D(
  screenX: number, screenY: number, frames: CoordinateFrame[], camera: CameraState, width: number, height: number
): string | null {
  const ray = perspectiveCamera(camera, { width, height }).ray(screenX, screenY)
  let selected: string | null = null
  let nearest = Infinity
  for (const frame of frames) {
    if (frame.mode !== '3d') continue
    const toWorld = frameToWorld(frame, frames)
    const { origin, basis: [i, j, k] } = toWorld
    const range = gridRange3D(toWorld)
    for (const [u, v] of [[i, j], [i, k], [j, k]]) {
      const hit = rayPlane(ray, origin, u, v)
      if (hit && Math.abs(hit.u) <= range && Math.abs(hit.v) <= range && hit.t < nearest) {
        ;[selected, nearest] = [frame.id, hit.t]
      }
    }
  }
  return selected
}
