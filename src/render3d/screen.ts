import type { PlacedFrame } from '../core/board/layout'
import type { Frame } from '../core/board/schema'
import { cameraFor, spaceOf, type SpaceFrame, type UpAxis } from '../core/board/space'
import type { Camera, Size } from '../core/math/camera'
import type { Vec2 } from '../core/math/vec'

/** A 3D frame of the board as it lies on the screen, in pixels of the page. The labels, the formulas and the pointer use it. */
export interface ScreenSpace {
  placed: PlacedFrame
  /** The root and the frames inside it. */
  frames: readonly SpaceFrame[]
  camera: Camera
  /** The place of the picture. The camera counts from here. */
  corner: Vec2
  size: Size
}

/** `frames` are all of the board. The corners lie on whole pixels of the screen, so the picture stays the same during a pan. */
export function screenSpace(placed: PlacedFrame, frames: readonly Frame[], up: UpAxis, pixelRatio: number): ScreenSpace {
  const { frame, box: { min, max } } = placed
  const whole = (value: number) => Math.round(value * pixelRatio) / pixelRatio
  const size = { width: Math.max(1, whole(max[0] - min[0])), height: Math.max(1, whole(max[1] - min[1])) }
  return { placed, frames: spaceOf(frames, frame), corner: [whole(min[0]), whole(min[1])], size, camera: cameraFor(frame.camera, up, size) }
}
