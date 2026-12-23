import { gridLines, valuesOf, type Function2, type Range } from './evaluate'
import { interleave, normalizeAll, type Mesh } from './isosurface'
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

/** Halving an edge this often finds a break to 12 digits. */
const ROUNDS = 40

/**
 * The two sides came together when so little is left of the largest change on the edge. This matters
 * when the surface is flat almost everywhere: its height is then almost zero, and so is `visible`.
 */
const CLOSED_GAP = 1e-6

/** Not the middle, because a break often lies exactly in the middle of an edge. */
const SPLIT = 0.4873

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
 * cross one are halved until the place is known. At a jump and at the border of the domain the
 * cells are cut there. At a pole the surface stops at the last grid point.
 *
 * All limits are relative to the height of the surface, so the result does not depend on the scale.
 */
export async function meshSurface(f: Function2, { x: xRange, y: yRange, columns, rows }: SurfaceOptions): Promise<Mesh> {
  const xs = gridLines(xRange, columns)
  const ys = gridLines(yRange, rows)
  const width = columns + 1
  const pointOf = (node: number): Vec2 => [xs[node % width], ys[Math.floor(node / width)]]
  const evaluate = (points: Vec2[]) =>
    valuesOf(f(Float64Array.from(points, p => p[0]), Float64Array.from(points, p => p[1])), points.length)

  const nodes = Array.from({ length: width * (rows + 1) }, (_, node) => pointOf(node))
  const heights = await evaluate(nodes)
  const isKnown = (node: number) => Number.isFinite(heights[node])

  const sorted = heights.filter(Number.isFinite).sort()
  const difference = sorted.length > 0 ? sorted[sorted.length - 1] - sorted[0] : 0
  // Without the highest and lowest parts, because a pole makes them as large as you like
  const height = (sorted[Math.floor(sorted.length * 0.95)] - sorted[Math.floor(sorted.length * 0.05)]) || difference

  // The grid nodes are the first vertices. Vertices at breaks come after them
  const points = [...nodes]
  const z = Array.from(heights)
  const breaks = await findBreaks()
  const centers = await findCenters()

  const triangles: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      addCell(cornersOf(row, column))
    }
  }
  return compact(points, z, await slopes(), triangles)

  /** An edge has the number of its lower node: twice for the direction x, twice plus one for y. */
  function edgeBetween(a: number, b: number): number {
    return 2 * Math.min(a, b) + (Math.abs(a - b) === 1 ? 0 : 1)
  }

  async function findBreaks(): Promise<Map<number, Break>> {
    const visible = VISIBLE_JUMP * height

    /** The part of an edge from `a` to `b`. `m` is a point between them that is higher or lower than both. */
    interface Search { edge: number; a: number; b: number; fa: number; fb: number; start: number; m?: number; fm: number; change: number }
    let searches: Search[] = []
    for (let node = 0; node < nodes.length; node++) {
      for (const [direction, stride, at, last] of [[0, 1, node % width, columns], [1, width, Math.floor(node / width), rows]]) {
        if (at === last) continue
        const [fa, fb] = [heights[node], heights[node + stride]]
        if (!isKnown(node) && !isKnown(node + stride)) continue
        if (isKnown(node) && isKnown(node + stride)) {
          // A smooth surface changes its slope a little from one edge to the next. A break changes it a lot
          const before = at > 0 ? fa - heights[node - stride] : NaN
          const after = at + 1 < last ? heights[node + 2 * stride] - fb : NaN
          const bends = [before, after].map(other => Math.abs(fb - fa - other))
          const isSuspicious = bends.some(bend => bend > visible) || (bends.every(Number.isNaN) && Math.abs(fb - fa) > visible)
          if (!isSuspicious) continue
        }
        searches.push({ edge: 2 * node + direction, a: 0, b: 1, fa, fb, fm: NaN, start: Math.max(...[fa, fb].filter(Number.isFinite).map(Math.abs)), change: 0 })
      }
    }

    const positionOn = (edge: number, t: number): Vec2 => {
      const from = pointOf(edge >> 1)
      const to = pointOf((edge >> 1) + (edge % 2 === 0 ? 1 : width))
      return [from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1])]
    }
    for (let round = 0; round < ROUNDS && searches.length > 0; round++) {
      const middles = searches.map(({ a, b, m = a }) => (m - a > b - m ? a + SPLIT * (m - a) : m + SPLIT * (b - m)))
      const values = await evaluate(searches.map(({ edge }, index) => positionOn(edge, middles[index])))
      searches = searches.filter((search, index) => {
        const [middle, value] = [middles[index], values[index]]
        for (const end of [search.fa, search.fb]) {
          if (Number.isFinite(value - end)) search.change = Math.max(search.change, Math.abs(value - end))
        }
        const closed = Math.max(visible / 4, CLOSED_GAP * search.change)
        if (search.m !== undefined || isBeyondBoth(value, search)) {
          keepPeak(search, middle, value)
          return !(round >= 4 && Math.max(Math.abs(search.fm - search.fa), Math.abs(search.fm - search.fb)) < closed)
        }
        const inFirstHalf = Number.isFinite(value)
          // Between a value and no value: keep the part where that changes. Else keep the larger step
          ? (Number.isFinite(search.fa) && (!Number.isFinite(search.fb) ? false : Math.abs(value - search.fa) >= Math.abs(search.fb - value))) || !Number.isFinite(search.fa)
          : Number.isFinite(search.fa)
        if (inFirstHalf) [search.b, search.fb] = [middle, value]
        else [search.a, search.fa] = [middle, value]
        // The two sides came together, so there is no break. The first rounds only find the place
        return !(round >= 4 && Math.abs(search.fa - search.fb) < closed)
      })
    }

    const found = new Map<number, Break>()
    const addVertex = (edge: number, t: number, value: number, start: number) => {
      const isPole = Math.abs(value) > POLE * Math.max(start, height)
      if (!Number.isFinite(value) || isPole) return null
      points.push(positionOn(edge, t))
      return z.push(value) - 1
    }
    for (const { edge, a, b, fa, fb, start } of searches) {
      found.set(edge, { first: addVertex(edge, a, fa, start), second: addVertex(edge, b, fb, start) })
    }
    return found
  }

  /**
   * Finds the points where breaks meet inside a cell, which happens when three or four sides are
   * broken. Without them the triangles at the corners would leave a hole. Each corner that has two
   * broken sides gets its own vertex there, with the height on its side.
   */
  async function findCenters(): Promise<Map<string, number>> {
    const wanted: { key: string; at: Vec2; expected: number }[] = []
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const corners = cornersOf(row, column)
        const cuts = corners.map((corner, index) => breaks.get(edgeBetween(corner, corners[(index + 1) % 4])))
        if (cuts.filter(cut => cut).length < 3 || cuts.some(cut => cut && (cut.first === null || cut.second === null))) continue
        const [bottom, right, top, left] = cuts.map(cut => (cut ? points[cut.first!] : null))
        const at = meetingPoint(bottom, right, top, left)
        corners.forEach((corner, index) => {
          const [before, after] = [cuts[(index + 3) % 4], cuts[index]]
          if (!before || !after) return
          const near = (cut: Break, other: number) => z[(corner < other ? cut.first : cut.second)!]
          const expected = near(before, corners[(index + 3) % 4]) + near(after, corners[(index + 1) % 4]) - z[corner]
          // A tiny step towards the corner, to be on its side of both breaks
          const inside: Vec2 = [at[0] + 1e-6 * (points[corner][0] - at[0]), at[1] + 1e-6 * (points[corner][1] - at[1])]
          wanted.push({ key: `${corners[0]}/${corner}`, at: inside, expected })
        })
      }
    }
    const values = wanted.length > 0 ? await evaluate(wanted.map(({ at }) => at)) : []
    const found = new Map<string, number>()
    wanted.forEach(({ key, at, expected }, index) => {
      // Another height means that the breaks have another shape here, so nothing is added
      if (!(Math.abs(values[index] - expected) <= VISIBLE_JUMP * height)) return
      points.push(at)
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
    if (broken === 0) {
      triangles.push(corners[0], corners[1], corners[2], corners[0], corners[2], corners[3])
      return
    }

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

  /** The derivatives by x and y. Next to a break only the side without the jump counts. */
  async function slopes(): Promise<[Float64Array, Float64Array]> {
    const along = async (axis: 0 | 1, cell: number) => {
      const step = cell * SLOPE_STEP
      const moved = (by: number) => evaluate(points.map(([px, py]): Vec2 => (axis === 0 ? [px + by, py] : [px, py + by])))
      const [after, before] = await Promise.all([moved(step), moved(-step)])
      return after.map((value, index) => {
        const sides = [(value - z[index]) / step, (z[index] - before[index]) / step].filter(Number.isFinite)
        if (sides.length < 2) return sides[0] ?? 0
        const [small, large] = sides.sort((p, q) => Math.abs(p) - Math.abs(q))
        // On a smooth part the height hardly changes in such a small step
        const isJump = Math.abs(large) * step > VISIBLE_JUMP * height
        return isJump ? small : (small + large) / 2
      })
    }
    return [await along(0, (xs[columns] - xs[0]) / columns), await along(1, (ys[rows] - ys[0]) / rows)]
  }
}

interface Peak { a: number; b: number; fa: number; fb: number; m?: number; fm: number }

const isBeyondBoth = (value: number, { fa, fb }: Peak) =>
  Number.isFinite(value) && (value > Math.max(fa, fb) || value < Math.min(fa, fb))

/**
 * Makes the part around a peak smaller. A pole such as the one of `1/x²` has the same height on both
 * sides, so it can only be found by going to the highest or lowest point.
 */
function keepPeak(search: Peak, at: number, value: number): void {
  const { m, fm, fa } = search
  if (m === undefined || !Number.isFinite(value) || (fm > fa ? value > fm : value < fm)) {
    // The new point is the peak, and the old one becomes an end
    if (m !== undefined && at < m) [search.b, search.fb] = [m, fm]
    if (m !== undefined && at > m) [search.a, search.fa] = [m, fm]
    ;[search.m, search.fm] = [at, value]
  } else if (at < m) {
    [search.a, search.fa] = [at, value]
  } else {
    [search.b, search.fb] = [at, value]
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

/** Leaves out the vertices that no triangle uses. */
function compact(points: Vec2[], z: number[], [fx, fy]: [Float64Array, Float64Array], triangles: number[]): Mesh {
  const place = new Map<number, number>()
  const numbered = Uint32Array.from(triangles, vertex => {
    if (!place.has(vertex)) place.set(vertex, place.size)
    return place.get(vertex)!
  })
  const used = [...place.keys()]
  return {
    positions: interleave([used.map(vertex => points[vertex][0]), used.map(vertex => points[vertex][1]), used.map(vertex => z[vertex])]),
    normals: interleave(normalizeAll([
      Float64Array.from(used, vertex => -fx[vertex]),
      Float64Array.from(used, vertex => -fy[vertex]),
      Float64Array.from(used, () => 1),
    ])),
    triangles: numbered,
  }
}
