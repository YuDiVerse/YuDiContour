import { add, isFiniteVec, length, scale, type Vec } from './vec'

/**
 * `p = origin + B·c`, where the vectors in `basis` are the columns of `B`. This is what a coordinate
 * frame is, and also what a zoom, a pan and the way from the board to the screen are.
 * Two base vectors in 2D, three in 3D.
 */
export interface Affine<V extends Vec> {
  readonly origin: V
  readonly basis: readonly V[]
}

/** Above this the reverse of a transform loses too many digits to be shown. See `condition`. */
export const MAX_CONDITION = 1e10

/** `B·c`: the transform for a direction, which has no position. */
export function applyToDirection<V extends Vec>({ basis }: Affine<V>, c: V): V {
  const [i, j, k] = basis
  return (c.length === 2
    ? [i[0] * c[0] + j[0] * c[1], i[1] * c[0] + j[1] * c[1]]
    : [
        i[0] * c[0] + j[0] * c[1] + k[0] * c[2],
        i[1] * c[0] + j[1] * c[1] + k[1] * c[2],
        i[2]! * c[0] + j[2]! * c[1] + k[2]! * c[2],
      ]) as V
}

export function apply<V extends Vec>(transform: Affine<V>, c: V): V {
  return add(transform.origin, applyToDirection(transform, c))
}

/** First `inner`, then `outer`. */
export function compose<V extends Vec>(outer: Affine<V>, inner: Affine<V>): Affine<V> {
  return {
    origin: apply(outer, inner.origin),
    basis: inner.basis.map(vector => applyToDirection(outer, vector)),
  }
}

type Matrix = number[][]

/** The matrix as rows, with every column divided by its length. */
function scaledRows<V extends Vec>(basis: readonly V[], lengths: number[]): Matrix {
  return basis.map((_, row) => basis.map((vector, column) => vector[row]! / lengths[column]))
}

/** Gaussian elimination with row exchange. Gives null when a pivot is zero. */
function factorize(rows: Matrix): { lu: Matrix; order: number[] } | null {
  const lu = rows.map(row => [...row])
  const order = lu.map((_, index) => index)
  for (let column = 0; column < lu.length; column++) {
    let pivot = column
    for (let row = column + 1; row < lu.length; row++) {
      if (Math.abs(lu[row][column]) > Math.abs(lu[pivot][column])) pivot = row
    }
    if (!(Math.abs(lu[pivot][column]) > 0)) return null
    ;[lu[column], lu[pivot]] = [lu[pivot], lu[column]]
    ;[order[column], order[pivot]] = [order[pivot], order[column]]
    for (let row = column + 1; row < lu.length; row++) {
      const factor = lu[row][column] / lu[column][column]
      lu[row][column] = factor
      for (let k = column + 1; k < lu.length; k++) lu[row][k] -= factor * lu[column][k]
    }
  }
  return { lu, order }
}

function solveFactorized({ lu, order }: { lu: Matrix; order: number[] }, right: readonly number[]): number[] {
  const x = order.map(index => right[index])
  for (let row = 1; row < x.length; row++) {
    for (let k = 0; k < row; k++) x[row] -= lu[row][k] * x[k]
  }
  for (let row = x.length - 1; row >= 0; row--) {
    for (let k = row + 1; k < x.length; k++) x[row] -= lu[row][k] * x[k]
    x[row] /= lu[row][row]
  }
  return x
}

const largestColumnSum = (columns: Matrix) =>
  Math.max(...columns.map(column => column.reduce((sum, value) => sum + Math.abs(value), 0)))

/**
 * How close the base vectors are to lying in one line or plane: 1 is perfect, infinity is flat.
 *
 * This is the condition number (1-norm) of the matrix after every base vector was scaled to length 1.
 * The lengths do not count, because `[1e-6, 0]` and `[0, 1e6]` are a perfectly good basis.
 */
export function condition<V extends Vec>({ basis }: Affine<V>): number {
  const lengths = basis.map(length)
  if (!basis.every(isFiniteVec) || !lengths.every(value => value > 0)) return Infinity
  const rows = scaledRows(basis, lengths)
  const factors = factorize(rows)
  if (!factors) return Infinity
  const inverseColumns = rows.map((_, index) => solveFactorized(factors, rows.map((_, k) => (k === index ? 1 : 0))))
  const columns = rows.map((_, column) => rows.map(row => row[column]))
  return largestColumnSum(columns) * largestColumnSum(inverseColumns)
}

/** True when the base vectors are zero or nearly in one line or plane, so there is no way back. */
export function isDegenerate<V extends Vec>(transform: Affine<V>): boolean {
  return !(condition(transform) <= MAX_CONDITION)
}

/** The way back: solves `B·x = p` for directions and `origin + B·c = p` for points. */
export interface Reverse<V extends Vec> {
  point(p: V): V
  direction(p: V): V
}

/** Prepares the reverse of a transform, or gives null when the transform is degenerate. */
export function reverse<V extends Vec>(transform: Affine<V>): Reverse<V> | null {
  if (isDegenerate(transform)) return null
  const lengths = transform.basis.map(length)
  const factors = factorize(scaledRows(transform.basis, lengths))!
  const direction = (p: V) => solveFactorized(factors, p).map((value, index) => value / lengths[index]) as V
  return { direction, point: p => direction(add(p, scale(transform.origin, -1))) }
}
