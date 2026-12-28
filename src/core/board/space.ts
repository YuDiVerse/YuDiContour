import type { Affine } from '../math/affine'
import { compose } from '../math/affine'
import { orthographicCamera, perspectiveCamera, type Camera as SpaceCamera, type Size } from '../math/camera'
import { contentTransform } from '../math/frames'
import { distance, length, type Vec3 } from '../math/vec'
import { isKept, movedOf } from './moved'
import type { SceneObject } from './scene'
import type { Camera, Frame } from './schema'

/**
 * Where frames lie in space. A 3D frame on the board or in a 2D frame is the root of a space: it has
 * the camera, and all frames inside it are a part of its picture. For the plane see `layout.ts`.
 *
 * As on the board, the origin and the base vectors of a frame are in the coordinates of its parent. The
 * origin of a root says where its picture lies on the board, so in its own space it lies at zero.
 */

export interface SpaceFrame {
  frame: Frame
  parent: SpaceFrame | null
  /** From the coordinates of the frame to the space of the root. */
  toWorld: Affine<Vec3>
  /** The same as it was before an animation moved the space. What is kept lies there. Null when nothing has moved it. */
  still: Affine<Vec3> | null
  /** How large the views of the frames around it and its own make what is in it. For a root the camera does that. */
  zoom: number
}

/** The vertical angle of every camera in degrees. */
export const FIELD_OF_VIEW = 45

export type UpAxis = 'y' | 'z'

export const upVector = (up: UpAxis): Vec3 => (up === 'z' ? [0, 0, 1] : [0, 1, 0])

function placeNow(frame: Frame, still: Affine<Vec3>): Pick<SpaceFrame, 'toWorld' | 'still'> {
  const moved = movedOf(frame)
  return moved ? { toWorld: compose(still, moved), still } : { toWorld: still, still: null }
}

/** Where an object of a frame lies. */
export const placeInSpace = ({ toWorld, still }: Pick<SpaceFrame, 'toWorld' | 'still'>, object: SceneObject): Affine<Vec3> => (still && isKept(object) ? still : toWorld)

/** The root and all frames inside it. A frame comes before the ones inside it. */
export function spaceOf(frames: readonly Frame[], root: Frame): SpaceFrame[] {
  const found: SpaceFrame[] = [{ frame: root, parent: null, ...placeNow(root, { origin: [0, 0, 0], basis: root.basis as Vec3[] }), zoom: 1 }]
  // The list grows while it is read
  for (const parent of found) {
    for (const frame of frames) {
      if (frame.parentId !== parent.frame.id) continue
      const placement = { origin: frame.origin as Vec3, basis: frame.basis as Vec3[] }
      const { x, y, zoom } = frame.view
      found.push({ frame, parent, ...placeNow(frame, compose(parent.toWorld, contentTransform({ placement, view: { center: [x, y, 0], zoom } }))), zoom: parent.zoom * zoom })
    }
  }
  return found
}

/** The 3D frame whose picture shows this one: itself, or the outermost 3D frame around it. */
export function rootOf(frames: readonly Frame[], frame: Frame | undefined): Frame | null {
  let root: Frame | null = null
  for (let next = frame; next?.mode === '3d'; next = frames.find(({ id }) => id === root!.parentId)) root = next
  return root
}

/** The camera of a root for a picture of this size. Its range of depths follows its distance, so every scale works. */
export function cameraFor({ position, target, isOrthographic }: Camera, up: UpAxis, size: Size): SpaceCamera {
  const view = { ...viewOf({ position, target, isOrthographic }), up: upVector(up) }
  return isOrthographic ? orthographicCamera(view, size) : perspectiveCamera(view, size)
}

/** What a camera of Three.js needs beside the direction. */
export function viewOf({ position, target, isOrthographic }: Camera) {
  const away = distance(position, target)
  // Far away costs nothing with perspective: the depths there are close together
  const [near, far] = isOrthographic ? [-1000 * away, 1000 * away] : [away / 200, away * 1e5]
  return { position: position as Vec3, target: target as Vec3, fov: FIELD_OF_VIEW, near, far }
}

/** The floor of a frame inside another one goes this far from its origin, in its own units. */
export const floorSize = ({ gridStep }: Frame) => 3 * Math.max(1, gridStep)

/** The longest base vector in the space of the root. */
export const longestOf = ({ basis }: Affine<Vec3>) => Math.max(...basis.map(length))
