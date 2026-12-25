import { areAll, isScene, type CurveObject, type Scene } from '../core/board/scene'
import type { Mode } from '../core/board/schema'
import type { ColumnAbout } from '../core/data/table'
import type { Affine } from '../core/math/affine'
import type { Box } from '../core/math/curve'
import { isFiniteVec, type Vec, type Vec2, type Vec3 } from '../core/math/vec'

/**
 * The messages between the app and the worker that runs Python. Both sides check what they get. The
 * worker runs code of strangers, so everything from there can be forged and is only data.
 */

/** Where a frame is seen, in pixels. Curves are sampled for it. */
export interface Seen<V extends Vec> {
  toScreen: Affine<V>
  visible: Box<V>
}

export type SeenIn = { mode: '2d'; seen: Seen<Vec2> } | { mode: '3d'; seen: Seen<Vec3> }

export interface RunRequest {
  type: 'run'
  id: number
  frame: string
  code: string
  sliders: Record<string, number>
  /** The origin and the base vectors of the frame in its parent. The code has them as `origin`, `base_i` and so on. */
  axes: { origin: readonly number[]; basis: readonly (readonly number[])[] }
  view: SeenIn
  /** Coarser and faster, while a slider moves. */
  draft: boolean
  /** The tables of the board. `why` says why one is not here. */
  data?: readonly { name: string; hash: string; why?: string }[]
}

/** Brings a table of the board, before the first run that needs it. The worker keeps it. */
export interface DataRequest { type: 'data'; hash: string; text: string; columns: readonly ColumnAbout[] }

/**
 * Samples the curves of a frame again, after the user moved or zoomed the view. `isExport`: they are for a picture that is
 * saved, so the ones on the screen and their warnings stay.
 */
export interface SampleRequest { type: 'sample'; id: number; frame: string; view: SeenIn; isExport?: boolean }

/** Asks whether Python still answers, because a task that a run has left behind can keep it busy. */
export interface PingRequest { type: 'ping' }

/** Frees what was kept for a deleted frame. */
export interface ForgetRequest { type: 'forget'; frame: string }

export type Request = RunRequest | SampleRequest | ForgetRequest | DataRequest | PingRequest

/** What the app asks the page around the workers. A new worker comes with a port. */
export interface PageRequest { type: 'start' | 'end'; worker: number }

export interface CodeError {
  message: string
  /** The line of the user's code, from 1. */
  line: number | null
  /** The traceback. */
  details: string
}

export type Reply =
  /** Python is loading: step `step` of `of`. */
  | { type: 'progress'; step: number; of: number; text: string }
  | { type: 'ready' }
  | { type: 'pong' }
  /** Loading failed. This worker is of no use. */
  | { type: 'failed'; message: string }
  /** The packages are there and the code starts. The time limit counts from here. */
  | { type: 'running'; id: number }
  | { type: 'loading'; id: number; text: string }
  | { type: 'result'; id: number; scene: Scene; warnings: string[]; output: string; error: CodeError | null; rounds: number }
  /** The curves of the frame for the new view, by their place in the scene. */
  | { type: 'sampled'; id: number; curves: { index: number; curve: CurveObject }[]; warnings: string[] }
  /** The functions are gone or give other values now, so the code must run again. */
  | { type: 'changed'; id: number }

const MOST_TEXT = 30_000
const MOST_WARNINGS = 50

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null
const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= MOST_TEXT
const isWhole = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const isWarnings = (value: unknown) => Array.isArray(value) && value.length <= MOST_WARNINGS && areAll(value, isText)

const isCodeError = (value: unknown): value is CodeError =>
  isObject(value) && isText(value.message) && isText(value.details) && (value.line === null || isWhole(value.line))

/** What the worker says, or null when it is not a message of the protocol. */
export function readReply(value: unknown): Reply | null {
  return isObject(value) && isReply(value) ? value as unknown as Reply : null
}

function isReply(reply: Fields): boolean {
  switch (reply.type) {
    case 'progress': return isWhole(reply.step) && isWhole(reply.of) && isText(reply.text)
    case 'ready': case 'pong': return true
    case 'failed': return isText(reply.message)
    case 'running': case 'changed': return isWhole(reply.id)
    case 'loading': return isWhole(reply.id) && isText(reply.text)
    case 'result':
      return isWhole(reply.id) && isWarnings(reply.warnings) && isText(reply.output) && isWhole(reply.rounds) &&
        (reply.error === null || isCodeError(reply.error)) && isScene(reply.scene)
    case 'sampled': {
      const { id, curves, warnings } = reply
      return isWhole(id) && isWarnings(warnings) && Array.isArray(curves) &&
        areAll(curves, one => isObject(one) && isWhole(one.index)) && isScene(curves.map(one => one.curve)) &&
        curves.every(one => one.curve.type === 'curve')
    }
    default: return false
  }
}

const isVec = (value: unknown, size: number): value is Vec =>
  Array.isArray(value) && value.length === size && value.every(one => typeof one === 'number') && isFiniteVec(value as Vec)

function isView(value: unknown): value is SeenIn {
  if (!isObject(value) || !isObject(value.seen)) return false
  const size = ({ '2d': 2, '3d': 3 } as Partial<Record<string, number>>)[value.mode as Mode]
  const { toScreen, visible } = value.seen
  return size !== undefined && isObject(toScreen) && isObject(visible) && isVec(toScreen.origin, size) &&
    Array.isArray(toScreen.basis) && toScreen.basis.length === size && toScreen.basis.every(one => isVec(one, size)) &&
    isVec(visible.min, size) && isVec(visible.max, size)
}

const isAxes = (value: unknown): boolean =>
  isObject(value) && [2, 3].some(size => isVec(value.origin, size) && Array.isArray(value.basis) &&
    value.basis.length === size && value.basis.every(one => isVec(one, size)))

const isDataList = (value: unknown) => Array.isArray(value) && value.every(one =>
  isObject(one) && isText(one.name) && isText(one.hash) && (one.why === undefined || isText(one.why)))

const isData = ({ hash, text, columns }: Fields) => isText(hash) && typeof text === 'string' && Array.isArray(columns) &&
  columns.every(one => isObject(one) && isText(one.name) && (one.kind === 'number' || one.kind === 'text'))

/** What the app asks for, or null when it is not a message of the protocol. */
export function readRequest(value: unknown): Request | null {
  if (!isObject(value)) return null
  if (value.type === 'ping') return { type: 'ping' }
  if (value.type === 'data') return isData(value) ? value as unknown as Request : null
  if (typeof value.frame !== 'string') return null
  const { type, id, code, sliders, axes, view, draft, isExport, data } = value
  const isGood = type === 'forget' || (type === 'sample' && isWhole(id) && isView(view) && ['undefined', 'boolean'].includes(typeof isExport)) ||
    (type === 'run' && isWhole(id) && isView(view) && typeof code === 'string' && typeof draft === 'boolean' &&
      isAxes(axes) && isObject(sliders) && Object.values(sliders).every(Number.isFinite) && (data === undefined || isDataList(data)))
  return isGood ? value as unknown as Request : null
}
