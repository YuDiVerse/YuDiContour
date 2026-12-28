import type { Affine } from '../math/affine'
import type { Vec2, Vec3 } from '../math/vec'
import type { SceneObject } from './scene'
import type { Frame } from './schema'

/**
 * A frame at a moment of its animation. `moved` says where its base vectors have gone, in its own coordinates. It is never a
 * part of a board: `store/shown.ts` puts it there for a picture.
 */
export type ShownFrame = Frame & { moved?: Affine<Vec3> }

/** Null as long as nothing moves the space of the frame. */
export const movedOf = (frame: Frame): Affine<Vec3> | null => (frame as ShownFrame).moved ?? null

/** The same in the plane. */
export function movedInPlane(frame: Frame): Affine<Vec2> | null {
  const moved = movedOf(frame)
  return moved && { origin: [0, 0], basis: moved.basis.slice(0, 2).map(([x, y]): Vec2 => [x, y]) }
}

/** Something that stays where it is while the space moves. */
export const isKept = (object: SceneObject): boolean => 'isKept' in object && object.isKept === true
