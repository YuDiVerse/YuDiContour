import { pickFrame } from '../core/board/pick'
import type { Vec2 } from '../core/math/vec'
import { select } from '../store/actions'
import { useApp } from '../store/state'
import { inPicture } from './input'
import type { ScreenSpace } from './screen'

/** What the pointer does with what is in a 3D frame. */

/** Selects what is under the pointer. */
export const selectInSpace = (space: ScreenSpace, at: Vec2) =>
  select(pickFrame(space.frames, useApp.getState().scenes, space.camera, inPicture(space, at)))
