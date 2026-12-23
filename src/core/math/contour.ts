import { gridLines, valuesOf, type Function2, type Range } from './evaluate'
import { clearNoise, findZeros } from './roots'
import { distance, type Vec2 } from './vec'

export interface ContourOptions {
  x: Range
  y: Range
  /** Cells in the direction of x. */
  columns: number
  /** Cells in the direction of y. */
  rows: number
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
}

/** Joins two crossings. The way can go through a point where two branches cross. */
interface Link {
  ends: [number, number]
  through?: Vec2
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

/** A point this near the border of the range lies on it, in cells. */
const ON_BORDER = 1e-6

/** Around a crossing, up to this many cells are replaced on each side. */
const MAX_REPAIR = 4

/**
 * Finds the curve `f(x, y) = 0` with marching squares.
 *
 * Every grid edge has at most one crossing, which both cells use, so the lines are connected and no
 * point is repeated. Crossings are searched on the edge itself, and poles are dropped there. Where
 * two branches cross, the cells near it only see that something is there, so that part is replaced
 * by the real crossing point.
 */
export async function traceContour(f: Function2, { x: xRange, y: yRange, columns, rows }: ContourOptions): Promise<Contour> {
  const xs = gridLines(xRange, columns)
  const ys = gridLines(yRange, rows)
  const width = columns + 1
  const height = rows + 1
  const node = (column: number, row: number) => row * width + column

  const positionOf = (index: number): Vec2 => [xs[index % width], ys[Math.floor(index / width)]]

  const evaluate = (points: Vec2[]) =>
    valuesOf(f(Float64Array.from(points, p => p[0]), Float64Array.from(points, p => p[1])), points.length)

  const values = await evaluate(Array.from({ length: width * height }, (_, index) => positionOf(index)))
  await clearNoise(values, [xs, ys], async ([x, y]) => valuesOf(f(x, y), x.length))
  const isPositive = (index: number) => values[index] >= 0
  const isKnown = (index: number) => Number.isFinite(values[index])

  // An edge has the number of its first node: twice for the edge to the right, twice plus one for the edge up
  const right = (column: number, row: number) => 2 * node(column, row)
  const up = (column: number, row: number) => 2 * node(column, row) + 1
  const nodesOf = (edge: number): [number, number] => {
    const first = edge >> 1
    return [first, edge % 2 === 0 ? first + 1 : first + width]
  }
  const pointOn = (edge: number, t: number): Vec2 => {
    const first = edge >> 1
    const [column, row] = [first % width, Math.floor(first / width)]
    return edge % 2 === 0
      ? [xs[column] + t * (xs[column + 1] - xs[column]), ys[row]]
      : [xs[column], ys[row] + t * (ys[row + 1] - ys[row])]
  }
  const changesSign = (edge: number) => {
    const [from, to] = nodesOf(edge)
    return isKnown(from) && isKnown(to) && isPositive(from) !== isPositive(to)
  }

  const edges: number[] = []
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      if (column < columns && changesSign(right(column, row))) edges.push(right(column, row))
      if (row < rows && changesSign(up(column, row))) edges.push(up(column, row))
    }
  }
  const positions = await findZeros(
    (segments, t) => evaluate(Array.from(segments, (segment, index) => pointOn(edges[segment], t[index]))),
    edges.map(edge => values[nodesOf(edge)[0]]),
    edges.map(edge => values[nodesOf(edge)[1]]),
  )
  const crossings = new Map<number, Vec2>()
  edges.forEach((edge, index) => {
    if (!Number.isNaN(positions[index])) crossings.set(edge, pointOn(edge, positions[index]))
  })

  const links = new Map<number, Link[]>()
  const saddles: { cell: number; around: [number, number, number, number]; startsPositive: boolean; center: Vec2 }[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const corners = [node(column, row), node(column + 1, row), node(column + 1, row + 1), node(column, row + 1)]
      if (!corners.every(isKnown)) continue
      // Bottom, right, top, left
      const around = [right(column, row), up(column + 1, row), right(column, row + 1), up(column, row)] as [number, number, number, number]
      const good = around.filter(edge => crossings.has(edge))
      if (good.length === 2) {
        links.set(corners[0], [{ ends: [good[0], good[1]] }])
      } else if (good.length > 2) {
        const center: Vec2 = [(xs[column] + xs[column + 1]) / 2, (ys[row] + ys[row + 1]) / 2]
        saddles.push({ cell: corners[0], around, startsPositive: isPositive(corners[0]), center })
      }
    }
  }

  // Four crossings can be joined in two ways. The value in the middle tells which corners belong together
  const middles = saddles.length > 0 ? await evaluate(saddles.map(saddle => saddle.center)) : []
  saddles.forEach(({ cell, around: [bottom, rightSide, top, left], startsPositive }, index) => {
    const pairs: [number, number][] = middles[index] >= 0 === startsPositive
      ? [[bottom, rightSide], [top, left]]
      : [[bottom, left], [rightSide, top]]
    links.set(cell, pairs.filter(pair => pair.every(edge => crossings.has(edge))).map(ends => ({ ends })))
  })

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

  const flat = await findFlatZeros()
  for (const zero of flat) if (zero.kind === 'crossing') repair(zero)

  return {
    lines: [...joinLinks([...links.values()].flat(), crossings), ...joinBorder(alongBorder)],
    isolated: flat.filter(zero => zero.kind === 'isolated').map(zero => zero.point),
    touches: flat.some(zero => zero.kind === 'touching'),
  }

  /** Looks for points where the value and both derivatives are zero, with Newton's method on the derivatives. */
  async function findFlatZeros(): Promise<FlatZero[]> {
    const stepX = (xs[columns] - xs[0]) / columns
    const stepY = (ys[rows] - ys[0]) / rows

    // Only cells where both derivatives can be zero, seen from the differences around their corners
    const slopeSign = (index: number, position: number, last: number, stride: number) =>
      Math.sign(values[position < last ? index + stride : index] - values[position > 0 ? index - stride : index])
    const bothSigns = (signs: number[]) => signs.some(sign => sign <= 0) && signs.some(sign => sign >= 0)
    let starts: { start: Vec2; at: Vec2 }[] = []
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const corners: Vec2[] = [[column, row], [column + 1, row], [column + 1, row + 1], [column, row + 1]]
        if (!corners.every(([c, r]) => isKnown(node(c, r)))) continue
        if (!bothSigns(corners.map(([c, r]) => slopeSign(node(c, r), c, columns, 1)))) continue
        if (!bothSigns(corners.map(([c, r]) => slopeSign(node(c, r), r, rows, width)))) continue
        const start: Vec2 = [(xs[column] + xs[column + 1]) / 2, (ys[row] + ys[row + 1]) / 2]
        starts.push({ start, at: start })
      }
    }

    const [dx, dy] = [stepX * DERIVATIVE_STEP, stepY * DERIVATIVE_STEP]
    const stencil: Vec2[] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
    const found: FlatZero[] = []
    for (let round = 0; round < 6 && starts.length > 0; round++) {
      const around = await evaluate(starts.flatMap(({ at }) => stencil.map(([i, j]): Vec2 => [at[0] + i * dx, at[1] + j * dy])))
      // The values one cell away are the measure for "zero"
      const last = round === 5
      const ring = last
        ? await evaluate(starts.flatMap(({ at }) => stencil.slice(1).map(([i, j]): Vec2 => [at[0] + i * stepX, at[1] + j * stepY])))
        : null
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
        const near = Math.abs(next[0] - start[0]) <= 1.5 * stepX && Math.abs(next[1] - start[1]) <= 1.5 * stepY
        return near ? [{ start, at: next }] : []
      })
    }
    return found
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
      if (entries.some(edge => !crossings.has(edge))) return
      const directions = entries.map(edge => {
        const [px, py] = crossings.get(edge)!
        return { edge, angle: Math.atan2(py - point[1], px - point[0]), away: Math.hypot(px - point[0], py - point[1]) }
      })
      const tooNear = directions.some(({ away }) => away < 0.01 * Math.hypot(xs[1] - xs[0], ys[1] - ys[0]))
      if (entries.length !== (isOnBorder ? 2 : 4) || tooNear) continue

      for (let r = bottom; r < topEnd; r++) for (let c = left; c < rightEnd; c++) links.delete(node(c, r))
      const [a, b, c, d] = directions.sort((p, q) => p.angle - q.angle).map(({ edge }) => edge)
      links.set(node(column, row), isOnBorder
        ? [{ ends: [a, b], through: point }]
        : [{ ends: [a, c], through: point }, { ends: [b, d], through: point }])
      return
    }
  }
}

