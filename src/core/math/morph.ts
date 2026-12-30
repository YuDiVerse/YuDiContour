import { goesRight, type Lines } from './lines'
import type { Vec2 } from './vec'

/**
 * How one curve turns into another. Both get the same number of points, and then every moment only needs the points
 * between them. A place where a curve has a break stays a break at every moment, so no line goes across a pole.
 */

export interface Aligned {
  dimension: 2 | 3
  /** The points of both curves. The same number in both belongs together. */
  from: Float64Array
  to: Float64Array
  ends: Uint32Array
  /** Parts that only one of the curves has. The one disappears, and the other one appears. */
  leaving: Lines | null
  arriving: Lines | null
}

interface Part { from: number; to: number }

const partsOf = ({ ends }: Lines): Part[] => Array.from(ends, (to, index) => ({ from: index === 0 ? 0 : ends[index - 1], to }))

/** Two of so many parts are not compared with each other, but matched by their order. */
const MOST_PAIRS = 250_000

class Collector {
  private readonly points: number[][] = [[], []]
  private readonly ends: number[] = []
  constructor(readonly dimension: 2 | 3) {}
  add(side: 0 | 1, point: readonly number[]) { this.points[side].push(...point) }
  end() {
    const count = this.points[0].length / this.dimension
    if (count > (this.ends.at(-1) ?? 0)) this.ends.push(count)
  }
  lines(side: 0 | 1): Lines | null {
    return this.ends.length === 0 ? null : { dimension: this.dimension, points: Float64Array.from(this.points[side]), ends: Uint32Array.from(this.ends) }
  }
}

function areSame(a: Uint32Array, b: Uint32Array): boolean {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false
  return true
}

/** The graph of a function, whose parts all go to the right. */
const isGraph = (lines: Lines): boolean => goesRight(lines) && lines.ends[0] > 1 && partsOf(lines).every(({ from, to }) => to - from > 1)

function inSpace({ dimension, points, ends }: Lines): Lines {
  if (dimension === 3) return { dimension, points, ends }
  const wide = new Float64Array(points.length / 2 * 3)
  for (let index = 0; index < points.length / 2; index++) wide.set(points.subarray(2 * index, 2 * index + 2), 3 * index)
  return { dimension: 3, points: wide, ends }
}

/** `areClosed`: every part comes back to its first point without saying it, as the border of an area. */
export function alignLines(first: Lines, last: Lines, areClosed = false): Aligned {
  const [a, b] = first.dimension === last.dimension ? [first, last] : [inSpace(first), inSpace(last)]
  const haveSame = areSame(a.ends, b.ends)
  if (!areClosed && !haveSame && a.ends.length === 1 && b.ends.length === 1) {
    const [one, other] = [partsOf(a)[0], partsOf(b)[0]]
    if (goesOn(a, one, b, other)) return alignGrowing(a, one, b, other)
  }
  if (!areClosed && isGraph(a) && isGraph(b)) {
    // The same places need no search, which is the usual case of what Python has drawn
    if (haveSame && isSameAlong(a.points, b.points)) return direct(a, b)
    return alignGraphs(a, b)
  }
  return haveSame ? direct(a, b) : alignPaths(a, b, areClosed)
}

// Lines that only get longer

/** The one line begins with all points of the other one, as a way does to which each step adds a point. */
function goesOn(a: Lines, one: Part, b: Lines, other: Part): boolean {
  const { dimension } = a
  const count = Math.min(one.to - one.from, other.to - other.from) * dimension
  for (let index = 0; index < count; index++) if (a.points[one.from * dimension + index] !== b.points[other.from * dimension + index]) return false
  return count > 0
}

/** What they share stays where it is, and the rest comes out of the last point of the shorter one. */
function growing(a: Lines, one: Part, b: Lines, other: Part): [number[], number[]][] {
  const { dimension } = a
  const point = ({ points }: Lines, { from, to }: Part, index: number) => {
    const at = Math.min(from + index, to - 1) * dimension
    return Array.from(points.subarray(at, at + dimension))
  }
  return Array.from({ length: Math.max(one.to - one.from, other.to - other.from) }, (_, index) => [point(a, one, index), point(b, other, index)])
}

