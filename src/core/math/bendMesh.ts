import type { Bending } from './bend'
import { interleave, normalizeAll, type Mesh } from './isosurface'

/** A surface from the coordinates of a frame at its place in space. */

/** The most triangles that a coarse surface is divided into. */
const MOST_TRIANGLES = 60_000

/** An edge is straight enough when its middle is this near to the line, as a part of the size of the surface. */
const STRAIGHT = 0.002

/** For the derivatives of the mapping, as a part of the size of the surface in its coordinates. */
const STEP = 1e-6

/** The middle of an edge this far from the line, as a part of its length, can hide a break. */
const SUSPICIOUS = 0.2

/** Halvings that find a break to 12 digits. */
const HALVINGS = 40

type Columns = [Float64Array, Float64Array, Float64Array]

const columnsOfPlaces = (positions: Float64Array): Columns => {
  const columns: Columns = [new Float64Array(positions.length / 3), new Float64Array(positions.length / 3), new Float64Array(positions.length / 3)]
  for (let index = 0; index < positions.length; index++) columns[index % 3][(index / 3) | 0] = positions[index]
  return columns
}

const spread = (values: Float64Array): number => {
  let [low, high] = [Infinity, -Infinity]
  for (const value of values) {
    if (value < low) low = value
    if (value > high) high = value
  }
  return high > low ? high - low : 0
}

/** Bends a mesh. `lost`: a part of it has no place. */
export function bendMesh(mesh: Mesh, bending: Bending): { mesh: Mesh; lost: boolean } {
  const { isStraight, isFree, map } = bending
  let { triangles } = mesh
  let coordinates = columnsOfPlaces(mesh.positions)
  let normals = columnsOfPlaces(mesh.normals)
  let places = map(coordinates)

  while (!isStraight && triangles.length > 0 && 4 * triangles.length <= 3 * MOST_TRIANGLES && !isSmooth(coordinates, places, triangles, map)) {
    ;({ coordinates, normals, triangles } = divided(coordinates, normals, triangles))
    places = map(coordinates)
  }

  const lost = triangles.some(vertex => places.some(column => !Number.isFinite(column[vertex])))
  if (isFree) ({ coordinates, normals, places, triangles } = cutAtBreaks({ coordinates, normals, places, triangles }, map))
  const isThere = (index: number) => places.every(column => Number.isFinite(column[index]))
  const kept = triangles.filter((_, at) => [0, 1, 2].every(corner => isThere(triangles[at - (at % 3) + corner])))
  return { mesh: finish(coordinates, normals, places, kept, map), lost }
}

/** Whether the middle of every edge lies almost on it. */
function isSmooth(coordinates: Columns, places: Float64Array[], triangles: Uint32Array, map: Bending['map']): boolean {
  const middles: Columns = [new Float64Array(triangles.length), new Float64Array(triangles.length), new Float64Array(triangles.length)]
  const ends = (at: number) => [triangles[at], triangles[at - (at % 3) + ((at + 1) % 3)]]
  for (let at = 0; at < triangles.length; at++) {
    const [a, b] = ends(at)
    middles.forEach((column, axis) => { column[at] = (coordinates[axis][a] + coordinates[axis][b]) / 2 })
  }
  const found = map(middles)
  const most = STRAIGHT * Math.max(...places.map(column => spread(column.filter(Number.isFinite))))
  for (let at = 0; at < triangles.length; at++) {
    const [a, b] = ends(at)
    const off = Math.hypot(...found.map((column, axis) => column[at] - (places[axis][a] + places[axis][b]) / 2))
    if (off > most) return false
  }
  return true
}

/** Every triangle becomes four. */
function divided(coordinates: Columns, normals: Columns, triangles: Uint32Array): { coordinates: Columns; normals: Columns; triangles: Uint32Array } {
  const all = [...coordinates, ...normals].map(column => Array.from(column))
  const middles = new Map<number, number>()
  const count = coordinates[0].length
  const middleOf = (a: number, b: number) => {
    const key = Math.min(a, b) * count + Math.max(a, b)
    let middle = middles.get(key)
    if (middle === undefined) {
      middle = all[0].length
      for (const column of all) column.push((column[a] + column[b]) / 2)
      middles.set(key, middle)
    }
    return middle
  }
  const result = new Uint32Array(4 * triangles.length)
  for (let at = 0; at < triangles.length; at += 3) {
    const [a, b, c] = triangles.subarray(at, at + 3)
    const [ab, bc, ca] = [middleOf(a, b), middleOf(b, c), middleOf(c, a)]
    result.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], 4 * at)
  }
  const [x, y, z, nx, ny, nz] = all.map(column => Float64Array.from(column))
  return { coordinates: [x, y, z], normals: [nx, ny, nz], triangles: result }
}

