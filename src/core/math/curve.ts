import { apply, reverse, type Affine } from './affine'
import { gridLines, valuesOf, type Function1, type Range, type Values } from './evaluate'
import { add, distance, isFiniteVec, mix, scale, type Vec, type Vec2 } from './vec'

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
  /** Intervals to start with. The default is one for two pixels for a graph and 256 for other curves. */
  start?: number
  /** Largest distance between the curve and the drawn line, in pixels. */
  tolerance?: number
  maxPoints?: number
}

export interface SampledCurve<V extends Vec> {
  /** Connected parts. The curve has a break between two of them. */
  parts: V[][]
  /** False when the curve has more detail than `maxPoints` can show. */
  complete: boolean
}

/** Gives one array for each coordinate. */
export type CurveFunction = (t: Float64Array) => Values[] | Promise<Values[]>

/** The curve is cut this many times the visible size outside the visible part. */
const MARGIN = 0.25

/** An interval is halved about this many times at a break, which finds its place to 12 digits. */
const SMALLEST_INTERVAL = 2 ** -42

/**
 * Not exactly the middle. `sign(x)` is 0 at 0, so the middle of a jump can lie exactly on the line
 * between its two sides and make it look like a steep but straight part.
 */
const SPLIT = 0.4873

/** At a jump the point in between lies near one end. On a smooth part it lies where it should. */
const UNEVEN = 0.02

interface Sample<V extends Vec> {
  t: number
  point: V
  screen: V
  valid: boolean
  /** The curve has a break between this sample and the next one. */
  breakAfter: boolean
}

type Interval<V extends Vec> = [from: Sample<V>, to: Sample<V>]

/** Distance of `p` from the line through `a` and `b`. */
function distanceFromLine<V extends Vec>(p: V, a: V, b: V): number {
  const size = distance(a, b)
  if (size === 0) return distance(p, a)
  // The part of a→p along a→b, then what is left
  let along = 0
  for (let axis = 0; axis < p.length; axis++) along += ((p[axis]! - a[axis]!) / size) * ((b[axis]! - a[axis]!) / size)
  return distance(p, mix(a, b, along))
}

function grow<V extends Vec>({ min, max }: Box<V>): Box<V> {
  const margin = min.map((value, axis) => (max[axis]! - value!) * MARGIN)
  return {
    min: min.map((value, axis) => value! - margin[axis]) as V,
    max: max.map((value, axis) => value! + margin[axis]) as V,
  }
}

/** True when all points lie beyond the same side of the box, so nothing between them can be seen. */
const beyondOneSide = <V extends Vec>(points: V[], { min, max }: Box<V>) =>
  min.some((_, axis) => points.every(p => p[axis]! < min[axis]!) || points.every(p => p[axis]! > max[axis]!))

/**
 * Samples a curve so that straight lines between the points look like the curve on the screen.
 *
 * It starts with equal steps and splits an interval while the point inside is too far from the line.
 * Splitting continues at a jump, a pole or the end of the domain until the interval is almost
 * nothing. If the two sides are still apart then, it is a break. A steep line comes together.
 */
