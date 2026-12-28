import type { Place, Turn } from '../math/place'
import { LIMITS } from './limits'
import type { Names } from '../text/changing'
import type { Mark } from '../text/marks'
import { areAll, isAmount, isColour, isObject, isPart, isPoint, type Scene } from './scene'

/**
 * What changes in a frame, and when. The code of the frame describes it once, and `film.ts` makes the picture of every
 * moment from it. It is data like the scene: it comes from code of strangers, so it is checked before it is used.
 */

/** How fast a change goes on its way. */
const EASES = ['smooth', 'linear', 'slow start', 'slow end'] as const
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
}

const isMoment = (value: unknown): value is number => isAmount(value) && value >= 0 && value <= LIMITS.animationSeconds
const isVec3 = (value: unknown) => isPoint(value, [3]) && value.every(one => Math.abs(one) <= LARGEST)
/** So the numbers of a place that has two of them after each other are still numbers. */
const LARGEST = 1e100

const isPlace = (value: unknown) => isObject(value) && isVec3(value.origin) && Array.isArray(value.basis) && value.basis.length === 3 && areAll(value.basis, isVec3)

const isTurn = (value: unknown) => isObject(value) && isAmount(value.angle) && isVec3(value.center) && isVec3(value.by) &&
  isVec3(value.axis) && Math.abs(Math.hypot(...value.axis as number[]) - 1) < 1e-6

const isYes = (value: unknown) => value === undefined || value === true
const isLatex = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= LIMITS.formulaLength
const isListOf = (value: unknown, isOne: (one: unknown) => boolean): value is unknown[] => Array.isArray(value) && value.length <= LIMITS.formulaParts && areAll(value, isOne)
const isMark = (value: unknown) => isObject(value) && isLatex(value.part) && (value.number === undefined || (Number.isSafeInteger(value.number) && (value.number as number) > 0)) &&
  (value.color === undefined || isColour(value.color)) && (value.box === undefined || isColour(value.box))

const isWay = (value: unknown, after: number, at: number) => isObject(value) && isAmount(value.from) && value.from >= after && value.from < at &&
  (EASES as readonly unknown[]).includes(value.ease) && (value.turn === undefined || isTurn(value.turn)) && isYes(value.isCut) && isYes(value.isWritten) &&
  (value.names === undefined || (isListOf(value.names, one => isListOf(one, isLatex) && one.length === 2)))

/** True when the value is a timeline for this scene within the limits, whatever the sandbox or a stranger sent. */
export function isTimeline(value: unknown, scene: Scene): value is Timeline {
  if (!isObject(value) || !isMoment(value.length) || !(value.length > 0)) return false
  const { length, steps, tracks } = value
  if (!Array.isArray(steps) || steps.length > LIMITS.animationSteps || !Array.isArray(tracks) || tracks.length > scene.length) return false
  let last = 0
  if (!areAll(steps, step => {
    if (!isObject(step) || !isMoment(step.from) || !isMoment(step.to) || step.from < last || step.to <= step.from || step.to > length) return false
    if (step.line !== undefined && !(Number.isSafeInteger(step.line) && (step.line as number) > 0)) return false
    last = step.to
    return true
  })) return false

  let [count, number] = [0, -1]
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
