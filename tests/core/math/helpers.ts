import type { Affine } from '../../../src/core/math/affine'
import type { Frame } from '../../../src/core/math/frames'
import type { Mesh } from '../../../src/core/math/isosurface'
import { cross, distance, dot, length, scale, subtract, type Vec, type Vec2, type Vec3 } from '../../../src/core/math/vec'

/** Random numbers between 0 and 1 that are the same in every run (mulberry32). */
export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const between = (random: () => number, min: number, max: number) => min + random() * (max - min)

export const randomVec = <V extends Vec>(random: () => number, dimension: number, size: number) =>
  Array.from({ length: dimension }, () => between(random, -size, size)) as V

/** The largest difference between two vectors, compared with their size. */
export const relativeError = <V extends Vec>(actual: V, expected: V) =>
  distance(actual, expected) / Math.max(length(expected), 1e-300)

export const placement = <V extends Vec>(origin: number[], basis: number[][]): Affine<V> =>
  ({ origin: origin as V, basis: basis as V[] })

export const identity = <V extends Vec>(dimension: number): Affine<V> => {
  const axis = (row: number) => Array.from({ length: dimension }, (_, index) => (index === row ? 1 : 0))
  return placement<V>(axis(-1), axis(-1).map((_, row) => axis(row)))
}

interface FrameData { origin: number[]; basis: number[][]; center: number[]; zoom: number }

export const frameOf = <V extends Vec>({ origin, basis, center, zoom }: FrameData): Frame<V> =>
  ({ placement: placement<V>(origin, basis), view: { center: center as V, zoom } })

export const polylineLength = <V extends Vec>(points: V[], closed = false) =>
  points.slice(1).reduce((sum, p, index) => sum + distance(points[index], p), 0) +
  (closed ? distance(points[points.length - 1], points[0]) : 0)

/** Points on the drawn line, not only its corners: the middle of a segment is where it is worst. */
export const withMiddles = (points: Vec2[], closed = false): Vec2[] =>
  (closed ? [...points, points[0]] : points).flatMap((p, index, all) =>
    index === 0 ? [p] : [[(p[0] + all[index - 1][0]) / 2, (p[1] + all[index - 1][1]) / 2] as Vec2, p])

export function distanceToPolyline(p: Vec2, points: Vec2[]): number {
  return Math.min(...points.slice(1).map((b, index) => {
    const a = points[index]
    const ab = subtract(b, a)
    const t = Math.max(0, Math.min(1, dot(subtract(p, a), ab) / (dot(ab, ab) || 1)))
    return distance(p, [a[0] + t * ab[0], a[1] + t * ab[1]])
  }))
}

export function meshFacts({ positions, normals, triangles }: Mesh) {
  const at = (values: Float64Array, vertex: number) => Array.from(values.subarray(3 * vertex, 3 * vertex + 3)) as Vec3
  const edges = new Map<string, number>()
  const directed = new Set<string>()
  let area = 0
  let volume = 0
  let againstNormal = 0
  for (let index = 0; index < triangles.length; index += 3) {
    const corners = [triangles[index], triangles[index + 1], triangles[index + 2]]
    const [a, b, c] = corners.map(vertex => at(positions, vertex))
    const doubled = cross(subtract(b, a), subtract(c, a))
    area += length(doubled) / 2
    volume += dot(a, cross(b, c)) / 6
    const normal = corners.map(vertex => at(normals, vertex)).reduce((sum, n) => [sum[0] + n[0], sum[1] + n[1], sum[2] + n[2]])
    if (dot(doubled, normal) < 0) againstNormal++
    corners.forEach((from, k) => {
      const to = corners[(k + 1) % 3]
      const key = from < to ? `${from}-${to}` : `${to}-${from}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
      directed.add(`${from}-${to}`)
    })
  }
  const vertices = positions.length / 3
  const count = triangles.length / 3
  return {
    area,
    volume,
    againstNormal,
    triangles: count,
    edgesNotSharedByTwo: [...edges.values()].filter(uses => uses !== 2).length,
    /** Two triangles at an edge must use it in opposite directions. */
    isOriented: directed.size === 3 * count,
    /** 2 for a sphere, 0 for a torus. */
    euler: vertices - edges.size + count,
    points: Array.from({ length: vertices }, (_, vertex) => at(positions, vertex)),
    normals: Array.from({ length: vertices }, (_, vertex) => at(normals, vertex)),
  }
}

export const unit = <V extends Vec>(v: V) => scale(v, 1 / length(v))
