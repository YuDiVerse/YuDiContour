import type { Affine } from './affine'
import { boxAround, clipPolygon } from './clip'
import type { Mapping } from './coordinates'
import { sampleCurve, type Box } from './curve'
import type { Range } from './evaluate'
import type { Lines } from './lines'
import type { Vec, Vec2 } from './vec'

/**
 * Brings things that were made in the coordinates of a frame to their places. A line that is straight
 * in the coordinates is a curve then, so it gets as many points as one can see. What has no place, such
 * as the logarithm of 0, is left out.
 */
export interface Bending {
  dimension: 2 | 3
  map: Mapping
  /** The base for each coordinate whose place is its logarithm, and null for the others. */
  logs: readonly (number | null)[]
  /** Below zero the first coordinate goes to the opposite side, which turns an area around. */
  hasOpposite: boolean
  /** Nothing is known about the mapping, so it can fold and have breaks. */
  isFree: boolean
  /** Equal steps stay equal steps, so a line stays straight. */
  isStraight: boolean
  /** The coordinates that can be seen. What has no end ends there. */
  window: readonly Range[]
  /** Which coordinates are angles, of which one turn shows everything. */
  angles: readonly number[]
  /** The coordinates that a graph goes over, and last the one that is its height. */
  graphOrder: readonly number[]
  /** The third coordinate of what lies in the plane of a frame in 3D. */
  third: number
}

export interface Seen<V extends Vec> {
  toScreen: Affine<V>
  visible: Box<V>
}

/** Flat numbers of points as an array for each coordinate. The third one can be missing or too much. */
function columnsOf(points: ArrayLike<number>, dimension: number, { dimension: wanted, third }: Pick<Bending, 'dimension' | 'third'>): Float64Array[] {
  const count = points.length / dimension
  return Array.from({ length: wanted }, (_, axis) => {
    const column = new Float64Array(count)
    if (axis >= dimension) return column.fill(third)
    for (let index = 0; index < count; index++) column[index] = points[index * dimension + axis]
    return column
  })
}

/** Along each side of the grid that finds the visible part, and how often it looks closer. */
const [LOOK_CELLS, LOOKS] = [32, 24]

/**
 * The part of these ranges whose places can be seen, or null when nothing of it can. It is found with a grid of points, which
 * gets smaller as long as much of it lies outside.
 */
export function seenRanges(ranges: readonly [Range, Range], place: Mapping, { toScreen: { origin, basis: [i, j] }, visible }: Seen<Vec2>): [Range, Range] | null {
  const [marginX, marginY] = [0, 1].map(axis => 0.25 * (visible.max[axis] - visible.min[axis]))
  let found: [Range, Range] = [ranges[0], ranges[1]]
  const side = LOOK_CELLS + 1
  const [us, vs] = [new Float64Array(side * side), new Float64Array(side * side)]
  for (let look = 0; look < LOOKS; look++) {
    const [stepU, stepV] = found.map(([low, high]) => (high - low) / LOOK_CELLS)
    for (let at = 0; at < us.length; at++) {
      us[at] = found[0][0] + stepU * (at % side)
      vs[at] = found[1][0] + stepV * Math.floor(at / side)
    }
    const [px, py] = place([us, vs])
    let [left, right, low, high] = [LOOK_CELLS, -1, LOOK_CELLS, -1]
    for (let row = 0; row < LOOK_CELLS; row++) {
      for (let column = 0; column < LOOK_CELLS; column++) {
        let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity]
        for (const at of [row * side + column, row * side + column + 1, (row + 1) * side + column, (row + 1) * side + column + 1]) {
          const x = origin[0] + px[at] * i[0] + py[at] * j[0]
          const y = origin[1] + px[at] * i[1] + py[at] * j[1]
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue
          ;[minX, maxX, minY, maxY] = [Math.min(minX, x), Math.max(maxX, x), Math.min(minY, y), Math.max(maxY, y)]
        }
        // A bent cell reaches a little farther than its corners
        const [moreX, moreY] = [marginX + 0.1 * (maxX - minX), marginY + 0.1 * (maxY - minY)]
        if (!(maxX + moreX >= visible.min[0] && minX - moreX <= visible.max[0] && maxY + moreY >= visible.min[1] && minY - moreY <= visible.max[1])) continue
        ;[left, right, low, high] = [Math.min(left, column), Math.max(right, column + 1), Math.min(low, row), Math.max(high, row + 1)]
      }
    }
    if (right < 0) return look === 0 ? null : found
    const next: [Range, Range] = [
      [left === 0 ? found[0][0] : us[left], right === LOOK_CELLS ? found[0][1] : us[right]],
      [low === 0 ? found[1][0] : vs[low * side], high === LOOK_CELLS ? found[1][1] : vs[high * side]],
    ]
    found = next
    if ((right - left) * (high - low) > 0.5 * LOOK_CELLS ** 2) break
  }
  return found
}

