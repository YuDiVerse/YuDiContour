import { gridLines, valuesOf, type Function2, type Range } from './evaluate'
import { interleave, normalizeAll, type Mesh } from './isosurface'
import { evenPosition } from './roots'
import type { Vec2 } from './vec'

export interface SurfaceOptions {
  x: Range
  y: Range
  /** Cells in the direction of x. */
  columns: number
  /** Cells in the direction of y. */
  rows: number
}

/** A jump smaller than this part of the height of the surface is not looked for. */
const VISIBLE_JUMP = 0.01

/** The heights grew this much on the way to a break: it is a pole and has no edge to draw. */
const POLE = 4

/** A break is found when its place is known this well, as a part of an edge. */
const SMALLEST_PART = 2 ** -40

/** Points tried on an edge in one round: a few at first, because most edges have no break. */
const FIRST_POINTS = 3
const POINTS = 15

const MOST_ROUNDS = 15

/** The heights grow like this in each round on the way to a pole of first order, and more for others. */
const POLE_GROWTH = 8

/** Rounds of growth that show a pole, when the heights are far outside the picture already. */
const POLE_ROUNDS = 3

/** The heights beside the highest and lowest point of a peak fall at least by this part of the larger step. */
const PEAK = 0.25

/**
 * The two sides came together when so little is left of the largest change on the edge. This matters
 * when the surface is flat almost everywhere: its height is then almost zero, and so is `visible`.
 */
const CLOSED_GAP = 1e-6

/** This many heights are enough to know what is usual. */
const SAMPLE = 5000

/** Step for the normals, in cells. */
const SLOPE_STEP = 1e-4

/** An edge that must not be crossed. The surface ends at `first` when it comes from the first node. */
interface Break {
  first: number | null
  second: number | null
}

/**
 * Makes a mesh for `z = f(x, y)`.
 *
 * The surface can have breaks: jumps, poles, and places without a value. Edges of the grid that may
 * cross one are divided until the place is known. At a jump and at the border of the domain the
 * cells are cut there. At a pole the surface stops at the last grid point.
 *
 * All limits are relative to the height of the surface, so the result does not depend on the scale.
 */
