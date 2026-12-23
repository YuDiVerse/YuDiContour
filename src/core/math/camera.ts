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

/** Where a camera is and what it sees, with the same meaning as in Three.js. */
export interface SpaceView {
  readonly position: Vec3
  readonly target: Vec3
  /** z is up when this is missing. */
  readonly up?: Vec3
  /** The vertical angle in degrees. Without perspective it is the angle at which the target would look as large. */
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
  /** To the right, up and to the viewer, each with the length 1. */
  readonly axes: readonly [right: Vec3, up: Vec3, back: Vec3]
  /** Null when the point is not in front of the camera. It has no place on the screen then. */
  project(point: Vec3): ScreenPoint | null
  unproject(point: ScreenPoint): Vec3
  /** The line of sight through a pixel. */
  ray(x: number, y: number): Ray
  /** How many pixels a unit has at this point, when it is seen from the side. Not positive behind the camera. */
  pixelsAt(point: Vec3): number
}

export const UP: Vec3 = [0, 0, 1]

/** The camera's right, up and backward directions, calculated like `Matrix4.lookAt` in Three.js. */
function cameraAxes({ position, target, up = UP }: SpaceView): [Vec3, Vec3, Vec3] {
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

export function perspectiveCamera(view: SpaceView, { width, height }: Size): Camera {
  const { position, near, far } = view
  const axes = cameraAxes(view)
  const [right, up, back] = axes
  const halfHeight = Math.tan((view.fov * Math.PI) / 360)
  const halfWidth = (halfHeight * width) / height

  /** The direction through a pixel, with length 1 along the view direction. */
  const direction = (x: number, y: number) =>
    subtract(add(scale(right, ((2 * x) / width - 1) * halfWidth), scale(up, (1 - (2 * y) / height) * halfHeight)), back)

  return {
    axes,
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
    pixelsAt: point => height / (2 * halfHeight * -dot(subtract(point, position), back)),
  }
}

/** A camera without perspective. What lies at the target is as large as with `perspectiveCamera`. */
export function orthographicCamera(view: SpaceView, { width, height }: Size): Camera {
  const { position, target, near, far } = view
  const axes = cameraAxes(view)
  const [right, up, back] = axes
  const pixels = height / (2 * Math.tan((view.fov * Math.PI) / 360) * length(subtract(position, target)))

  /** The point behind a pixel, this far in front of the camera. */
  const at = (x: number, y: number, distance: number) =>
    add(add(position, scale(right, (x - width / 2) / pixels)), add(scale(up, (height / 2 - y) / pixels), scale(back, -distance)))

  return {
    axes,
    project(point) {
      const offset = subtract(point, position)
      return {
        x: width / 2 + pixels * dot(offset, right),
        y: height / 2 - pixels * dot(offset, up),
        depth: (-2 * dot(offset, back) - far - near) / (far - near),
      }
    },
    unproject: ({ x, y, depth }) => at(x, y, (depth * (far - near) + far + near) / 2),
    ray: (x, y) => ({ origin: at(x, y, near), direction: scale(back, -1) }),
    pixelsAt: () => pixels,
  }
}
