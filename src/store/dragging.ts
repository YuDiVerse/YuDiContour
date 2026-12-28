import { newId } from '../core/board/create'
import type { Grabbed } from '../core/board/grab'
import { slidersOf } from '../core/board/inputs'
import { startMove, type Step } from '../core/board/moves'
import type { Scene } from '../core/board/scene'
import { movableAt } from '../core/code/movable'
import { dispatch, select } from './actions'
import { indexOf, useMoving, type Picked } from './moving'
import { keepPreview, previewCode } from './runner'
import { currentBoard, findFrame, useApp } from './state'

/**
 * Moves the object in hand. The board changes once, at the end, so a drag is one step of undo, and a page that closes loses
 * nothing but the drag.
 */

const { getState, setState } = useMoving

/** Takes an object in hand, or none. */
export function pick(frameId: string, scene: Scene, grabbed: Grabbed | null): void {
  const object = grabbed && scene[grabbed.index]
  const picked: Picked | null = object && {
    frameId, line: object.line, type: object.type, handle: grabbed.handle,
    which: scene.slice(0, grabbed.index).filter(one => one.line === object.line && one.type === object.type).length,
  }
  if (picked) select(frameId)
  setState({ picked, note: null })
}

export interface Drag {
  /** Where the point was at the start, in the coordinates of the code. */
  readonly at: readonly number[]
  /** Gives where the point really is. */
  to(target: readonly number[]): readonly number[]
  end(): void
  cancel(): void
}

/** What of the picked object the code can move, or why it cannot. */
export function dragOf(picked: Picked, scene: Scene): Drag | { why: string } {
  const { frameId, line, type, handle } = picked
  const frame = findFrame(useApp.getState(), frameId)
  const object = scene[indexOf(scene, picked)]
  if (!frame || !object || line === undefined) return { why: 'Only the code can move this.' }
  if (useApp.getState().drawnBy[frameId] !== frame.code) return { why: 'The code has changed since this picture. Run it first, and then move this.' }
  const others = scene.filter(one => one.line === line && one !== object)
  if (others.some(one => one.type === type)) return { why: `Line ${line} draws more than this, so only the code can move it.` }
  const movable = movableAt(frame.code, line, type, frame.parameters.map(({ name }) => name))
  if ('why' in movable) return movable
  const move = startMove({ code: frame.code, parameters: frame.parameters, coordinates: frame.coordinates, object, movable, handle })
  if (!move) return { why: `Line ${line} calculates this point, so only the code can move it.` }

  let last: Step | null = null
  const drag: Drag = {
    at: move.at,
    to(target) {
      last = move.to(target)
      const sliders = last.movesSliders ? { frameId, values: slidersOf({ parameters: last.sliders }) } : null
      setState({ isMoving: true, sliders, held: last.object && { frameId, object: last.object, instead: picked, waits: null } })
      // Nothing but this object changes when no slider moves and its line draws nothing else
      if (last.movesSliders || movable.isUsed || others.length > 0 || !last.object) {
        previewCode(frameId, { code: last.code, sliders: last.sliders, isDraft: true })
      }
      return last.at
    },
    end() {
      if (!last || !keep(frameId, last)) return drag.cancel()
      setState({ isMoving: false, sliders: null })
      const { scenes } = useApp.getState()
      const { held } = getState()
      if (held) setState({ held: { ...held, waits: { code: last.code, scene: scenes[frameId] } } })
      keepPreview(frameId)
    },
    cancel() {
      setState({ isMoving: false, sliders: null, held: null })
      previewCode(frameId, null)
    },
  }
  return drag
}

/** Changes the board. False when nothing is new, or when that is not possible. */
function keep(frameId: string, { code, sliders, movesSliders }: Step): boolean {
  const { frames, lesson } = currentBoard()
  const frame = frames.find(({ id }) => id === frameId)
  if (!frame || (frame.code === code && !movesSliders)) return false
  const gesture = newId()
  // Whoever only looks can still move sliders
  const isDone = frame.code === code
    ? dispatch({ type: 'setParameters', id: frameId, parameters: [...sliders] }, gesture)
    : dispatch({ type: 'setContent', id: frameId, code, parameters: [...sliders] }, gesture)
  // In a lesson the sliders with the same name are one
  for (const other of isDone && lesson ? frames : []) {
    const parameters = other.parameters.map(one => {
      const value = sliders.find((slider, index) => slider.name === one.name && slider !== frame.parameters[index])?.value
      return value === undefined ? one : { ...one, value }
    })
    if (other !== frame && parameters.some((one, index) => one !== other.parameters[index])) dispatch({ type: 'setParameters', id: other.id, parameters }, gesture)
  }
  return isDone
}

/** Says why the object in hand does not move. */
export const explain = (why: string, { frameId, line }: Picked): void => setState({ note: { text: why, frameId, line: line ?? null } })