/** The places of single points, with NaN in all numbers of one that has no place. */
export function placesOf(points: ArrayLike<number>, dimension: number, bending: Bending): { places: Float64Array; isThere: (index: number) => boolean; lost: number } {
  const columns = bending.map(columnsOf(points, dimension, bending))
  const size = bending.dimension
  const places = new Float64Array(columns[0].length * size)
  let lost = 0
  for (let index = 0; index < columns[0].length; index++) {
    const isGood = columns.every(column => Number.isFinite(column[index]))
    if (!isGood) lost++
    for (let axis = 0; axis < size; axis++) places[index * size + axis] = isGood ? columns[axis][index] : NaN
  }
  return { places, isThere: index => !Number.isNaN(places[index * size]), lost }
}

/** A graph has its variable first, and the coordinates can have another order. */
export function inOrder(points: Float64Array, dimension: number, { graphOrder }: Bending): Float64Array {
  if (dimension !== graphOrder.length) return points
  const result = new Float64Array(points.length)
  for (let first = 0; first < points.length; first += dimension) {
    for (let place = 0; place < dimension; place++) result[first + graphOrder[place]] = points[first + place]
  }
  return result
}

/** A straight piece in the coordinates, and whether the next one goes on where it ends. */
interface Piece { from: readonly number[]; to: readonly number[]; goesOn: boolean }

/** Which part of a piece lies in the ranges, from 0 to 1. One without an end goes on on both sides, as far as the ranges go. */
function partIn(from: readonly number[], to: readonly number[], ranges: readonly (Range | null)[], goesOn = false): Range | null {
  let [first, last] = goesOn ? [-Infinity, Infinity] : [0, 1]
  for (const [axis, range] of ranges.entries()) {
    if (!range) continue
    const step = to[axis] - from[axis]
    if (step === 0) {
      if (from[axis] < range[0] || from[axis] > range[1]) return null
      continue
    }
    const [a, b] = [(range[0] - from[axis]) / step, (range[1] - from[axis]) / step]
    first = Math.max(first, Math.min(a, b))
    last = Math.min(last, Math.max(a, b))
  }
  return first < last ? [first, last] : null
}

/**
 * The point of a piece at a part that `partIn` gave. It lies on the end of a range exactly, because on a logarithmic axis
 * nothing is too small to be seen, and a line that goes far has rounding errors that are larger.
 */
function pointAt(from: readonly number[], to: readonly number[], ranges: readonly (Range | null)[], part: number): readonly number[] {
  if (part === 0) return from
  if (part === 1) return to
  for (const [axis, range] of ranges.entries()) {
    const step = to[axis] - from[axis]
    const limit = step === 0 ? undefined : range?.find(end => (end - from[axis]) / step === part)
    if (limit === undefined) continue
    return from.map((value, other) => {
      if (other === axis) return limit
      const slope = (to[other] - value) / step
      const [there, back] = [value, from[axis] * slope]
      // A line through zero goes through it, and not beside it
      const start = Math.abs(there - back) <= 8 * Number.EPSILON * Math.max(Math.abs(there), Math.abs(back)) ? 0 : there - back
      return start + slope * limit
    })
  }
  return from.map((value, axis) => value + part * (to[axis] - value))
}

/** More turns than these cannot be told apart. */
const MOST_TURNS = 50

/** What of the coordinates is worth a line: only positive numbers on a logarithmic axis, and for something without an end what can be seen. */
function rangesFor(bending: Bending, isEndless: boolean, around: readonly number[]): (Range | null)[] {
  return bending.window.map((range, axis): Range | null => {
    if (bending.isStraight) return isEndless ? wider(range, 2) : null
    if (bending.logs[axis] !== null) return range
    if (!isEndless) return null
    const turns = MOST_TURNS * 2 * Math.PI
    return bending.angles.includes(axis) ? [around[axis] - turns, around[axis] + turns] : range
  })
}

