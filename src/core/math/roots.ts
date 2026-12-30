/** A value this small, compared with the smaller value of the two ends, is zero. The larger one can lie next to a pole. */
const ZERO = 1e-10

/** Positions between 0 and 1. Two sides this near each other have met when their values have met too. */
export const EXACT = 1e-9

/** Good enough for a picture that is replaced soon. A straight line between the two sides makes it much better. */
export const ROUGH = 0.02

/** Two sides this near each other never meet: it is a jump. Doubles cannot tell much smaller steps apart. */
const NEVER = 2 ** -42

/** What may be left of the difference between the two ends when they have met, for a true zero. */
const REMAINING_GAP = 0.01

/** It is a pole when the values are this many times larger than at the ends, at 10 times the exactness. */
const POLE_GROWTH = 10
const NEAR_POLE = 10

/** For a rough answer, `growth` beyond this is clear. Beside the zero of a straight line it is a half at most, and at a jump 1. */
const CLEAR = 0.6

/** A round of guesses should make a segment this many times shorter. Else it gets more points. */
const GOOD_ROUND = 8

/** Points for a segment where the guesses fail: in the first round after that, then in the others. */
const EVEN = [0, 7, 31]

/** One round for a start, two for guesses that fail, and the rest divides by 32. */
const MAX_ROUNDS = 12

/** Points are not exactly in the middle or in a quarter, because breaks often are. */
export const evenPosition = (index: number, pieces: number) => (index - 0.2037) / pieces

/** A value on a grid node this small, compared with the nodes beside it, can be rounding noise. */
const NOISE = 1e-12

/** To know noise from a small value, the function is also looked at this far from the node, in cells. */
const PROBE = 0.01

/** Compared with the values there. A real value hardly changes over that distance, unless it is almost zero. */
const NOISE_BESIDE_PROBE = 1e-6

/**
 * Work that asks for values of a function and goes on when it has them. So several of them can ask
 * together, and one call of the function answers all.
 */
export type Asking<Question, Result> = Generator<Question, Result, Float64Array>

/** Does the work alone, with a call for each question. */
export function answer<Question, Result>(work: Asking<Question, Result>, valuesFor: (question: Question) => Float64Array): Result {
  let step = work.next()
  while (!step.done) step = work.next(valuesFor(step.value))
  return step.value
}

/**
 * Finds where a function is zero on many segments at the same time. The values `from` and `to` at the
 * ends of a segment have different signs, where zero counts as positive.
 *
 * A change of sign is not always a zero. `1/x` changes its sign at a pole and `floor(x) + 0.5` at a
 * jump. There the values do not shrink when the two sides come closer, and the result is NaN.
 *
 * One call of the function with many values costs little more than one with few, so each round tries
 * several points on every segment. Where the values become smaller it guesses the place of the zero,
 * and where they grow the place of the pole, which is a zero of `1/f`. Points a little before and
 * after the guess enclose the place. Where that does not help there is a jump, and even steps find it.
 *
 * It asks with the numbers of segments and a position (0 to 1) on each of them.
 *
 * @param exactness how near the two sides of a zero must come, `EXACT` or `ROUGH`
 * @returns the position of the zero on each segment, or NaN
 */
