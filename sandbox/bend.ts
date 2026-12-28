import type { AreaObject, CellsObject, CurveObject, MeshObject, SceneObject } from '../src/core/board/scene'
import { bendAreas, bendCells, bendLines, inOrder, parallelogram, placesOf, type Bending } from '../src/core/math/bend'
import { bendMesh } from '../src/core/math/bendMesh'
import { linesOf } from '../src/core/math/lines'
import type { Mesh } from '../src/core/math/isosurface'
import type { Vec, Vec2, Vec3 } from '../src/core/math/vec'
import type { Seen, SeenIn } from '../src/runtime/protocol'

/**
 * Brings what Python drew in the coordinates of a frame to its place. An arrow is straight between the places of its two ends.
 * Lines, areas and surfaces bend with the grid.
 */

export interface Bent {
  object: SceneObject | null
  /** How many of how many points have no place, or that a part of a line or an area has none. */
  lost: { count: number; of: number } | 'a part' | null
  /** For another zoom it needs other points. */
  followsView: boolean
}

function turned(object: SceneObject, bending: Bending): SceneObject {
  const vec = (point: Vec) => [...inOrder(Float64Array.from(point), point.length, bending)] as unknown as Vec
  switch (object.type) {
    case 'vector': return { ...object, start: vec(object.start), end: vec(object.end) }
    case 'curve': case 'points': case 'arrows': return { ...object, points: inOrder(object.points, object.dimension, bending) }
    case 'area': return { ...object, points: inOrder(object.points, 2, bending) }
    case 'mesh': return { ...object, positions: inOrder(object.positions, 3, bending), normals: inOrder(object.normals, 3, bending) }
    case 'formula': case 'text': return object.position ? { ...object, position: vec(object.position) } : object
    default: return object
  }
}

const lostOf = (isLost: boolean) => (isLost ? 'a part' : null)

/** One place, or null. */
function placeOf(point: Vec, bending: Bending): Vec | null {
  const { places, lost } = placesOf(point, point.length, bending)
  return lost > 0 ? null : [...places] as unknown as Vec
}