const wider = ([low, high]: Range, times: number): Range => {
  const [middle, half] = [(low + high) / 2, (times * (high - low)) / 2]
  return [middle - half, middle + half]
}

export interface BendOptions<V extends Vec> {
  seen: Seen<V>
  isRough?: boolean
  isEndless?: boolean
}

/** The most points that the lines of one object get. */
const MOST_POINTS = 100_000

/** Bends connected lines. `lost`: a part of them has no place. */
export function bendLines<V extends Vec>(lines: Lines, bending: Bending, options: BendOptions<V>): { parts: V[][]; lost: boolean } {
  const { seen, isRough = false, isEndless = false } = options
  const angles = bending.isStraight ? [] : bending.angles
  const columns = columnsOf(lines.points, lines.dimension, bending)
  const at = (index: number) => columns.map(column => column[index])
  const singles: number[] = []
  const pieces: Piece[] = []
  let lost = false

  let first = 0
  for (const end of lines.ends) {
    if (end - first === 1) singles.push(...at(first))
    for (let index = first; index + 1 < end; index++) {
      const [from, to] = [at(index), at(index + 1)]
      if (isEndless && from.every((value, axis) => value === to[axis] || angles.includes(axis))) {
        // It only goes around, so one turn is all of it
        pieces.push({ from: from.map((value, axis) => (value === to[axis] ? value : 0)), to: from.map((value, axis) => (value === to[axis] ? value : 2 * Math.PI)), goesOn: false })
        continue
      }
      const ranges = rangesFor(bending, isEndless, from.map((value, axis) => (value + to[axis]) / 2))
      const part = partIn(from, to, ranges, isEndless && end - first === 2)
      const cut = (t: number) => pointAt(from, to, ranges, t)
      const isCut = part === null || part[0] !== 0 || part[1] !== 1
      if (isCut) {
        lost ||= [from, to].some(point => bending.logs.some((base, axis) => base !== null && !(point[axis] > 0)))
        if (pieces.length > 0 && (part === null || part[0] !== 0)) pieces[pieces.length - 1].goesOn = false
      }
      if (part) pieces.push({ from: cut(part[0]), to: cut(part[1]), goesOn: index + 2 < end && part[1] === 1 })
    }
    first = end
  }

  const parts: V[][] = []
  if (pieces.length > 0) {
    const sampled = samplePieces(pieces, bending, { seen, isRough })
    parts.push(...sampled.parts)
    lost ||= sampled.lost
  }
  if (singles.length > 0) {
    const { places, isThere, lost: missing } = placesOf(singles, bending.dimension, bending)
    for (let index = 0; index < places.length / bending.dimension; index++) {
      if (isThere(index)) parts.push([[...places.subarray(index * bending.dimension, (index + 1) * bending.dimension)] as unknown as V])
    }
    lost ||= missing > 0
  }
  return { parts, lost }
}

