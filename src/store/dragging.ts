import { newId } from '../core/board/create'
import type { Grabbed, Handle } from '../core/board/grab'
import { slidersOf } from '../core/board/inputs'
import { hasGround } from '../core/board/coordinates'
import { dropLines } from '../core/board/drop'
import { startMove, type Step } from '../core/board/moves'
import type { Scene } from '../core/board/scene'
import type { Frame, Parameter } from '../core/board/schema'
import { firstLineOf } from '../core/code/describe'
import { movableAt, withoutCall } from '../core/code/movable'
import { handlesIn } from '../core/board/grab'
import { dispatch, runByUser, select } from './actions'
import { indexOf, useMoving, type Picked } from './moving'
import { keepPreview, previewCode } from './runner'
import { coordinatesHere } from './shown'
import { currentBoard, findFrame, useApp } from './state'
import { useUi } from './ui'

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
  setState({ picked, note: null, says: null })
}

/** Takes an object of the list in hand, and with the next press the next one of its points. */
export function pickNext(frameId: string, scene: Scene, object: Scene[number]): void {
  const { picked } = getState()
  const index = scene.indexOf(object)
  const handles = handlesIn(object).map(({ handle }) => handle)
  // The start of an arrow and the place of a text move the whole, and so does the only point
  const isWhole = ({ part }: Handle) => part === 'start' || part === 'place' || (part === 'point' && handles.length === 1)
  const stops = [...(handles.length === 0 || handles.some(isWhole) ? [null] : []), ...handles.filter(handle => !isWhole(handle))]
  const isMine = picked?.frameId === frameId && indexOf(scene, picked) === index
  const at = isMine ? stops.findIndex(stop => stop?.part === picked.handle?.part && stop?.index === picked.handle?.index) : -1
  pick(frameId, scene, { index, handle: stops[(at + 1) % stops.length] })
}

/** Takes the line of the object in hand out of the code, or says why that would take more away. */
export function deletePicked(): void {
  const { picked } = getState()
  const state = useApp.getState()
  const frame = picked && findFrame(state, picked.frameId)
  if (!frame) return
  const scene = state.scenes[frame.id] ?? []
  const object = scene[indexOf(scene, picked)] as Scene[number] | undefined
  deleteLine(frame, object && object.type !== 'grid' ? firstLineOf(object) : picked.line, picked)
}

/** The same for a line, with everything that an animation does with it. */
export function deleteLine(frame: Frame, line: number | undefined, picked: Picked = { frameId: frame.id, line, type: 'points', which: 0, handle: null }): void {
  const isCurrent = useApp.getState().drawnBy[frame.id] === frame.code
  const code = isCurrent && line !== undefined ? withoutCall(frame.code, line) : null
  if (code !== null) {
    if (dispatch({ type: 'setCode', id: frame.id, code })) runByUser(frame.id)
    return
  }
  explain(isCurrent ? line === undefined ? 'Only the code can delete this.' : `Line ${line} does more than draw this, or something else needs it, so only the code can delete it.` : 'The code has changed since this picture. Run it first, and then delete this.', picked)
}

export interface Drag {
  /** Where the point was at the start, in the coordinates of the code. */
  readonly at: readonly number[]
  /** Gives where the point really is. */
  to(target: readonly number[]): readonly number[]
  end(): void
  cancel(): void
}

type Mover = (picked: Picked, scene: Scene) => Drag | { why: string }
/** The form for animations: while it is open, the pointer says where something goes, and its line stays as it is. */
let other: Mover | null = null
export const takeOver = (mover: Mover | null): void => { other = mover }