export function* findZeros(
  from: ArrayLike<number>,
  to: ArrayLike<number>,
  exactness = EXACT,
): Asking<{ segments: Int32Array; t: Float64Array }, Float64Array> {
  const count = from.length
  const result = new Float64Array(count).fill(NaN)
  // The part of the segment that has the change of sign, and the last points that were cut off on both sides
  const a = new Float64Array(count)
  const b = new Float64Array(count).fill(1)
  const fa = Float64Array.from(from)
  const fb = Float64Array.from(to)
  const [beforeA, afterB, fBeforeA, fAfterB] = Array.from({ length: 4 }, () => new Float64Array(count).fill(NaN))
  /** Rounds in which the guesses did not help. */
  const failed = new Uint8Array(count)
  /** The last round made the segment much shorter. */
  const isShort = new Uint8Array(count)
  const trial = new Float64Array(3)

  const active = new Int32Array(count)
  let size = 0
  for (let i = 0; i < count; i++) {
    if (fa[i] === 0) result[i] = 0
    else if (fb[i] === 0) result[i] = 1
    else active[size++] = i
  }

  for (let round = 0; round < MAX_ROUNDS && size > 0; round++) {
    const evenFor = (i: number) => (round === 0 ? 3 : EVEN[failed[i]])
    const guesses = round === 0 ? 0 : 3
    let total = 0
    for (let k = 0; k < size; k++) total += evenFor(active[k]) + guesses
    const segments = new Int32Array(total)
    const t = new Float64Array(total)
    let at = 0
    for (let k = 0; k < size; k++) {
      const i = active[k]
      const even = evenFor(i)
      const width = b[i] - a[i]
      segments.fill(i, at, at + even + guesses)
      for (let index = 1; index <= even; index++) t[at++] = a[i] + width * evenPosition(index, even + 1)
      if (guesses > 0) {
        guess(i, t, at)
        at += guesses
      }
    }
    const values = yield { segments, t }

    let left = 0
    at = 0
    for (let k = 0; k < size; k++) {
      const i = active[k]
      const points = evenFor(i) + guesses
      if (!isDecided(i, t, values, at, points)) {
        if (round > 0 && !isShort[i]) failed[i] = Math.min(failed[i] + 1, EVEN.length - 1)
        active[left++] = i
      }
      at += points
    }
    size = left
  }
  return result

  /** How much larger the values got when the segment got shorter: below 1 beside a zero, and above 1 beside a pole. */
  function growth(i: number): number {
    return (Number.isNaN(fBeforeA[i]) ? 1 : fa[i] / fBeforeA[i]) * (Number.isNaN(fAfterB[i]) ? 1 : fb[i] / fAfterB[i])
  }

  /** Writes a guess for the zero or the pole, and a point on each side of it. */
  function guess(i: number, t: Float64Array, at: number): void {
    const width = b[i] - a[i]
    const isPole = growth(i) > 1
    const ga = isPole ? 1 / fa[i] : fa[i]
    const gb = isPole ? 1 / fb[i] : fb[i]
    const straight = a[i] + width * (ga / (ga - gb))

    // The curve through three points, with the position as a function of the value
    const useBefore = !(a[i] - beforeA[i] > afterB[i] - b[i]) && !Number.isNaN(beforeA[i])
    const c = useBefore ? beforeA[i] : afterB[i]
    const gc = isPole ? 1 / (useBefore ? fBeforeA[i] : fAfterB[i]) : useBefore ? fBeforeA[i] : fAfterB[i]
    const curved = a[i] + width * (ga / (gb - ga)) * (gc / (gb - gc)) + (c - a[i]) * (ga / (gc - ga)) * (gb / (gc - gb))
    const x = curved > a[i] && curved < b[i] ? curved : straight

    const reach = Math.max(Math.abs(x - straight) / 4, width * width / 100, exactness / 5)
    t[at] = Math.max(x - reach, (a[i] + x) / 2)
    t[at + 1] = x
    t[at + 2] = Math.min(x + reach, (x + b[i]) / 2)
  }

  /** Makes the segment smaller. Returns true, and sets the result, when it is known what is there. */
  function isDecided(i: number, t: Float64Array, values: Float64Array, start: number, points: number): boolean {
    const width = b[i] - a[i]
    let hole = NaN
    for (let index = start; index < start + points; index++) {
      const x = t[index]
      const value = values[index]
      if (!(x > a[i] && x < b[i])) continue
      if (value === 0) {
        result[i] = x
        return true
      }
      if (!Number.isFinite(value)) {
        hole = x
      } else if (value > 0 === fa[i] > 0) {
        beforeA[i] = a[i]
        fBeforeA[i] = fa[i]
        a[i] = x
        fa[i] = value
      } else {
        afterB[i] = b[i]
        fAfterB[i] = fb[i]
        b[i] = x
        fb[i] = value
      }
    }
    // The function has no value between the two sides
    if (hole > a[i] && hole < b[i]) return true

    const now = b[i] - a[i]
    const smaller = Math.min(Math.abs(from[i]), Math.abs(to[i]))
    const larger = Math.max(Math.abs(from[i]), Math.abs(to[i]))
    const low = Math.min(Math.abs(fa[i]), Math.abs(fb[i]))
    if (low <= ZERO * smaller) {
      result[i] = Math.abs(fa[i]) < Math.abs(fb[i]) ? a[i] : b[i]
      return true
    }
    if (now <= exactness && Math.abs(fa[i] - fb[i]) <= REMAINING_GAP * Math.abs(from[i] - to[i])) {
      result[i] = a[i] + now * (fa[i] / (fa[i] - fb[i]))
      return true
    }
    if (exactness >= ROUGH) {
      const change = growth(i)
      if (change > 1 / CLEAR) return true
      if (change < CLEAR) {
        guess(i, trial, 0)
        result[i] = trial[1]
        return true
      }
    }
    if (now <= NEAR_POLE * exactness && low >= POLE_GROWTH * larger) return true
    if (now <= NEVER) return true
    isShort[i] = now * GOOD_ROUND <= width ? 1 : 0
    return false
  }
}

/**
 * Sets the values on grid nodes to zero where they are only rounding noise. `sin(πx)` is 1e-16 and not
 * 0 at x = 1. The sign of such a value means nothing, and it can change from node to node along a
 * curve that follows a grid line. It asks with one array of positions for each axis.
 *
 * @param values one for each node. The first axis changes fastest. They are changed in place
 * @param lines the positions of the nodes along each axis
 */
export function* clearNoise(values: Float64Array, lines: Float64Array[]): Asking<Float64Array[], void> {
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

  // Most nodes are too large to be noise beside any other
  let most = 0
  for (let node = 0; node < values.length; node++) {
    const value = Math.abs(values[node])
    if (value > most && value !== Infinity) most = value
  }
  most *= limit

  const probes: { node: number; axis: number; sign: number }[] = []
  for (let node = 0; node < values.length; node++) {
    const value = Math.abs(values[node])
    if (value > most) continue
    // A quick look first, because there are many nodes. At the border it looks at wrong neighbours, which costs only time
    let beside = 0
    for (const stride of strides) beside = Math.max(beside, Math.abs(values[node - stride] ?? 0), Math.abs(values[node + stride] ?? 0))
    if (value > limit * beside || value === 0 || !Number.isFinite(value)) continue
    const ways = waysFrom(node)
    if (value > limit * largest(ways.map(({ axis, sign }) => values[node + sign * strides[axis]]))) continue
    for (const way of ways) probes.push({ node, ...way })
  }
  if (probes.length === 0) return

  // The nodes beside this one can lie next to a pole and be very large, so they prove nothing yet
  const found = yield lines.map((line, axis) => Float64Array.from(probes, probe =>
    line[lineOf(probe.node, axis)] + (probe.axis === axis ? probe.sign * PROBE * cells[axis] : 0)))
  const near = new Map<number, number[]>()
  probes.forEach(({ node }, index) => near.set(node, [...(near.get(node) ?? []), found[index]]))
  for (const [node, around] of near) {
    if (Math.abs(values[node]) <= NOISE_BESIDE_PROBE * largest(around)) values[node] = 0
  }
}
