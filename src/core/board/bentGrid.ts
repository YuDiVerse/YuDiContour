import { apply, type Affine } from '../math/affine'
import { seenRanges, type Bending, type Seen } from '../math/bend'
import { sampleCurve, type Box } from '../math/curve'
import type { Range } from '../math/evaluate'
import { linesOf } from '../math/lines'
import { angleTicks, niceAngle, niceStep, ticks, type AngleUnit, type Tick } from '../math/ticks'
import type { Vec, Vec2, Vec3 } from '../math/vec'
import { usualRanges, type ShownCoordinates } from './coordinates'
import { LIMITS } from './limits'
import type { GridObject } from './scene'

/** The grid of a frame whose coordinates bend it: lines on which one coordinate stays the same. */

/** Between two lines, in pixels, where the grid is as wide as usual. */
const APART = 40
/** At most so many lines for one coordinate. */
const MOST_LINES = 40
/** Intervals to begin with on one line. */
const START = 48
/** Cells along each side of the grid that finds how far lines are from each other. */
const LOOK = 9
/** In space there are about so many lines for each coordinate. */
const LINES_IN_SPACE = 6

const NONE: GridObject = { type: 'grid', dimension: 2, points: new Float64Array(0), ends: new Uint32Array(0), axes: new Uint8Array(0), labels: [] }

type Numbered = Tick & { hasLabel: boolean }

/** Round numbers in a range, and its two ends when the lines end there. */
function numbersIn([low, high]: Range, least: number, whole: Range, unit: AngleUnit | null): Numbered[] {
  const round = unit
    ? angleTicks(low, high, niceAngle(least, unit), unit)
    : ticks(low, high, niceStep(least))
  const isNear = (value: number) => round.some(one => Math.abs(one.value - value) < 1e-9 * (whole[1] - whole[0]))
  const ends = whole.filter((end, index) => (index === 0 ? low <= end : high >= end) && !isNear(end))
  return [...round.map(one => ({ ...one, hasLabel: true })), ...ends.map(value => ({ value, label: '', hasLabel: false }))]
}

/** `angles` says how to write the coordinates that are angles. The numbers of an own mapping are only numbers. */
export function gridOf(bending: Bending, coordinates: ShownCoordinates, view: { mode: '2d'; seen: Seen<Vec2> } | { mode: '3d'; seen: Seen<Vec3> }, angles: AngleUnit = 'pi'): GridObject {
  const ranges = usualRanges(coordinates, view.mode)
  const unitOf = (axis: number) => (bending.angles.includes(axis) ? angles : null)
  return view.mode === '2d' ? flatGrid(bending, [ranges[0], ranges[1]], view.seen, unitOf) : spaceGrid(bending, ranges, view.seen, unitOf)
}

/** The middle one of the lengths, in pixels, that a step of 1 along a coordinate has in the visible part. */
function usualStretch(bending: Bending, part: readonly Range[], toScreen: Affine<Vec2>, axis: number): number {
  const points = Array.from({ length: LOOK * LOOK }, (_, index) => [index % LOOK, Math.floor(index / LOOK)].map((step, one) => part[one][0] + ((step + 0.5) / LOOK) * (part[one][1] - part[one][0])))
  const by = 1e-4 * (part[axis][1] - part[axis][0])
  const at = (moved: number) => bending.map([0, 1].map(one => Float64Array.from(points, point => point[one] + (one === axis ? moved : 0))))
  const [before, after] = [at(-by), at(by)]
  const lengths = points.map((_, index) => {
    const [x, y] = [0, 1].map(one => after[one][index] - before[one][index])
    return Math.hypot(x * toScreen.basis[0][0] + y * toScreen.basis[1][0], x * toScreen.basis[0][1] + y * toScreen.basis[1][1]) / (2 * by)
  }).filter(length => length > 0 && Number.isFinite(length)).sort((a, b) => a - b)
  return lengths[lengths.length >> 1] ?? 0
}

