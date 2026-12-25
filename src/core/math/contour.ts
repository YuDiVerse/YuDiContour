import { gridLines, valuesOf, type Function2, type Range } from './evaluate'
import { answer, clearNoise, EXACT, findZeros, ROUGH, type Asking } from './roots'
import { distance, type Vec2 } from './vec'

export interface ContourOptions {
  x: Range
  y: Range
  /** Cells in the direction of x. */
  columns: number
  /** Cells in the direction of y. */
  rows: number
  /** For a picture that is replaced soon. */
  isRough?: boolean
}

export interface ContourLine {
  points: Vec2[]
  /** The last point is connected with the first one, which is not repeated. */
  closed: boolean
}

export interface Contour {
  lines: ContourLine[]
  /** Solutions with nothing around them, such as the one of `x² + y² = 0`. */
  isolated: Vec2[]
  /** The function also reaches zero somewhere without changing its sign, as `(x - y)² = 0` does. That part is not drawn. */
  touches: boolean
  /** Two lines run between the same nodes for more than two cells, so the grid does not see them there. That part is not drawn. */
  isNarrow: boolean
}

/** Pieces of lines from one numbered point to another. */
interface Links {
  from: number[]
  to: number[]
  /** By the number of the link: a point on the way, where two branches cross. */
  through: Map<number, Vec2>
}

/** A place where the function is zero and flat. */
interface FlatZero {
  point: Vec2
  cell: [column: number, row: number]
  kind: 'crossing' | 'isolated' | 'touching'
}

/** Step for derivatives, in cells. Smaller has more rounding noise, larger is less exact. */
const DERIVATIVE_STEP = 0.05

/** Compared with the values one cell away. Two branches this near each other look like a crossing. */
const FLAT_ZERO = 1e-6

/** The smaller curvature compared with the larger one. Below this it is a valley and not a point. */
const VALLEY = 1e-3

/** The same on the grid, where derivatives are not exact. */
const ROUGH_VALLEY = 0.2

/** Below this, two branches can cross at such a small angle that both pass between the same two nodes. */
const NARROW = 0.25

/** The nearest node to a point is at most half a cell away. The rest is for the error on the grid. */
const NEAREST_NODE = 0.9

/** The error of the value that is expected at a flat zero, compared with the change in one cell. */
const ROUGHLY_ZERO = 0.4

/** A point this near the border of the range lies on it, in cells. */
const ON_BORDER = 1e-6

/** Around a crossing, up to this many cells are replaced on each side. */
const MAX_REPAIR = 4

/** So many nodes are worked on at the same time. Each takes about 60 bytes for every level. */
const MOST_NODES = 1e6

/** The nodes of the grid. The columns change fastest. */
interface Grid { xs: Float64Array; ys: Float64Array; gridX: Float64Array; gridY: Float64Array }

/** Positions as an array for x and one for y. */
type Places = Float64Array[]

/** Finds the curve `f(x, y) = 0`. */
export const traceContour = (f: Function2, options: ContourOptions): Contour => traceContours(f, [0], options)[0]

/**
 * Finds the curves on which the function has the values `levels`. The function is slow to call and
 * fast for many inputs, so the curves are searched side by side, and each call has the questions of
 * all. Ten curves need about as many calls as one.
 */
export function traceContours(f: Function2, levels: readonly number[], options: ContourOptions): Contour[] {
  const { columns, rows, isRough = false } = options
  const [xs, ys] = [gridLines(options.x, columns), gridLines(options.y, rows)]
  const count = (columns + 1) * (rows + 1)
  const grid: Grid = { xs, ys, gridX: new Float64Array(count), gridY: new Float64Array(count) }
  for (let at = 0; at < count; at++) {
    grid.gridX[at] = xs[at % (columns + 1)]
    grid.gridY[at] = ys[Math.floor(at / (columns + 1))]
  }
  const heights = valuesOf(f(grid.gridX, grid.gridY), count)

  const together = Math.max(1, Math.floor(MOST_NODES / count))
  const found: Contour[] = []
  for (let first = 0; first < levels.length; first += together) {
    const part = levels.slice(first, first + together)
    const work = sideBySide(part.map(level => trace(grid, less(heights, level), isRough)), part)
    found.push(...answer(work, ([x, y]) => valuesOf(f(x, y), x.length)))
  }
  return found
}

