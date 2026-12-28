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

/** The first part of lines, by their length. The graph of a function counts by its way to the right, because beside a pole it is endlessly long. Null when nothing is there yet. */
export function firstPart({ dimension, points, ends }: Lines, part: number): Lines | null {
  const isGraph = goesRight({ dimension, points, ends })
  const wayTo = (index: number) => {
    let square = 0
    for (let axis = 0; axis < (isGraph ? 1 : dimension); axis++) square += (points[index * dimension + axis] - points[(index - 1) * dimension + axis]) ** 2
    return Math.sqrt(square)
  }
  const isStart = new Set(ends)
  const count = points.length / dimension
  let all = 0
  for (let index = 1; index < count; index++) if (isGraph || !isStart.has(index)) all += wayTo(index)
  let left = part * all
  for (let index = 1; index < count; index++) {
    const isBreak = isStart.has(index)
    const way = isBreak && !isGraph ? 0 : wayTo(index)
    if (left > way || way === 0) {
      left -= way
      continue
    }
    const parts = [...ends].filter(end => end <= index)
    if (isBreak) return { dimension, points: points.slice(0, index * dimension), ends: Uint32Array.from(parts) }
    // The last point lies between two others
    const cut = points.slice(0, (index + 1) * dimension)
    for (let axis = 0; axis < dimension; axis++) cut[index * dimension + axis] = points[(index - 1) * dimension + axis] + left / way * (points[index * dimension + axis] - points[(index - 1) * dimension + axis])
    return { dimension, points: cut, ends: Uint32Array.from([...parts, index + 1]) }
  }
  return part > 0 ? { dimension, points, ends } : null
}

/** A curve that goes to the right all the time, over all of its parts, such as the graph of a function. */
export function goesRight({ dimension, points, ends }: Lines): boolean {
  if (dimension !== 2 || ends.length === 0) return false
  const isStart = new Set(ends)
  for (let index = 1; index < points.length / 2; index++) {
    // The two sides of a break can be at the same place
    if (isStart.has(index) ? points[2 * index] < points[2 * index - 2] : points[2 * index] <= points[2 * index - 2]) return false
  }
  return true
}
