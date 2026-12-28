import { hasWork } from '../../core/board/inputs'
import type { Frame } from '../../core/board/schema'
import { runByUser } from '../../store/actions'
import { stopRun } from '../../store/runner'
import { findFrame, useApp, type AppState } from '../../store/state'
import { usePython } from './usePython'

/** The frame that the user chose: the selected one, or else the maximized one. */
export const chosenFrame = (state: AppState): Frame | undefined => findFrame(state, state.selectedId ?? state.maximized?.id ?? null)

/** The frame that Code and Run mean: the chosen one or the only one. */
export function frameInHand(state: AppState): Frame | undefined {
  const { frames } = state.history.board
  return chosenFrame(state) ?? (frames.length === 1 ? frames[0] : undefined)
}

/** The frames that Run means. Without a selected one they are all that have something to run. */
function framesToRun(state: AppState): Frame[] {
  const frame = frameInHand(state)
  return frame ? [frame] : state.history.board.frames.filter(hasWork)
}

export function runShown(): void {
  const state = useApp.getState()
  const frames = framesToRun(state)
  const working = frames.filter(({ id }) => state.runs[id]?.status === 'working')
  if (working.length > 0) working.forEach(({ id }) => stopRun(id))
  else frames.forEach(({ id }) => runByUser(id))
}

export function useRunState(): { isWorking: boolean; isReady: boolean; hasCode: boolean } {
  const isWorking = useApp(state => framesToRun(state).some(({ id }) => state.runs[id]?.status === 'working'))
  const hasCode = useApp(state => framesToRun(state).some(hasWork))
  return { isWorking, isReady: usePython().state === 'ready', hasCode }
}