function samplePieces<V extends Vec>(pieces: readonly Piece[], bending: Bending, { seen, isRough }: { seen: Seen<V>; isRough: boolean }): { parts: V[][]; lost: boolean } {
  const { dimension, map, logs, isStraight } = bending
  // Every piece has a unit of the parameter. After the last one of a line there is a unit with nothing
  const pieceAt: number[] = []
  const starts: number[] = [0]
  const gaps = new Set<number>()
  const each = isStraight ? 1 : Math.max(1, Math.min(32, Math.ceil(4000 / pieces.length)))
  pieces.forEach((piece, index) => {
    const unit = pieceAt.push(index) - 1
    for (let step = 1; step <= each; step++) starts.push(unit + step / each)
    if (!piece.goesOn && index + 1 < pieces.length) {
      gaps.add(starts.length - 1)
      pieceAt.push(-1)
      starts.push(unit + 2)
    }
  })
  // On a logarithmic axis equal steps of the place, so that the steps are even on the screen
  const steps = pieces.map(({ from, to }) => logs.findIndex((base, axis) => base !== null && from[axis] !== to[axis]))
  let lost = false
  const curve = (t: Float64Array) => {
    const coordinates = Array.from({ length: dimension }, () => new Float64Array(t.length))
    for (let index = 0; index < t.length; index++) {
      let unit = Math.min(pieceAt.length - 1, Math.floor(t[index]))
      let part = t[index] - unit
      if (part === 0 && unit > 0 && pieceAt[unit] < 0) [unit, part] = [unit - 1, 1]
      const number = pieceAt[unit]
      if (number < 0) {
        coordinates[0][index] = NaN
        continue
      }
      const { from, to } = pieces[number]
      const axis = steps[number]
      if (axis >= 0 && part > 0 && part < 1) {
        const value = from[axis] * (to[axis] / from[axis]) ** part
        part = (value - from[axis]) / (to[axis] - from[axis])
      }
      for (let one = 0; one < dimension; one++) coordinates[one][index] = part === 1 ? to[one] : from[one] + part * (to[one] - from[one])
    }
    const places = map(coordinates)
    lost ||= coordinates[0].some((value, index) => !Number.isNaN(value) && places.some(column => !Number.isFinite(column[index])))
    return places
  }
  const { parts } = sampleCurve<V>(curve, {
    range: [0, starts[starts.length - 1]], ...seen, starts: Float64Array.from(starts), gaps, isRough, isWhole: true, maxPoints: Math.max(MOST_POINTS, 3 * starts.length),
  })
  return { parts, lost }
}

/** Twice the area, positive when it goes around anticlockwise. */
function doubleArea(polygon: readonly Vec2[]): number {
  let sum = 0
  polygon.forEach(([x, y], index) => {
    const [nextX, nextY] = polygon[(index + 1) % polygon.length]
    sum += x * nextY - nextX * y
  })
  return sum
}

const EVERYWHERE: Box<Vec2> = { min: [-Infinity, -Infinity], max: [Infinity, Infinity] }

/** Rows and columns of cells that show where a mapping of the user folds. */
const FOLD_CELLS = 48

/** What of an angle has to be filled. More than a turn would lie on itself. */
function oneTurn(angles: readonly number[]): Range {
  const [low, high] = [Math.min(...angles), Math.max(...angles)]
  const turn = 2 * Math.PI
  if (high - low < turn) return [-Infinity, Infinity]
  return low <= 0 && high >= turn ? [0, turn] : [low, low + turn]
}

/**
 * Bends filled polygons. All of them go around in the same direction then, because a fold and a
 * negative r turn an area around, and two that lie on each other would take each other away. A side without an end can be at Infinity.
 */
