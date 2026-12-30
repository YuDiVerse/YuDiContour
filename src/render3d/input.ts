import { LIMITS } from '../core/board/limits'
import { pannedInSpace, zoomedInSpace, type Look } from '../core/math/orbit'
import type { Vec2 } from '../core/math/vec'
import { lookThrough, turnCamera } from '../store/cameras'
import { draftParent } from '../store/draft'
import { useApp } from '../store/state'
import type { ScreenSpace } from './screen'

/** What the pointer does in a 3D frame. `render2d/input.ts` finds the frame and calls these. Points are pixels of the page. */

/** A point of the page in the picture of a 3D frame. */
export const inPicture = ({ corner }: ScreenSpace, [x, y]: Vec2): Vec2 => [x - corner[0], y - corner[1]]
const lookOf = ({ placed: { frame: { camera } } }: ScreenSpace) => ({ position: camera.position, target: camera.target }) as Look

export const turnSpace = (space: ScreenSpace, from: Vec2, to: Vec2) =>
  turnCamera(space.placed.frame, from[0] - to[0], to[1] - from[1])

export const panSpace = (space: ScreenSpace, from: Vec2, to: Vec2) =>
  lookThrough(space.placed.frame.id, pannedInSpace(lookOf(space), space.camera, inPicture(space, from), inPicture(space, to)))

export const zoomSpace = (space: ScreenSpace, at: Vec2, factor: number) =>
  lookThrough(space.placed.frame.id, zoomedInSpace(lookOf(space), space.camera, inPicture(space, at), factor, LIMITS.cameraDistance))

const isIn = ({ frames }: ScreenSpace, id: string | null | undefined) => frames.some(({ frame }) => frame.id === id)

/** True when the selected frame is in this picture. */
export const hasSelection = (space: ScreenSpace) => isIn(space, useApp.getState().selectedId)

/** True when the user draws a frame in this picture. */
export const hasDraftParent = (space: ScreenSpace) => isIn(space, draftParent(useApp.getState())?.id)