export function bendObject(given: SceneObject, isTurned: boolean, bending: Bending, view: SeenIn, isRough: boolean): Bent {
  const object = isTurned ? turned(given, bending) : given
  const size = bending.dimension
  const is2D = view.mode === '2d'
  const seen = view.seen as Seen<Vec>
  switch (object.type) {
    case 'vector': {
      const [start, end] = [placeOf(object.start, bending), placeOf(object.end, bending)]
      return { object: start && end && { ...object, start, end }, lost: start && end ? null : { count: 1, of: 1 }, followsView: false }
    }
    case 'formula': case 'text': {
      const position = object.position && placeOf(object.position, bending)
      return { object: position === null ? null : { ...object, ...(position && { position }) }, lost: position === null ? { count: 1, of: 1 } : null, followsView: false }
    }
    case 'points': {
      const { places, isThere, lost } = placesOf(object.points, object.dimension, bending)
      const count = places.length / size
      if (lost === 0) return { object: { ...object, dimension: size, points: places }, lost: null, followsView: false }
      const kept = Array.from({ length: count }, (_, index) => index).filter(isThere)
      const only = <A extends Float64Array | Uint8Array>(all: A, each: number) => all.filter((_, index) => isThere(Math.floor(index / each))) as A
      return {
        object: kept.length === 0 ? null : { ...object, dimension: size, points: only(places, size), ...(object.colors && { colors: only(object.colors, 4) }) },
        lost: { count: lost, of: count }, followsView: false,
      }
    }
    case 'arrows': {
      const { places } = placesOf(object.points, object.dimension, bending)
      const isWhole = (arrow: number) => !Number.isNaN(places[2 * arrow * size]) && !Number.isNaN(places[(2 * arrow + 1) * size])
      const count = places.length / size / 2
      const points = places.filter((_, index) => isWhole(Math.floor(index / size / 2)))
      const lost = count - points.length / size / 2
      return { object: { ...object, dimension: size, points }, lost: lost > 0 ? { count: lost, of: count } : null, followsView: false }
    }
    case 'curve': {
      const { parts, lost } = bendLines(object, bending, { seen, isRough, isEndless: object.endless === true })
      const curve: CurveObject = { ...object, ...linesOf(parts, size) }
      return { object: curve, lost: lostOf(lost), followsView: !bending.isStraight || object.endless === true }
    }
    case 'area': return bendArea(object, object)
    case 'determinant': {
      const { type: _, vectors, dimension, determinant: _size, ...rest } = object
      if (!is2D) return bentMesh({ ...rest, type: 'mesh', source: 'drawn', grid: false, ...sidesOf(vectors, bending) })
      return bendArea({ ...rest, type: 'area' }, linesOf([parallelogram(vectors[0], vectors[dimension === 2 ? 1 : 2])], 2))
    }
    case 'cells': {
      if (!is2D) return { object, lost: null, followsView: false }
      const cells = bendCells(object, bending, view.seen, isRough)
      const none: CellsObject = { ...object, columns: 1, rows: 1, colors: new Uint8Array(4) }
      const hasLogs = bending.logs.some((base, axis) => base !== null && object.corner[axis] < 0)
      return { object: cells ? { ...object, corner: [...cells.corner], size: [...cells.size], columns: cells.columns, rows: cells.rows, colors: cells.colors, isPicture: true } : none, lost: lostOf(hasLogs), followsView: true }
    }
    case 'mesh': return bentMesh(object)
    case 'legend': case 'grid': return { object, lost: null, followsView: false }
  }

  function bendArea(look: Omit<AreaObject, 'points' | 'ends'>, polygons: Pick<AreaObject, 'points' | 'ends'>): Bent {
    const { polygons: bent, lost } = bendAreas(polygons, bending, { seen: seen as Seen<Vec2>, isRough, isEndless: look.endless === true })
    const { points, ends } = linesOf(bent, 2)
    return { object: { ...look, points, ends }, lost: lostOf(lost), followsView: !bending.isStraight || look.endless === true }
  }
  function bentMesh(surface: MeshObject): Bent {
    const { mesh, lost } = bendMesh(surface, bending)
    return { object: { ...surface, ...mesh }, lost: lostOf(lost), followsView: false }
  }
}

/** Cells along each side of a parallelogram in space. They are divided again where they bend. */
const SIDE_CELLS = 12

/** The sides of the shape that the columns of a matrix span. */
function sidesOf(vectors: readonly Vec[], { third }: Bending): Mesh {
  const [a, b, c] = vectors.map(([x, y, z = 0]): Vec3 => [x, y, z])
  const base: Vec3 = [0, 0, c ? 0 : third]
  const sides: [Vec3, Vec3, Vec3][] = [[base, a, b]]
  if (c) sides.push([base, b, c], [base, c, a], [c, a, b], [a, b, c], [b, c, a])
  const [positions, normals, triangles]: number[][] = [[], [], []]
  for (const [origin, u, v] of sides) {
    const first = positions.length / 3
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (let row = 0; row <= SIDE_CELLS; row++) {
      for (let column = 0; column <= SIDE_CELLS; column++) {
        for (let axis = 0; axis < 3; axis++) positions.push(origin[axis] + (column * u[axis] + row * v[axis]) / SIDE_CELLS)
        normals.push(...normal)
        const corner = first + row * (SIDE_CELLS + 1) + column
        if (row < SIDE_CELLS && column < SIDE_CELLS) triangles.push(corner, corner + 1, corner + SIDE_CELLS + 2, corner, corner + SIDE_CELLS + 2, corner + SIDE_CELLS + 1)
      }
    }
  }
  return { positions: Float64Array.from(positions), normals: Float64Array.from(normals), triangles: Uint32Array.from(triangles) }
}