function alignGrowing(a: Lines, one: Part, b: Lines, other: Part): Aligned {
  const [shared, none] = [new Collector(a.dimension), new Collector(a.dimension)]
  for (const [from, to] of growing(a, one, b, other)) {
    shared.add(0, from)
    shared.add(1, to)
  }
  shared.end()
  return aligned(a.dimension, shared, none, none)
}

const direct = (a: Lines, b: Lines): Aligned => ({ dimension: a.dimension, from: a.points, to: b.points, ends: a.ends, leaving: null, arriving: null })

function isSameAlong(a: Float64Array, b: Float64Array): boolean {
  for (let index = 0; index < a.length; index += 2) if (a[index] !== b[index]) return false
  return true
}

const aligned = (dimension: 2 | 3, shared: Collector, leaving: Collector, arriving: Collector): Aligned => ({
  dimension, from: shared.lines(0)?.points ?? new Float64Array(), to: shared.lines(1)?.points ?? new Float64Array(), ends: shared.lines(0)?.ends ?? new Uint32Array(),
  leaving: leaving.lines(0), arriving: arriving.lines(0),
})

// Graphs

/** A part of a graph from `start` to `end`, measured from 0 to 1 between two places that both graphs have. */
interface Piece extends Part { start: number; end: number }

/** Pieces smaller than this part of the way between two breaks are nothing that one could see. */
const TINY = 1e-9
/** A part that only one graph has is left out when it is narrower than this part of the graph. Beside a pole that is where the other one left the screen. */
const NARROW = 1e-3

/**
 * Each break of one graph belongs to the nearest one of the other, when it is the nearest there too. Such a break moves.
 * The others stay where they are and divide the other graph.
 */
function sharedBreaks(a: readonly number[], b: readonly number[]): [number, number][] {
  const nearest = (value: number, all: readonly number[]) => all.reduce((best, one, index) => (Math.abs(one - value) < Math.abs(all[best] - value) ? index : best), 0)
  const found: [number, number][] = []
  if (a.length === 0 || b.length === 0) return found
  a.forEach((value, index) => {
    const other = nearest(value, b)
    if (nearest(b[other], a) === index && other > (found.at(-1)?.[1] ?? -1)) found.push([index, other])
  })
  return found
}

function alignGraphs(a: Lines, b: Lines): Aligned {
  const [shared, leaving, arriving] = [new Collector(2), new Collector(2), new Collector(2)]
  const [partsA, partsB] = [partsOf(a), partsOf(b)]
  const breaksOf = ({ points }: Lines, parts: readonly Part[]) => parts.slice(1).map(({ from }) => (points[2 * from - 2] + points[2 * from]) / 2)
  const nodes: [number, number][] = [...sharedBreaks(breaksOf(a, partsA), breaksOf(b, partsB)), [partsA.length - 1, partsB.length - 1]]
  const whole = a.points[a.points.length - 2] - a.points[0]
  let [startA, startB] = [0, 0]
  for (const [endA, endB] of nodes) {
    alignBetween(piecesOf(a, partsA.slice(startA, endA + 1)), piecesOf(b, partsB.slice(startB, endB + 1)))
    ;[startA, startB] = [endA + 1, endB + 1]
  }
  return aligned(2, shared, leaving, arriving)

  function piecesOf({ points }: Lines, parts: readonly Part[]): Piece[] {
    const [low, high] = [points[2 * parts[0].from], points[2 * parts[parts.length - 1].to - 2]]
    return parts.map(({ from, to }) => ({ from, to, start: (points[2 * from] - low) / (high - low), end: (points[2 * to - 2] - low) / (high - low) }))
  }

  function alignBetween(piecesA: readonly Piece[], piecesB: readonly Piece[]) {
    const wayA = a.points[2 * piecesA[piecesA.length - 1].to - 2] - a.points[2 * piecesA[0].from]
    const places = [...new Set([...piecesA, ...piecesB].flatMap(({ start, end }) => [start, end]))].sort((one, other) => one - other)
    for (let index = 1; index < places.length; index++) {
      const [start, end] = [places[index - 1], places[index]]
      if (end - start < TINY) continue
      const middle = (start + end) / 2
      const isNarrow = (end - start) * wayA < NARROW * whole
      const has = (piece: Piece) => piece.start <= middle && piece.end >= middle
      const [one, other] = [piecesA.find(has), piecesB.find(has)]
      if (one && other) {
        const [walkA, walkB] = [walker(a, one), walker(b, other)]
        for (const at of merged([walkA.steps(start, end), walkB.steps(start, end)], start, end)) {
          shared.add(0, walkA.point(at))
          shared.add(1, walkB.point(at))
        }
        shared.end()
      } else if (!isNarrow && (one ?? other)) {
        const [lines, piece, into] = one ? [a, one, leaving] as const : [b, other!, arriving] as const
        const walk = walker(lines, piece)
        for (const at of merged([walk.steps(start, end)], start, end)) into.add(0, walk.point(at))
        into.end()
      }
    }
  }

  /** Goes along one part of a graph, always to the right. */
  function walker({ points }: Lines, { from, to, start, end }: Piece) {
    const [low, high] = [points[2 * from], points[2 * to - 2]]
    const x = (at: number) => low + (at - start) / (end - start) * (high - low)
    const place = (index: number) => start + (points[2 * index] - low) / (high - low) * (end - start)
    let next = from + 1
    return {
      steps: (first: number, last: number) => Array.from({ length: to - from }, (_, index) => place(from + index)).filter(at => at > first && at < last),
      point(at: number): [number, number] {
        const here = Math.min(high, Math.max(low, x(at)))
        while (next < to - 1 && points[2 * next] < here) next++
        const [x0, y0, x1, y1] = points.subarray(2 * next - 2, 2 * next + 2)
        const part = Math.min(1, Math.max(0, (here - x0) / (x1 - x0)))
        return [here, part === 1 ? y1 : y0 + part * (y1 - y0)]
      },
    }
  }
}

