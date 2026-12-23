import { gridLines, valuesOf, type Function3, type Range } from './evaluate'
import { TRIANGLES } from './marchingCubesTable'
import { clearNoise, findZeros } from './roots'

/** Triangles that share their corners. Three numbers for each corner and each triangle. */
export interface Mesh {
  positions: Float64Array
  /** Length 1. */
  normals: Float64Array
  /** Anticlockwise when the normal points to the viewer. */
  triangles: Uint32Array
}

export interface IsosurfaceOptions {
  x: Range
  y: Range
  z: Range
  /** Cells in the direction of x, y and z. */
  cells: readonly [number, number, number]
}

/** The corners of a cube as steps in x, y and z, in the order of the table. */
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] as const

/** The twelve edges of a cube: the corner where it starts and its direction (0 is x). */
const EDGES = [[0, 0], [1, 1], [3, 0], [0, 1], [4, 0], [5, 1], [7, 0], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2]] as const

/** Step for the gradient, in cells. */
const GRADIENT_STEP = 1e-4

/**
 * Finds the surface `f(x, y, z) = 0` with marching cubes. Normals point to where `f` is positive.
 *
 * Cubes use the same corner on a shared edge, so the surface is closed unless it leaves the range or
 * meets a pole. At a pole the function changes its sign without being zero, and nothing is drawn.
 */
export async function traceIsosurface(f: Function3, { x, y, z, cells }: IsosurfaceOptions): Promise<Mesh> {
  const lines = [gridLines(x, cells[0]), gridLines(y, cells[1]), gridLines(z, cells[2])]
  const strides = [1, cells[0] + 1, (cells[0] + 1) * (cells[1] + 1)]
  const count = strides[2] * (cells[2] + 1)

  /** The position of a node along one axis. */
  const lineOf = (node: number, axis: number) => Math.floor(node / strides[axis]) % (cells[axis] + 1)

  const evaluate = (positions: Float64Array[]) => valuesOf(f(positions[0], positions[1], positions[2]), positions[0].length)
  const values = await evaluate(lines.map((line, axis) => Float64Array.from({ length: count }, (_, node) => line[lineOf(node, axis)])))

  await clearNoise(values, lines, evaluate)

  // An edge has the number 3·node + axis, where the node is its lower end
  const edges: number[] = []
  for (let node = 0; node < count; node++) {
    if (!Number.isFinite(values[node])) continue
    for (let axis = 0; axis < 3; axis++) {
      if (lineOf(node, axis) === cells[axis]) continue
      const other = values[node + strides[axis]]
      if (Number.isFinite(other) && values[node] >= 0 !== other >= 0) edges.push(3 * node + axis)
    }
  }

  const pointsOn = (which: ArrayLike<number>, t: Float64Array) => lines.map((line, axis) => Float64Array.from(t, (position, index) => {
    const edge = edges[which[index]]
    const at = lineOf(Math.floor(edge / 3), axis)
    return edge % 3 === axis ? line[at] + position * (line[at + 1] - line[at]) : line[at]
  }))
  const zeros = await findZeros(
    (segments, t) => evaluate(pointsOn(segments, t)),
    edges.map(edge => values[Math.floor(edge / 3)]),
    edges.map(edge => values[Math.floor(edge / 3) + strides[edge % 3]]),
  )

  const vertexOf = new Int32Array(3 * count).fill(-1)
  const kept = edges.map((_, index) => index).filter(index => !Number.isNaN(zeros[index]))
  kept.forEach((index, vertex) => { vertexOf[edges[index]] = vertex })
  const crossings = pointsOn(kept, Float64Array.from(kept, index => zeros[index]))

  const triangles: number[] = []
  for (let node = 0; node < count; node++) {
    if (lines.some((_, axis) => lineOf(node, axis) === cells[axis])) continue
    const cornerNode = (corner: number) => node + CORNERS[corner].reduce<number>((sum, step, axis) => sum + step * strides[axis], 0)
    let inside = 0
    let known = true
    for (let corner = 0; corner < 8; corner++) {
      const value = values[cornerNode(corner)]
      known &&= Number.isFinite(value)
      if (value < 0) inside |= 1 << corner
    }
    if (!known) continue
    const row = TRIANGLES[inside]
    for (let index = 0; index < row.length; index += 3) {
      // The table has the triangles anticlockwise when seen from the inside
      const triangle = [2, 1, 0].map(corner => {
        const [start, axis] = EDGES[row[index + corner]]
        return vertexOf[3 * cornerNode(start) + axis]
      })
      if (triangle.every(vertex => vertex >= 0)) triangles.push(...triangle)
    }
  }

  const borderNodes = new Map<number, number>()
  addBorder()
  const points = crossings.map((axisValues, axis) =>
    Float64Array.from([...axisValues, ...Array.from(borderNodes.keys(), node => lines[axis][lineOf(node, axis)])]))

  return { positions: interleave(points), normals: await gradientNormals(), triangles: Uint32Array.from(triangles) }

  /** Zero counts as positive, so a surface on the border has no change of sign when the inside is positive. */
  function addBorder(): void {
    const vertexAt = (node: number) => {
      if (!borderNodes.has(node)) borderNodes.set(node, kept.length + borderNodes.size)
      return borderNodes.get(node)!
    }
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3]
      for (const inwards of [1, -1]) {
        const side = inwards === 1 ? 0 : cells[axis] * strides[axis]
        for (let row = 0; row < cells[v]; row++) {
          for (let column = 0; column < cells[u]; column++) {
            const first = side + column * strides[u] + row * strides[v]
            // Anticlockwise when seen from the positive side of the axis
            const corners = [first, first + strides[u], first + strides[u] + strides[v], first + strides[v]]
            if (corners.some(node => values[node] !== 0)) continue
            if (!corners.some(node => values[node + inwards * strides[axis]] > 0)) continue
            const [a, b, c, d] = (inwards === 1 ? corners : corners.reverse()).map(vertexAt)
            triangles.push(a, b, c, a, c, d)
          }
        }
      }
    }
  }

  async function gradientNormals(): Promise<Float64Array> {
    const gradient = await Promise.all(lines.map(async (line, axis) => {
      const step = (line[line.length - 1] - line[0]) / cells[axis] * GRADIENT_STEP
      const moved = (by: number) => points.map((values, index) => (index === axis ? values.map(value => value + by) : values))
      const [after, before] = await Promise.all([evaluate(moved(step)), evaluate(moved(-step))])
      return after.map((value, index) => (value - before[index]) / (2 * step))
    }))
    return interleave(normalizeAll(gradient))
  }
}

/** Scales the vectors to length 1. A vector without a direction becomes `[0, 0, 1]`. */
export function normalizeAll([x, y, z]: Float64Array[]): Float64Array[] {
  const size = x.map((value, index) => Math.hypot(value, y[index], z[index]))
  const isGood = (index: number) => size[index] > 0 && Number.isFinite(size[index])
  return [x, y, z].map((values, axis) => values.map((value, index) => (isGood(index) ? value / size[index] : axis === 2 ? 1 : 0)))
}

/** Three arrays for x, y and z as one array of points. */
export function interleave(axes: ArrayLike<number>[]): Float64Array {
  return Float64Array.from({ length: 3 * axes[0].length }, (_, index) => axes[index % 3][Math.floor(index / 3)])
}