function flatGrid(bending: Bending, ranges: readonly [Range, Range], seen: Seen<Vec2>, unitOf: (axis: number) => AngleUnit | null): GridObject {
  const part = seenRanges(ranges, bending.map, seen)
  if (!part) return NONE
  const parts: Vec2[][] = []
  const axes: number[] = []
  const labels: GridObject['labels'] = []
  for (const axis of [0, 1] as const) {
    const other = 1 - axis
    const stretch = usualStretch(bending, part, seen.toScreen, axis)
    if (!(stretch > 0)) continue
    const [low, high] = part[axis]
    const numbers = numbersIn(part[axis], Math.max(APART / stretch, (high - low) / MOST_LINES), ranges[axis], unitOf(axis))
    for (const { value, label, hasLabel } of numbers) {
      const curve = (t: Float64Array) => bending.map(axis === 0 ? [new Float64Array(t.length).fill(value), t] : [t, new Float64Array(t.length).fill(value)])
      const lines = sampleCurve<Vec2>(curve, { range: part[other], ...seen, start: START, maxPoints: 4000 }).parts
      parts.push(...lines)
      axes.push(...lines.map(() => axis))
      const at = hasLabel && labels.length < LIMITS.gridLabels ? firstInside(axis === 0 ? lines : lines.map(line => [...line].reverse()).reverse(), seen) : null
      if (at) labels.push({ text: label, at, axis })
    }
  }
  return { type: 'grid', ...linesOf(parts, 2), axes: Uint8Array.from(axes), labels }
}

/** The first point of the lines that is well inside of what one sees. */
function firstInside(lines: readonly (readonly Vec2[])[], { toScreen, visible: { min, max } }: { toScreen: Affine<Vec2>; visible: Box<Vec2> }): Vec2 | null {
  for (const line of lines) {
    for (const point of line) {
      const [x, y] = apply(toScreen, point)
      if (x > min[0] + 12 && x < max[0] - 12 && y > min[1] + 10 && y < max[1] - 10) return point
    }
  }
  return null
}

/** Lines on the three sides where the coordinates begin, and the edges of the whole. */
function spaceGrid(bending: Bending, ranges: readonly Range[], seen: Seen<Vec3>, unitOf: (axis: number) => AngleUnit | null): GridObject {
  const parts: Vec3[][] = []
  const axes: number[] = []
  const labels: GridObject['labels'] = []
  const all = ranges.map((range, axis) => numbersIn(range, (range[1] - range[0]) / LINES_IN_SPACE, range, unitOf(axis)))
  const done = new Set<string>()
  /** The line along `along`, on which the other coordinates stay the same. It belongs to one of them. */
  const add = (along: number, fixed: Vec3, axis: number) => {
    const key = fixed.map((value, one) => (one === along ? '' : value)).join()
    if (done.has(`${along}/${key}`)) return
    done.add(`${along}/${key}`)
    const curve = (t: Float64Array) => bending.map(fixed.map((value, one) => (one === along ? t : new Float64Array(t.length).fill(value))))
    const lines = sampleCurve<Vec3>(curve, { range: ranges[along], ...seen, start: START, maxPoints: 4000 }).parts
    parts.push(...lines)
    axes.push(...lines.map(() => axis))
  }
  const low = ranges.map(([start]) => start) as Vec3
  for (const axis of [0, 1, 2]) {
    for (const { value, label, hasLabel } of all[axis]) {
      const fixed = low.map((start, one) => (one === axis ? value : start)) as Vec3
      for (const along of [0, 1, 2]) if (along !== axis) add(along, fixed, axis)
      const place = bending.map(fixed.map(one => Float64Array.of(one))).map(([one]) => one)
      if (hasLabel && place.every(Number.isFinite)) labels.push({ text: label, at: place, axis })
    }
  }
  // The edges on the other sides
  for (const along of [0, 1, 2]) {
    const [first, second] = [0, 1, 2].filter(one => one !== along)
    for (const [a, b] of [[0, 1], [1, 0], [1, 1]]) {
      const fixed = [...low] as Vec3
      ;[fixed[first], fixed[second]] = [ranges[first][a], ranges[second][b]]
      add(along, fixed, first)
    }
  }
  return { type: 'grid', ...linesOf(parts as Vec[][], 3), axes: Uint8Array.from(axes), labels }
}
