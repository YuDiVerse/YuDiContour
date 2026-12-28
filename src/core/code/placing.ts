import { resizeMatrix, STARTS, wayOf, type Form } from './builders'
import type { FrameAxes } from './axes'
import { numberCode } from './number'
import { textForForm } from './formula'
import { anglesOf } from '../board/coordinates'
import { placeOf } from '../board/ground'
import type { SceneObject } from '../board/scene'
import { SIDES } from '../board/text'
import { cross, dot, type Vec, type Vec3 } from '../math/vec'

/** A new object that the user puts into the picture with clicks. Each click gives the form some of its numbers. */

type Places = readonly (readonly number[])[]

const LETTERS = ['x', 'y', 'z'] as const

/** A coordinate as people write it into a form. */
export const coordinateText = (value: number, isAngle: boolean): string => textForForm(numberCode(value, isAngle)) ?? String(value)

/** The form with the numbers of these places. The last one can be the place of the pointer. */
export function withPlaces(form: Form, places: Places, { mode, coordinates }: FrameAxes): Form {
  const angles = coordinates ? anglesOf(coordinates) : []
  const text = (value: number, axis: number) => coordinateText(value, angles.includes(axis))
  const [first, tip] = places
  if (!first) return form
  if (form.builder === 'matrix' && !wayOf(form).isText) {
    const size = mode === '2d' ? 2 : 3
    const matrix = resizeMatrix(form.matrix, size, size)
    places.forEach((column, index) => column.forEach((value, row) => { matrix[row][index] = text(value, row) }))
    return { ...form, matrix }
  }
  const values: Record<string, string> = { ...form.values }
  const isVector = form.builder === 'vector'
  first.forEach((value, axis) => { values[(isVector ? STARTS : LETTERS)[axis]] = text(value, axis) })
  if (tip) tip.forEach((value, axis) => { values[LETTERS[axis]] = text(value - first[axis], axis) })
  return { ...form, values }
}

/** The end of a colour that one sees through. */
const PALE = '80'

/** What the form will draw, before Python has seen it. Empty when there is nothing to show yet. */
export function paleObjects(form: Form, places: Places, { mode, coordinates }: FrameAxes): SceneObject[] {
  const color = `${(form.color ?? '#808080').slice(0, 7)}${PALE}`
  const [first, tip] = places.map(at => placeOf(coordinates, at))
  if (!first) return []
  const point: SceneObject = { type: 'points', dimension: first.length, points: Float64Array.from(first), size: 9, color }
  const arrow = (start: Vec, end: Vec): SceneObject => ({ type: 'vector', start, end, color })
  if (form.builder === 'vector') return [tip ? arrow(first, tip) : point]
  if (form.builder === 'matrix' && !wayOf(form).isText) {
    const columns = places as readonly Vec[]
    if (columns.length < (mode === '2d' ? 2 : 3)) return columns.map(column => arrow(column.map(() => 0) as unknown as Vec, column))
    return [{ type: 'determinant', dimension: mode === '2d' ? 2 : 3, vectors: [...columns], determinant: determinantOf(columns), color }]
  }
  const { text, latex, side } = form.values
  const look = { position: first, opacity: 0.5, side: SIDES.find(one => one === side), ...(form.color && { color: form.color.slice(0, 7) }) }
  if (form.way === 'words' && text?.trim()) return [{ type: 'text', text, ...look }]
  return form.way === 'formula' && latex?.trim() ? [{ type: 'formula', formula: latex, ...look }] : [point]
}

function determinantOf(columns: readonly Vec[]): number {
  if (columns.length === 3) return dot(cross(columns[0] as Vec3, columns[1] as Vec3), columns[2] as Vec3)
  const [[a, c], [b, d]] = columns
  return a * d - b * c
}

/** Whether the last place gives something that one can see: an arrow that has a length, or a column that is not zero. */
export function isWhole({ builder, way }: Pick<Form, 'builder' | 'way'>, places: Places): boolean {
  const last = places.at(-1)!
  if (builder === 'vector') return places.length < 2 || last.some((value, axis) => value !== places[0][axis])
  return builder !== 'matrix' || way !== 'area' || last.some(value => value !== 0)
}