export function meshSurface(f: Function2, { x: xRange, y: yRange, columns, rows }: SurfaceOptions): Mesh {
  const xs = gridLines(xRange, columns)
  const ys = gridLines(yRange, rows)
  const width = columns + 1
  const count = width * (rows + 1)
  const evaluateAt = (x: Float64Array, y: Float64Array) => valuesOf(f(x, y), x.length)

  // The grid nodes are the first vertices. Vertices at breaks come after them
  const px: number[] = new Array<number>(count)
  const py: number[] = new Array<number>(count)
  for (let row = 0, at = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++, at++) {
      px[at] = xs[column]
      py[at] = ys[row]
    }
  }
  const heights = evaluateAt(Float64Array.from(px), Float64Array.from(py))
  const z = Array.from(heights)
  const isKnown = (node: number) => Number.isFinite(heights[node])
  const height = usualHeight()
  const breaks = findBreaks()
  const centers = findCenters()

  const triangles: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const corner = row * width + column
      if (isWhole(corner)) triangles.push(corner, corner + 1, corner + 1 + width, corner, corner + 1 + width, corner + width)
      else addCell(cornersOf(row, column))
    }
  }
  return finish()

  /** The difference of the heights without the highest and lowest parts, because a pole makes them as large as you like. */
  function usualHeight(): number {
    let [least, most] = [Infinity, -Infinity]
    const some: number[] = []
    const step = Math.ceil(count / SAMPLE)
    for (let node = 0; node < count; node++) {
      const value = heights[node]
      if (!Number.isFinite(value)) continue
      least = Math.min(least, value)
      most = Math.max(most, value)
      if (node % step === 0) some.push(value)
    }
    const sorted = Float64Array.from(some).sort()
    return (sorted[Math.floor(sorted.length * 0.95)] - sorted[Math.floor(sorted.length * 0.05)]) || Math.max(0, most - least)
  }

  /** No break on any side of the cell. */
  function isWhole(corner: number): boolean {
    return !breaks.has(2 * corner) && !breaks.has(2 * corner + 1) && !breaks.has(2 * (corner + 1) + 1) && !breaks.has(2 * (corner + width))
      && isKnown(corner) && isKnown(corner + 1) && isKnown(corner + width) && isKnown(corner + width + 1)
  }

  /** An edge has the number of its lower node: twice for the direction x, twice plus one for y. */
  function edgeBetween(a: number, b: number): number {
    return 2 * Math.min(a, b) + (Math.abs(a - b) === 1 ? 0 : 1)
  }

  function findBreaks(): Map<number, Break> {
    const visible = VISIBLE_JUMP * height

    /** The part of an edge from `a` to `b`. */
    interface Search {
      edge: number
      a: number
      b: number
      fa: number
      fb: number
      /** The larger height at the two nodes. */
      start: number
      /** The largest step that was seen. */
      change: number
      /** Rounds in which the heights on both sides grew as they do at a pole. */
      grew: number
    }
    let searches: Search[] = []
    const look = (node: number, direction: number, stride: number, at: number, last: number) => {
      if (at === last) return
      const [fa, fb] = [heights[node], heights[node + stride]]
      const [knowsA, knowsB] = [Number.isFinite(fa), Number.isFinite(fb)]
      if (!knowsA && !knowsB) return
      if (knowsA && knowsB) {
        // A smooth surface changes its slope a little from one edge to the next. A break changes it a lot
        const before = at > 0 ? Math.abs(fb - 2 * fa + heights[node - stride]) : NaN
        const after = at + 1 < last ? Math.abs(heights[node + 2 * stride] - 2 * fb + fa) : NaN
        const isSuspicious = before > visible || after > visible || (Number.isNaN(before) && Number.isNaN(after) && Math.abs(fb - fa) > visible)
        if (!isSuspicious) return
      }
      const start = Math.max(knowsA ? Math.abs(fa) : 0, knowsB ? Math.abs(fb) : 0)
      searches.push({ edge: 2 * node + direction, a: 0, b: 1, fa, fb, start, change: 0, grew: 0 })
    }
    for (let row = 0, node = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++, node++) {
        look(node, 0, 1, column, columns)
        look(node, 1, width, row, rows)
      }
    }

    const writePosition = (edge: number, t: number, x: Float64Array, y: Float64Array, at: number) => {
      const from = edge >> 1
      const to = from + (edge % 2 === 0 ? 1 : width)
      x[at] = px[from] + t * (px[to] - px[from])
      y[at] = py[from] + t * (py[to] - py[from])
    }

    // The positions and heights on the part of one edge, with both ends
    const t = new Float64Array(POINTS + 2)
    const h = new Float64Array(POINTS + 2)

    /** Makes the part smaller. Returns false when there is no break in it. */
    const narrow = (search: Search, inside: number): boolean => {
      const end = inside + 1
      for (let index = 0; index < end; index++) {
        // Between a value and no value: the border of the domain
        if (Number.isFinite(h[index]) === Number.isFinite(h[index + 1])) continue
        ;[search.a, search.fa, search.b, search.fb] = [t[index], h[index], t[index + 1], h[index + 1]]
        return true
      }
      // Without the slope of the whole part, the largest step is where the break can be
      const slope = (h[end] - h[0]) / (t[end] - t[0])
      let [largest, first, bend] = [-1, 0, 0]
      for (let index = 0; index < end; index++) {
        const step = h[index + 1] - h[index]
        search.change = Math.max(search.change, Math.abs(step))
        const excess = Math.abs(step - slope * (t[index + 1] - t[index]))
        if (excess > largest) [largest, first] = [excess, index]
        if (index > 0) {
          const part = (t[index] - t[index - 1]) / (t[index + 1] - t[index - 1])
          bend = Math.max(bend, Math.abs(h[index] - h[index - 1] - part * (h[index + 1] - h[index - 1])))
        }
      }
      let last = first + 1
      const step = h[last] - h[first]
      // 1/x² has the same height on both sides of its pole. The pole is on one of the two sides of the highest point
      const isPeak = (other: number) => other * step < 0 && Math.abs(other) > PEAK * Math.abs(step)
      if (last < end && isPeak(h[last + 1] - h[last])) last++
      else if (first > 0 && isPeak(h[first] - h[first - 1])) first--

      const closed = Math.max(visible / 4, CLOSED_GAP * search.change)
      let left = 0
      for (let index = first; index < last; index++) left = Math.max(left, Math.abs(h[index + 1] - h[index]))
      if (bend < closed || left < closed) return false

      const [low, high] = [Math.min(Math.abs(h[first]), Math.abs(h[last])), Math.min(Math.abs(search.fa), Math.abs(search.fb))]
      search.grew = low > POLE_GROWTH * high && low > POLE * Math.max(search.start, height) ? search.grew + 1 : 0
      ;[search.a, search.fa, search.b, search.fb] = [t[first], h[first], t[last], h[last]]
      return true
    }

    const found = new Map<number, Break>()
    for (let round = 0; round < MOST_ROUNDS && searches.length > 0; round++) {
      const inside = round === 0 ? FIRST_POINTS : POINTS
      const [x, y] = [new Float64Array(searches.length * inside), new Float64Array(searches.length * inside)]
      const positionIn = ({ a, b }: Search, index: number) => a + (b - a) * evenPosition(index, inside + 1)
      searches.forEach((search, number) => {
        for (let index = 1; index <= inside; index++) writePosition(search.edge, positionIn(search, index), x, y, number * inside + index - 1)
      })
      const values = evaluateAt(x, y)
      searches = searches.filter((search, number) => {
        ;[t[0], h[0], t[inside + 1], h[inside + 1]] = [search.a, search.fa, search.b, search.fb]
        for (let index = 1; index <= inside; index++) {
          t[index] = positionIn(search, index)
          h[index] = values[number * inside + index - 1]
        }
        if (!narrow(search, inside)) return false
        if (search.grew < POLE_ROUNDS && search.b - search.a > SMALLEST_PART) return true
        end(search)
        return false
      })
    }
    searches.forEach(end)
    return found

    function end({ edge, a, b, fa, fb, start }: Search): void {
      const addVertex = (position: number, value: number) => {
        const isPole = Math.abs(value) > POLE * Math.max(start, height)
        if (!Number.isFinite(value) || isPole) return null
        const [x, y] = [new Float64Array(1), new Float64Array(1)]
        writePosition(edge, position, x, y, 0)
        px.push(x[0])
        py.push(y[0])
        return z.push(value) - 1
      }
      found.set(edge, { first: addVertex(a, fa), second: addVertex(b, fb) })
    }
  }

  /**
   * Finds the points where breaks meet inside a cell, which happens when three or four sides are
   * broken. Without them the triangles at the corners would leave a hole. Each corner that has two
   * broken sides gets its own vertex there, with the height on its side.
   */
  function findCenters(): Map<string, number> {
    const wanted: { key: string; at: Vec2; expected: number }[] = []
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const corners = cornersOf(row, column)
        const cuts = corners.map((corner, index) => breaks.get(edgeBetween(corner, corners[(index + 1) % 4])))
        if (cuts.filter(cut => cut).length < 3 || cuts.some(cut => cut && (cut.first === null || cut.second === null))) continue
        const [bottom, right, top, left] = cuts.map((cut): Vec2 | null => (cut ? [px[cut.first!], py[cut.first!]] : null))
        const at = meetingPoint(bottom, right, top, left)
        corners.forEach((corner, index) => {
          const [before, after] = [cuts[(index + 3) % 4], cuts[index]]
          if (!before || !after) return
          const near = (cut: Break, other: number) => z[(corner < other ? cut.first : cut.second)!]
          const expected = near(before, corners[(index + 3) % 4]) + near(after, corners[(index + 1) % 4]) - z[corner]
          // A tiny step towards the corner, to be on its side of both breaks
          const inside: Vec2 = [at[0] + 1e-6 * (px[corner] - at[0]), at[1] + 1e-6 * (py[corner] - at[1])]
          wanted.push({ key: `${corners[0]}/${corner}`, at: inside, expected })
        })
      }
    }
    const values = wanted.length > 0 ? evaluateAt(Float64Array.from(wanted, ({ at }) => at[0]), Float64Array.from(wanted, ({ at }) => at[1])) : []
    const found = new Map<string, number>()
    wanted.forEach(({ key, at, expected }, index) => {
      // Another height means that the breaks have another shape here, so nothing is added
      if (!(Math.abs(values[index] - expected) <= VISIBLE_JUMP * height)) return
      px.push(at[0])
      py.push(at[1])
      found.set(key, z.push(values[index]) - 1)
    })
    return found
  }

  function cornersOf(row: number, column: number): number[] {
    const corner = row * width + column
    return [corner, corner + 1, corner + 1 + width, corner + width]
  }

  /** Adds the triangles of one cell. The corners are in anticlockwise order. */
  function addCell(corners: number[]): void {
    const sides = corners.map((corner, index) => {
      const next = corners[(index + 1) % 4]
      return { found: breaks.get(edgeBetween(corner, next)), isOpen: !isKnown(corner) || !isKnown(next) || breaks.has(edgeBetween(corner, next)) }
    })
    const broken = sides.filter(side => side.isOpen).length
    // The pole ends somewhere in this cell, so no triangle in it is right
    if (broken === 1 && sides.some(({ found }) => found && (found.first === null || found.second === null))) return

    // The breaks divide the corners into groups. Each group becomes a polygon that ends at the breaks
    for (let start = 0; start < 4; start++) {
      const sideBefore = (start + 3) % 4
      if (!isKnown(corners[start]) || !sides[sideBefore].isOpen) continue
      const group = [start]
      while (!sides[group[group.length - 1]].isOpen) group.push((group[group.length - 1] + 1) % 4)
      const end = group[group.length - 1]
      const vertexAt = (side: number, corner: number) => {
        const { found } = sides[side]
        if (!found) return null
        const other = corners[side === corner ? (corner + 1) % 4 : side]
        return corners[corner] < other ? found.first : found.second
      }
      const [head, tail] = [vertexAt(sideBefore, start), vertexAt(end, end)]
      const polygon = [...(head === null ? [] : [head]), ...group.map(corner => corners[corner]), ...(tail === null ? [] : [tail])]
      const center = group.length === 1 ? centers.get(`${corners[0]}/${corners[start]}`) : undefined
      if (center !== undefined) polygon.push(center)
      // All triangles start at a corner in the middle of the group
      const apex = polygon.indexOf(corners[group[group.length >> 1]])
      for (let index = 1; index < polygon.length - 1; index++) {
        const [b, c] = [(apex + index) % polygon.length, (apex + index + 1) % polygon.length]
        // One broken side: its two ends lie at the same place, and between them is the jump
        if (broken === 1 && c < b) continue
        triangles.push(polygon[apex], polygon[b], polygon[c])
      }
    }
  }

  /** Leaves out the vertices that no triangle uses, and finds the normals of the others. */
  function finish(): Mesh {
    const place = new Int32Array(z.length).fill(-1)
    const used: number[] = []
    const numbered = Uint32Array.from(triangles, vertex => {
      if (place[vertex] < 0) place[vertex] = used.push(vertex) - 1
      return place[vertex]
    })
    const [x, y, heightAt] = [px, py, z].map(values => Float64Array.from(used, vertex => values[vertex]))
    const [fx, fy] = slopes(x, y, heightAt)
    return {
      positions: interleave([x, y, heightAt]),
      normals: interleave(normalizeAll([fx.map(value => -value), fy.map(value => -value), new Float64Array(used.length).fill(1)])),
      triangles: numbered,
    }
  }

  /** The derivatives by x and y. Next to a break only the side without the jump counts. */
  function slopes(x: Float64Array, y: Float64Array, heightAt: Float64Array): [Float64Array, Float64Array] {
    const size = x.length
    if (size === 0) return [new Float64Array(0), new Float64Array(0)]
    const steps = [(xs[columns] - xs[0]) / columns * SLOPE_STEP, (ys[rows] - ys[0]) / rows * SLOPE_STEP]
    // To the right, to the left, up and down in one call
    const [aroundX, aroundY] = [new Float64Array(4 * size), new Float64Array(4 * size)]
    for (let part = 0; part < 4; part++) {
      const by = steps[part >> 1] * (part % 2 === 0 ? 1 : -1)
      for (let index = 0; index < size; index++) {
        aroundX[part * size + index] = part < 2 ? x[index] + by : x[index]
        aroundY[part * size + index] = part < 2 ? y[index] : y[index] + by
      }
    }
    const values = evaluateAt(aroundX, aroundY)
    const along = (axis: 0 | 1) => heightAt.map((here, index) => {
      const step = steps[axis]
      const after = (values[2 * axis * size + index] - here) / step
      const before = (here - values[(2 * axis + 1) * size + index]) / step
      if (!Number.isFinite(after)) return Number.isFinite(before) ? before : 0
      if (!Number.isFinite(before)) return after
      // On a smooth part the height hardly changes in such a small step
      const isJump = Math.max(Math.abs(after), Math.abs(before)) * step > VISIBLE_JUMP * height
      return isJump ? (Math.abs(after) < Math.abs(before) ? after : before) : (after + before) / 2
    })
    return [along(0), along(1)]
  }
}

/** Where the lines between opposite cuts meet. With three cuts, where the third one meets that line. */
function meetingPoint(bottom: Vec2 | null, right: Vec2 | null, top: Vec2 | null, left: Vec2 | null): Vec2 {
  if (bottom && top) {
    const slope = (top[0] - bottom[0]) / (top[1] - bottom[1])
    const [from, to] = [left ?? right!, right ?? left!]
    // x = bottom + slope·(y - y0) in the line from left to right
    const rise = to[0] === from[0] ? 0 : (to[1] - from[1]) / (to[0] - from[0])
    const x = (bottom[0] + slope * (from[1] - bottom[1] - rise * from[0])) / (1 - slope * rise)
    return [x, from[1] + rise * (x - from[0])]
  }
  const rise = (right![1] - left![1]) / (right![0] - left![0])
  const x = (bottom ?? top!)[0]
  return [x, left![1] + rise * (x - left![0])]
}
