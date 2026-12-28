import { create } from 'zustand'
import { newBoard, newId } from '../core/board/create'
import type { ShownCoordinates } from '../core/board/coordinates'
import { startHistory, type History } from '../core/board/history'
import type { Film } from '../core/board/film'
import type { Scene } from '../core/board/scene'
import type { Frame, View } from '../core/board/schema'
import type { CodeError } from '../runtime/protocol'

/** What the last run of a frame did. A run that the user did not start shows only when it takes long. */
export type Run =
  | { status: 'working'; /** For example which package is loading */ text?: string }
  | { status: 'done'; /** What the user does not see, and why */ warnings: readonly string[]; /** What the code printed */ output: string }
  | { status: 'failed'; error: CodeError; output: string }
  | { status: 'stopped'; message: string }

/** A message for the user that stays until it is closed or its cause is gone. One message for each `key`. */
export interface Notice {
  key: 'change' | 'file' | 'saving' | 'tab' | 'foreign' | 'leave' | '3d' | 'cloud' | 'size'
  kind: 'error' | 'info'
  text: string
  action?: { label: string; run: () => void }
}

/**
 * Everything the interface shows. The board is what the user made and what is saved. The scenes are
 * what the code drew, and can be calculated again. The rest belongs to this visit only.
 */
export interface AppState {
  history: History
  /** By the id of the frame. Of an animation it is the last picture */
  scenes: Readonly<Record<string, Scene>>
  /** The animations of the frames that have one. `playing.ts` knows which moment is shown */
  films: Readonly<Record<string, Film>>
  runs: Readonly<Record<string, Run>>
  /** The code that drew the scene of a frame. Its lines fit to the objects only while the frame has this code */
  drawnBy: Readonly<Record<string, string>>
  /** The coordinates that the scene of a frame was calculated with, or null for straight axes. The grid follows the scene */
  drawnIn: Readonly<Record<string, ShownCoordinates | null>>
  selectedId: string | null
  /** What a form that is open tries out in a frame, see `previewCode` */
  preview: { id: string } & ({ status: 'working' } | { status: 'done'; warnings: readonly string[] } | { status: 'failed'; message: string }) | null
  /** A frame that an open form made. It is not saved and no step of undo, until the user adds it */
  trialId: string | null
  /** The zoom is in pixels per unit. The zoom of the frame on the board stays in proportion to it */
  maximized: { id: string; view: View; zoomRatio: number } | null
  /** Frames from a file. Their code can be anybody's, so it only runs when the user presses Run */
  foreignIds: ReadonlySet<string>
  notices: readonly Notice[]
  /** The boards in this browser, last changed first */
  boards: readonly { id: string; name: string; updatedAt: number }[]
  /** False until the database has answered */
  areBoardsKnown: boolean
  /** False while the board of the address is not there yet */
  isOpen: boolean
  /** `off`: another tab saves this board */
  saving: 'saved' | 'pending' | 'failed' | 'off'
}

export const emptyState = (): AppState => ({
  history: startHistory(newBoard(newId())),
  scenes: {},
  films: {},
  runs: {},
  drawnBy: {},
  drawnIn: {},
  selectedId: null,
  preview: null,
  trialId: null,
  maximized: null,
  foreignIds: new Set(),
  notices: [],
  boards: [],
  areBoardsKnown: false,
  isOpen: false,
  saving: 'saved',
})

/** Read with a selector, so that a component renders only when its part changes. Change it with `actions`. */
export const useApp = create<AppState>(emptyState)

export const currentBoard = () => useApp.getState().history.board

export const findFrame = (state: AppState, id: string | null): Frame | undefined =>
  id === null ? undefined : state.history.board.frames.find(frame => frame.id === id)

/** All that the code of a frame has drawn, also what is gone at the end of its animation. */
export const wholeScene = ({ scenes, films }: Pick<AppState, 'scenes' | 'films'>, id: string): Scene => films[id]?.scene ?? scenes[id] ?? []

/** What the picture of a frame shows now. While a new one is calculated, its grid has to fit to the old one. */
export const coordinatesShown = ({ drawnIn }: Pick<AppState, 'drawnIn'>, { id, coordinates }: Frame): ShownCoordinates | null =>
  drawnIn[id] === undefined ? coordinates ?? null : drawnIn[id]
