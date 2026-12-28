import { add, type Vec3 } from '../math/vec'
import { renewFrames, tooLarge, writeBoard } from './file'
import { coordinatesInMode, isOfMapping, withSliderName } from './coordinates'
import { byteLength, LIMITS } from './limits'
import { STEP_SLIDER } from './lesson'
import { describeIssues, structureProblems } from './problems'
import { frameSchema, settingsSchema, tableSchema, type Board, type Coordinates, type Frame, type Mode, type Parameter, type Settings, type TableAbout } from './schema'

/** Every change that can be undone. The interface, an import and later the assistant all use these. */
export type Command =
  | { type: 'addFrames'; frames: Frame[] }
  | { type: 'changeFrame'; id: string; changes: Partial<Pick<Frame, 'name' | 'origin' | 'basis' | 'bounds' | 'gridStep' | 'showsBasis'>> }
  | { type: 'moveFrame'; id: string; by: Vec3 }
  | { type: 'deleteFrames'; ids: string[] }
  | { type: 'setCode'; id: string; code: string }
  | { type: 'setParameters'; id: string; parameters: Parameter[] }
  /** What a form writes: a line of code, and the sliders that it needs. */
  | { type: 'setContent'; id: string; code: string; parameters: Parameter[] }
  /** `codes` has the code of each frame with the new name, see `renamedCodes`. In a lesson sliders with the same name are one, and the steps name them too. */
  | { type: 'renameSlider'; id: string; name: string; to: string; codes: Readonly<Record<string, string>> }
  | { type: 'setMode'; id: string; mode: Mode }
  /** What the numbers of the frame mean. Null is for straight axes. */
  | { type: 'setCoordinates'; id: string; coordinates: Coordinates | null }
  | { type: 'changeSettings'; changes: Partial<Settings> }
  /** Adds a table of data, or puts it in the place of the one with this name. */
  | { type: 'putData'; table: TableAbout }
  | { type: 'removeData'; name: string }

/** `board` is the same object when the command changes nothing. */
export type CommandResult = { ok: true; board: Board } | { ok: false; message: string }

const failed = (message: string): CommandResult => ({ ok: false, message })
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The ids of the given frames and of all frames inside them. */
export function withDescendants(frames: readonly Frame[], ids: Iterable<string>): Set<string> {
  const found = new Set(ids)
  for (let size = -1; size !== found.size;) {
    size = found.size
    for (const { id, parentId } of frames) if (parentId !== null && found.has(parentId)) found.add(id)
  }
  return found
}

/** A copy of a frame and of all frames inside it, a little to the side, for `addFrames`. */
export function copyFrame(board: Board, id: string, newId: () => string): Frame[] {
  const ids = withDescendants(board.frames, [id])
  const original = board.frames.find(frame => frame.id === id)
  const copies = renewFrames(board.frames.filter(frame => ids.has(frame.id)), newId, original?.parentId ?? null)
  const root = board.frames.filter(frame => ids.has(frame.id)).findIndex(frame => frame.id === id)
  return copies.map((frame, index) => (index === root ? { ...frame, ...placeAfterMove(frame, [1, -1, 0]) } : frame))
}

/** The new place of a frame that moves, in the coordinates of its parent. */
export const placeAfterMove = ({ origin, bounds }: Frame, by: Vec3): Pick<Frame, 'origin' | 'bounds'> =>
  ({ origin: add(origin as Vec3, by), bounds: { ...bounds, x: bounds.x + by[0], y: bounds.y + by[1] } })

