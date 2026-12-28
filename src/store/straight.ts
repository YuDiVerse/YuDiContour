import { planeSeen, straightAxes } from '../core/board/coordinates'
import { longestOf, rootOf, spaceOf } from '../core/board/space'
import type { Frame } from '../core/board/schema'
import { distance } from '../core/math/vec'
import { dispatch } from './actions'
import { seenIn } from './seen'
import { findFrame, useApp } from './state'

/** So much of the distance to the camera is a box around the zero of a 3D frame that one can see well. */
const PART = 0.3

function boxSeen(frame: Frame) {
  const state = useApp.getState()
  const view = seenIn(state, frame)
  if (view.mode === '2d') return planeSeen(view.seen)
  const { frames } = state.history.board
  const root = rootOf(frames, frame)!
  const { toWorld } = spaceOf(frames, root).find(one => one.frame.id === frame.id)!
  const half = (PART * distance(root.camera.position, root.camera.target)) / longestOf(toWorld)
  return Number.isFinite(half) ? { min: [-half, -half, -half], max: [half, half, half] } : null
}

/** Shows the frame with straight axes for the same coordinates, where one looks now, or bends them again. */
export function toggleStraight(id: string): void {
  const frame = findFrame(useApp.getState(), id)
  if (!frame?.coordinates) return
  const { straight, ...coordinates } = frame.coordinates
  dispatch({ type: 'setCoordinates', id, coordinates: straight ? coordinates : { ...coordinates, straight: straightAxes(coordinates, frame.mode, boxSeen(frame)) } })
}
