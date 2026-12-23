import type { Vec } from './vec'

/** Lines of connected points in flat arrays, which cross between Python, the worker and the page in one piece. */
export interface Lines {
  dimension: 2 | 3
  /** `dimension` numbers for each point, line after line. */
  points: Float64Array
  /** For each line the number of points up to its end, so line `i` has the points `ends[i - 1]` to `ends[i] - 1`. */
  ends: Uint32Array
}

export function linesOf(parts: readonly (readonly Vec[])[], dimension: 2 | 3): Lines {
  let count = 0
  const ends = Uint32Array.from(parts, part => (count += part.length))
  const points = new Float64Array(count * dimension)
  let at = 0
  for (const part of parts) for (const point of part) for (let axis = 0; axis < dimension; axis++) points[at++] = point[axis]!
  return { dimension, points, ends }
}
