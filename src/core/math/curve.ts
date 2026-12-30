import { apply, reverse, type Affine } from './affine'
import { gridLines, valuesOf, type Function1, type Range, type Values } from './evaluate'
import { distance, type Vec, type Vec2 } from './vec'

/** A box on the screen. */
export interface Box<V extends Vec> {
  readonly min: V
  readonly max: V
}

export interface CurveOptions<V extends Vec> {
  /** The values of the parameter: x for a function graph. */
  range: Range
  /** From the coordinates of the curve to pixels. All decisions are made in pixels. */
  toScreen: Affine<V>
  /** The visible part in pixels. The curve is cut a little outside it. Without it nothing is cut. */
  visible?: Box<V>
  /** Intervals to start with. The default is one for each pixel for a graph and 256 for other curves. */
  start?: number
  /** Largest distance between the curve and the drawn line, in pixels. The default is a half, or 1 when rough. */
  tolerance?: number
  /** How often the function is evaluated at most. */
  maxPoints?: number
  /** For a picture that is replaced soon. */
  isRough?: boolean
  /** Where to start, in the place of equal steps: the corners of a line that is bent. Both ends of the range are among them. */
  starts?: Float64Array
  /** After which of the `starts` there is a gap, because another line begins. */
  gaps?: ReadonlySet<number>
  /** Also gives what lies outside the visible part, only not as exactly. So an area stays closed. */
  isWhole?: boolean
}

export interface SampledCurve<V extends Vec> {
  /** Connected parts. The curve has a break between two of them. */
  parts: V[][]
  /** The value of the parameter where each part begins. */
  froms: number[]
  /** False when the curve has more detail than `maxPoints` can show. */
  complete: boolean
}

/** Gives one array for each coordinate. */
export type CurveFunction = (t: Float64Array) => Values[]

/** The curve is cut this many times the visible size outside the visible part. */
const MARGIN = 0.25

/** An interval is made shorter until this part of the range is left at a break, which finds its place to 12 digits. */
const SMALLEST_INTERVAL = 2 ** -42

/** For a rough picture. A line this steep looks like a break, but nothing is joined that should not be. */
const ROUGH_INTERVAL = 2 ** -30

/**
 * Where to divide an interval: at about `index / pieces`, but never at the same distances. With equal
 * steps, `tan(x)` sampled once for each period looks like a flat line. And never in the middle:
 * `sign(x)` is 0 at 0, so the middle of a jump lies exactly on the line between its two sides.
 */
const dividedAt = (index: number, pieces: number, number: number) => {
  const irregular = (number * 0.618033988749895) % 1
  return pieces === 2 ? 0.38 + 0.1 * irregular : (index - 0.37 * irregular) / pieces
}

/** At a jump the point in between lies near one end. On a smooth part it lies where it should. */
const UNEVEN = 0.02

/** Points can lie on a long line by chance, so a line longer than this needs more of them. In pixels. */
const LONG = 8

/** In the place of a number of pieces: the line looks straight, and one more point must agree. */
const CONFIRM = 0

/** An interval is divided into this many pieces at most. */
const MOST_PIECES = 16

/** Smooth parts are done after this many rounds. What is left has a break, and gets the most pieces. */
const SMOOTH_ROUNDS = 5

const MOST_ROUNDS = 18

/** At the limit, this many samples on both sides show whether the curve leaves the visible part. */
const BESIDE = 250

/** Points nearer than this to the one before are left out, in pixels. There are many of them at a break. */
const SAME_PLACE = 0.1

/**
 * Samples a curve so that straight lines between the points look like the curve on the screen.
 *
 * It starts with equal steps and splits an interval while the points inside are too far from the
 * line. The distance tells how many pieces a smooth part needs. Splitting continues at a jump, a pole
 * or the end of the domain until the interval is almost nothing. If the two sides are still apart
 * then, it is a break. A steep line comes together.
 */
