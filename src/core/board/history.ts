import { applyCommand, type Command } from './commands'
import { LIMITS } from './limits'
import { cameraSchema, type Board, type Camera, type Frame, type View } from './schema'

/** The board and the way back. The boards share all parts that did not change, so a step takes little memory. */
export interface History {
  readonly board: Board
  readonly past: readonly Board[]
  readonly future: readonly Board[]
  /** The last change, to join the next one with it */
  readonly last: { key: string; time: number } | null
  /** The ids of gestures that have a step already, see `execute` */
  readonly gestures: ReadonlySet<string>
}

const MAX_STEPS = 200
/** Changes of the same thing within this time are one step, for example while a slider moves. */
const JOIN_MS = 1000
const NONE: ReadonlySet<string> = new Set()

export const startHistory = (board: Board): History => ({ board, past: [], future: [], last: null, gestures: NONE })

/** Two commands with the same key can be one step. Adding and deleting always are steps of their own. */
function joinKey(command: Command): string | null {
  switch (command.type) {
    case 'changeFrame': return `change ${command.id} ${Object.keys(command.changes).sort()}`
    case 'moveFrame': return `move ${command.id}`
    case 'setCode': return `code ${command.id}`
    case 'setParameters': return `parameters ${command.id} ${command.parameters.map(({ name }) => name)}`
    case 'changeSettings': return `settings ${Object.keys(command.changes).sort()}`
    default: return null
  }
}

export type ExecuteResult = { ok: true; history: History } | { ok: false; message: string }

/**
 * `time` is in milliseconds, from any clock that only goes forward. All changes with the same `gesture` are one step, however
 * long they take and whatever else changes in between, for example while a slider plays.
 */
export function execute(history: History, command: Command, time: number, gesture?: string): ExecuteResult {
  const result = applyCommand(history.board, command)
  if (!result.ok) return result
  if (result.board === history.board) return { ok: true, history }
  const key = joinKey(command)
  const { last, gestures } = history
  const joins = gesture === undefined ? key !== null && last?.key === key && time - last.time <= JOIN_MS : gestures.has(gesture)
  return {
    ok: true,
    history: {
      board: result.board,
      past: joins ? history.past : [...history.past, history.board].slice(-MAX_STEPS),
      future: [],
      // A gesture that goes on does not end what the user does beside it
      last: gesture !== undefined ? (joins ? last : null) : key === null ? null : { key, time },
      gestures: gesture === undefined || joins ? gestures : new Set([...gestures, gesture]),
    },
  }
}

/** Several commands as one step, or none of them. Those that need a frame which is gone are not possible. */
export function executeAll(history: History, commands: readonly Command[]): ExecuteResult {
  let { board } = history
  for (const command of commands) {
    const result = applyCommand(board, command)
    if (!result.ok) return result
    board = result.board
  }
  if (board === history.board) return { ok: true, history }
  return { ok: true, history: { board, past: [...history.past, history.board].slice(-MAX_STEPS), future: [], last: null, gestures: NONE } }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** The nearest view that a board may have, or null when a number is not finite. */
export function allowedView({ x, y, zoom }: View, [min, max]: readonly [number, number]): View | null {
  if (![x, y, zoom].every(Number.isFinite)) return null
  const limit = LIMITS.coordinate
  return { x: clamp(x, -limit, limit), y: clamp(y, -limit, limit), zoom: clamp(zoom, min, max) }
}

/**
 * Looking around is not a change: panning, zooming and turning the camera are saved with the board,
 * but they are no steps, and undo does not move the picture under the user's hand. A view that is not
 * possible changes nothing.
 */
export function lookAtBoard(history: History, view: View): History {
  const allowed = allowedView(view, LIMITS.boardZoom)
  return allowed ? { ...history, board: { ...history.board, view: allowed } } : history
}

export function lookIntoFrame(history: History, id: string, look: { view?: View; camera?: Camera }): History {
  const { board } = history
  const frame = board.frames.find(one => one.id === id)
  if (!frame) return history
  const view = look.view ? allowedView(look.view, LIMITS.frameZoom) : frame.view
  const camera = look.camera ? cameraSchema.safeParse(look.camera) : { success: true as const, data: frame.camera }
  if (!view || !camera.success) return history
  const next = { ...frame, view, camera: camera.data }
  return { ...history, board: { ...board, frames: board.frames.map(one => (one === frame ? next : one)) } }
}

/** The same steps for a copy of the board. */
export function withBoardId({ board, past, future }: History, id: string): History {
  const renamed = (one: Board): Board => ({ ...one, id })
  return { board: renamed(board), past: past.map(renamed), future: future.map(renamed), last: null, gestures: NONE }
}

const withViewsOf = (target: Board, { view, frames }: Board): Board => {
  const current = new Map(frames.map(frame => [frame.id, frame]))
  const keepView = (frame: Frame): Frame => {
    const now = current.get(frame.id)
    return !now || (now.view === frame.view && now.camera === frame.camera) ? frame : { ...frame, view: now.view, camera: now.camera }
  }
  return { ...target, view, frames: target.frames.map(keepView) }
}

export function undo(history: History): History {
  const previous = history.past.at(-1)
  if (!previous) return history
  return {
    board: withViewsOf(previous, history.board),
    past: history.past.slice(0, -1),
    future: [history.board, ...history.future],
    last: null,
    gestures: NONE,
  }
}

export function redo(history: History): History {
  const [next, ...future] = history.future
  if (!next) return history
  return { board: withViewsOf(next, history.board), past: [...history.past, history.board], future, last: null, gestures: NONE }
}
