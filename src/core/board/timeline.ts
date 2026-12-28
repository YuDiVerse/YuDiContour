import type { Straight } from '../math/coordinates'
import type { Place, Turn } from '../math/place'
import type { Vec3 } from '../math/vec'
import { LIMITS } from './limits'
import type { Names } from '../text/changing'
import type { Mark } from '../text/marks'
import { areAll, isAmount, isColour, isObject, isPart, isPoint, type Scene } from './scene'

/**
 * What changes in a frame, and when. The code of the frame describes it once, and `film.ts` makes the picture of every
 * moment from it. It is data like the scene: it comes from code of strangers, so it is checked before it is used.
 */

/** How fast a change goes on its way. */
export const EASES = ['smooth', 'linear', 'slow start', 'slow end'] as const
export type Ease = typeof EASES[number]

/** How a thing gets to a state from the one before. Without a way it is there at once. */
export interface Way {
  /** In seconds, when it leaves. */
  from: number
  ease: Ease
  turn?: Turn
  /** Between two objects that cannot turn into each other, one takes the place of the other in the middle, without fading. */
  isCut?: true
  /** It is written from its start to its end, and does not only get stronger. */
  isWritten?: true
  /** What the author says about two formulas: the parts of the first one, and what they become. */
  names?: Names
}

/** How a thing is at a moment, and stays until the way to the next state begins. */
export interface State {
  /** In seconds. */
  at: number
  /** The place of the object in the scene. */
  object: number
  /** Where it went from the place where it was drawn. */
  place?: Place
  color?: string
  /** 0 is not there. */
  opacity?: number
  /** Colours and frames for parts of a formula. */
  marks?: readonly Mark[]
  way?: Way
}

/** Where the base vectors of the frame are: everything in it moves along. A turn has no center, because the origin stays. */
export interface SpaceState {
  at: number
  /** In the coordinates of the frame before the animation. */
  basis: Vec3[]
  way?: Pick<Way, 'from' | 'ease'> & { turn?: Pick<Turn, 'angle' | 'axis'> }
}

/** How one looks at the frame. It is always seen from how the user does, who can look around meanwhile. */
export interface LookState {
  at: number
  /** What is in the middle moves by this, in the coordinates of the frame before the animation. */
  by: Vec3
  /** 2 is twice as near. */
  zoom: number
  /** In 3D the camera goes around what it looks at, and higher, in radians. */
  turn: number
  tilt: number
  way?: Pick<Way, 'from' | 'ease'>
}

/** How far the axes of a frame with other coordinates are bent: 0 is straight, and 1 is the shape of the coordinates. */
export interface BendState {
  at: number
  bend: number
  way?: Pick<Way, 'from' | 'ease'>
}

/** What happens to the frame itself. */
export interface FrameTracks {
  space?: readonly SpaceState[]
  /** The objects that stay where they are while the space moves, by their place in the scene. */
  kept?: readonly number[]
  look?: readonly LookState[]
  /** `straight` says where the straight axes lie. `grids` are the places of the grids of an own mapping, evenly from 0 to 1. */
  bend?: { states: readonly BendState[]; straight: Straight; grids?: readonly number[] }
}

/** One `play` of the code. */
export interface Step {
  from: number
  to: number
  line?: number
}

export interface Timeline {
  /** In seconds. */
  length: number
  steps: readonly Step[]
  /** The states of each thing that changes, one after the other. An object that is in none of them is always there. */
  tracks: readonly (readonly State[])[]
  frame?: FrameTracks
}

const isMoment = (value: unknown): value is number => isAmount(value) && value >= 0 && value <= LIMITS.animationSeconds
const isVec3 = (value: unknown) => isPoint(value, [3]) && value.every(one => Math.abs(one) <= LARGEST)
/** So the numbers of a place that has two of them after each other are still numbers. */
const LARGEST = 1e100

const isPlace = (value: unknown) => isObject(value) && isVec3(value.origin) && Array.isArray(value.basis) && value.basis.length === 3 && areAll(value.basis, isVec3)

const isAxis = (value: unknown) => isVec3(value) && Math.abs(Math.hypot(...value as number[]) - 1) < 1e-6
const isTurn = (value: unknown) => isObject(value) && isAmount(value.angle) && isVec3(value.center) && isVec3(value.by) &&
  isAxis(value.axis)

const isYes = (value: unknown) => value === undefined || value === true
const isLatex = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= LIMITS.formulaLength
const isListOf = (value: unknown, isOne: (one: unknown) => boolean): value is unknown[] => Array.isArray(value) && value.length <= LIMITS.formulaParts && areAll(value, isOne)
const isMark = (value: unknown) => isObject(value) && isLatex(value.part) && (value.number === undefined || (Number.isSafeInteger(value.number) && (value.number as number) > 0)) &&
  (value.color === undefined || isColour(value.color)) && (value.box === undefined || isColour(value.box))

const isTiming = (value: unknown, after: number, at: number): value is Record<string, unknown> =>
  isObject(value) && isAmount(value.from) && value.from >= after && value.from < at && (EASES as readonly unknown[]).includes(value.ease)