export function sampleCurve<V extends Vec>(curve: CurveFunction, options: CurveOptions<V>): SampledCurve<V> {
  const { range, toScreen, start = 256, isRough = false, gaps, isWhole = false } = options
  const { tolerance = isRough ? 1 : 0.5, maxPoints = isRough ? 100_000 : 200_000 } = options
  const dimension = toScreen.origin.length
  const box = options.visible && grow(options.visible)
  const [low, high] = box ? [box.min, box.max] : [toScreen.origin.map(() => -Infinity), toScreen.origin.map(() => Infinity)]
  // Every interval gets a point inside at once, because two points say nothing about the curve between them
  const starts = options.starts ?? gridLines(range, Math.max(1, Math.min(start, Math.floor((maxPoints - 1) / 2))))
  const intervals = starts.length - 1

  // The samples. `next` is the one after it along the curve, so they need no sorting
  let count = 0
  // Many short lines are sampled one after the other, so the memory fits to the start
  const room = Math.min(4096, 8 * starts.length)
  let [ts, points, screens] = [new Float64Array(room), new Float64Array(room * dimension), new Float64Array(room * dimension)]
  let next = new Int32Array(room)
  /** 0 where the curve has no value. */
  let valid = new Uint8Array(room)
  /** What is between a sample and the next one. */
  let after = new Uint8Array(room)

  /** Evaluates the curve and adds the samples. Returns the number of the first one. */
  const addSamples = (t: Float64Array): number => {
    const first = count
    count += t.length
    if (count > ts.length) {
      const larger = <A extends Float64Array | Int32Array | Uint8Array>(array: A, size: number) => {
        const copy = new (array.constructor as new (size: number) => A)(size)
        copy.set(array)
        return copy
      }
      const size = 2 * count
      ts = larger(ts, size)
      points = larger(points, size * dimension)
      screens = larger(screens, size * dimension)
      next = larger(next, size)
      valid = larger(valid, size)
      after = larger(after, size)
    }
    ts.set(t, first)
    const answer = curve(t)
    if (answer.length !== dimension) throw new Error(`The curve returned ${answer.length} coordinates instead of ${dimension}`)
    const coordinates = answer.map(values => valuesOf(values, t.length))
    for (let index = 0; index < t.length; index++) {
      const at = (first + index) * dimension
      let isFinite = true
      for (let axis = 0; axis < dimension; axis++) {
        points[at + axis] = coordinates[axis][index]
        let onScreen = toScreen.origin[axis]!
        for (let from = 0; from < dimension; from++) onScreen += coordinates[from][index] * toScreen.basis[from]![axis]!
        screens[at + axis] = onScreen
        isFinite &&= Number.isFinite(coordinates[axis][index]) && Number.isFinite(onScreen)
      }
      valid[first + index] = Number(isFinite)
    }
    return first
  }

  const gap = (a: number, b: number) => {
    let sum = 0
    for (let axis = 0; axis < dimension; axis++) sum += (screens[a * dimension + axis] - screens[b * dimension + axis]) ** 2
    return Math.sqrt(sum)
  }

  // How far a sample is from where the line between its neighbours has it. For the samples inside one interval
  const bulges = new Float64Array(MOST_PIECES * dimension)
  const offPlaces = new Float64Array(MOST_PIECES)
  const isStraight = new Uint8Array(MOST_PIECES)

  const look = (index: number, a: number, middle: number, b: number, isAlone: boolean): void => {
    isStraight[index] = 0
    offPlaces[index] = NaN
    if (!valid[a] || !valid[middle] || !valid[b]) return
    const size = gap(a, b)
    const part = (ts[middle] - ts[a]) / (ts[b] - ts[a])
    let [square, along] = [0, 0]
    for (let axis = 0; axis < dimension; axis++) {
      const from = screens[a * dimension + axis]
      const step = screens[b * dimension + axis] - from
      const bulge = screens[middle * dimension + axis] - (from + part * step)
      bulges[index * dimension + axis] = bulge
      square += bulge * bulge
      if (size > 0) along += bulge * (step / size)
    }
    offPlaces[index] = Math.sqrt(square)
    const offLine = Math.sqrt(Math.max(0, square - along * along))
    isStraight[index] = Number(offLine <= tolerance && offPlaces[index] <= Math.max(tolerance, UNEVEN * size) && !(isAlone && size > LONG))
  }

  /**
   * True when both ends lie beyond the same side of the box, and stay there when the curve goes as
   * far away from the straight line as it did at the sample `index`. Then nothing can be seen.
   */
  const isHidden = (a: number, b: number, index: number): boolean => {
    const isUnknown = Number.isNaN(offPlaces[index])
    for (let axis = 0; axis < dimension; axis++) {
      const [first, last] = [screens[a * dimension + axis], screens[b * dimension + axis]]
      const [least, most] = !valid[a] ? [last, last] : !valid[b] ? [first, first] : [Math.min(first, last), Math.max(first, last)]
      const bulge = isUnknown ? 0 : bulges[index * dimension + axis]
      if (most + Math.max(0, bulge) < low[axis]! || least + Math.min(0, bulge) > high[axis]!) return true
    }
    return false
  }

  const smallest = Math.max((range[1] - range[0]) * (isRough ? ROUGH_INTERVAL : SMALLEST_INTERVAL), 4 * Number.EPSILON * Math.max(...range.map(Math.abs)))
  let open: number[] = []
  let pieces: number[] = []

  /** Decides what happens with the parts of an interval that got points inside. */
  const divide = (from: number, first: number, inside: number, to: number, round: number, isConfirming: boolean): void => {
    const at = (index: number) => (index === 0 ? from : index > inside ? to : first + index - 1)
    for (let index = 0; index <= inside; index++) next[at(index)] = at(index + 1)
    for (let index = 1; index <= inside; index++) look(index, at(index - 1), at(index), at(index + 1), inside === 1 && !isConfirming)
    for (let index = 0; index <= inside; index++) {
      const [a, b, low, high] = [at(index), at(index + 1), Math.max(1, index), Math.min(inside, index + 1)]
      after[a] = JOINED
      if (isStraight[low] && isStraight[high]) {
        if (isConfirming || gap(a, b) <= LONG || ts[b] - ts[a] <= smallest) continue
        after[a] = OPEN
        open.push(a)
        pieces.push(CONFIRM)
        continue
      }
      if (!valid[a] && !valid[b]) continue
      // Next to a break one of the two samples shows how far the curve jumps, and the other one how it bends
      const [offLow, offHigh] = [offPlaces[low], offPlaces[high]]
      if (!Number.isNaN(offLow) && isHidden(a, b, low)) continue
      if (!Number.isNaN(offHigh) && isHidden(a, b, high)) continue
      if (Number.isNaN(offLow) && Number.isNaN(offHigh) && isHidden(a, b, low)) continue
      const off = Number.isNaN(offLow) ? offHigh : Number.isNaN(offHigh) ? offLow : Math.min(offLow, offHigh)
      if (ts[b] - ts[a] <= smallest) {
        // A logarithm goes to infinity so slowly that both sides of its pole end at the same height, far from the point between them
        if (valid[a] && valid[b] && Math.max(gap(a, b), off) > Math.max(1, tolerance)) after[a] = BROKEN
        continue
      }
      after[a] = OPEN
      open.push(a)
      const wanted = Math.ceil(1.2 * Math.sqrt(off / tolerance))
      if (isStraight[low] || isStraight[high]) pieces.push(Math.max(2, Math.min(MOST_PIECES, wanted)))
      else pieces.push(round >= SMOOTH_ROUNDS || !(wanted <= MOST_PIECES) || !valid[a] || !valid[b] ? MOST_PIECES : Math.max(3, wanted))
    }
  }

  addSamples(Float64Array.from({ length: 2 * intervals + 1 }, (_, index) => {
    const from = starts[index >> 1]
    return index % 2 === 0 ? from : from + dividedAt(1, 2, index >> 1) * (starts[(index >> 1) + 1] - from)
  }))
  next[2 * intervals] = -1
  for (let index = 0; index < intervals; index++) {
    if (gaps?.has(index)) {
      for (const at of [2 * index, 2 * index + 1]) [next[at], after[at]] = [at + 1, BROKEN]
    } else divide(2 * index, 2 * index + 1, 1, 2 * index + 2, 0, false)
  }

  let complete = true
  for (let round = 1; open.length > 0; round++) {
    // Near the limit every interval still gets the same number of pieces
    const most = Math.floor((maxPoints - count) / open.length) + 1
    if (most < 2 || round >= MOST_ROUNDS) {
      complete = false
      endOpen()
      break
    }
    const [froms, kinds, wanted] = [open, pieces, pieces.map(number => Math.min(number === CONFIRM ? 2 : number, most))]
    ;[open, pieces] = [[], []]
    const t = new Float64Array(wanted.reduce((sum, number) => sum + number - 1, 0))
    let at = 0
    for (let index = 0; index < froms.length; index++) {
      const from = ts[froms[index]]
      const width = ts[next[froms[index]]] - from
      const number = wanted[index]
      for (let piece = 1; piece < number; piece++, at++) t[at] = from + dividedAt(piece, number, at) * width
    }
    let first = addSamples(t)
    for (let index = 0; index < froms.length; index++) {
      divide(froms[index], first, wanted[index] - 1, next[froms[index]], round, kinds[index] === CONFIRM)
      first += wanted[index] - 1
    }
  }

  return { ...visibleParts(), complete }

  /**
   * Decides about the places that still need more points at the limit. A curve that only goes up and
   * down very often looks like a filled area, so it is joined. Where it leaves the visible part there
   * can be poles, and nothing may be joined across them.
   */
  function endOpen(): void {
    const isInside = (sample: number) => {
      for (let axis = 0; axis < dimension; axis++) {
        const value = screens[sample * dimension + axis]
        if (!(value >= low[axis]! && value <= high[axis]!)) return false
      }
      return box !== undefined
    }
    // Along the curve: the samples, and how many before each of them are outside or have an open place after them
    const order: number[] = []
    const [outside, open] = [[0], [0]]
    for (let sample = 0; sample >= 0; sample = next[sample]) {
      order.push(sample)
      outside.push(outside[outside.length - 1] + Number(!isInside(sample)))
      open.push(open[open.length - 1] + Number(after[sample] === OPEN))
    }
    const countAround = (sums: number[], from: number, to: number, reach: number) =>
      sums[Math.min(order.length, to + 1 + reach)] - sums[Math.max(0, from - reach)]

    // Among many open places, points can lie on a line by chance
    for (let index = 0; index + 1 < order.length; index++) {
      if (after[order[index]] === JOINED && countAround(open, index, index, 4) >= 4) after[order[index]] = OPEN
    }
    for (let from = 0; from < order.length; from++) {
      if (after[order[from]] !== OPEN) continue
      let to = from
      while (after[order[to]] === OPEN) to++
      const isShort = to === from + 1 && gap(order[from], order[to]) <= 2 * tolerance && countAround(open, from, from, 4) === 1
      const mark = isShort || countAround(outside, from, to, BESIDE) === 0 ? JOINED : BROKEN
      for (; from < to; from++) after[order[from]] = mark
    }
  }

  /** The connected parts, cut at the border of the box. A line can leave and come back. */
  function visibleParts(): Pick<SampledCurve<V>, 'parts' | 'froms'> {
    const parts: V[][] = []
    const froms: number[] = []
    let begin = 0
    let current: V[] = []
    // The end of the last piece, and the last point of the part
    let [last, written] = [-1, -1]
    const between = (a: number, b: number, t: number, axis: number) => {
      const from = points[a * dimension + axis]
      return t === 0 ? from : from + t * (points[b * dimension + axis] - from)
    }
    const pointAt = (a: number, b: number, t: number) =>
      (dimension === 2 ? [between(a, b, t, 0), between(a, b, t, 1)] : [between(a, b, t, 0), between(a, b, t, 1), between(a, b, t, 2)]) as unknown as V
    const end = () => {
      if (last >= 0 && last !== written) current.push(pointAt(last, last, 0))
      if (current.length > 1) {
        parts.push(current)
        froms.push(begin)
      }
      current = []
      last = -1
      written = -1
    }
    for (let a = 0; next[a] >= 0; a = next[a]) {
      const b = next[a]
      if (!valid[a] || !valid[b] || after[a] === BROKEN) {
        end()
        continue
      }
      let [enter, leave] = [0, 1]
      for (let axis = 0; axis < dimension && !isWhole; axis++) {
        const from = screens[a * dimension + axis]
        const step = screens[b * dimension + axis] - from
        if (step === 0) {
          if (from < low[axis]! || from > high[axis]!) leave = -1
        } else {
          const [t0, t1] = [(low[axis]! - from) / step, (high[axis]! - from) / step]
          enter = Math.max(enter, Math.min(t0, t1))
          leave = Math.min(leave, Math.max(t0, t1))
        }
      }
      if (enter > leave) {
        end()
        continue
      }
      if (enter > 0 || current.length === 0) {
        end()
        current.push(pointAt(a, b, enter))
        begin = ts[a] + enter * (ts[b] - ts[a])
        written = enter === 0 ? a : -1
      }
      if (leave < 1) {
        if (last >= 0 && last !== written) current.push(pointAt(last, last, 0))
        current.push(pointAt(a, b, leave))
        last = -1
        end()
        continue
      }
      last = b
      if (written < 0 || gap(written, b) > SAME_PLACE) {
        current.push(pointAt(b, b, 0))
        written = b
      }
    }
    end()
    return { parts, froms }
  }
}

