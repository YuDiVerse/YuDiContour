import { layoutOf, layoutOfMaximized, type Layout } from '../core/board/layout'
import type { Size } from '../core/math/camera'
import { findFrame, type AppState } from './state'

/** Where the frames lie for a state of the app. */

/** The board, or the frame that fills the window. */
export type Shown = 'board' | 'maximized'

type Looked = Pick<AppState, 'history' | 'maximized'>

function calculate({ history: { board }, maximized }: Looked, shown: Shown, size: Size): Layout {
  return shown === 'maximized' && maximized
    ? layoutOfMaximized(board.frames, maximized.id, maximized.view, size)
    : layoutOf(board.frames, board.view, size)
}

/** The last layout of each kind, because several parts of the app ask for the same one. */
const last = new Map<Shown, { frames: unknown; view: unknown; size: Size; layout: Layout }>()

/** Without a maximized frame, `maximized` is the board. */
export function layoutIn(state: Looked, wanted: Shown, size: Size): Layout {
  const shown = state.maximized ? wanted : 'board'
  const { frames } = state.history.board
  const view = shown === 'maximized' ? state.maximized : state.history.board.view
  const old = last.get(shown)
  if (old && old.frames === frames && old.view === view && old.size.width === size.width && old.size.height === size.height) return old.layout
  const layout = calculate(state, shown, size)
  last.set(shown, { frames, view, size, layout })
  return layout
}

/** Whether a frame is seen on the board or in the maximized frame. */
export function shownIn(state: AppState, id: string): Shown {
  for (let frame = findFrame(state, id); frame; frame = findFrame(state, frame.parentId)) if (frame.id === state.maximized?.id) return 'maximized'
  return 'board'
}
