/**
 * The functions to draw are written in Python, which is fast for whole arrays and slow for single
 * numbers. So every function here gets many inputs at once, and it may answer later.
 * NaN and infinity mean "no value here". The function must not change the arrays it gets.
 */
export type Values = ArrayLike<number>
type MaybePromise<T> = T | Promise<T>

export type Function1 = (x: Float64Array) => MaybePromise<Values>
export type Function2 = (x: Float64Array, y: Float64Array) => MaybePromise<Values>
export type Function3 = (x: Float64Array, y: Float64Array, z: Float64Array) => MaybePromise<Values>

/** Waits for the answer and checks that there is one value for each input. */
export async function valuesOf(answer: MaybePromise<Values>, count: number): Promise<Float64Array> {
  const values = await answer
  if (values.length !== count) {
    throw new Error(`The function returned ${values.length} values for ${count} inputs`)
  }
  return Float64Array.from(values)
}

export type Range = readonly [min: number, max: number]

/** `cells + 1` positions with the same distance. Both ends are exact. */
export function gridLines([min, max]: Range, cells: number): Float64Array {
  if (!(Number.isFinite(min) && Number.isFinite(max) && min < max)) {
    throw new RangeError(`The range from ${min} to ${max} is empty or not finite`)
  }
  if (!Number.isInteger(cells) || cells < 1) throw new RangeError(`A grid needs at least one cell, not ${cells}`)
  const step = (max - min) / cells
  return Float64Array.from({ length: cells + 1 }, (_, index) => (index === cells ? max : min + index * step))
}