/** All places from `start` to `end`, sorted, and those that are nearly the same only once. */
function merged(lists: readonly (readonly number[])[], start: number, end: number): number[] {
  const all = lists.flat().sort((one, other) => one - other)
  const least = 1e-12 * (end - start)
  const found = [start]
  for (const at of all) if (at - found[found.length - 1] > least && end - at > least) found.push(at)
  found.push(end)
  return found
}

// All other lines, along their length

/** So many ways to begin are compared for a closed line, and then so many between the best one and its neighbours. */
const BEGINNINGS = 64
const FINER = 16

/** Closed lines with so few points are drawn with corners, such as bars and squares. */
const MOST_CORNERS = 12

interface Path {
  isClosed: boolean
  /** From 0 to 1 for each point of the part. */
  steps: Float64Array
  length: number
  middle: number[]
  /** The point after this part of the length. */
  point(at: number): number[]
}

function pathOf({ points, dimension }: Lines, { from, to }: Part, isRing: boolean): Path {
  const count = to - from + Number(isRing)
  const value = (index: number, axis: number) => points[(from + (index === to - from ? 0 : index)) * dimension + axis]
  const steps = new Float64Array(count)
  const middle = Array<number>(dimension).fill(0)
  for (let index = 0; index < count; index++) {
    let square = 0
    for (let axis = 0; axis < dimension; axis++) {
      if (index > 0) square += (value(index, axis) - value(index - 1, axis)) ** 2
      middle[axis] += value(index, axis) / count
    }
    if (index > 0) steps[index] = steps[index - 1] + Math.sqrt(square)
  }
  const length = steps[count - 1]
  // A single point has no length
  for (let index = 0; index < count; index++) steps[index] = length > 0 ? steps[index] / length : count > 1 ? index / (count - 1) : 0
  const isClosed = isRing || (count > 3 && middle.every((_, axis) => Math.abs(value(0, axis) - value(count - 1, axis)) <= 1e-9 * length))
  return {
    isClosed, steps, length, middle,
    point(at) {
      let [low, high] = [0, count - 1]
      while (high - low > 1) {
        const half = (low + high) >> 1
        if (steps[half] <= at) low = half
        else high = half
      }
      const way = steps[high] - steps[low]
      const part = way > 0 ? Math.min(1, Math.max(0, (at - steps[low]) / way)) : 0
      return middle.map((_, axis) => (part === 1 ? value(high, axis) : value(low, axis) + part * (value(high, axis) - value(low, axis))))
    },
  }
}

const squareBetween = (a: readonly number[], b: readonly number[]) => a.reduce((sum, value, axis) => sum + (value - b[axis]) ** 2, 0)