export function bendAreas({ points, ends }: Pick<Lines, 'points' | 'ends'>, bending: Bending, options: BendOptions<Vec2>): { polygons: Vec2[][]; lost: boolean } {
  const { isEndless = false, seen, isRough = false } = options
  const polygons: Vec2[][] = []
  let lost = false

  /** The border of a polygon at its place, or null when it has a break. */
  const bent = (polygon: readonly Vec2[]): Vec2[] | null => {
    const pieces = polygon.map((from, index): Piece => ({ from, to: polygon[(index + 1) % polygon.length], goesOn: index + 1 < polygon.length }))
      .filter(({ from, to }) => from[0] !== to[0] || from[1] !== to[1])
    if (pieces.length < 3) return []
    pieces[pieces.length - 1].goesOn = false
    const { parts, lost: isOpen } = samplePieces<Vec2>(pieces, bending, { seen, isRough })
    if (isOpen || parts.length > 1) return null
    const [border = []] = parts
    return doubleArea(border) < 0 ? border.reverse() : border
  }
  const add = (polygon: readonly Vec2[]) => {
    if (polygon.length < 3) return
    const border = bending.isFree ? null : bent(polygon)
    if (border) polygons.push(border)
    else addInCells(polygon)
  }

  /** Cells that turn the same way stay together. */
  const addInCells = (polygon: readonly Vec2[]) => {
    const { min, max } = boxAround(polygon)
    const [width, height] = [(max[0] - min[0]) / FOLD_CELLS, (max[1] - min[1]) / FOLD_CELLS]
    if (!(width > 0 && height > 0)) return
    const side = FOLD_CELLS + 1
    const [us, vs] = [new Float64Array(side * side), new Float64Array(side * side)]
    for (let index = 0; index < us.length; index++) {
      us[index] = min[0] + width * (index % side)
      vs[index] = min[1] + height * Math.floor(index / side)
    }
    const [x, y] = bending.map([us, vs])
    const turn = (column: number, row: number) => {
      const corner = row * side + column
      const corners = [corner, corner + 1, corner + side + 1, corner + side].map((at): Vec2 => [x[at], y[at]])
      return Math.sign(doubleArea(corners))
    }
    const turns = Array.from({ length: FOLD_CELLS }, (_, row) => Array.from({ length: FOLD_CELLS }, (_, column) => turn(column, row)))
    const one = turns[0][0]
    if (one !== 0 && turns.every(row => row.every(value => value === one))) {
      const border = bent(polygon)
      if (border) {
        polygons.push(border)
        return
      }
    }
    turns.forEach((row, index) => {
      const piece = (from: number, to: number) =>
        clipPolygon(polygon, { min: [min[0] + from * width, min[1] + index * height], max: [min[0] + to * width, min[1] + (index + 1) * height] })
      for (let from = 0, to = 0; from < FOLD_CELLS; from = to) {
        while (to < FOLD_CELLS && Object.is(row[to], row[from])) to++
        const whole = bent(piece(from, to))
        if (whole) polygons.push(whole)
        // There is a break in one of the cells, and only that one is left out
        else for (let cell = from; cell < to; cell++) {
          const border = bent(piece(cell, cell + 1))
          if (border) polygons.push(border)
          else lost = true
        }
      }
    })
  }

  let first = 0
  for (const end of ends) {
    let polygon: Vec2[] = Array.from({ length: end - first }, (_, index) => [points[2 * (first + index)], points[2 * (first + index) + 1]])
    first = end
    const [across, up] = bending.window.map((range, axis): Range => {
      if (!isEndless) return bending.logs[axis] !== null ? range : [-Infinity, Infinity]
      if (bending.isStraight) return wider(range, 2)
      return bending.angles.includes(axis) ? oneTurn(polygon.map(point => point[axis as 0 | 1])) : range
    })
    if (bending.logs.some((base, axis) => base !== null && polygon.some(point => !(point[axis as 0 | 1] > 0) && point[axis as 0 | 1] !== -Infinity))) lost = true
    const inside = (value: number, [low, high]: Range) => (value === -Infinity ? low : value === Infinity ? high : value)
    polygon = polygon.map(([x, y]): Vec2 => [inside(x, across), inside(y, up)])
    polygon = clipPolygon(polygon, { min: [across[0], up[0]], max: [across[1], up[1]] })
    if (bending.isStraight) {
      const { places } = placesOf(polygon.flat(), 2, bending)
      const border = polygon.map((_, index): Vec2 => [places[2 * index], places[2 * index + 1]])
      if (border.length > 2) polygons.push(doubleArea(border) < 0 ? border.reverse() : border)
    } else if (bending.hasOpposite && polygon.some(([r]) => r < 0)) {
      add(clipPolygon(polygon, { ...EVERYWHERE, min: [0, -Infinity] }))
      add(clipPolygon(polygon, { ...EVERYWHERE, max: [0, Infinity] }))
    } else add(polygon)
  }
  return { polygons: polygons.filter(polygon => polygon.length > 2), lost }
}

export interface Cells {
  corner: readonly number[]
  size: readonly number[]
  columns: number
  rows: number
  colors: Uint8Array
}

/** Along each side of a picture of bent cells, and how many small pieces there are at most along a side of all cells. */
const [PICTURE_SIDE, MOST_STEPS] = [700, 600]

