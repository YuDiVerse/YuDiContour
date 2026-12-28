import { STARTS, type Form } from './builders'
import type { FrameAxes } from './axes'
import { numberCode } from './number'
import { textForForm } from './formula'
import { anglesOf } from '../board/coordinates'
import { placeOf } from '../board/ground'
import type { SceneObject } from '../board/scene'
import type { Vec } from '../math/vec'

/** A new object that the user puts into the picture with clicks. Each click gives the form some of its numbers. */

const LETTERS = ['x', 'y', 'z'] as const

/** The form with the numbers of these places. The last one can be the place of the pointer. */
export function withPlaces(form: Form, places: readonly (readonly number[])[], { coordinates }: FrameAxes): Form {
  const angles = coordinates ? anglesOf(coordinates) : []
  const text = (value: number, axis: number) => textForForm(numberCode(value, angles.includes(axis))) ?? String(value)
  const [start, tip] = places
  if (!start) return form
  const values: Record<string, string> = { ...form.values }
  start.forEach((value, axis) => { values[STARTS[axis]] = text(value, axis) })
  if (tip) tip.forEach((value, axis) => { values[LETTERS[axis]] = text(value - start[axis], axis) })
  return { ...form, values }
}

/** The end of a colour that one sees through. */
const PALE = '80'

/** What the form will draw, before Python has seen it. Null when there is nothing to show yet. */
export function paleObject(form: Form, places: readonly (readonly number[])[], { mode, coordinates }: FrameAxes): SceneObject | null {
  const color = `${(form.color ?? '#808080').slice(0, 7)}${PALE}`
  const inPlane = (at: readonly number[]): Vec => (at.length === 3 ? [at[0], at[1], at[2]] : placeOf(coordinates, at))
  const [start, tip] = places
  if (!start) return null
  if (!tip) return { type: 'points', dimension: mode === '3d' ? 3 : 2, points: Float64Array.from(inPlane(start)), size: 9, color }
  return { type: 'vector', start: inPlane(start), end: inPlane(tip), color }
}

/** Whether these places make something that one can see. */
export const isWhole = (places: readonly (readonly number[])[]) => places.length < 2 || places[1].some((value, axis) => value !== places[0][axis])

