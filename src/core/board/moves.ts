import { canChange, valueOf, withNumbers, type Grip, type Movable, type Moved, type Term } from '../code/movable'
import { anglesOf } from './coordinates'
import { handlesIn, withHandleAt, type Handle } from './grab'
import { coordinatesOf, placeOf } from './ground'
import { onStep, slidersOf } from './inputs'
import type { SceneObject } from './scene'
import type { Coordinates, Parameter } from './schema'

/** What a move of one point of an object does to its code, to the sliders and to its picture. */

export interface Step {
  /** Where the point is now. A coordinate that cannot change stays, and one of a slider is on its step. */
  at: number[]
  code: string
  sliders: readonly Parameter[]
  /** The object as it looks now, or null when only Python can say it. */
  object: SceneObject | null
  /** A slider has another value, so everything else that uses it changes too. */
  movesSliders: boolean
}

export interface Move {
  /** Where the point was at the start, in the coordinates of the code. */
  readonly at: readonly number[]
  to(target: readonly number[]): Step
}

export interface MoveOrder {
  code: string
  parameters: readonly Parameter[]
  coordinates: Coordinates | undefined
  object: SceneObject
  movable: Movable
  /** Null: the whole object. */
  handle: Handle | null
  /** The code stays as it is, so only sliders move. */
  onlySliders?: boolean
}

const TURN = 2 * Math.PI

/** The point that moves the whole object. */
const whole = (grips: readonly Grip[]): Grip | undefined => grips.find(({ part }) => part === 'start' || part === 'place') ?? (grips.length === 1 && grips[0].part === 'point' ? grips[0] : undefined)

/** Null when the code cannot move this point. */
export function startMove({ code, parameters, coordinates, object, movable, handle, onlySliders = false }: MoveOrder): Move | null {
  const { grips } = movable
  const grip = handle ? grips.find(({ part, index }) => part === handle.part && index === handle.index) : whole(grips)
  const isFree = (term: Term) => canChange(term) && (!onlySliders || term.slider !== null)
  if (!grip?.terms.some(isFree)) return null
  const values = slidersOf({ parameters })
  const before: Moved = { numbers: new Map(), sliders: values }
  const points = new Map(handlesIn(object).map(({ handle: { part, index }, at }) => [`${part} ${index}`, coordinatesOf(coordinates, at)]))
  if (movable.count !== undefined && movable.count !== points.size) return null
  const placeNow = ({ part, index }: Pick<Grip, 'part' | 'index'>) => points.get(`${part} ${index}`)
  const now = placeNow(grip)
  if (!now) return null
  /** Python can have calculated a number, such as `2*a`. Then the picture knows it. */
  const known = (terms: readonly Term[], moved: Moved, drawn: (axis: number) => number | undefined) => terms.map((term, axis) => valueOf(term, moved) ?? drawn(axis) ?? NaN)
  const startNow = placeNow({ part: 'start', index: 0 })
  const baseOf = (moved: Moved) => (grip.base ? known(grip.base, moved, axis => startNow?.[axis]) : null)
  const base = baseOf(before)
  const own = known(grip.terms, before, axis => now[axis] - (base?.[axis] ?? 0))
  const at = own.map((value, axis) => value + (base?.[axis] ?? 0))
  const angles = coordinates ? anglesOf(coordinates) : []

  return {
    at,
    to(target) {
      const numbers = new Map<Term, number>()
      const wanted = new Map<string, number[]>()
      grip.terms.forEach((term, axis) => {
        if (!isFree(term) || !Number.isFinite(target[axis])) return
        // What does not move stays as it is written, such as `1/3`
        if (Math.abs(target[axis] - at[axis]) <= 1e-11 * Math.max(Math.abs(at[axis]), Math.abs(target[axis]))) return
        // The start can have the same slider, and then both move
        const isTwice = term.slider !== null && grip.base?.[axis].slider === term.slider
        let value = isTwice ? target[axis] / 2 : target[axis] - (base?.[axis] ?? 0)
        // One turn more or less is the same place, so the number stays near the one before
        if (angles.includes(axis)) value += TURN * Math.round((own[axis] - value) / TURN)
        value = Number(value.toPrecision(12)) + 0
        if (term.slider === null) numbers.set(term, value)
        else wanted.set(term.slider, [...(wanted.get(term.slider) ?? []), value])
      })
      const sliders = parameters.map(parameter => {
        const all = wanted.get(parameter.name)
        const value = all && onStep(parameter, all.reduce((sum, one) => sum + one, 0) / all.length)
        return value === undefined || value === parameter.value ? parameter : { ...parameter, value }
      })
      const movesSliders = sliders.some((slider, index) => slider !== parameters[index])
      const moved: Moved = { numbers, sliders: slidersOf({ parameters: sliders }) }
      const nextBase = baseOf(moved)
      const next = grip.terms.map((term, axis) => (valueOf(term, moved) ?? own[axis]) + (nextBase?.[axis] ?? 0))
      return {
        at: next, sliders, movesSliders, code: withNumbers(code, movable, moved, axis => angles.includes(axis)),
        object: pictureOf(moved, movesSliders),
      }
    },
  }

  function pictureOf(moved: Moved, movesSliders: boolean): SceneObject | null {
    let picture = object
    // The tip counts from the start, so that comes with it
    const tip = grips.find(({ part }) => part === 'tip')
    for (const one of grips) {
      const isMoved = one === grip || one.terms.some(({ slider }) => slider !== null) || (one === tip && grip!.part === 'start') || one.base?.some(({ slider }) => slider !== null)
      if (!isMoved) continue
      const all = [...one.terms, ...(one.base ?? [])]
      // Something that Python calculates can use the slider too
      if (movesSliders && all.some(term => valueOf(term, moved) === undefined)) return null
      const drawn = placeNow(one)!
      const start = one.part === 'tip' ? known(startTerms(one), moved, axis => startNow?.[axis]) : null
      const startBefore = one.part === 'tip' ? known(startTerms(one), before, axis => startNow?.[axis]) : null
      const at = one.terms.map((term, axis) => (valueOf(term, moved) ?? drawn[axis] - (startBefore?.[axis] ?? 0)) + (start?.[axis] ?? 0))
      picture = withHandleAt(picture, one, placeOf(coordinates, at))
    }
    // Python calculates where the tip points, and it still counts from the start
    const end = placeNow({ part: 'tip', index: 0 })
    if (!tip && end && grip!.part === 'start') {
      const at = grip!.terms.map((term, axis) => end[axis] + (valueOf(term, moved) ?? startNow![axis]) - startNow![axis])
      picture = withHandleAt(picture, { part: 'tip', index: 0 }, placeOf(coordinates, at))
    }
    return picture
  }

  /** A vector without a start has zeros there, which can become numbers. */
  function startTerms(tip: Grip): readonly Term[] {
    return tip.base ?? grips.find(({ part }) => part === 'start')?.terms ?? tip.terms.map(() => ZERO)
  }
}

const ZERO: Term = { from: -1, to: -1, text: '0', value: 0, slider: null }
