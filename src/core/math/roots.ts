/** Positions between 0 and 1 are halved until doubles cannot tell them apart. */
const MAX_ROUNDS = 52

/** A value this small, compared with the smaller value of the two ends, is zero. The larger one can lie next to a pole. */
const ZERO = 1e-10

/** A value on a grid node this small, compared with the nodes beside it, can be rounding noise. */
const NOISE = 1e-12

/** To know noise from a small value, the function is also looked at this far from the node, in cells. */
const PROBE = 0.01

/** Compared with the values there. A real value hardly changes over that distance, unless it is almost zero. */
const NOISE_BESIDE_PROBE = 1e-6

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

/**
 * Sets the values on grid nodes to zero where they are only rounding noise. `sin(πx)` is 1e-16 and not
 * 0 at x = 1. The sign of such a value means nothing, and it can change from node to node along a
 * curve that follows a grid line.
 *
 * @param values one for each node. The first axis changes fastest. They are changed in place
 * @param lines the positions of the nodes along each axis
 * @param evaluate gets one array of positions for each axis
 */
export async function clearNoise(
  values: Float64Array,
  lines: Float64Array[],
  evaluate: (positions: Float64Array[]) => Promise<Float64Array>,
): Promise<void> {
  const strides = lines.map((_, axis) => lines.slice(0, axis).reduce((product, line) => product * line.length, 1))
  const cells = lines.map(line => line[1] - line[0])
  const lineOf = (node: number, axis: number) => Math.floor(node / strides[axis]) % lines[axis].length
  // The positions are rounded too, which matters far away from zero
  const limit = lines.reduce((sum, line, axis) =>
    sum + 8 * Number.EPSILON * Math.max(Math.abs(line[0]), Math.abs(line[line.length - 1])) / cells[axis], NOISE)

  /** The steps along the axes that stay in the grid. */
  const waysFrom = (node: number) => lines.flatMap((line, axis) => {
    const at = lineOf(node, axis)
    return [...(at > 0 ? [{ axis, sign: -1 }] : []), ...(at < line.length - 1 ? [{ axis, sign: 1 }] : [])]
  })
  const largest = (numbers: number[]) => Math.max(0, ...numbers.filter(Number.isFinite).map(Math.abs))

  const probes: { node: number; axis: number; sign: number }[] = []
  values.forEach((value, node) => {
    if (value === 0 || !Number.isFinite(value)) return
    const ways = waysFrom(node)
    if (Math.abs(value) > limit * largest(ways.map(({ axis, sign }) => values[node + sign * strides[axis]]))) return
    for (const way of ways) probes.push({ node, ...way })
  })
  if (probes.length === 0) return

  // The nodes beside this one can lie next to a pole and be very large, so they prove nothing yet
  const found = await evaluate(lines.map((line, axis) => Float64Array.from(probes, probe =>
    line[lineOf(probe.node, axis)] + (probe.axis === axis ? probe.sign * PROBE * cells[axis] : 0))))
  const near = new Map<number, number[]>()
  probes.forEach(({ node }, index) => near.set(node, [...(near.get(node) ?? []), found[index]]))
  for (const [node, around] of near) {
    if (Math.abs(values[node]) <= NOISE_BESIDE_PROBE * largest(around)) values[node] = 0
  }
}
