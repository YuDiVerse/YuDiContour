import { gridLines, valuesOf, type Function3, type Range } from './evaluate'
import { TRIANGLES } from './marchingCubesTable'
import { answer, clearNoise, EXACT, findZeros, ROUGH } from './roots'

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
  /** For a picture that is replaced soon. */
  isRough?: boolean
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
export function traceIsosurface(f: Function3, { x, y, z, cells, isRough = false }: IsosurfaceOptions): Mesh {
  const lines = [gridLines(x, cells[0]), gridLines(y, cells[1]), gridLines(z, cells[2])]
  const strides = [1, cells[0] + 1, (cells[0] + 1) * (cells[1] + 1)]
  const count = strides[2] * (cells[2] + 1)

  /** The position of a node along one axis. */
  const lineOf = (node: number, axis: number) => Math.floor(node / strides[axis]) % (cells[axis] + 1)

  const evaluate = (positions: Float64Array[]) => valuesOf(f(positions[0], positions[1], positions[2]), positions[0].length)
  const [xs, ys, zs] = lines
  const [columns, rows, layers] = cells
  const grid = lines.map(() => new Float64Array(count))
  for (let layer = 0, node = 0; layer <= layers; layer++) {
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++, node++) {
        grid[0][node] = xs[column]
        grid[1][node] = ys[row]
        grid[2][node] = zs[layer]
      }
    }
  }
  const values = Float64Array.from(evaluate(grid))
  answer(clearNoise(values, lines), evaluate)

  // An edge has the number 3·node + axis, where the node is its lower end
  const edges: number[] = []
  const lookAt = (node: number, axis: number) => {
    const [value, other] = [values[node], values[node + strides[axis]]]
    if (value >= 0 !== other >= 0 && Number.isFinite(value) && Number.isFinite(other)) edges.push(3 * node + axis)
  }
  for (let layer = 0, node = 0; layer <= layers; layer++) {
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++, node++) {
        if (column < columns) lookAt(node, 0)
        if (row < rows) lookAt(node, 1)
        if (layer < layers) lookAt(node, 2)
      }
    }
  }

  const pointsOn = (which: ArrayLike<number>, t: Float64Array) => {
    const at = lines.map(() => new Float64Array(t.length))
    for (let index = 0; index < t.length; index++) {
      const edge = edges[which[index]]
      const along = edge % 3
      const node = (edge - along) / 3
      for (let axis = 0; axis < 3; axis++) at[axis][index] = grid[axis][node]
      const from = grid[along][node]
      at[along][index] = from + t[index] * (grid[along][node + strides[along]] - from)
    }
    return at
  }
  const search = findZeros(
    Float64Array.from(edges, edge => values[Math.floor(edge / 3)]),
    Float64Array.from(edges, edge => values[Math.floor(edge / 3) + strides[edge % 3]]),
    isRough ? ROUGH : EXACT,
  )
  const zeros = answer(search, ({ segments, t }) => evaluate(pointsOn(segments, t)))

  const vertexOf = new Int32Array(3 * count).fill(-1)
  const kept: number[] = []
  for (let index = 0; index < edges.length; index++) {
    if (!Number.isNaN(zeros[index])) vertexOf[edges[index]] = kept.push(index) - 1
  }
  const crossings = pointsOn(kept, Float64Array.from(kept, index => zeros[index]))

  const corners = CORNERS.map(steps => steps[0] * strides[0] + steps[1] * strides[1] + steps[2] * strides[2])
  // From the lower corner of a cube to the number of each of its edges
  const cubeEdges = EDGES.map(([start, axis]) => 3 * corners[start] + axis)
  const triangles: number[] = []
  for (let layer = 0; layer < layers; layer++) {
    for (let row = 0; row < rows; row++) {
      for (let column = 0, node = layer * strides[2] + row * strides[1]; column < columns; column++, node++) {
        let inside = 0
        for (let corner = 0; corner < 8; corner++) if (values[node + corners[corner]] < 0) inside |= 1 << corner
        const row = TRIANGLES[inside]
        if (row.length === 0 || !corners.every(corner => Number.isFinite(values[node + corner]))) continue
        for (let index = 0; index < row.length; index += 3) {
          // The table has the triangles anticlockwise when seen from the inside
          const a = vertexOf[3 * node + cubeEdges[row[index + 2]]]
          const b = vertexOf[3 * node + cubeEdges[row[index + 1]]]
          const c = vertexOf[3 * node + cubeEdges[row[index]]]
          if (a >= 0 && b >= 0 && c >= 0) triangles.push(a, b, c)
        }
      }
    }
  }

  const borderNodes = new Map<number, number>()
  addBorder()
  const points = crossings.map((axisValues, axis) =>
    Float64Array.from([...axisValues, ...Array.from(borderNodes.keys(), node => lines[axis][lineOf(node, axis)])]))

  return { positions: interleave(points), normals: gradientNormals(), triangles: Uint32Array.from(triangles) }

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

  function gradientNormals(): Float64Array {
    const size = points[0].length
    if (size === 0) return new Float64Array(0)
    const steps = lines.map((line, axis) => (line[line.length - 1] - line[0]) / cells[axis] * GRADIENT_STEP)
    // Forwards and backwards along each axis, in one call
    const around = points.map((values, axis) => {
      const moved = new Float64Array(6 * size)
      for (let part = 0; part < 6; part++) moved.set(values, part * size)
      for (let index = 0; index < size; index++) {
        moved[2 * axis * size + index] += steps[axis]
        moved[(2 * axis + 1) * size + index] -= steps[axis]
      }
      return moved
    })
    const found = evaluate(around)
    return interleave(normalizeAll(points.map((_, axis) => {
      const gradient = new Float64Array(size)
      const [after, before] = [2 * axis * size, (2 * axis + 1) * size]
      for (let index = 0; index < size; index++) gradient[index] = (found[after + index] - found[before + index]) / (2 * steps[axis])
      return gradient
    })))
  }
}

/** Scales the vectors to length 1. A vector without a direction becomes `[0, 0, 1]`. */
export function normalizeAll([x, y, z]: Float64Array[]): Float64Array[] {
  const result = [new Float64Array(x.length), new Float64Array(x.length), new Float64Array(x.length).fill(1)]
  for (let index = 0; index < x.length; index++) {
    const size = Math.hypot(x[index], y[index], z[index])
    if (!(size > 0 && Number.isFinite(size))) continue
    result[0][index] = x[index] / size
    result[1][index] = y[index] / size
    result[2][index] = z[index] / size
  }
  return result
}

/** Three arrays for x, y and z as one array of points. */
export function interleave([x, y, z]: ArrayLike<number>[]): Float64Array {
  const all = new Float64Array(3 * x.length)
  for (let index = 0; index < x.length; index++) {
    all[3 * index] = x[index]
    all[3 * index + 1] = y[index]
    all[3 * index + 2] = z[index]
  }
  return all
}