/** The board after the command, or why the command is not possible. The given board is never changed. */
export function applyCommand(board: Board, command: Command): CommandResult {
  if (command.type === 'changeSettings') {
    const settings = settingsSchema.safeParse({ ...board.settings, ...command.changes })
    if (!settings.success) return failed(describeIssues(settings.error.issues, ['settings'])[0])
    return { ok: true, board: same(settings.data, board.settings) ? board : { ...board, settings: settings.data } }
  }
  if (command.type === 'putData' || command.type === 'removeData') return withData(board, command)
  if (command.type === 'addFrames') {
    if (command.frames.length === 0) return { ok: true, board }
    if (board.frames.length + command.frames.length > LIMITS.frames) {
      return failed(`A board can have up to ${LIMITS.frames} frames.`)
    }
    return checked(board, [...board.frames, ...command.frames], new Set(command.frames))
  }
  if (command.type === 'deleteFrames') {
    const gone = withDescendants(board.frames, command.ids)
    const frames = board.frames.filter(frame => !gone.has(frame.id))
    return { ok: true, board: frames.length === board.frames.length ? board : { ...board, frames } }
  }

  const frame = board.frames.find(({ id }) => id === command.id)
  if (!frame) return failed('This frame does not exist any more.')
  const changed = new Map<string, Frame>()
  switch (command.type) {
    case 'changeFrame': {
      const next = { ...frame, ...command.changes }
      if (same(next, frame)) return { ok: true, board }
      changed.set(frame.id, next)
      break
    }
    case 'moveFrame':
      if (command.by.every(value => value === 0)) return { ok: true, board }
      changed.set(frame.id, { ...frame, ...placeAfterMove(frame, command.by) })
      break
    case 'setCode':
      if (command.code === frame.code) return { ok: true, board }
      changed.set(frame.id, { ...frame, code: command.code })
      break
    case 'setParameters': {
      if (same(command.parameters, frame.parameters)) return { ok: true, board }
      changed.set(frame.id, { ...frame, parameters: command.parameters })
      break
    }
    case 'setContent': {
      const next = { ...frame, code: command.code, parameters: command.parameters }
      if (same(next, frame)) return { ok: true, board }
      changed.set(frame.id, next)
      break
    }
    case 'renameSlider': {
      const { name, to, codes } = command
      const { lesson } = board
      const has = ({ parameters }: Frame, wanted: string) => parameters.some(one => one.name === wanted)
      const all = lesson ? board.frames : [frame]
      if (!has(frame, name) || name === to) return { ok: true, board }
      if ((lesson && to === STEP_SLIDER) || all.some(one => has(one, to))) return failed(`There is a slider ${to} already.`)
      if (isOfMapping(to) && all.some(one => has(one, name) && one.coordinates?.type === 'own')) return failed(`${to} is a coordinate of the mapping. Choose another name.`)
      for (const one of all) {
        if (has(one, name)) changed.set(one.id, { ...withCoordinates(one, withSliderName(one.coordinates, name, to)), code: codes[one.id] ?? one.code, parameters: one.parameters.map(slider => (slider.name === name ? { ...slider, name: to } : slider)) })
      }
      if (!lesson) break
      const newName = (old: string) => (old === name ? to : old)
      const steps = lesson.steps.map(({ sliders, hidden, ...step }) => ({
        ...step,
        ...(sliders && { sliders: Object.fromEntries(Object.entries(sliders).map(([old, value]) => [newName(old), value])) }),
        ...(hidden && { hidden: hidden.map(newName) }),
      }))
      return checked({ ...board, lesson: { ...lesson, steps } }, board.frames.map(one => changed.get(one.id) ?? one), new Set(changed.values()))
    }
    case 'setCoordinates': {
      const next = withCoordinates(frame, command.coordinates ?? undefined)
      if (same(next, frame)) return { ok: true, board }
      changed.set(frame.id, next)
      break
    }
    case 'setMode': {
      if (command.mode === frame.mode) return { ok: true, board }
      const parent = board.frames.find(({ id }) => id === frame.parentId)
      if (command.mode === '2d' && parent?.mode === '3d') return failed('A frame inside a 3D frame is always 3D.')
      // A 2D frame has no place in a 3D view, so the frames inside change too
      const ids = withDescendants(board.frames, [frame.id])
      for (const one of board.frames) {
        if (!ids.has(one.id) || one.mode === command.mode) continue
        changed.set(one.id, { ...withCoordinates(one, one.coordinates && coordinatesInMode(one.coordinates, command.mode)), mode: command.mode })
      }
      break
    }
  }
  return checked(board, board.frames.map(one => changed.get(one.id) ?? one), new Set(changed.values()))
}

function withCoordinates({ coordinates: _, ...frame }: Frame, coordinates: Coordinates | undefined): Frame {
  return { ...frame, ...(coordinates && { coordinates }) }
}

function withData(board: Board, command: Extract<Command, { type: 'putData' | 'removeData' }>): CommandResult {
  const { data = [], ...rest } = board
  if (command.type === 'removeData') {
    const left = data.filter(({ name }) => name !== command.name)
    return { ok: true, board: left.length === data.length ? board : left.length > 0 ? { ...board, data: left } : rest }
  }
  const result = tableSchema.safeParse(command.table)
  if (!result.success) return failed(`This data is not possible: ${describeIssues(result.error.issues, ['data'])[0]}.`)
  const table = result.data
  const at = data.findIndex(({ name }) => name === table.name)
  if (at < 0 && data.length >= LIMITS.tables) return failed(`A board can have up to ${LIMITS.tables} tables of data.`)
  if (at >= 0 && same(data[at], table)) return { ok: true, board }
  const next = { ...board, data: at < 0 ? [...data, table] : data.map((one, index) => (index === at ? table : one)) }
  const bytes = byteLength(writeBoard(next))
  return bytes > LIMITS.boardBytes ? failed(tooLarge(bytes)) : { ok: true, board: next }
}

function checked(board: Board, frames: Frame[], changed: ReadonlySet<Frame>): CommandResult {
  for (const frame of changed) {
    const result = frameSchema.safeParse(frame)
    if (!result.success) return failed(`This change is not possible: ${describeIssues(result.error.issues)[0]}.`)
  }
  const [problem] = structureProblems(frames)
  if (problem) return failed(`This change is not possible: ${problem}.`)
  const next = { ...board, frames }
  // Counting bytes takes time, so it is only done near the limit. A character has at most three bytes,
  // and six when JSON escapes it. The rest of a frame has less than 6 KB
  const most = frames.reduce((sum, { code }) => sum + 6 * code.length + 6 * 1024, 6 * JSON.stringify(board.data ?? []).length)
  if (most > LIMITS.boardBytes) {
    const bytes = byteLength(writeBoard(next))
    if (bytes > LIMITS.boardBytes) return failed(tooLarge(bytes))
  }
  return { ok: true, board: next }
}
