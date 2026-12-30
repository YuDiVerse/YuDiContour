import type { ShownCoordinates } from '../core/board/coordinates'
import { areAll, isScene, type Scene, type SceneObject } from '../core/board/scene'
import type { Mode } from '../core/board/schema'
import { isTimeline, type Timeline } from '../core/board/timeline'
import type { ColumnAbout } from '../core/data/table'
import type { Seen } from '../core/math/bend'
import { CODE_NAMES } from '../core/math/coordinates'
import { isFiniteVec, type Vec, type Vec2, type Vec3 } from '../core/math/vec'

/**
 * The messages between the app and the worker that runs Python. Both sides check what they get. The
 * worker runs code of strangers, so everything from there can be forged and is only data.
 */

export type { Seen }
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
  /** What the user has in the middle of the frame, in its coordinates before they bend. A frame in the picture of another one has none. */
  center?: readonly number[]
  /** The same at this moment, when `center` is from an earlier run. Curves are sampled around it. */
  middle?: readonly number[]
  /** What the numbers of the frame mean, when its axes are not straight. Samples of the frame later use the same. */
  coordinates?: ShownCoordinates
  /** Coarser and faster, while a slider moves. */
  draft: boolean
  /** The tables of the board. `why` says why one is not here. */
  data?: readonly { name: string; hash: string; why?: string }[]
}

/** Brings a table of the board, before the first run that needs it. The worker keeps it. */
export interface DataRequest { type: 'data'; hash: string; text: string; columns: readonly ColumnAbout[] }

/**
 * Samples the curves of a frame again, after the user moved or zoomed the view. `isExport`: they are for a picture that is
 * saved, so the ones on the screen and their warnings stay. `middle`: what the user has in the middle of the frame, for an
 * animation that goes nearer to it.
 */
export interface SampleRequest { type: 'sample'; id: number; frame: string; view: SeenIn; middle?: readonly number[]; isExport?: boolean }

/** Asks which coordinates of an own mapping lie at a place of the frame, before its base vectors. */
export interface LocateRequest { type: 'locate'; id: number; frame: string; at: readonly number[] }

/**
 * A name of the code, for the editor. `about` is such as `array, 3 × 2`, and `like` lets Python make something of the same
 * type without the value. `members` has those that Python cannot know without a large package, with `()` after a function,
 * and `type` is such as `pandas.DataFrame` then.
 */
export interface KnownName { name: string; about: string; like?: { type: string; shape?: number[] }; type?: string; members?: string[] }

/** What the editor asks. The place is a line from 1 and a column in characters, not in the units of JavaScript. */
export type HelpQuestion =
  /** Loads the help and makes the first question quick, one short step at a time. The answer says whether another one is left. */
  | { ask: 'prepare' }
  /** Loads what there is to say about a large package, because the code imports it. */
  | { ask: 'package'; name: string }
  /** The names that fit where a word begins. */
  | { ask: 'complete'; code: string; line: number; column: number; names: readonly KnownName[]; is_private: boolean }
  /** One name of the last list. */
  | { ask: 'item'; name: string }
  /** The call whose bracket ends at the place, or the name that does. */
  | { ask: 'call' | 'about'; code: string; line: number; column: number; names: readonly KnownName[] }
  /** The mistakes in the text. */
  | { ask: 'check'; code: string; names: readonly KnownName[] }

/** Goes to the worker that waits, see `help.ts`. Python only reads the code. */
export interface HelpRequest { type: 'help'; id: number; question: HelpQuestion }

/** Asks whether Python still answers, because a task that a run has left behind can keep it busy. */
export interface PingRequest { type: 'ping' }

/** Frees what was kept for a deleted frame. Null is for another board: then the help forgets the text that it has read. */
export interface ForgetRequest { type: 'forget'; frame: string | null }

export type Request = RunRequest | SampleRequest | LocateRequest | ForgetRequest | DataRequest | PingRequest | HelpRequest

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
  /** `names`: what the run left in its variables. `timeline`: what changes in the scene, and when. */
  | { type: 'result'; id: number; scene: Scene; timeline?: Timeline; warnings: string[]; output: string; error: CodeError | null; rounds: number; names?: KnownName[] }
  /** What of the frame needs other points for the new view, by its place in the scene: curves, and in bent coordinates more. */
  | { type: 'sampled'; id: number; objects: { index: number; object: SceneObject }[]; warnings: string[] }
  /** The functions are gone or give other values now, so the code must run again. */
  | { type: 'changed'; id: number }
  /** All coordinates that were found. A mapping that folds has several for one place. */
  | { type: 'located'; id: number; answers: number[][] }
  /** `help.ts` checks what is in it. */
  | { type: 'helped'; id: number; answer: unknown }