export async function sampleCurve<V extends Vec>(curve: CurveFunction, options: CurveOptions<V>): Promise<SampledCurve<V>> {
  const { range, toScreen, start = 256, tolerance = 0.5, maxPoints = 20_000 } = options
  const dimension = toScreen.origin.length
  const box = options.visible && grow(options.visible)
  const starts = gridLines(range, Math.min(start, maxPoints - 1))

  const evaluate = async (t: Float64Array): Promise<Sample<V>[]> => {
    const answer = await curve(t)
    if (answer.length !== dimension) throw new Error(`The curve returned ${answer.length} coordinates instead of ${dimension}`)
    const coordinates = await Promise.all(answer.map(values => valuesOf(values, t.length)))
    return Array.from(t, (value, index) => {
      const point = coordinates.map(values => values[index]) as V
      const screen = apply(toScreen, point)
      return { t: value, point, screen, valid: isFiniteVec(point) && isFiniteVec(screen), breakAfter: false }
    })
  }

  const samples = await evaluate(starts)
  const smallest = Math.max((range[1] - range[0]) * SMALLEST_INTERVAL, 4 * Number.EPSILON * Math.max(...range.map(Math.abs)))
  let complete = true

  /**
   * True when the interval needs another point inside. `bulge` is how far the curve went away from the
   * straight line in the interval that was split. The curve can go that far again, into the visible part.
   */
  const isOpen = ([from, to]: Interval<V>, bulge: V | null): boolean => {
    if (!from.valid && !to.valid) return false
    const seen = [from, to].filter(sample => sample.valid).map(sample => sample.screen)
    const reached = bulge ? [...seen, ...seen.map(p => add(p, bulge))] : seen
    if (box && beyondOneSide(reached, box)) return false
    if (to.t - from.t > smallest) return true
    if (from.valid && to.valid && distance(from.screen, to.screen) > Math.max(1, tolerance)) from.breakAfter = true
    return false
  }

  // Every interval gets a point inside, because two points say nothing about the curve between them
  let open = samples.slice(1).map((to, index): Interval<V> => [samples[index], to])
  for (let round = 0; open.length > 0; round++) {
    if (samples.length + open.length > maxPoints) {
      complete = false
      // What is still open after many rounds is a break. The rest is joined as it is.
      if (round > 20) for (const [from] of open) from.breakAfter = true
      break
    }
    const inside = await evaluate(Float64Array.from(open, ([from, to]) => from.t + SPLIT * (to.t - from.t)))
    samples.push(...inside)
    open = open.flatMap(([from, to], index) => {
      const middle = inside[index]
      let bulge: V | null = null
      if (from.valid && middle.valid && to.valid) {
        const expected = mix(from.screen, to.screen, SPLIT)
        bulge = add(middle.screen, scale(expected, -1))
        const offLine = distanceFromLine(middle.screen, from.screen, to.screen)
        const offPlace = distance(middle.screen, expected)
        if (offLine <= tolerance && offPlace <= Math.max(tolerance, UNEVEN * distance(from.screen, to.screen))) return []
      }
      return ([[from, middle], [middle, to]] as Interval<V>[]).filter(interval => isOpen(interval, bulge))
    })
  }

  samples.sort((a, b) => a.t - b.t)
  const parts: Sample<V>[][] = [[]]
  for (const sample of samples) {
    if (sample.valid) parts[parts.length - 1].push(sample)
    if (!sample.valid || sample.breakAfter) parts.push([])
  }
  return { parts: parts.flatMap(part => (box ? clip(part, box) : [part.map(sample => sample.point)])).filter(part => part.length > 1), complete }
}

/** Cuts a line at the border of the box. It can leave and come back, so there can be several parts. */
function clip<V extends Vec>(line: Sample<V>[], { min, max }: Box<V>): V[][] {
  const parts: V[][] = []
  let current: V[] = []
  for (let index = 1; index < line.length; index++) {
    const [a, b] = [line[index - 1], line[index]]
    let enter = 0
    let leave = 1
    for (let axis = 0; axis < min.length; axis++) {
      const from = a.screen[axis]!
      const step = b.screen[axis]! - from
      const [t0, t1] = [(min[axis]! - from) / step, (max[axis]! - from) / step]
      if (step === 0) {
        if (from < min[axis]! || from > max[axis]!) leave = -1
      } else {
        enter = Math.max(enter, Math.min(t0, t1))
        leave = Math.min(leave, Math.max(t0, t1))
      }
    }
    if (enter > leave) continue
    if (enter > 0 || current.length === 0) {
      if (current.length > 0) parts.push(current)
      current = [mix(a.point, b.point, enter)]
    }
    current.push(mix(a.point, b.point, leave))
    if (leave < 1) {
      parts.push(current)
      current = []
    }
  }
  return current.length > 0 ? [...parts, current] : parts
}

/** Samples the graph of `y = f(x)`. */
export async function sampleGraph(f: Function1, options: CurveOptions<Vec2>): Promise<SampledCurve<Vec2>> {
  const { toScreen } = options
  const range = visibleRange(options)
  if (!range) return { parts: [], complete: true }
  const pixels = distance(apply(toScreen, [range[0], 0]), apply(toScreen, [range[1], 0]))
  const start = options.start ?? Math.min(2000, Math.max(64, Math.ceil(pixels / 2)))
  return sampleCurve(async x => [x, await f(x)], { ...options, range, start })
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
