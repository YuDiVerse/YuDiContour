import type { Mapping } from './coordinates'
import type { Range } from './evaluate'

/**
 * The way back for a mapping that nobody can turn round by hand: which coordinates lie at a place. A mapping can fold, and then
 * there are several. It looks from many points of the ranges at once, so that Python is asked only a few times.
 */

/** Points along each coordinate to begin with. */
const START = { 2: 65, 3: 19 }
/** At most so many beginnings. */
const MOST_STARTS = 600
const ROUNDS = 40
/** An answer is right when its place is this near, as a part of the size of the whole. */
const EXACT = 1e-9
/** Two answers are one when they are nearer than this part of the ranges. */
const SAME = 1e-5

/** All coordinates in the ranges that the mapping puts at `place`, or at least one of every fold that is wider than the lattice. */
export function coordinatesFor(map: Mapping, ranges: readonly Range[], place: readonly number[]): number[][] {
  const size = ranges.length as 2 | 3
  const count = START[size]
  const widths = ranges.map(([low, high]) => high - low)
  const total = count ** size
  const stride = ranges.map((_, axis) => count ** axis)
  const lattice = ranges.map(([low], axis) => Float64Array.from({ length: total }, (_, index) => low + (widths[axis] * (Math.floor(index / stride[axis]) % count)) / (count - 1)))
  const seen = map(lattice)
  const awayOf = (places: readonly Float64Array[], index: number) => {
    const away = Math.hypot(...places.map((column, axis) => column[index] - place[axis]))
    return Number.isNaN(away) ? Infinity : away
  }
  const away = Float64Array.from({ length: total }, (_, index) => awayOf(seen, index))
  let whole = 0
  for (const column of seen) {
    let [low, high] = [Infinity, -Infinity]
    for (const value of column) if (Number.isFinite(value)) [low, high] = [Math.min(low, value), Math.max(high, value)]
    if (high > low) whole = Math.max(whole, high - low)
  }
  if (whole === 0) return []

  // Every place from where all steps lead away, and its neighbours, because a fold can lie between them
  const around = ranges.reduce<number[][]>((all, _, axis) => all.flatMap(one => [-1, 0, 1].map(step => (axis === 0 ? [step] : [...one, step]))), [[]])
  const next = (index: number, steps: readonly number[]) => {
    let to = index
    for (const [axis, step] of steps.entries()) {
      const at = Math.floor(index / stride[axis]) % count + step
      if (at < 0 || at >= count) return -1
      to += step * stride[axis]
    }
    return to
  }
  const lowest: number[] = []
  for (let index = 0; index < total; index++) {
    if (away[index] < Infinity && around.every(steps => { const to = next(index, steps); return to < 0 || away[to] >= away[index] })) lowest.push(index)
  }
  lowest.sort((a, b) => away[a] - away[b])
  const starts = [...new Set(lowest.flatMap(index => [index, ...around.map(steps => next(index, steps)).filter(to => to >= 0 && away[to] < Infinity)]))].slice(0, MOST_STARTS)
  if (starts.length === 0) return []

  const now = lattice.map(column => Float64Array.from(starts, index => column[index]))
  const distance = Float64Array.from(starts, index => away[index])
  const places = seen.map(column => Float64Array.from(starts, index => column[index]))
  const damping = new Float64Array(starts.length).fill(1)
  for (let round = 0; round < ROUNDS && distance.some(one => one > EXACT * 1e-3 * whole); round++) {
    // One question for all changes: each coordinate a little to both sides
    const by = widths.map(width => 1e-6 * width)
    const moved = map(now.map((column, axis) => {
      const all = new Float64Array(2 * size * starts.length)
      for (let one = 0; one < 2 * size; one++) all.set(one >> 1 === axis ? column.map(value => value + (one % 2 === 0 ? -by[axis] : by[axis])) : column, one * starts.length)
      return all
    }))
    const tried = now.map(column => column.slice())
    for (let index = 0; index < starts.length; index++) {
      const slope = (row: number, axis: number) => {
        const [before, after] = [moved[row][2 * axis * starts.length + index], moved[row][(2 * axis + 1) * starts.length + index]]
        const middle = places[row][index]
        // At the end of what has a place, one side is enough
        return Number.isFinite(before) && Number.isFinite(after) ? (after - before) / (2 * by[axis]) : Number.isFinite(after) ? (after - middle) / by[axis] : (middle - before) / by[axis]
      }
      const step = solve(place.map((_, row) => widths.map((_, axis) => slope(row, axis) * widths[axis])), place.map((value, row) => value - places[row][index]))
      // Far steps jump to another fold
      const long = Math.max(...step.map(Math.abs))
      const part = damping[index] * Math.min(1, 0.2 / (long || 1))
      step.forEach((value, axis) => { if (Number.isFinite(value)) tried[axis][index] += part * value * widths[axis] })
    }
    const reached = map(tried)
    for (let index = 0; index < starts.length; index++) {
      const there = awayOf(reached, index)
      if (there < distance[index]) {
        for (let axis = 0; axis < size; axis++) [now[axis][index], places[axis][index]] = [tried[axis][index], reached[axis][index]]
        distance[index] = there
        damping[index] = Math.min(1, 2 * damping[index])
      } else damping[index] /= 4
    }
  }

  const answers: number[][] = []
  for (const index of starts.keys()) {
    if (!(distance[index] <= EXACT * whole)) continue
    const answer = now.map(column => column[index])
    if (answer.some((value, axis) => value < ranges[axis][0] - SAME * widths[axis] || value > ranges[axis][1] + SAME * widths[axis])) continue
    if (answers.some(other => other.every((value, axis) => Math.abs(value - answer[axis]) < SAME * widths[axis]))) continue
    answers.push(answer.map((value, axis) => Math.min(ranges[axis][1], Math.max(ranges[axis][0], value))))
  }
  return answers.sort((a, b) => a.map((value, axis) => value - b[axis]).find(value => Math.abs(value) > 1e-9) ?? 0)
}

/** Least squares with a little damping, so that a fold, where the matrix has no inverse, still gives a step. */
function solve(matrix: readonly number[][], target: readonly number[]): number[] {
  const size = target.length
  const square = Array.from({ length: size }, (_, a) => Array.from({ length: size }, (_, b) => matrix.reduce((sum, row) => sum + row[a] * row[b], 0)))
  const right = Array.from({ length: size }, (_, a) => matrix.reduce((sum, row, index) => sum + row[a] * target[index], 0))
  const trace = square.reduce((sum, row, index) => sum + row[index], 0)
  for (let index = 0; index < size; index++) square[index][index] += 1e-13 * trace
  for (let pivot = 0; pivot < size; pivot++) {
    const best = square.map((row, index) => (index < pivot ? -1 : Math.abs(row[pivot]))).reduce((most, value, index, all) => (value > all[most] ? index : most), pivot)
    ;[square[pivot], square[best]] = [square[best], square[pivot]]
    ;[right[pivot], right[best]] = [right[best], right[pivot]]
    for (let row = 0; row < size; row++) {
      if (row === pivot) continue
      const factor = square[row][pivot] / square[pivot][pivot]
      for (let column = pivot; column < size; column++) square[row][column] -= factor * square[pivot][column]
      right[row] -= factor * right[pivot]
    }
  }
  return right.map((value, index) => value / square[index][index])
}