/** Joins pieces between grid nodes into lines. */
function joinBorder(pieces: [Vec2, Vec2][]): ContourLine[] {
  const numbers = new Map<string, number>()
  const points = new Map<number, Vec2>()
  const numberOf = (point: Vec2) => {
    const key = point.join()
    if (!numbers.has(key)) numbers.set(key, numbers.size)
    points.set(numbers.get(key)!, point)
    return numbers.get(key)!
  }
  return joinLinks(pieces.map(([from, to]) => ({ ends: [numberOf(from), numberOf(to)] })), points)
}

/** Joins links that share a crossing into lines. */
function joinLinks(links: Link[], crossings: Map<number, Vec2>): ContourLine[] {
  const at = new Map<number, Link[]>()
  for (const link of links) {
    for (const end of link.ends) at.set(end, [...(at.get(end) ?? []), link])
  }
  const used = new Set<Link>()
  const lines: ContourLine[] = []

  const follow = (start: number, first: Link) => {
    const points: Vec2[] = [crossings.get(start)!]
    let end = start
    for (let link: Link | undefined = first; link; link = at.get(end)!.find(next => !used.has(next))) {
      used.add(link)
      if (link.through) points.push(link.through)
      end = link.ends[0] === end ? link.ends[1] : link.ends[0]
      points.push(crossings.get(end)!)
    }
    const closed = end === start
    if (closed) points.pop()
    // A curve through a grid node has the same point on several edges
    const distinct = points.filter((p, index) => index === 0 || p[0] !== points[index - 1][0] || p[1] !== points[index - 1][1])
    if (closed && distinct.length > 1 && distance(distinct[0], distinct[distinct.length - 1]) === 0) distinct.pop()
    if (distinct.length > 1) lines.push({ points: distinct, closed: closed && distinct.length > 2 })
  }

  // Lines with two ends first, then what is left are closed lines
  for (const [end, around] of at) if (around.length === 1 && !used.has(around[0])) follow(end, around[0])
  for (const link of links) if (!used.has(link)) follow(link.ends[0], link)
  return lines
}
