import { create } from 'zustand'
import { frameFromDraft, startDraft, type Draft, type Plane } from '../core/board/draft'
import { newId } from '../core/board/create'
import { rootOf } from '../core/board/space'
import type { Frame, Mode } from '../core/board/schema'
import { addFrame } from './actions'
import { findFrame, type AppState } from './state'

/** The 3D frame that the user is drawing. It is not a part of the board before it is finished. */
interface DraftState {
  draft: Draft | null
  /** Of a frame that the user draws on the board. Inside a 3D frame it is always 3D. */
  mode: Mode
  /** Stays for the next frame. */
  plane: Plane
  /** Why the last click changed nothing. */
  problem: string | null
}

export const useDraft = create<DraftState>(() => ({ draft: null, mode: '2d', plane: 'xy', problem: null }))

/** The 3D frame that a new one would lie in: the selected one. Outside of it, drawing makes a frame on the board. */
export function draftParent(state: AppState): Frame | null {
  const frame = findFrame(state, state.selectedId ?? state.maximized?.id ?? null)
  return rootOf(state.history.board.frames, frame) && frame!
}

/** The draft for this parent. A draft for another one ends. */
export function draftFor(parent: Frame): Draft {
  const { draft, plane } = useDraft.getState()
  return draft?.parentId === parent.id ? draft : startDraft(parent.id, plane)
}

export const setDraft = (draft: Draft | null, problem: string | null = null) => useDraft.setState({ draft, problem })

/** A plane can only change before there is an origin on it. */
export const choosePlane = (plane: Plane) => useDraft.setState(({ draft }) =>
  ({ plane, problem: null, draft: draft && draft.points.length === 0 ? { ...draft, plane, next: null } : draft }))

/** Makes the frame. Base vectors that the user did not choose are the usual ones. False without an origin. */
export function finishDraft(): boolean {
  const { draft } = useDraft.getState()
  const frame = draft && frameFromDraft(draft, newId())
  if (!frame) return false
  setDraft(null)
  addFrame(frame)
  return true
}
