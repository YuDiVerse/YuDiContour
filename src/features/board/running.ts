import type { Frame } from '../../core/board/schema'
import { runByUser } from '../../store/actions'
import { stopRun } from '../../store/runner'
import { findFrame, useApp, type AppState } from '../../store/state'
import { usePython } from './usePython'

/** The frame that Code, Properties and Run mean: the selected one, the maximized one, or the only one. */
export function frameInHand(state: AppState): Frame | undefined {
  const { frames } = state.history.board
  return findFrame(state, state.selectedId ?? state.maximized?.id ?? null) ?? (frames.length === 1 ? frames[0] : undefined)
}

/** The frames that Run means. Without a selected one they are all that have code. */
function framesToRun(state: AppState): Frame[] {
  const frame = frameInHand(state)
  return frame ? [frame] : state.history.board.frames.filter(({ code }) => code.trim() !== '')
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
  const hasCode = useApp(state => framesToRun(state).some(({ code }) => code.trim() !== ''))
  return { isWorking, isReady: usePython().state === 'ready', hasCode }
}
