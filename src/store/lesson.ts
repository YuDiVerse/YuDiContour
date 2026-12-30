import { atStep, betweenSteps } from '../core/board/lesson'
import type { Board } from '../core/board/schema'
import { showStep } from './actions'
import { holdStart, playWhenThere } from './playing'
import { wantsStillness } from './preferences'
import { currentBoard, findFrame, useApp } from './state'

/** Goes through the steps of a lesson. Like looking around it is no step of undo, so a lesson that was only read is not saved. */

const MOVE_MS = 700

function show(board: Board, isMoving = false): void {
  showStep(board, isMoving)
  const { maximized } = useApp.getState()
  const frame = findFrame(useApp.getState(), maximized?.id ?? null)
  // A flat frame that fills the board has a view of its own there
  if (maximized && frame?.mode === '2d') useApp.setState({ maximized: { ...maximized, view: { ...frame.view, zoom: frame.view.zoom / maximized.zoomRatio } } })
}

let request = 0

export function goToStep(index: number): void {
  cancelAnimationFrame(request)
  const from = currentBoard()
  const to = atStep(from, index)
  if (to === from) return
  holdStart()
  const arrive = (board: Board) => {
    show(board)
    playWhenThere()
  }
  if (wantsStillness()) return arrive(to)
  let shown = betweenSteps(from, to, 0)
  show(shown, true)
  const start = performance.now()
  request = requestAnimationFrame(function move(time) {
    const now = currentBoard()
    if (now !== shown) {
      // The user did something in between. The step still arrives, because its text speaks about its values
      if (now.id === to.id && now.lesson?.at === index) arrive(atStep(now, index))
      return
    }
    const part = Math.min(1, Math.max(0, time - start) / MOVE_MS)
    shown = part < 1 ? betweenSteps(from, to, part * part * (3 - 2 * part)) : to
    if (part === 1) return arrive(shown)
    show(shown, true)
    request = requestAnimationFrame(move)
  })
}