/** Asks the questions of all searches at once. Each gets its values less its level. */
function* sideBySide(searches: Asking<Places, Contour>[], levels: readonly number[]): Asking<Places, Contour[]> {
  if (searches.length === 1 && levels[0] === 0) return [yield* searches[0]]
  const steps = searches.map(search => search.next())
  for (;;) {
    const questions = steps.map(step => (step.done ? null : step.value))
    const sizes = questions.map(question => question?.[0].length ?? 0)
    if (questions.every(question => question === null)) return steps.map(step => step.value as Contour)
    const all: Places = [new Float64Array(sum(sizes)), new Float64Array(sum(sizes))]
    let from = 0
    questions.forEach((question, index) => {
      question?.forEach((positions, axis) => all[axis].set(positions, from))
      from += sizes[index]
    })
    const values = yield all
    from = 0
    questions.forEach((question, index) => {
      if (!question) return
      steps[index] = searches[index].next(less(values.subarray(from, from + sizes[index]), levels[index]))
      from += sizes[index]
    })
  }
}

function less(values: Float64Array, level: number): Float64Array {
  const result = values.slice()
  if (level !== 0) for (let at = 0; at < result.length; at++) result[at] -= level
  return result
}

/** As `Float64Array.from(items, valueOf)`, which takes ten times as long. */
function numbersOf<Item>(items: readonly Item[], valueOf: (item: Item) => number): Float64Array {
  const result = new Float64Array(items.length)
  for (let at = 0; at < items.length; at++) result[at] = valueOf(items[at])
  return result
}

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0)

/**
 * Finds the curve on which the values are zero, with marching squares.
 *
 * Every grid edge has at most one crossing, which both cells use, so the lines are connected and no
 * point is repeated. Crossings are searched on the edge itself, and poles are dropped there. Where
 * two branches cross, the cells near it only see that something is there, so that part is replaced
 * by the real crossing point.
 *
 * @param values one for each node. They are changed in place
 */