/** Paints a rectangle of coloured cells as it looks when it is bent. Null when nothing of it can be seen. */
export function bendCells({ corner, size, columns, rows, colors }: Cells, bending: Bending, { toScreen, visible }: Seen<Vec2>, isRough = false): Cells | null {
  // Every cell is divided into so many pieces that each one is nearly straight
  const most = isRough ? MOST_STEPS / 3 : MOST_STEPS
  const [partsX, partsY] = [columns, rows].map(count => Math.max(1, Math.min(64, Math.round(most / count))))
  const [stepsX, stepsY] = [columns * partsX, rows * partsY]
  const width = stepsX + 1
  const [us, vs] = [new Float64Array(width * (stepsY + 1)), new Float64Array(width * (stepsY + 1))]
  for (let index = 0; index < us.length; index++) {
    us[index] = corner[0] + (size[0] * (index % width)) / stepsX
    vs[index] = corner[1] + (size[1] * Math.floor(index / width)) / stepsY
  }
  bending.logs.forEach((base, axis) => {
    if (base === null) return
    const [values, low] = [axis === 0 ? us : vs, bending.window[axis][0]]
    // The part of a cell that reaches zero goes on without an end, so it ends below what one sees
    for (let index = 0; index < values.length; index++) if (values[index] <= 0) values[index] = low
  })
  const [x, y] = bending.map([us, vs])

  // The visible part in the plane, a little larger, and what of the cells is in it
  const { origin, basis: [i, j] } = toScreen
  const determinant = i[0] * j[1] - i[1] * j[0]
  if (determinant === 0) return null
  const [marginX, marginY] = [0, 1].map(axis => 0.25 * (visible.max[axis] - visible.min[axis]))
  const corners = [visible.min[0] - marginX, visible.max[0] + marginX].flatMap(px => [visible.min[1] - marginY, visible.max[1] + marginY].map((py): Vec2 => {
    const [dx, dy] = [px - origin[0], py - origin[1]]
    return [(dx * j[1] - dy * j[0]) / determinant, (dy * i[0] - dx * i[1]) / determinant]
  }))
  const seen = boxAround(corners)
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let index = 0; index < x.length; index++) {
    if (!Number.isFinite(x[index]) || !Number.isFinite(y[index])) continue
    left = Math.min(left, x[index])
    right = Math.max(right, x[index])
    low = Math.min(low, y[index])
    high = Math.max(high, y[index])
  }
  ;[left, right] = [Math.max(left, seen.min[0]), Math.min(right, seen.max[0])]
  ;[low, high] = [Math.max(low, seen.min[1]), Math.min(high, seen.max[1])]
  if (!(left < right && low < high)) return null
  const pixels = [(right - left) * Math.hypot(...i), (high - low) * Math.hypot(...j)]
  const [across, up] = pixels.map(count => Math.max(1, Math.min(isRough ? Math.round(PICTURE_SIDE / 3) : PICTURE_SIDE, Math.ceil(count))))
  const picture = new Uint8Array(4 * across * up)
  const [target, source] = [new Uint32Array(picture.buffer), new Uint32Array(Uint8Array.from(colors).buffer)]
  const [scaleX, scaleY] = [across / (right - left), up / (high - low)]

  /** Paints the pixels whose middle is in the triangle. */
  const fill = (a: number, b: number, c: number, colour: number) => {
    const [ax, ay, bx, by, cx, cy] = [(x[a] - left) * scaleX, (y[a] - low) * scaleY, (x[b] - left) * scaleX, (y[b] - low) * scaleY, (x[c] - left) * scaleX, (y[c] - low) * scaleY]
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (!(Math.abs(area) > 0) || !Number.isFinite(area)) return
    const [fromRow, toRow] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(up - 1, Math.floor(Math.max(ay, by, cy) - 0.5))]
    const [fromColumn, toColumn] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(across - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))]
    for (let row = fromRow; row <= toRow; row++) {
      for (let column = fromColumn; column <= toColumn; column++) {
        const [px, py] = [column + 0.5, row + 0.5]
        const first = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area
        const second = ((cx - bx) * (py - by) - (cy - by) * (px - bx)) / area
        const third = ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) / area
        if (first >= -1e-9 && second >= -1e-9 && third >= -1e-9) target[row * across + column] = colour
      }
    }
  }
  for (let row = 0; row < stepsY; row++) {
    for (let column = 0; column < stepsX; column++) {
      const colour = source[Math.floor(row / partsY) * columns + Math.floor(column / partsX)]
      if (colour === 0) continue
      const at = row * width + column
      const all = [at, at + 1, at + width + 1, at + width]
      if (all.some(node => !Number.isFinite(x[node]) || !Number.isFinite(y[node]))) continue
      fill(all[0], all[1], all[2], colour)
      fill(all[0], all[2], all[3], colour)
    }
  }
  return { corner: [left, low], size: [right - left, high - low], columns: across, rows: up, colors: picture }
}

/** The corners of a parallelogram as a polygon. */
export const parallelogram = (first: readonly number[], second: readonly number[]): Vec2[] =>
  [[0, 0], [first[0], first[1]], [first[0] + second[0], first[1] + second[1]], [second[0], second[1]]]