interface Parts { coordinates: Columns; normals: Columns; places: Float64Array[]; triangles: Uint32Array }

/**
 * A mapping of the user can have breaks, and no triangle may reach over one. An edge that looks like it
 * has one is halved until the two sides have met or are as near as numbers allow. Then the triangle ends there.
 */
function cutAtBreaks({ coordinates, normals, places, triangles }: Parts, map: Bending['map']): Parts {
  const count = coordinates[0].length
  const edges = new Map<number, [a: number, b: number]>()
  for (let at = 0; at < triangles.length; at++) {
    const [a, b] = [triangles[at], triangles[at - (at % 3) + ((at + 1) % 3)]]
    edges.set(Math.min(a, b) * count + Math.max(a, b), [Math.min(a, b), Math.max(a, b)])
  }
  const isThere = (all: Float64Array[], index: number) => all.every(column => Number.isFinite(column[index]))
  const apart = (first: Float64Array[], a: number, second: Float64Array[], b: number) => Math.hypot(...first.map((column, axis) => column[a] - second[axis][b]))

  // One look at the middle of every edge finds those that can have a break
  const all = [...edges.values()]
  const pointsAt = (some: readonly (readonly [number, number])[], part: (index: number) => number): Columns => {
    const at = (axis: number) => Float64Array.from(some, ([a, b], index) => coordinates[axis][a] + part(index) * (coordinates[axis][b] - coordinates[axis][a]))
    return [at(0), at(1), at(2)]
  }
  // Never in the middle, which is where breaks often are
  const looked = map(pointsAt(all, () => 0.4837))
  const suspicious = all.filter(([a, b], index) => {
    const [hasA, hasB, hasMiddle] = [isThere(places, a), isThere(places, b), isThere(looked, index)]
    if (!hasA && !hasB) return false
    if (!hasA || !hasB || !hasMiddle) return true
    const long = apart(places, a, places, b)
    const off = Math.hypot(...looked.map((column, axis) => column[index] - (places[axis][a] + 0.4837 * (places[axis][b] - places[axis][a]))))
    return off > SUSPICIOUS * long
  })
  if (suspicious.length === 0) return { coordinates, normals, places, triangles }

  // The part of each edge that still has the break, with the places of its two ends
  const [low, high] = [new Float64Array(suspicious.length), new Float64Array(suspicious.length).fill(1)]
  const pick = (which: 0 | 1) => places.map(column => Float64Array.from(suspicious, edge => column[edge[which]]))
  const [lowPlaces, highPlaces] = [pick(0), pick(1)]
  for (let step = 0; step < HALVINGS; step++) {
    const middles = Float64Array.from(low, (value, index) => value + (0.45 + 0.1 * ((step * 0.618) % 1)) * (high[index] - value))
    const found = map(pointsAt(suspicious, index => middles[index]))
    for (let index = 0; index < middles.length; index++) {
      const [hasLow, hasHigh, hasMiddle] = [isThere(lowPlaces, index), isThere(highPlaces, index), isThere(found, index)]
      // The break is between a place and none, or on the side with the larger step
      const isLower = !hasMiddle ? hasLow : !hasLow ? true : !hasHigh ? false
        : apart(lowPlaces, index, found, index) > apart(found, index, highPlaces, index)
      const [ends, target] = isLower ? [high, highPlaces] : [low, lowPlaces]
      ends[index] = middles[index]
      target.forEach((column, axis) => { column[index] = found[axis][index] })
    }
  }
  const size = Math.max(...places.map(column => spread(column.filter(Number.isFinite))))
  const breaks = new Map<number, number>()
  suspicious.forEach(([a, b], index) => {
    const isOpen = !isThere(lowPlaces, index) || !isThere(highPlaces, index) || apart(lowPlaces, index, highPlaces, index) > 1e-6 * size
    if (isOpen) breaks.set(a * count + b, index)
  })
  if (breaks.size === 0) return { coordinates, normals, places, triangles }

  const added = [...coordinates, ...normals].map(column => Array.from(column))
  const addedPlaces = places.map(column => Array.from(column))
  const vertices = new Map<string, number>()
  /** The vertex at the break, on the side of `from`. Null when the surface has no end there, as at a pole. */
  const vertexAt = (from: number, to: number): number | null => {
    const [a, b] = [Math.min(from, to), Math.max(from, to)]
    const index = breaks.get(a * count + b)!
    const isLower = from === a
    const side = isLower ? lowPlaces : highPlaces
    if (!isThere(side, index) || apart(side, index, places, from) > 2 * size) return null
    const key = `${from}/${to}`
    let vertex = vertices.get(key)
    if (vertex === undefined) {
      const part = (isLower ? low : high)[index]
      vertex = added[0].length
      for (const column of added) column.push(column[a] + part * (column[b] - column[a]))
      addedPlaces.forEach((column, axis) => column.push(side[axis][index]))
      vertices.set(key, vertex)
    }
    return vertex
  }
  const result: number[] = []
  const isBroken = (a: number, b: number) => breaks.has(Math.min(a, b) * count + Math.max(a, b))
  for (let at = 0; at < triangles.length; at += 3) {
    const corners = [...triangles.subarray(at, at + 3)]
    const broken = [0, 1, 2].filter(side => isBroken(corners[side], corners[(side + 1) % 3]))
    if (broken.length === 0) result.push(...corners)
    // With one the break ends inside, and with three several meet, so no part of the triangle is sure
    if (broken.length !== 2) continue
    // The corner between the two broken sides is alone
    const alone = [0, 1, 2].find(corner => broken.includes(corner) && broken.includes((corner + 2) % 3))!
    const [a, b, c] = [corners[alone], corners[(alone + 1) % 3], corners[(alone + 2) % 3]]
    const [ab, ac, ba, ca] = [vertexAt(a, b), vertexAt(a, c), vertexAt(b, a), vertexAt(c, a)]
    if (ab !== null && ac !== null && isThere(places, a)) result.push(a, ab, ac)
    if (!isThere(places, b) || !isThere(places, c)) continue
    if (ba !== null) result.push(ba, b, c)
    if (ba !== null && ca !== null) result.push(ba, c, ca)
    else if (ca !== null) result.push(b, c, ca)
  }
  const [x, y, z, nx, ny, nz] = added.map(column => Float64Array.from(column))
  return { coordinates: [x, y, z], normals: [nx, ny, nz], places: addedPlaces.map(column => Float64Array.from(column)), triangles: Uint32Array.from(result) }
}