/** Where the other line begins, and its direction, so that the points have the shortest ways. The place itself does not count, only the shape. */
function bestStart(a: Path, b: Path, directions: readonly (1 | -1)[] = [1, -1]): { offset: number; direction: 1 | -1 } {
  if (!a.isClosed || !b.isClosed) {
    const [startA, endA, startB, endB] = [a.point(0), a.point(1), b.point(0), b.point(1)]
    const isBackwards = squareBetween(startA, endB) + squareBetween(endA, startB) < (1 - 1e-9) * (squareBetween(startA, startB) + squareBetween(endA, endB))
    return isBackwards ? { offset: 1, direction: -1 } : { offset: 0, direction: 1 }
  }
  const relative = (path: Path, at: number) => path.point(at - Math.floor(at)).map((value, axis) => value - path.middle[axis])
  const own = Array.from({ length: BEGINNINGS }, (_, index) => relative(a, index / BEGINNINGS))
  const cost = (offset: number, direction: 1 | -1) => own.reduce((sum, point, index) => sum + squareBetween(point, relative(b, offset + direction * index / BEGINNINGS)), 0)
  let best = { offset: 0, direction: 1 as 1 | -1, cost: cost(0, 1) }
  const take = (offset: number, direction: 1 | -1) => {
    const found = cost(offset, direction)
    // The first one of nearly equal ones, so that a circle does not turn
    if (found < best.cost * (1 - 1e-6) - 1e-12 * a.length ** 2) best = { offset, direction, cost: found }
  }
  for (const direction of directions) for (let index = 0; index < BEGINNINGS; index++) take(index / BEGINNINGS, direction)
  const { offset, direction } = best
  for (let index = 1 - FINER; index < FINER; index++) take(offset + index / FINER / BEGINNINGS, direction)
  return best
}

/** Which parts belong together: the nearest ones first. One without a partner near by has none, and fades instead of flying through the picture. */
function matched(a: readonly Path[], b: readonly Path[]): [number, number][] {
  const count = Math.min(a.length, b.length)
  if (a.length * b.length > MOST_PAIRS) return Array.from({ length: count }, (_, index) => [index, index])
  const pairs = a.flatMap((one, index) => b.map((other, second) => ({ index, second, far: squareBetween(one.middle, other.middle) })))
  pairs.sort((one, other) => one.far - other.far || Math.abs(one.index - one.second) - Math.abs(other.index - other.second) || one.index - other.index)
  const [isUsedA, isUsedB] = [new Set<number>(), new Set<number>()]
  const found: [number, number][] = []
  const ways: number[] = []
  for (const { index, second, far } of pairs) {
    if (isUsedA.has(index) || isUsedB.has(second)) continue
    // They come from the nearest to the farthest
    const usual = ways[ways.length >> 1] ?? far
    if (far > Math.max(16 * usual, 4 * a[index].length ** 2, 4 * b[second].length ** 2)) break
    ways.push(far)
    isUsedA.add(index)
    isUsedB.add(second)
    found.push([index, second])
  }
  return found.sort(([one], [other]) => one - other)
}

function alignPaths(a: Lines, b: Lines, areClosed: boolean): Aligned {
  const { dimension } = a
  const [shared, leaving, arriving] = [new Collector(dimension), new Collector(dimension), new Collector(dimension)]
  const [pathsA, pathsB] = [partsOf(a).map(part => pathOf(a, part, areClosed)), partsOf(b).map(part => pathOf(b, part, areClosed))]
  if (!areClosed && pathsA.length !== pathsB.length && Math.min(pathsA.length, pathsB.length) === 1 && (pathsA.length === 1 || pathsB.length === 1)) {
    // One line falls into as many pieces as the other curve has, each as long as its part there
    const isFirst = pathsA.length === 1
    const [[whole], many] = isFirst ? [pathsA, pathsB] : [pathsB, pathsA]
    const all = many.reduce((sum, { length }) => sum + length, 0)
    let start = 0
    many.forEach((path, index) => {
      const end = index === many.length - 1 ? 1 : start + (all > 0 ? path.length / all : 1 / many.length)
      const piece = { ...whole, isClosed: false, steps: whole.steps.filter(at => at > start && at < end).map(at => (at - start) / (end - start)), point: along(whole, start, end) }
      const [one, other] = isFirst ? [piece, path] : [path, piece]
      join(joinedAlong(one, other, { offset: 0, direction: 1 }))
      start = end
    })
    return aligned(dimension, shared, leaving, arriving)
  }
  const pairs = matched(pathsA, pathsB)
  const [partsA, partsB] = [partsOf(a), partsOf(b)]
  for (const [one, other] of pairs) join(!areClosed && goesOn(a, partsA[one], b, partsB[other]) ? growing(a, partsA[one], b, partsB[other]) : joined(pathsA[one], pathsB[other]))
  const rest = (paths: readonly Path[], used: ReadonlySet<number>, into: Collector) => paths.forEach((path, index) => {
    if (used.has(index)) return
    for (const at of path.steps) into.add(0, path.point(at))
    into.end()
  })
  rest(pathsA, new Set(pairs.map(([one]) => one)), leaving)
  rest(pathsB, new Set(pairs.map(([, other]) => other)), arriving)
  return aligned(dimension, shared, leaving, arriving)

  function join(pairs: readonly [number[], number[]][]) {
    for (const [from, to] of pairs) {
      shared.add(0, from)
      shared.add(1, to)
    }
    shared.end()
  }
}