function* trace({ xs, ys, gridX, gridY }: Grid, values: Float64Array, isRough: boolean): Asking<Places, Contour> {
  const [width, height] = [xs.length, ys.length]
  const [columns, rows] = [width - 1, height - 1]
  const node = (column: number, row: number) => row * width + column

  const positionOf = (index: number): Vec2 => [xs[index % width], ys[Math.floor(index / width)]]

  yield* clearNoise(values, [xs, ys])
  const isKnown = (index: number) => Number.isFinite(values[index])

  // An edge has the number of its first node: twice for the edge to the right, twice plus one for the edge up
  const right = (column: number, row: number) => 2 * node(column, row)
  const up = (column: number, row: number) => 2 * node(column, row) + 1
  const endOf = (edge: number) => (edge >> 1) + (edge % 2 === 0 ? 1 : width)
  const changesSign = (edge: number) => {
    const from = values[edge >> 1]
    const to = values[endOf(edge)]
    return from >= 0 !== to >= 0 && Number.isFinite(from) && Number.isFinite(to)
  }

  const edges: number[] = []
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      if (column < columns && changesSign(right(column, row))) edges.push(right(column, row))
      if (row < rows && changesSign(up(column, row))) edges.push(up(column, row))
    }
  }

  /** Writes the point at the position `t` (0 to 1) of an edge. */
  const place = (edge: number, t: number, x: Float64Array, y: Float64Array, at: number) => {
    const from = edge >> 1
    const to = endOf(edge)
    x[at] = gridX[from] + t * (gridX[to] - gridX[from])
    y[at] = gridY[from] + t * (gridY[to] - gridY[from])
  }
  const zeros = yield* searchEdges()
  // The crossing on each edge. NaN without one
  const crossX = new Float64Array(2 * values.length).fill(NaN)
  const crossY = new Float64Array(2 * values.length)
  for (let index = 0; index < edges.length; index++) {
    if (!Number.isNaN(zeros[index])) place(edges[index], zeros[index], crossX, crossY, edges[index])
  }
  const isCrossed = (edge: number) => !Number.isNaN(crossX[edge])
  /** The function changes its sign on the edge and is not zero: at a pole or a jump. */
  const isBreak = (edge: number) => changesSign(edge) && !isCrossed(edge)

  // Up to two links for each cell, as pairs of edges. A cell has the number of its first node
  const cellLinks = new Int32Array(4 * values.length).fill(-1)
  const saddles: { corner: number; around: [number, number, number, number]; center: Vec2 }[] = []
  // Most cells have no crossing. An edge belongs to the cell of its first node and to the one before it
  const isNearLine = new Uint8Array(values.length)
  for (let index = 0; index < edges.length; index++) {
    if (Number.isNaN(zeros[index])) continue
    const first = edges[index] >> 1
    isNearLine[first] = 1
    // Below or left of the grid nothing is written, or the last cell of the row before, which costs only time
    isNearLine[first - (edges[index] % 2 === 0 ? width : 1)] = 1
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const corner = node(column, row)
      if (isNearLine[corner] === 0) continue
      const bottom = 2 * corner
      const rightSide = 2 * corner + 3
      const top = 2 * (corner + width)
      const left = 2 * corner + 1
      const good = Number(isCrossed(bottom)) + Number(isCrossed(rightSide)) + Number(isCrossed(top)) + Number(isCrossed(left))
      if (good < 2 || !isKnown(corner) || !isKnown(corner + 1) || !isKnown(corner + width) || !isKnown(corner + width + 1)) continue
      if (good === 2) {
        cellLinks[4 * corner] = isCrossed(bottom) ? bottom : isCrossed(rightSide) ? rightSide : top
        cellLinks[4 * corner + 1] = isCrossed(left) ? left : isCrossed(top) ? top : rightSide
      } else {
        const center: Vec2 = [(xs[column] + xs[column + 1]) / 2, (ys[row] + ys[row + 1]) / 2]
        saddles.push({ corner, around: [bottom, rightSide, top, left], center })
      }
    }
  }

  // Zero counts as positive, so a solution on the border has no change of sign when the inside is positive
  const alongBorder: [Vec2, Vec2][] = []
  const addBorder = (from: number, to: number, inwards: number) => {
    const isZero = values[from] === 0 && values[to] === 0
    if (isZero && (values[from + inwards] > 0 || values[to + inwards] > 0)) alongBorder.push([positionOf(from), positionOf(to)])
  }
  for (let column = 0; column < columns; column++) {
    addBorder(node(column, 0), node(column + 1, 0), width)
    addBorder(node(column, rows), node(column + 1, rows), -width)
  }
  for (let row = 0; row < rows; row++) {
    addBorder(node(0, row), node(0, row + 1), 1)
    addBorder(node(columns, row), node(columns, row + 1), -1)
  }

  const flat = yield* findFlatZeros()
  const isNarrow = isRough ? false : yield* findNarrow()
  const crossed: Links = { from: [], to: [], through: new Map() }
  for (const zero of flat) if (zero.kind === 'crossing') repair(zero)
  for (let index = 0; index < cellLinks.length; index += 2) {
    if (cellLinks[index] < 0) continue
    crossed.from.push(cellLinks[index])
    crossed.to.push(cellLinks[index + 1])
  }

  return {
    lines: [...joinLinks(crossed, crossX, crossY), ...joinBorder(alongBorder)],
    isolated: flat.filter(zero => zero.kind === 'isolated').map(zero => zero.point),
    touches: flat.some(zero => zero.kind === 'touching'),
    isNarrow,
  }

  function* searchEdges(): Asking<Places, Float64Array> {
    const search = findZeros(
      numbersOf(edges, edge => values[edge >> 1]),
      numbersOf(edges, edge => values[endOf(edge)]),
      isRough ? ROUGH : EXACT,
    )
    let step = search.next()
    while (!step.done) {
      const { segments, t } = step.value
      const [x, y] = [new Float64Array(t.length), new Float64Array(t.length)]
      for (let index = 0; index < t.length; index++) place(edges[segments[index]], t[index], x, y, index)
      step = search.next(yield [x, y])
    }
    return step.value
  }

  /**
   * Four crossings can be joined in two ways. The value in the middle tells which corners belong together.
   */
  function joinSaddles(middles: Float64Array): void {
    saddles.forEach(({ corner, around: [bottom, rightSide, top, left] }, index) => {
      const pairs = middles[index] >= 0 === values[corner] >= 0
        ? [[bottom, rightSide], [top, left]]
        : [[bottom, left], [rightSide, top]]
      cellLinks.set(pairs.filter(pair => pair.every(isCrossed)).flat(), 4 * corner)
    })
  }

  /**
   * Looks for points where the value and both derivatives are zero, with Newton's method on the
   * derivatives. The first round also asks for the middles of the saddles, to save a call.
   */
  function* findFlatZeros(): Asking<Places, FlatZero[]> {
    const stepX = (xs[columns] - xs[0]) / columns
    const stepY = (ys[rows] - ys[0]) / rows

    let starts = findCandidates(stepX, stepY)

    const [dx, dy] = [stepX * DERIVATIVE_STEP, stepY * DERIVATIVE_STEP]
    const stencil: Vec2[] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
    const found: FlatZero[] = []
    for (let round = 0; round < 6 && (starts.length > 0 || (round === 0 && saddles.length > 0)); round++) {
      const near = starts.flatMap(({ at }) => stencil.map(([i, j]): Vec2 => [at[0] + i * dx, at[1] + j * dy]))
      // The values one cell away are the measure for "zero"
      const beside = round === 5 ? starts.flatMap(({ at }) => stencil.slice(1).map(([i, j]): Vec2 => [at[0] + i * stepX, at[1] + j * stepY])) : []
      const middles = round === 0 ? saddles.map(({ center }) => center) : []
      const asked = [...near, ...beside, ...middles]
      const around = yield [numbersOf(asked, point => point[0]), numbersOf(asked, point => point[1])]
      const ring = round === 5 ? around.subarray(near.length) : null
      if (round === 0) joinSaddles(around.subarray(near.length))
      starts = starts.flatMap(({ start, at }, index) => {
        const [center, e, w, n, s, ne, sw, se, nw] = around.subarray(index * 9, index * 9 + 9)
        // Derivatives counted in stencil steps
        const [gx, gy] = [(e - w) / 2, (n - s) / 2]
        const [xx, yy, xy] = [e - 2 * center + w, n - 2 * center + s, (ne + sw - se - nw) / 4]
        const middle = (xx + yy) / 2
        const radius = Math.hypot((xx - yy) / 2, xy)
        const [low, high] = [middle - radius, middle + radius]
        const largest = Math.max(Math.abs(low), Math.abs(high))
        if (!(largest > 0)) return []
        const isValley = Math.min(Math.abs(low), Math.abs(high)) < VALLEY * largest

        if (ring) {
          const near = Array.from(ring.subarray(index * 8, index * 8 + 8)).filter(Number.isFinite)
          const size = Math.max(...near.map(Math.abs))
          // x³ is also flat at zero, but it changes its sign there and is drawn as usual
          const oneSign = near.every(value => value >= 0) || near.every(value => value <= 0)
          const position: Vec2 = [(at[0] - xs[0]) / stepX, (at[1] - ys[0]) / stepY]
          const inside = position.every((value, axis) => value >= -ON_BORDER && value <= [columns, rows][axis] + ON_BORDER)
          // A point on the right or top border belongs to the last cell
          const cell = position.map((value, axis) => Math.max(0, Math.min([columns, rows][axis] - 1, Math.floor(value)))) as Vec2
          const isNew = !found.some(zero => distance(zero.point, at) < 0.01 * Math.hypot(stepX, stepY))
          if (inside && isNew && Math.abs(center) <= FLAT_ZERO * size && (oneSign || !isValley)) {
            found.push({ point: at, cell, kind: isValley ? 'touching' : oneSign ? 'isolated' : 'crossing' })
          }
          return []
        }

        // One Newton step. In a valley only the way across it is known
        let move: Vec2
        if (isValley) {
          const angle = Math.atan2(2 * xy, xx - yy) / 2 + (Math.abs(low) > Math.abs(high) ? Math.PI / 2 : 0)
          const direction: Vec2 = [Math.cos(angle), Math.sin(angle)]
          const amount = -(gx * direction[0] + gy * direction[1]) / (Math.abs(low) > Math.abs(high) ? low : high)
          move = [amount * direction[0] * dx, amount * direction[1] * dy]
        } else {
          const determinant = xx * yy - xy * xy
          move = [((gy * xy - gx * yy) / determinant) * dx, ((gx * xy - gy * xx) / determinant) * dy]
        }
        const next: Vec2 = [at[0] + move[0], at[1] + move[1]]
        const near = Math.abs(next[0] - start[0]) <= 2 * stepX && Math.abs(next[1] - start[1]) <= 2 * stepY
        return near ? [{ start, at: next }] : []
      })
    }
    return found
  }

  /**
   * The nodes that can have a flat zero beside them. The values on the grid allow a first step of
   * Newton's method without a call: where the slope is zero, the value must be almost zero too. Beside
   * a break the values say nothing about slopes.
   */
  function findCandidates(stepX: number, stepY: number): { start: Vec2; at: Vec2 }[] {
    const found: { start: Vec2; at: Vec2 }[] = []
    for (let row = 1; row < rows; row++) {
      for (let column = 1; column < columns; column++) {
        const at = node(column, row)
        const center = values[at]
        const e = values[at + 1]
        const w = values[at - 1]
        const n = values[at + width]
        const s = values[at - width]
        const xx = e - 2 * center + w
        const yy = n - 2 * center + s
        const xy = (values[at + width + 1] + values[at - width - 1] - values[at - width + 1] - values[at + width - 1]) / 4
        // How much the function changes in one cell because of its curvature
        const size = (Math.abs(xx) + Math.abs(yy)) / 2 + Math.abs(xy)
        if (!(Math.abs(center) <= 2 * size) || size === 0) continue

        // The way to the place where the slope is zero, along the two main directions of the curvature
        const gx = (e - w) / 2
        const gy = (n - s) / 2
        const middle = (xx + yy) / 2
        const radius = Math.sqrt((xx - yy) * (xx - yy) / 4 + xy * xy)
        const largest = Math.abs(middle) + radius
        // The direction (cos, sin) of the curvature `middle + radius`. The other one is at a right angle to it
        const twice = radius > 0 ? (xx - yy) / 2 / radius : 1
        const cos = Math.sqrt(Math.max(0, (1 + twice) / 2))
        const sin = Math.sqrt(Math.max(0, (1 - twice) / 2)) * (xy < 0 ? -1 : 1)
        let moveX = 0
        let moveY = 0
        let value = center
        for (let index = 0; index < 2; index++) {
          const curvature = index === 0 ? middle + radius : middle - radius
          // Along a valley the place is not known
          if (Math.abs(curvature) < ROUGH_VALLEY * largest) continue
          const alongX = index === 0 ? cos : -sin
          const alongY = index === 0 ? sin : cos
          const slope = gx * alongX + gy * alongY
          moveX -= (slope / curvature) * alongX
          moveY -= (slope / curvature) * alongY
          value -= slope * slope / curvature / 2
        }
        // Beside the border there is no node that is nearer
        const farX = column === 1 || column === columns - 1 ? 1.5 : NEAREST_NODE
        const farY = row === 1 || row === rows - 1 ? 1.5 : NEAREST_NODE
        if (Math.abs(moveX) > farX || Math.abs(moveY) > farY || Math.abs(value) > ROUGHLY_ZERO * size) continue
        if (Math.min(...[middle + radius, middle - radius].map(Math.abs)) > NARROW * largest && isOnLine(at)) continue
        if (isBesideBreak(column, row)) continue
        const start: Vec2 = [xs[column], ys[row]]
        found.push({ start, at: [start[0] + moveX * stepX, start[1] + moveY * stepY] })
      }
    }
    return found
  }

  /**
   * Whether two lines cross the same edges side by side. Both ends of such an edge have the same sign. The bend of the
   * function says where another sign can be between them, and only there the function is asked.
   */
  function* findNarrow(): Asking<Places, boolean> {
    const found: number[] = []
    const places: Vec2[] = []
    const isNearCrossing = (column: number, row: number) =>
      flat.some(({ kind, cell }) => kind === 'crossing' && Math.abs(cell[0] - column) <= MAX_REPAIR + 1 && Math.abs(cell[1] - row) <= MAX_REPAIR + 1)
    for (const [step, lastColumn, lastRow] of [[1, columns - 2, rows], [width, columns, rows - 2]] as const) {
      for (let row = step === 1 ? 0 : 1; row <= lastRow; row++) {
        for (let column = step === 1 ? 1 : 0; column <= lastColumn; column++) {
          const at = row * width + column
          const [from, to] = [values[at], values[at + step]]
          // Zero counts as positive, as in all of this file
          if (from >= 0 !== to >= 0 || from + to === 0) continue
          const bend = (values[at - step] - from - to + values[at + 2 * step]) / 2
          // It bends towards zero only when it opens to the side on which both ends are
          if (!(bend * (from + to) > 0)) continue
          const t = 0.5 - (to - from) / bend
          if (!(t > 0 && t < 1) || (from + (to - from) * t - (bend / 2) * t * (1 - t)) * (from + to) >= 0) continue
          if (isNearCrossing(column, row)) continue
          found.push(step === 1 ? 2 * at : 2 * at + 1)
          places.push(step === 1 ? [xs[column] + t * (xs[column + 1] - xs[column]), ys[row]] : [xs[column], ys[row] + t * (ys[row + 1] - ys[row])])
        }
      }
    }
    if (places.length < 3) return false
    const middles = yield [numbersOf(places, ([x]) => x), numbersOf(places, ([, y]) => y)]
    const narrow = new Set(found.filter((edge, index) => middles[index] * (values[edge >> 1] + values[endOf(edge)]) < 0))
    // The round end of a line crosses one or two edges twice. Three in a row are two lines side by side
    const hasNext = (edge: number, side: number) => [-1, 0, 1].some(along => narrow.has(edge + 2 * (edge % 2 === 0 ? side * width + along : side + along * width)))
    return [...narrow].some(edge => hasNext(edge, 1) && hasNext(edge, -1))
  }

  /** Around the node the sign changes twice, as beside any line. Four branches that cross change it four times. */
  function isOnLine(at: number): boolean {
    let changes = 0
    const around = [1, width + 1, width, width - 1, -1, -width - 1, -width, -width + 1]
    for (let index = 0; index < 8; index++) {
      const [value, following] = [values[at + around[index]], values[at + around[(index + 1) % 8]]]
      // A line along the grid, where the sign means nothing
      if (value === 0) return false
      if (value > 0 !== following > 0) changes++
    }
    return changes === 2
  }

  /** One of the twelve edges between the node and the eight around it is a break. */
  function isBesideBreak(column: number, row: number): boolean {
    for (let step = -1; step <= 1; step++) {
      if (isBreak(right(column - 1, row + step)) || isBreak(right(column, row + step))) return true
      if (isBreak(up(column + step, row - 1)) || isBreak(up(column + step, row))) return true
    }
    return false
  }

  /**
   * Replaces the cells around a crossing point. Four branches must enter the replaced block. Each is
   * joined with the one opposite to it. A larger block is tried while two branches are so near each
   * other that they pass through the same grid edge. On the border of the range two branches are enough,
   * because the others are outside or follow the border.
   */
  function repair({ point, cell: [column, row] }: FlatZero): void {
    const isAtEnd = (value: number, line: Float64Array) =>
      Math.min(value - line[0], line[line.length - 1] - value) <= ON_BORDER * (line[1] - line[0])
    const isOnBorder = isAtEnd(point[0], xs) || isAtEnd(point[1], ys)
    for (let reach = 0; reach <= MAX_REPAIR; reach++) {
      const [left, bottom] = [Math.max(0, column - reach), Math.max(0, row - reach)]
      const [rightEnd, topEnd] = [Math.min(columns, column + 1 + reach), Math.min(rows, row + 1 + reach)]
      const others = flat.some(zero => zero.point !== point && zero.kind === 'crossing' &&
        zero.cell[0] >= left && zero.cell[0] < rightEnd && zero.cell[1] >= bottom && zero.cell[1] < topEnd)
      if (others) return

      const border: number[] = []
      for (let c = left; c < rightEnd; c++) border.push(right(c, bottom), right(c, topEnd))
      for (let r = bottom; r < topEnd; r++) border.push(up(left, r), up(rightEnd, r))
      const entries = border.filter(changesSign)
      if (!entries.every(isCrossed)) return
      const directions = entries.map(edge => {
        const [px, py] = [crossX[edge], crossY[edge]]
        return { edge, angle: Math.atan2(py - point[1], px - point[0]), away: Math.hypot(px - point[0], py - point[1]) }
      })
      const tooNear = directions.some(({ away }) => away < 0.01 * Math.hypot(xs[1] - xs[0], ys[1] - ys[0]))
      if (entries.length !== (isOnBorder ? 2 : 4) || tooNear) continue

      for (let r = bottom; r < topEnd; r++) for (let c = left; c < rightEnd; c++) cellLinks.fill(-1, 4 * node(c, r), 4 * node(c, r) + 4)
      const [a, b, c, d] = directions.sort((p, q) => p.angle - q.angle).map(({ edge }) => edge)
      for (const [from, to] of isOnBorder ? [[a, b]] : [[a, c], [b, d]]) {
        crossed.through.set(crossed.from.push(from) - 1, point)
        crossed.to.push(to)
      }
      return
    }
  }
}