/** What of the picked object the code can move, or why it cannot. */
export function dragOf(picked: Picked, scene: Scene): Drag | { why: string } {
  if (other) return other(picked, scene)
  const { frameId, line, type, handle } = picked
  const frame = findFrame(useApp.getState(), frameId)
  const object = scene[indexOf(scene, picked)]
  if (!frame || !object || line === undefined) return { why: 'Only the code can move this.' }
  const coordinates = coordinatesHere(useApp.getState(), frame)
  if (!hasGround(coordinates)) return { why: 'This frame has coordinates of its own, so only the code can move this.' }
  // After a move its scene is still on the way, and `scene` has the object as it is held
  const { held } = getState()
  const isOnTheWay = held?.waits?.code === frame.code && held.object === object
  if (useApp.getState().drawnBy[frameId] !== frame.code && !isOnTheWay) return { why: 'The code has changed since this picture. Run it first, and then move this.' }
  if ('isPlayed' in object && object.isPlayed) return { why: 'The animation brings this here. Change where it starts in the list of objects, or let it go on with “Animate”.' }
  const others = scene.filter(one => one.line === line && one !== object)
  if (others.some(one => one.type === type)) return { why: `Line ${line} draws more than this, so only the code can move it.` }
  const movable = movableAt(frame.code, line, type, frame.parameters.map(({ name }) => name))
  if ('why' in movable) return movable
  const move = startMove({ code: frame.code, parameters: frame.parameters, coordinates, object, movable, handle, onlySliders: useUi.getState().isViewer })
  if (!move) return { why: `Line ${line} calculates this point, so only the code can move it.` }

  let last: Step | null = null
  let hasPreview = false
  const drag: Drag = {
    at: move.at,
    to(target) {
      last = move.to(target)
      const sliders = last.movesSliders ? { frameId, values: slidersOf({ parameters: last.sliders }) } : null
      setState({ isMoving: true, sliders, held: last.object && { frameId, object: last.object, instead: picked, waits: null, ...(frame.mode === '3d' && { beside: dropLines(last.object, handle) }) } })
      // Nothing but this object changes when no slider moves and its line draws nothing else. A slider that is back needs its picture too
      if (hasPreview || last.movesSliders || movable.isUsed || others.length > 0 || !last.object) {
        hasPreview = true
        previewCode(frameId, { code: last.code, sliders: last.sliders, isDraft: true })
      }
      return last.at
    },
    end() {
      if (!last || !keep(frame, last)) return drag.cancel()
      setState({ isMoving: false, sliders: null })
      const { scenes } = useApp.getState()
      const { held } = getState()
      if (held) setState({ held: { ...held, beside: [], waits: { code: last.code, scene: scenes[frameId] } } })
      keepPreview(frameId)
    },
    cancel() {
      previewCode(frameId, null)
      // The move before this one can still be on its way
      const isLate = isOnTheWay && useApp.getState().drawnBy[frameId] !== frame.code
      setState({ isMoving: false, sliders: null, held: isLate ? held : null })
    },
  }
  return drag
}

/** Changes the board. False when nothing is new, or when that is not possible. `before` is the frame at the start: nothing that came in between is lost. */
function keep(before: Frame, { code, sliders, movesSliders }: Step): boolean {
  const { frames, lesson } = currentBoard()
  const frame = frames.find(({ id }) => id === before.id)
  if (!frame || frame.code !== before.code || (code === before.code && !movesSliders)) return false
  const gesture = newId()
  // Only those that this has moved. Another one can have changed or play meanwhile
  const moved = new Map(sliders.filter((slider, index) => slider !== before.parameters[index]).map(({ name, value }) => [name, value]))
  const withMoved = (all: readonly Parameter[]) => all.map(one => (moved.has(one.name) ? { ...one, value: moved.get(one.name)! } : one))
  // Whoever only looks can still move sliders
  const isDone = frame.code === code
    ? dispatch({ type: 'setParameters', id: frame.id, parameters: withMoved(frame.parameters) }, gesture)
    : dispatch({ type: 'setContent', id: frame.id, code, parameters: withMoved(frame.parameters) }, gesture)
  // In a lesson the sliders with the same name are one
  for (const other of isDone && lesson ? frames : []) {
    const parameters = withMoved(other.parameters)
    if (other !== frame && parameters.some((one, index) => one !== other.parameters[index])) dispatch({ type: 'setParameters', id: other.id, parameters }, gesture)
  }
  return isDone
}

/** Says why the object in hand does not move. */
export const explain = (why: string, { frameId, line }: Picked): void => setState({ note: { text: why, frameId, line: line ?? null } })