/** What is between a sample and the next one. */
const JOINED = 0
const OPEN = 1
const BROKEN = 2

function grow<V extends Vec>({ min, max }: Box<V>): Box<V> {
  const margin = min.map((value, axis) => (max[axis]! - value!) * MARGIN)
  return {
    min: min.map((value, axis) => value! - margin[axis]) as V,
    max: max.map((value, axis) => value! + margin[axis]) as V,
  }
}

/** Samples the graph of `y = f(x)`. */
export function sampleGraph(f: Function1, options: CurveOptions<Vec2>): SampledCurve<Vec2> {
  const { toScreen } = options
  const range = visibleRange(options)
  if (!range) return { parts: [], froms: [], complete: true }
  const pixels = distance(apply(toScreen, [range[0], 0]), apply(toScreen, [range[1], 0]))
  const start = options.start ?? Math.min(4000, Math.max(256, Math.ceil(pixels)))
  return sampleCurve(x => [x, f(x)], { ...options, range, start })
}

/** The part of the range whose points can be visible, so that all steps are used there. Null when there is none. */
function visibleRange({ range, toScreen, visible }: CurveOptions<Vec2>): Range | null {
  const toGraph = visible && reverse(toScreen)
  if (!toGraph) return range
  const { min: [left, top], max: [right, bottom] } = grow(visible)
  const corners: Vec2[] = [[left, top], [right, top], [right, bottom], [left, bottom]]
  const xs = corners.map(corner => toGraph.point(corner)[0])
  const [min, max] = [Math.min(...xs), Math.max(...xs)]
  if (range[1] <= min || range[0] >= max) return null
  return [Math.max(range[0], min), Math.min(range[1], max)]
}
