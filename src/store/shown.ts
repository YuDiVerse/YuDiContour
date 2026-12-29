import { LIMITS } from '../core/board/limits'
import type { ShownCoordinates } from '../core/board/coordinates'
import type { Camera, Frame, View } from '../core/board/schema'
import type { Look } from '../core/math/orbit'
import { usePlaying } from './clock'
import { upAxis } from './preferences'
import { coordinatesShown, findFrame, type AppState } from './state'

/**
 * The frames as one sees them at the moment of an animation, which can move their space and how one looks at them. The board
 * keeps what the user has chosen. So looking around works at every moment, and nothing of an animation is ever saved.
 */

type Parts = Pick<AppState, 'films' | 'maximized'> & { frames: readonly Frame[]; time: number | null; up: string }
let last: { parts: Parts; frames: Frame[]; maximized: AppState['maximized'] } | null = null

/** After the last change everything stays where that brought it. */
const timeOf = (time: number | null) => time ?? Infinity

/** The frames at a moment, and the same list for the same moment. Without an animation of a frame it is the one of the board. */
export function framesAt(films: AppState['films'], frames: readonly Frame[], time: number | null): readonly Frame[] {
  if (!Object.values(films).some(({ frame }) => frame)) return frames
  return frames.map(frame => films[frame.id]?.frame?.at(timeOf(time), frame, upAxis()) ?? frame)
}

/** The state with the frames and the view that one sees. The same as long as nothing of it changes. */
export function atMoment(state: AppState): AppState {
  const { films, maximized, history } = state
  const { frames } = history.board
  if (!Object.values(films).some(({ frame }) => frame)) return state
  const { time } = usePlaying.getState()
  const parts: Parts = { films, maximized, frames, time, up: upAxis() }
  if (!last || (Object.keys(parts) as (keyof Parts)[]).some(key => last!.parts[key] !== parts[key])) {
    last = {
      parts, frames: [...framesAt(films, frames, time)],
      maximized: maximized && { ...maximized, view: films[maximized.id]?.frame?.viewFrom(timeOf(time), maximized.view, LIMITS.boardZoom) ?? maximized.view },
    }
  }
  return { ...state, maximized: last.maximized, history: { ...history, board: { ...history.board, frames: last.frames } } }
}

/** What the numbers of a frame mean at a moment, for its grid. */
export function coordinatesAt(state: Pick<AppState, 'films' | 'drawnIn'>, frame: Frame, time: number | null): ShownCoordinates | null {
  const shown = coordinatesShown(state, frame)
  return shown && (state.films[frame.id]?.frame?.coordinates(timeOf(time), shown) ?? shown)
}

/** What the numbers in the code of a frame mean where one sees it now, for whatever one takes hold of. */
export function coordinatesHere({ films }: Pick<AppState, 'films'>, { id, coordinates }: Frame, time = usePlaying.getState().time): ShownCoordinates | undefined {
  return coordinates && (films[id]?.frame?.coordinates(timeOf(time), coordinates) ?? coordinates)
}

/** What the user has to look at, so that one sees this view now. */
export const viewBehind = ({ films, maximized }: AppState, id: string, view: View): View =>
  films[id]?.frame?.viewBehind(timeOf(usePlaying.getState().time), view, maximized?.id === id ? LIMITS.boardZoom : LIMITS.frameZoom) ?? view

export function cameraBehind(state: AppState, id: string, look: Look): Look | Camera {
  const frame = findFrame(state, id)
  return (frame && state.films[id]?.frame?.cameraBehind(timeOf(usePlaying.getState().time), { ...frame.camera, ...look } as Camera, frame, upAxis())) ?? look
}
