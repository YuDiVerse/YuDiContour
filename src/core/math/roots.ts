/** Positions between 0 and 1 are halved until doubles cannot tell them apart. */
const MAX_ROUNDS = 52

/** A value this small, compared with the smaller value of the two ends, is zero. The larger one can lie next to a pole. */
const ZERO = 1e-10

/** What may be left of the difference between the two ends when they have met, for a true zero. */
const REMAINING_GAP = 0.01

/**
 * Finds where a function is zero on many segments at the same time. The values `from` and `to` at the
 * ends of a segment have different signs, where zero counts as positive.
 *
 * A change of sign is not always a zero. `1/x` changes its sign at a pole and `floor(x) + 0.5` at a
 * jump. There the values do not shrink when the two sides come closer, and the result is NaN.
 *
 * Uses the method of Ridders. It halves the segment in every round and gets there much faster when
 * the function is smooth.
 *
 * @param valueAt gets the numbers of segments and a position (0 to 1) on each of them
 * @returns the position of the zero on each segment, or NaN
 */
export async function findZeros(
  valueAt: (segments: Int32Array, t: Float64Array) => Promise<Float64Array>,
  from: ArrayLike<number>,
  to: ArrayLike<number>,
): Promise<Float64Array> {
  const count = from.length
  const result = new Float64Array(count).fill(NaN)
  const a = new Float64Array(count)
  const b = new Float64Array(count).fill(1)
  const fa = Float64Array.from(from)
  const fb = Float64Array.from(to)

  let active: number[] = []
  for (let i = 0; i < count; i++) {
    if (fa[i] === 0) result[i] = 0
    else if (fb[i] === 0) result[i] = 1
    else active.push(i)
  }

  for (let round = 0; round < MAX_ROUNDS && active.length > 0; round++) {
    const middle = Float64Array.from(active, i => (a[i] + b[i]) / 2)
    const fMiddle = await valueAt(Int32Array.from(active), middle)

    const guess = middle.map((m, index) => {
      const i = active[index]
      // Divided by the largest value, so that the squares cannot overflow next to a pole
      const size = Math.max(Math.abs(fa[i]), Math.abs(fb[i]), Math.abs(fMiddle[index]))
      const [p, q, r] = [fa[i] / size, fMiddle[index] / size, fb[i] / size]
      const root = Math.sqrt(q * q - p * r)
      return root > 0 ? m + ((m - a[i]) * Math.sign(p - r) * q) / root : m
    })
    const fGuess = await valueAt(Int32Array.from(active), guess)

    active = active.filter((i, index) => {
      const [m, fm, x, fx] = [middle[index], fMiddle[index], guess[index], fGuess[index]]
      if (!Number.isFinite(fm) || !Number.isFinite(fx)) return false

      const nearest = Math.abs(fx) <= Math.abs(fm) ? x : m
      if (Math.min(Math.abs(fx), Math.abs(fm)) <= ZERO * Math.min(Math.abs(from[i]), Math.abs(to[i]))) {
        result[i] = nearest
        return false
      }

      // Keep the smallest part that still has a change of sign
      if (fm > 0 !== fx > 0) {
        const forward = m < x
        ;[a[i], fa[i], b[i], fb[i]] = forward ? [m, fm, x, fx] : [x, fx, m, fm]
      } else if (fa[i] > 0 !== fx > 0) {
        ;[b[i], fb[i]] = x < m ? [x, fx] : [m, fm]
      } else {
        ;[a[i], fa[i]] = x > m ? [x, fx] : [m, fm]
      }
      return true
    })
  }

  // These did not reach zero: poles, jumps, and functions with a lot of rounding noise
  for (const i of active) {
    if (Math.abs(fa[i] - fb[i]) <= REMAINING_GAP * Math.abs(from[i] - to[i])) {
      result[i] = Math.abs(fa[i]) < Math.abs(fb[i]) ? a[i] : b[i]
    }
  }
  return result
}
