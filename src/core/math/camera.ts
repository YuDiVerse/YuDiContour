import type { Affine } from './affine'
import type { Ray } from './picking'
import { add, cross, dot, length, normalize, scale, subtract, type Vec2, type Vec3 } from './vec'

/** The size of the drawing area in CSS pixels. */
export interface Size {
  readonly width: number
  readonly height: number
}

/** `x`, `y` is the board point in the middle of the screen, `zoom` the pixels per unit. */
export interface BoardView {
  readonly x: number
  readonly y: number
  readonly zoom: number
}

/** From the board to the screen. This is the only place where y changes its direction in 2D. */
export function boardToScreen({ x, y, zoom }: BoardView, { width, height }: Size): Affine<Vec2> {
  return { origin: [width / 2 - x * zoom, height / 2 + y * zoom], basis: [[zoom, 0], [0, -zoom]] }
}

/** A perspective camera with the same meaning as in Three.js. `fov` is the vertical angle in degrees. */
export interface PerspectiveView {
  readonly position: Vec3
  readonly target: Vec3
  /** z is up when this is missing. */
  readonly up?: Vec3
  readonly fov: number
  readonly near: number
  readonly far: number
}

/** A position on the screen, and how deep it lies: -1 at the near plane, 1 at the far plane. */
export interface ScreenPoint {
  readonly x: number
  readonly y: number
  readonly depth: number
}

export interface Camera {
  /** Null when the point is not in front of the camera. It has no place on the screen then. */
  project(point: Vec3): ScreenPoint | null
  unproject(point: ScreenPoint): Vec3
  /** The line of sight through a pixel. */
  ray(x: number, y: number): Ray
}

export const UP: Vec3 = [0, 0, 1]

/** The camera's right, up and backward directions, calculated like `Matrix4.lookAt` in Three.js. */
function cameraAxes({ position, target, up = UP }: PerspectiveView): [Vec3, Vec3, Vec3] {
  let back = subtract(position, target)
  if (length(back) === 0) back = [0, 0, 1]
  let right = cross(up, back)
  if (length(right) === 0) {
    // Looking exactly along `up`. Three.js turns the camera by a tiny angle, so this does the same
    back = normalize(back)
    back = Math.abs(up[2]) === 1 ? [back[0] + 0.0001, back[1], back[2]] : [back[0], back[1], back[2] + 0.0001]
    right = cross(up, back)
  }
  back = normalize(back)
  right = normalize(right)
  return [right, cross(back, right), back]
}

export function perspectiveCamera(view: PerspectiveView, { width, height }: Size): Camera {
  const { position, near, far } = view
  const [right, up, back] = cameraAxes(view)
  const halfHeight = Math.tan((view.fov * Math.PI) / 360)
  const halfWidth = (halfHeight * width) / height

  /** The direction through a pixel, with length 1 along the view direction. */
  const direction = (x: number, y: number) =>
    subtract(add(scale(right, ((2 * x) / width - 1) * halfWidth), scale(up, (1 - (2 * y) / height) * halfHeight)), back)

  return {
    project(point) {
      const offset = subtract(point, position)
      const distance = -dot(offset, back)
      if (!(distance > 0)) return null
      return {
        x: (width / 2) * (1 + dot(offset, right) / (distance * halfWidth)),
        y: (height / 2) * (1 - dot(offset, up) / (distance * halfHeight)),
        depth: (far + near - (2 * far * near) / distance) / (far - near),
      }
    },
    unproject({ x, y, depth }) {
      const distance = (2 * far * near) / (far + near - depth * (far - near))
      return add(position, scale(direction(x, y), distance))
    },
    ray: (x, y) => ({ origin: position, direction: normalize(direction(x, y)) }),
  }
}