/** Finds the normals at the places, and leaves out what no triangle uses. */
function finish(coordinates: Columns, normals: Columns, places: Float64Array[], triangles: Uint32Array, map: Bending['map']): Mesh {
  const count = coordinates[0].length
  // A step along each coordinate shows how the mapping turns and stretches there
  const slopes = [0, 1, 2].map(axis => {
    const step = STEP * (spread(coordinates[axis]) || 1)
    const moved = (by: number) => map(coordinates.map((column, index) => (index === axis ? column.map(value => value + by) : column)))
    const [after, before] = [moved(step), moved(-step)]
    return places.map((_, index) => Float64Array.from(after[index], (value, at) => (value - before[index][at]) / (2 * step)))
  })
  const found: Columns = [new Float64Array(count), new Float64Array(count), new Float64Array(count)]
  // A normal turns with the cross products of the other two directions. Those of the triangles are there when that has no length
  const flat = trianglesNormals(places, triangles, count)
  const lengths = new Float64Array(count)
  for (let index = 0; index < count; index++) {
    const [u, v, w] = slopes.map(slope => slope.map(column => column[index]))
    const turned = [[v, w], [w, u], [u, v]].map(([a, b]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]])
    const normal = [0, 1, 2].map(axis => normals[0][index] * turned[0][axis] + normals[1][index] * turned[1][axis] + normals[2][index] * turned[2][axis])
    lengths[index] = Math.hypot(...normal)
    for (let axis = 0; axis < 3; axis++) found[axis][index] = normal[axis]
  }
  const least = 1e-9 * lengths.reduce((most, value) => (value > most ? value : most), 0)
  for (let index = 0; index < count; index++) {
    if (!(lengths[index] > least && Number.isFinite(lengths[index]))) for (let axis = 0; axis < 3; axis++) found[axis][index] = flat[axis][index]
  }
  const place = new Int32Array(count).fill(-1)
  const used: number[] = []
  const numbered = triangles.map(vertex => {
    if (place[vertex] < 0) place[vertex] = used.push(vertex) - 1
    return place[vertex]
  })
  const only = (columns: Float64Array[]) => columns.map(column => Float64Array.from(used, vertex => column[vertex]))
  return { positions: interleave(only(places)), normals: interleave(normalizeAll(only(found))), triangles: numbered }
}

function trianglesNormals(places: Float64Array[], triangles: Uint32Array, count: number): Columns {
  const sums: Columns = [new Float64Array(count), new Float64Array(count), new Float64Array(count)]
  for (let at = 0; at < triangles.length; at += 3) {
    const [a, b, c] = triangles.subarray(at, at + 3)
    const [u, v] = [b, c].map(corner => places.map(column => column[corner] - column[a]))
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const corner of [a, b, c]) sums.forEach((column, axis) => { column[corner] += normal[axis] })
  }
  return sums
}