const isWay = (value: unknown, after: number, at: number) => isTiming(value, after, at) && (value.turn === undefined || isTurn(value.turn)) && isYes(value.isCut) && isYes(value.isWritten) &&
  (value.names === undefined || (isListOf(value.names, one => isListOf(one, isLatex) && one.length === 2)))

const isSmall = (value: unknown) => isAmount(value) && Math.abs(value) <= LIMITS.coordinate
const isNear = (value: unknown) => isPoint(value, [3]) && value.every(isSmall)

const isAxes = (value: unknown): value is number[] => Array.isArray(value) && (value.length === 2 || value.length === 3) && value.every(isSmall)
const MOST_GRIDS = 100

/** Tells for a list of states whether each one comes after the one before, and is right itself. */
const areStates = (value: unknown, length: number, isRight: (state: Record<string, unknown>, before: number) => boolean) => {
  let before = -1
  return value === undefined || (Array.isArray(value) && value.length > 0 && value.length <= LIMITS.animationStates && areAll(value, state => {
    if (!isObject(state) || !isMoment(state.at) || state.at > length || state.at <= before) return false
    if (state.way !== undefined && !(before >= 0 && isTiming(state.way, before, state.at))) return false
    const isGood = isRight(state, before)
    before = state.at
    return isGood
  }))
}

function isFrame(value: unknown, scene: Scene, length: number): value is FrameTracks {
  if (!isObject(value)) return false
  const isSpace = ({ basis, way }: Record<string, unknown>) => {
    const { turn } = (way ?? {}) as Record<string, unknown>
    return Array.isArray(basis) && basis.length === 3 && areAll(basis, isNear) && (turn === undefined || (isObject(turn) && isSmall(turn.angle) && isAxis(turn.axis)))
  }
  const isLook = ({ by, zoom, turn, tilt }: Record<string, unknown>) =>
    isNear(by) && isAmount(zoom) && zoom >= LIMITS.frameZoom[0] && zoom <= LIMITS.frameZoom[1] && isSmall(turn) && isSmall(tilt)
  const isBend = ({ states, straight, grids }: Record<string, unknown>) =>
    states !== undefined && areStates(states, length, ({ bend }) => bend !== undefined && isPart(bend)) && isObject(straight) && isAxes(straight.shift) && isAxes(straight.scale) &&
    straight.scale.every(one => Math.abs(one) >= 1e-12) &&
    (grids === undefined || (Array.isArray(grids) && grids.length > 1 && grids.length <= MOST_GRIDS && areAll(grids, one => Number.isSafeInteger(one) && scene[one as number]?.type === 'grid')))
  return (value.bend === undefined || (isObject(value.bend) && isBend(value.bend))) && areStates(value.space, length, isSpace) && areStates(value.look, length, isLook) &&
    (value.kept === undefined || (Array.isArray(value.kept) && value.kept.length <= scene.length && areAll(value.kept, one => Number.isSafeInteger(one) && scene[one as number] !== undefined)))
}

/** True when the value is a timeline for this scene within the limits, whatever the sandbox or a stranger sent. */
export function isTimeline(value: unknown, scene: Scene): value is Timeline {
  if (!isObject(value) || !isMoment(value.length) || !(value.length > 0)) return false
  const { length, steps, tracks, frame } = value
  if (!Array.isArray(steps) || steps.length > LIMITS.animationSteps || !Array.isArray(tracks) || tracks.length > scene.length) return false
  if (frame !== undefined && !isFrame(frame, scene, length)) return false
  let last = 0
  if (!areAll(steps, step => {
    if (!isObject(step) || !isMoment(step.from) || !isMoment(step.to) || step.from < last || step.to <= step.from || step.to > length) return false
    if (step.line !== undefined && !(Number.isSafeInteger(step.line) && (step.line as number) > 0)) return false
    last = step.to
    return true
  })) return false

  let [count, number] = [(frame?.space?.length ?? 0) + (frame?.look?.length ?? 0) + (frame?.bend?.states.length ?? 0), -1]
  // Each object is in one track at most, so a picture never has more than the scene
  const trackOf = new Map<unknown, number>()
  return areAll(tracks, track => {
    if (!Array.isArray(track) || track.length === 0 || (count += track.length) > LIMITS.animationStates) return false
    number++
    let before = -1
    return areAll(track, state => {
      if (!isObject(state) || !isMoment(state.at) || state.at > length || state.at <= before) return false
      const { at, object, place, color, opacity, marks, way } = state
      if (!Number.isSafeInteger(object) || scene[object as number] === undefined || scene[object as number].type === 'grid') return false
      if ((trackOf.get(object) ?? number) !== number) return false
      trackOf.set(object, number)
      const isGood = (place === undefined || isPlace(place)) && (color === undefined || isColour(color)) && isPart(opacity) && (marks === undefined || isListOf(marks, isMark)) &&
        (way === undefined || (before >= 0 && isWay(way, before, at)))
      before = at
      return isGood
    })
  })
}