/** The first point of a closed line is its last one again. */
const cornersOf = ({ isClosed, steps }: Path): number => (isClosed && steps.length - 1 <= MOST_CORNERS ? steps.length - 1 : 0)

/** Shapes with the same few corners go corner to corner. Along their length a flat bar and a high one would bring corners to the middle of sides. */
function joinedCorners(one: Path, other: Path, directions: readonly (1 | -1)[]): [number[], number[]][] | null {
  const count = cornersOf(one)
  if (count < 3 || count !== cornersOf(other)) return null
  const [from, to] = [one, other].map(({ steps, point }) => Array.from({ length: count }, (_, index) => point(steps[index])))
  // The place itself does not count, only the shape
  const centered = (points: readonly number[][]) => {
    const middle = points[0].map((_, axis) => points.reduce((sum, point) => sum + point[axis] / count, 0))
    return points.map(point => point.map((value, axis) => value - middle[axis]))
  }
  const [shapeA, shapeB] = [centered(from), centered(to)]
  let best: { cost: number; order: number[] } | null = null
  for (const direction of directions) {
    for (let start = 0; start < count; start++) {
      const order = from.map((_, index) => (start + direction * index + count) % count)
      const cost = order.reduce((sum, second, index) => sum + squareBetween(shapeA[index], shapeB[second]), 0)
      // The first one of nearly equal ones, so that a square does not turn
      if (!best || cost < best.cost * (1 - 1e-6) - 1e-12 * one.length ** 2) best = { cost, order }
    }
  }
  const { order } = best!
  return [...order, order[0]].map((second, index) => [from[index % count], to[second]])
}

/** The points of two lines that belong together. */
function joined(one: Path, other: Path, directions: readonly (1 | -1)[] = [1, -1]): [number[], number[]][] {
  return joinedCorners(one, other, directions) ?? joinedAlong(one, other, bestStart(one, other, directions))
}

function joinedAlong(one: Path, other: Path, { offset, direction }: ReturnType<typeof bestStart>): [number[], number[]][] {
  const whole = (at: number) => at - Math.floor(at)
  const isTurned = one.isClosed && other.isClosed
  /** From a place on the first line to that on the second one, and back. */
  const there = (at: number) => (isTurned ? whole(offset + direction * at) : direction === 1 ? at : 1 - at)
  const back = (at: number) => (isTurned ? whole(direction * (at - offset)) : direction === 1 ? at : 1 - at)
  return merged([[...one.steps], [...other.steps].map(back)], 0, 1).map(at => [one.point(at), other.point(there(at))])
}

/** Two closed lines in the plane that go round the same way, and still do at every moment. */
export function alignRings(a: readonly Vec2[], b: readonly Vec2[]): { from: Vec2[]; to: Vec2[] } {
  const [one, other] = [a, b].map(ring => pathOf({ dimension: 2, points: Float64Array.from(ring.flat()), ends: Uint32Array.of(ring.length) }, { from: 0, to: ring.length }, true))
  const pairs = joined(one, other, [1]) as [Vec2, Vec2][]
  return { from: pairs.map(([from]) => from), to: pairs.map(([, to]) => to) }
}

const along = (path: Path, start: number, end: number) => (at: number) => path.point(start + at * (end - start))