/** Joins pieces between grid nodes into lines. */
function joinBorder(pieces: [Vec2, Vec2][]): ContourLine[] {
  const numbers = new Map<string, number>()
  const points: Vec2[] = []
  const numberOf = (point: Vec2) => {
    const key = point.join()
    if (!numbers.has(key)) numbers.set(key, points.push(point) - 1)
    return numbers.get(key)!
  }
  const links = { from: pieces.map(([from]) => numberOf(from)), to: pieces.map(([, to]) => numberOf(to)), through: new Map() }
  return joinLinks(links, Float64Array.from(points, p => p[0]), Float64Array.from(points, p => p[1]))
}

/** Joins links that share a point into lines. A point has at most two links. */
function joinLinks({ from, to, through }: Links, x: Float64Array, y: Float64Array): ContourLine[] {
  const first = new Int32Array(x.length).fill(-1)
  const second = new Int32Array(x.length).fill(-1)
  for (let link = 0; link < from.length; link++) {
    for (const end of [from[link], to[link]]) (first[end] < 0 ? first : second)[end] = link
  }
  const used = new Uint8Array(from.length)
  const lines: ContourLine[] = []

  const follow = (start: number) => {
    const points: Vec2[] = []
    // A curve through a grid node has the same point on several edges
    const add = (px: number, py: number) => {
      const last = points[points.length - 1]
      if (!last || last[0] !== px || last[1] !== py) points.push([px, py])
    }
    add(x[start], y[start])
    let end = start
    for (;;) {
      const link = first[end] >= 0 && !used[first[end]] ? first[end] : second[end]
      if (link < 0 || used[link]) break
      used[link] = 1
      const middle = through.get(link)
      if (middle) add(...middle)
      end = from[link] === end ? to[link] : from[link]
      add(x[end], y[end])
    }
    const closed = end === start
    if (closed && points.length > 1 && distance(points[0], points[points.length - 1]) === 0) points.pop()
    if (points.length > 1) lines.push({ points, closed: closed && points.length > 2 })
  }

  // Lines with two ends first, then what is left are closed lines
  for (let link = 0; link < from.length; link++) {
    for (const end of [from[link], to[link]]) if (second[end] < 0 && !used[link]) follow(end)
  }
  for (let link = 0; link < from.length; link++) if (!used[link]) follow(from[link])
  return lines
}
