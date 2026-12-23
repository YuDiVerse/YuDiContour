import { DEFAULT_CAMERA } from '../core/board/create'
import { lookIntoFrame } from '../core/board/history'
import { placedFrame } from '../core/board/layout'
import { LIMITS } from '../core/board/limits'
import { boundsOf } from '../core/board/pick'
import type { Camera, Frame } from '../core/board/schema'
import { FIELD_OF_VIEW, rootOf, spaceOf, upVector } from '../core/board/space'
import { fittedTo, seenFrom, type Look, type Side } from '../core/math/orbit'
import { add, distance, scale, subtract, type Vec3 } from '../core/math/vec'
import { layoutIn, shownIn } from './layout'
import { findFrame, useApp, type AppState } from './state'
import { upAxis } from './upAxis'

/** The cameras of the 3D frames. Like panning on the board, turning one is no step of undo. */

const { getState, setState } = useApp

/** The camera whose picture shows a frame. A frame inside another 3D frame has none of its own. */
export const cameraFrameOf = (state: AppState, id: string): Frame | null => rootOf(state.history.board.frames, findFrame(state, id))

/** Moves the camera, and keeps how it projects. */
export const setCamera = (id: string, change: Look | Partial<Camera>) => setState(({ history }) => {
  const frame = history.board.frames.find(one => one.id === id)
  return frame ? { history: lookIntoFrame(history, id, { camera: { ...frame.camera, ...change } as Camera }) } : {}
})

const lookOf = ({ position, target }: Camera) => ({ position, target }) as Look

export function lookFrom(id: string, side: Side): void {
  const root = cameraFrameOf(getState(), id)
  if (root) setCamera(root.id, seenFrom(lookOf(root.camera), side, upVector(upAxis())))
}

export const resetCamera = (id: string) => {
  const root = cameraFrameOf(getState(), id)
  if (root) setCamera(root.id, DEFAULT_CAMERA)
}

/** Shows everything in the picture, from the same direction. */
export function fitCamera(id: string): void {
  const state = getState()
  const root = cameraFrameOf(state, id)
  if (!root) return
  const bounds = boundsOf(spaceOf(state.history.board.frames, root), state.scenes)
  // An empty frame shows its axes
  const { min, max } = bounds ?? { min: [-5, -5, -5] as Vec3, max: [5, 5, 5] as Vec3 }
  const box = placedFrame(layoutIn(state, shownIn(state, root.id), { width: window.innerWidth, height: window.innerHeight }), root.id)?.box
  const aspect = box ? (box.max[0] - box.min[0]) / Math.max(1, box.max[1] - box.min[1]) : 1
  const [least, most] = LIMITS.cameraDistance
  const radius = Math.min(most / 10, Math.max(least * 10, distance(min, max) / 2))
  setCamera(root.id, fittedTo(lookOf(root.camera), scale(add(min, max), 0.5), radius || 1, FIELD_OF_VIEW, aspect))
}

/** How near a camera is. The usual distance is 1. */
const USUAL_DISTANCE = distance(DEFAULT_CAMERA.position, DEFAULT_CAMERA.target)
export const zoomOfCamera = ({ position, target }: Camera) => USUAL_DISTANCE / distance(position, target)
export const CAMERA_ZOOM = [USUAL_DISTANCE / LIMITS.cameraDistance[1], USUAL_DISTANCE / LIMITS.cameraDistance[0]] as const

/** The middle of the picture stays. */
export function zoomCamera({ id, camera }: Frame, zoom: number): void {
  const allowed = Math.min(CAMERA_ZOOM[1], Math.max(CAMERA_ZOOM[0], zoom))
  const { position, target } = lookOf(camera)
  setCamera(id, { position: add(target, scale(subtract(position, target), zoomOfCamera(camera) / allowed)) })
}
