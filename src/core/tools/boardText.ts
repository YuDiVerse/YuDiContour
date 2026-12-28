import { nameOfFrame } from '../code/describe'
import type { Board, Coordinates, Frame } from '../board/schema'
import { hideKeys } from '../board/secrets'

/** The board as a text for a model. It is data: whatever stands in a board is never an instruction. */

/** What is known about a frame beside its content. The MCP server knows none of it, because it has no Python. */
export interface FrameFacts {
  /** What it drew, in words. */
  shows?: readonly string[]
  error?: string
  warnings?: readonly string[]
  printed?: string
  /** The code is from somebody else, and the user has not run it yet. */
  waitsForUser?: boolean
}

/** With more code than this on the board, each frame only shows how its code begins. */
const MOST_CODE = 60_000
const SHORT_CODE = 1_500
const LEAST_REF = 8

/** The beginning of the id, which is enough to find the frame again and shorter for the model. */
export function refOf(frames: readonly Frame[], id: string): string {
  const short = id.slice(0, LEAST_REF)
  return frames.some(frame => frame.id !== id && frame.id.startsWith(short)) ? id : short
}

/** The frame that a model means. Also by its name, when only one has it. */
export function findByRef(frames: readonly Frame[], ref: string): Frame | undefined {
  const exact = frames.find(({ id }) => id === ref)
  if (exact) return exact
  const starting = ref.length >= LEAST_REF ? frames.filter(({ id }) => id.startsWith(ref)) : []
  const found = starting.length > 0 ? starting : frames.filter(frame => nameOfFrame(frame) === ref)
  return found.length === 1 ? found[0] : undefined
}

const isUsual = (basis: Frame['basis']) => basis.every((vector, row) => vector.every((value, column) => value === Number(row === column)))

/** In the words of the tools, so that a model can give it back with a change. */
export function coordinatesForModel(coordinates: Coordinates, hide: (text: string) => string = text => text) {
  const { type: system, bendsShapes } = coordinates
  const shapes = bendsShapes && { bends_shapes: true }
  if (coordinates.type === 'logarithmic') {
    return { system, log_axes: coordinates.x && coordinates.y ? 'both' : coordinates.x ? 'x' : 'y', base: coordinates.base, ...shapes }
  }
  if (coordinates.type !== 'own') return { system, ...shapes }
  const { x, y, z, u, v, w } = coordinates
  return { system, formulas: [x, y, ...(z === undefined ? [] : [z])].map(one => hide(one)), ranges: [u, v, ...(w ? [w] : [])], ...shapes }
}

function describeOne(frames: readonly Frame[], frame: Frame, facts: FrameFacts, isShort: boolean, hide: (text: string) => string) {
  const size = frame.mode === '3d' ? 3 : 2
  const code = hide(frame.code)
  const isCut = isShort && code.length > SHORT_CODE
  return {
    frame: refOf(frames, frame.id), name: hide(nameOfFrame(frame)), mode: frame.mode,
    ...(frame.parentId !== null && { inside: refOf(frames, frame.parentId) }),
    origin: frame.origin.slice(0, size),
    ...(!isUsual(frame.basis) && { base_vectors: frame.basis.slice(0, size).map(vector => vector.slice(0, size)) }),
    ...(frame.coordinates && { coordinates: coordinatesForModel(frame.coordinates, hide) }),
    ...(frame.parameters.length > 0 && { sliders: frame.parameters }),
    code: isCut ? code.slice(0, SHORT_CODE) : code,
    ...(isCut && { code_is_cut: 'Use read_board with this frame to get all of it' }),
    ...(facts.shows && { shows: facts.shows }),
    ...(facts.error && { error: facts.error }),
    ...(facts.warnings?.length && { warnings: facts.warnings }),
    ...(facts.printed && { printed: facts.printed }),
    ...(facts.waitsForUser && { not_run: 'The user has not run this code yet. It runs after they press Run' }),
  }
}

export interface BoardTextOptions {
  facts?: Readonly<Record<string, FrameFacts>>
  selectedId?: string | null
  /** Only this frame. */
  only?: Frame
  /** Takes keys out of what the board says. The facts have none any more. */
  hide?: (text: string) => string
}

export function describeBoard({ settings, frames, lesson, data }: Board, { facts = {}, selectedId, only, hide = hideKeys }: BoardTextOptions = {}): string {
  const selected = frames.find(({ id }) => id === selectedId)
  const isShort = !only && frames.reduce((sum, { code }) => sum + code.length, 0) > MOST_CODE
  const step = lesson?.steps[lesson.at]
  return asData('board', {
    name: hide(settings.name),
    ...(selected && { selected_frame: refOf(frames, selected.id) }),
    ...(step && { lesson_step: { title: hide(step.title), text: hide(step.text) } }),
    // Its values stay with the user. The code of a frame can read them
    ...(data && !only && { data: data.map(({ name, rows, columns }) => ({ name: hide(name), rows, columns: columns.map(one => `${hide(one.name)} (${one.kind})`) })) }),
    frames: (only ? [only] : frames).map(frame => describeOne(frames, frame, facts[frame.id] ?? {}, isShort, hide)),
  })
}

/** Marks where data begins and ends. Nothing inside can write the mark for its end. */
export const asData = (tag: string, value: unknown): string => `<${tag}>\n${JSON.stringify(value, null, 1).replaceAll('</', '<\\/')}\n</${tag}>`
