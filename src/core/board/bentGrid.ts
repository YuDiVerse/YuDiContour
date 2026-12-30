import { apply, type Affine } from '../math/affine'
import { seenRanges, type Bending, type Seen } from '../math/bend'
import { sampleCurve, type Box } from '../math/curve'
import type { Range } from '../math/evaluate'
import { linesOf } from '../math/lines'
import { angleTicks, niceAngle, niceStep, ticks, type AngleUnit, type Tick } from '../math/ticks'
import type { Vec, Vec2, Vec3 } from '../math/vec'
import { anglesOf, usualRanges, type ShownCoordinates } from './coordinates'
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

/** `angles` says how to write the coordinates that are angles. `chosen` says which lines there are: while a grid bends, they stay the same ones. */
export function gridOf(bending: Bending, coordinates: ShownCoordinates, view: { mode: '2d'; seen: Seen<Vec2> } | { mode: '3d'; seen: Seen<Vec3> }, angles: AngleUnit = 'pi', chosen = bending): GridObject {
  const ranges = usualRanges(coordinates, view.mode)
  const unitOf = (axis: number) => (anglesOf(coordinates).includes(axis) ? angles : null)
  return view.mode === '2d' ? flatGrid(bending, chosen, [ranges[0], ranges[1]], view.seen, unitOf) : spaceGrid(bending, ranges, view.seen, unitOf)
}

/** A line on which all coordinates but one stay the same. */
interface GridLine { along: number; range: Range; fixed: readonly number[] }

/**
 * The connected parts of each line. All lines are sampled in one go: a question to an own mapping goes to Python, and that
 * takes nearly the same time for one point as for a thousand.
 */
function sampleLines<V extends Vec>(all: readonly GridLine[], bending: Bending, seen: Seen<V>): V[][][] {
  const found: V[][][] = all.map(() => [])
  if (all.length === 0) return found
  // Every line has a unit of the parameter, and after it comes a unit with nothing
  const starts = all.flatMap((_, line) => Array.from({ length: START + 1 }, (_, step) => 2 * line + step / START))
  const gaps = new Set(all.slice(1).map((_, line) => (line + 1) * (START + 1) - 1))
  const curve = (t: Float64Array) => {
    const coordinates = all[0].fixed.map(() => new Float64Array(t.length).fill(NaN))
    t.forEach((value, index) => {
      const line = Math.floor(value / 2)
      const part = value - 2 * line
      if (part > 1) return
      const { along, range: [low, high], fixed } = all[line]
      coordinates.forEach((column, axis) => { column[index] = axis !== along ? fixed[axis] : part === 1 ? high : low + part * (high - low) })
    })
    return bending.map(coordinates)
  }
  const { parts, froms } = sampleCurve<V>(curve, { range: [0, 2 * all.length - 1], ...seen, starts: Float64Array.from(starts), gaps, maxPoints: Math.min(200_000, 4000 * all.length) })
  parts.forEach((part, index) => found[Math.floor(froms[index] / 2)].push(part))
  return found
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

function flatGrid(bending: Bending, chosen: Bending, ranges: readonly [Range, Range], seen: Seen<Vec2>, unitOf: (axis: number) => AngleUnit | null): GridObject {
  const part = seenRanges(ranges, chosen.map, seen)
  if (!part) return NONE
  const parts: Vec2[][] = []
  const axes: number[] = []
  const labels: GridObject['labels'] = []
  const all = ([0, 1] as const).flatMap(axis => {
    const stretch = usualStretch(chosen, part, seen.toScreen, axis)
    if (!(stretch > 0)) return []
    const [low, high] = part[axis]
    return numbersIn(part[axis], Math.max(APART / stretch, (high - low) / MOST_LINES), ranges[axis], unitOf(axis)).map(one => ({ ...one, axis }))
  })
  const sampled = sampleLines<Vec2>(all.map(({ axis, value }) => ({ along: 1 - axis, range: part[1 - axis], fixed: [value, value] })), bending, seen)
  all.forEach(({ axis, label, hasLabel }, index) => {
    const lines = sampled[index]
    parts.push(...lines)
    axes.push(...lines.map(() => axis))
    const at = hasLabel && labels.length < LIMITS.gridLabels ? firstInside(axis === 0 ? lines : lines.map(line => [...line].reverse()).reverse(), seen) : null
    if (at) labels.push({ text: label, at, axis })
  })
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
  const lines: (GridLine & { axis: number })[] = []
  const named: { text: string; fixed: Vec3; axis: number }[] = []
  /** The line along `along`, on which the other coordinates stay the same. It belongs to one of them. */
  const add = (along: number, fixed: Vec3, axis: number) => {
    const key = fixed.map((value, one) => (one === along ? '' : value)).join()
    if (done.has(`${along}/${key}`)) return
    done.add(`${along}/${key}`)
    lines.push({ along, range: ranges[along], fixed, axis })
  }
  const low = ranges.map(([start]) => start) as Vec3
  for (const axis of [0, 1, 2]) {
    for (const { value, label, hasLabel } of all[axis]) {
      const fixed = low.map((start, one) => (one === axis ? value : start)) as Vec3
      for (const along of [0, 1, 2]) if (along !== axis) add(along, fixed, axis)
      if (hasLabel) named.push({ text: label, fixed, axis })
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
  sampleLines<Vec3>(lines, bending, seen).forEach((found, index) => {
    parts.push(...found)
    axes.push(...found.map(() => lines[index].axis))
  })
  const places = bending.map([0, 1, 2].map(axis => Float64Array.from(named, ({ fixed }) => fixed[axis])))
  named.forEach(({ text, axis }, index) => {
    const at = places.map(column => column[index])
    if (at.every(Number.isFinite)) labels.push({ text, at, axis })
  })
  return { type: 'grid', ...linesOf(parts as Vec[][], 3), axes: Uint8Array.from(axes), labels }
}
