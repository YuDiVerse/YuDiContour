import { reverse, type Affine } from '../math/affine'
import { numberLabel } from '../math/ticks'
import { length, type Vec2 } from '../math/vec'
import { anglesOf, coordinatesOfPlace, namesOf } from './coordinates'
import type { Coordinates, Mode } from './schema'

/** The coordinates of a place in words, for the text beside the pointer. */

/** `numbers` are radians. */
export type AngleText = 'numbers' | 'pi' | 'degrees'

const withMinus = (text: string) => text.replaceAll('-', '−').replaceAll('e−', 'e-')

/** With as many digits as a pixel can show. `change` is how much the number grows from one pixel to the next. */
const numberText = (value: number, change: number) => numberLabel(value, Math.floor(Math.log10(change > 0 && Number.isFinite(change) ? change : 1)))

function angleText(value: number, change: number, unit: AngleText): string {
  if (unit === 'degrees') return `${numberText((value * 180) / Math.PI, (change * 180) / Math.PI)}°`
  return unit === 'pi' ? `${numberText(value / Math.PI, change / Math.PI)}π` : numberText(value, change)
}

const textOf = (coordinates: Coordinates, mode: Mode, at: readonly number[], changes: readonly number[], unit: AngleText) =>
  namesOf(coordinates, mode).map((name, axis) => `${name} = ${(anglesOf(coordinates).includes(axis) ? angleText : numberText)(at[axis], changes[axis], unit)}`).join(', ')

/** Null while only Python knows it, or when the frame is flat. */
export function placeText(coordinates: Coordinates | undefined, toScreen: Affine<Vec2>, point: Vec2, unit: AngleText): string | null {
  const back = reverse(toScreen)
  if (!back) return null
  const place = back.point(point)
  if (!coordinates) return withMinus(`(${place.map((value, axis) => numberText(value, 1 / length(toScreen.basis[axis]))).join(', ')})`)
  const at = coordinatesOfPlace(coordinates, place)
  if (!at) return null
  const beside = ([[1, 0], [0, 1]] as Vec2[]).map(step => coordinatesOfPlace(coordinates, back.point([point[0] + step[0], point[1] + step[1]]))!)
  const changes = [0, 1].map(axis => Math.max(...beside.map(one => {
    const change = Math.abs(one[axis]! - at[axis]!)
    // Over the end of a turn it jumps
    return anglesOf(coordinates).includes(axis) ? Math.min(change, Math.abs(2 * Math.PI - change)) : change
  })))
  return withMinus(textOf(coordinates, '2d', at as Vec2, changes, unit))
}

/** The coordinates of an object, with all the digits that the code gets. */
export function valuesText({ names, angles }: { names: readonly string[]; angles: readonly number[] }, at: readonly number[], unit: AngleText): string {
  const texts = at.map((value, axis) => (angles.includes(axis) ? unit === 'degrees' ? `${plain((value * 180) / Math.PI)}°` : unit === 'pi' ? `${plain(value / Math.PI)}π` : plain(value) : plain(value)))
  return withMinus(names.length === 0 ? `(${texts.join(', ')})` : texts.map((text, axis) => `${names[axis]} = ${text}`).join(', '))
}
const plain = (value: number) => String(Number(value.toPrecision(4)))

/** What Python has found for an own mapping, which can put several coordinates at one place. */
export function placesText(coordinates: Coordinates, mode: Mode, answers: readonly (readonly number[])[]): string {
  if (answers.length === 0) return 'No coordinates here'
  const texts = answers.slice(0, 2).map(at => withMinus(textOf(coordinates, mode, at, at.map(value => Math.max(1e-6, 1e-2 * 10 ** Math.floor(Math.log10(Math.abs(value) || 1)))), 'numbers')))
  if (answers.length === 1) return texts[0]
  return `${answers.length} answers: ${texts.join(' or ')}${answers.length > 2 ? ' or …' : ''}`
}