const MOST_TEXT = 30_000
const MOST_WARNINGS = 50
const MOST_NAMES = 200
const MOST_MEMBERS = 1000
export const MOST_ANSWERS = 100

/** The things that can need other points after a zoom. */
export const FOLLOWING: readonly SceneObject['type'][] = ['curve', 'area', 'cells', 'grid']

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null
const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= MOST_TEXT
const isWhole = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const isWarnings = (value: unknown) => Array.isArray(value) && value.length <= MOST_WARNINGS && areAll(value, isText)

const isShort = (value: unknown): value is string => typeof value === 'string' && value.length <= 200
const isNames = (value: unknown) => Array.isArray(value) && value.length <= MOST_NAMES && areAll(value, one =>
  isObject(one) && isShort(one.name) && isShort(one.about) &&
  (one.like === undefined || (isObject(one.like) && isShort(one.like.type) && (one.like.shape === undefined || (Array.isArray(one.like.shape) && one.like.shape.length <= 64 && areAll(one.like.shape, isWhole))))) &&
  (one.type === undefined || isShort(one.type)) &&
  (one.members === undefined || (Array.isArray(one.members) && one.members.length <= MOST_MEMBERS && areAll(one.members, isShort))))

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
    case 'running': case 'changed': case 'helped': return isWhole(reply.id)
    case 'loading': return isWhole(reply.id) && isText(reply.text)
    case 'result':
      return isWhole(reply.id) && isWarnings(reply.warnings) && isText(reply.output) && isWhole(reply.rounds) &&
        (reply.error === null || isCodeError(reply.error)) && (reply.names === undefined || isNames(reply.names)) && isScene(reply.scene) && (reply.timeline === undefined || isTimeline(reply.timeline, reply.scene))
    case 'sampled': {
      const { id, objects, warnings } = reply
      return isWhole(id) && isWarnings(warnings) && Array.isArray(objects) &&
        areAll(objects, one => isObject(one) && isWhole(one.index)) && isScene(objects.map(one => one.object)) &&
        objects.every(one => FOLLOWING.includes(one.object.type))
    }
    case 'located': return isWhole(reply.id) && Array.isArray(reply.answers) && reply.answers.length <= MOST_ANSWERS &&
      areAll(reply.answers, one => isVec(one, 2) || isVec(one, 3))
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

/** They come from a board, which was checked when it was opened. */
const isCoordinates = (value: unknown) => value === undefined ||
  (isObject(value) && Object.hasOwn(CODE_NAMES, value.type as string) && (value.bend === undefined || (typeof value.bend === 'number' && value.bend >= 0 && value.bend <= 1)))

const isData = ({ hash, text, columns }: Fields) => isText(hash) && typeof text === 'string' && Array.isArray(columns) &&
  columns.every(one => isObject(one) && isText(one.name) && (one.kind === 'number' || one.kind === 'text'))

/** What the app asks for, or null when it is not a message of the protocol. */
export function readRequest(value: unknown): Request | null {
  if (!isObject(value)) return null
  if (value.type === 'ping') return { type: 'ping' }
  if (value.type === 'data') return isData(value) ? value as unknown as Request : null
  if (value.type === 'help') return isWhole(value.id) && isObject(value.question) ? value as unknown as Request : null
  if (value.type === 'forget' && value.frame === null) return { type: 'forget', frame: null }
  if (typeof value.frame !== 'string') return null
  const { type, id, code, sliders, axes, view, draft, isExport, data, coordinates, at } = value
  const isGood = type === 'forget' || (type === 'locate' && isWhole(id) && (isVec(at, 2) || isVec(at, 3))) || (type === 'sample' && isWhole(id) && isView(view) && ['undefined', 'boolean'].includes(typeof isExport)) ||
    (type === 'run' && isWhole(id) && isView(view) && typeof code === 'string' && typeof draft === 'boolean' &&
      isAxes(axes) && isCoordinates(coordinates) && isObject(sliders) && Object.values(sliders).every(Number.isFinite) && (data === undefined || isDataList(data)))
  return isGood ? value as unknown as Request : null
}
