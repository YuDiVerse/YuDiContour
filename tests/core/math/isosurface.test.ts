import { describe, expect, it } from 'vitest'
import { triTable } from 'three/examples/jsm/objects/MarchingCubes.js'
import { traceIsosurface, type IsosurfaceOptions } from '../../../src/core/math/isosurface'
import { TRIANGLES } from '../../../src/core/math/marchingCubesTable'
import { distance, dot, type Vec3 } from '../../../src/core/math/vec'
import reference from '../../fixtures/math-reference.json'
import { meshFacts, unit } from './helpers'

const trace = (f: (x: number, y: number, z: number) => number, options: Partial<IsosurfaceOptions> = {}) =>
  traceIsosurface((x, y, z) => x.map((value, index) => f(value, y[index], z[index])),
    { x: [-1.5, 1.5], y: [-1.5, 1.5], z: [-1.5, 1.5], cells: [40, 40, 40], ...options })

const sphere = (x: number, y: number, z: number) => x * x + y * y + z * z - 1

const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]
const EDGE_CORNERS = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]

describe('the marching cubes table', () => {
  it('is the one of Three.js', () => {
    expect(TRIANGLES).toHaveLength(256)
    TRIANGLES.forEach((row, index) => {
      expect([...row, ...Array<number>(16 - row.length).fill(-1)]).toEqual(Array.from(triTable.slice(16 * index, 16 * index + 16)))
    })
  })

  it('uses exactly the edges that change their sign, in all 256 cases', () => {
    TRIANGLES.forEach((row, inside) => {
      const changing = EDGE_CORNERS.flatMap(([a, b], edge) => (((inside >> a) ^ (inside >> b)) & 1 ? [edge] : []))
      expect([...new Set(row)].sort((p, q) => p - q)).toEqual(changing)
    })
  })

  it('fits together with every possible neighbour, so that no surface has a hole', () => {
    // The lines that the triangles leave on a face, as directed pairs of points
    const linesOn = (inside: number, axis: number, side: number) => {
      const lines = new Map<string, number>()
      const place = (edge: number) => EDGE_CORNERS[edge].map(corner => CORNERS[corner])
      const isOnFace = (edge: number) => place(edge).every(corner => corner[axis] === side)
      const name = (edge: number) => place(edge).map(corner => corner.filter((_, k) => k !== axis).join('')).sort().join('-')
      const row = TRIANGLES[inside]
      for (let index = 0; index < row.length; index += 3) {
        for (const [from, to] of [[0, 1], [1, 2], [2, 0]].map(pair => pair.map(k => row[index + k]))) {
          if (!isOnFace(from) || !isOnFace(to)) continue
          const back = `${name(to)}>${name(from)}`
          // Two triangles in the same cube that share the line close it themselves
          if (lines.has(back)) lines.delete(back)
          else lines.set(`${name(from)}>${name(to)}`, 1)
        }
      }
      return [...lines.keys()].sort()
    }
    for (let axis = 0; axis < 3; axis++) {
      const byFace = new Map<string, { low: Set<string>; high: Set<string> }>()
      for (let inside = 0; inside < 256; inside++) {
        for (const [side, where] of [[0, 'low'], [1, 'high']] as const) {
          const signs = CORNERS.flatMap((corner, index) => (corner[axis] === side ? [`${corner.filter((_, k) => k !== axis).join('')}:${(inside >> index) & 1}`] : [])).sort().join()
          const entry = byFace.get(signs) ?? { low: new Set<string>(), high: new Set<string>() }
          const lines = linesOn(inside, axis, side)
          // The neighbour runs along the shared line in the other direction
          entry[where].add((side === 0 ? lines : lines.map(line => line.split('>').reverse().join('>'))).sort().join())
          byFace.set(signs, entry)
        }
      }
      expect(byFace.size).toBe(16)
      for (const { low, high } of byFace.values()) {
        expect(low.size).toBe(1)
        expect([...high]).toEqual([...low])
      }
    }
  })
})

describe('implicit surfaces', () => {
  it('gives a sphere its area and volume to 1%, and every edge belongs to two triangles (M4)', async () => {
    const facts = meshFacts(await trace(sphere))
    expect(Math.abs(facts.area / (4 * Math.PI) - 1)).toBeLessThan(0.01)
    expect(Math.abs(facts.volume / ((4 / 3) * Math.PI) - 1)).toBeLessThan(0.01)
    expect(facts.edgesNotSharedByTwo).toBe(0)
    expect(facts.isOriented).toBe(true)
    expect(facts.euler).toBe(2)
    expect(facts.againstNormal).toBe(0)
    for (const [index, p] of facts.points.entries()) {
      expect(Math.abs(Math.hypot(...p) - 1)).toBeLessThan(1e-9)
      expect(distance(facts.normals[index], unit(p))).toBeLessThan(1e-6)
    }
  })

  it('is four times more accurate when the grid is twice as fine', async () => {
    const [coarse, fine] = await Promise.all([20, 40].map(async n => 4 * Math.PI - meshFacts(await trace(sphere, { cells: [n, n, n] })).area))
    expect(coarse / fine).toBeGreaterThan(3.5)
    expect(coarse / fine).toBeLessThan(4.5)
  })

  it('stays closed when grid points lie exactly on the sphere', async () => {
    const facts = meshFacts(await trace(sphere, { x: [-2, 2], y: [-2, 2], z: [-2, 2] }))
    expect(facts.edgesNotSharedByTwo).toBe(0)
    expect(facts.euler).toBe(2)
    expect(Math.abs(facts.area / (4 * Math.PI) - 1)).toBeLessThan(0.01)
  })

  it('makes a torus with one hole and the right area and volume', async () => {
    const facts = meshFacts(await trace((x, y, z) => (Math.hypot(x, y) - 1) ** 2 + z * z - 0.16, { cells: [60, 60, 60] }))
    expect(facts.euler).toBe(0)
    expect(facts.edgesNotSharedByTwo).toBe(0)
    expect(Math.abs(facts.area / (4 * Math.PI ** 2 * 0.4) - 1)).toBeLessThan(0.01)
    expect(Math.abs(facts.volume / (2 * Math.PI ** 2 * 0.16) - 1)).toBeLessThan(0.01)
  })

  it('has the area of an ellipsoid from SciPy, on a grid with different cells', async () => {
    const facts = meshFacts(await trace((x, y, z) => (x / 1.5) ** 2 + y * y + (z / 0.75) ** 2 - 1, { x: [-1.6, 1.7], cells: [60, 45, 50] }))
    expect(Math.abs(facts.area / reference.areas.ellipsoid - 1)).toBeLessThan(0.005)
    expect(facts.edgesNotSharedByTwo).toBe(0)
  })

  it('stays closed for a complicated surface with many ambiguous cubes', async () => {
    const wave = (v: number) => Math.cos(9 * v)
    const facts = meshFacts(await trace((x, y, z) => Math.max(wave(x) + wave(y) + wave(z) - 0.1, sphere(x, y, z)), { cells: [30, 30, 30] }))
    expect(facts.triangles).toBeGreaterThan(5000)
    expect(facts.edgesNotSharedByTwo).toBe(0)
    expect(facts.isOriented).toBe(true)
  })

  it('draws a plane, also through grid points, and nothing for a pole', async () => {
    for (const shift of [0, 0.01]) {
      const facts = meshFacts(await trace((x, y, z) => x + 2 * y + 2 * z - shift, { x: [-1, 1], y: [-0.5, 0.5], cells: [20, 20, 40] }))
      // Above the square 2 by 1 with the slope of the normal [1, 2, 2]/3
      expect(facts.area).toBeCloseTo(2 * 1.5, 9)
      expect(facts.normals.every(n => dot(n, [1 / 3, 2 / 3, 2 / 3] as Vec3) > 1 - 1e-9)).toBe(true)
    }
    for (const n of [20, 21]) {
      const pole = await trace(x => 1 / x, { cells: [n, n, n] })
      expect(pole.triangles).toHaveLength(0)
      expect(pole.positions).toHaveLength(0)
    }
  })

  it('draws a plane on each side of the range, and the normal points to positive values', async () => {
    const box = { x: [0, 2], y: [0, 3], z: [0, 4], cells: [4, 6, 8] } as const
    for (const [axis, size] of [2, 3, 4].entries()) {
      for (const [f, normal] of [[(p: Vec3) => p[axis], 1], [(p: Vec3) => size - p[axis], -1]] as const) {
        const facts = meshFacts(await trace((x, y, z) => f([x, y, z]), box))
        expect(facts.area).toBeCloseTo(24 / size, 9)
        expect(facts.againstNormal).toBe(0)
        expect(facts.isOriented).toBe(true)
        expect(facts.points.every(p => p[axis] === (normal === 1 ? 0 : size))).toBe(true)
        expect(facts.normals.every(n => Math.abs(n[axis] - normal) < 1e-9)).toBe(true)
      }
    }
  })

  it('draws a plane through nodes where the function is only rounding noise', async () => {
    // It is cos(πx)·sin(πz), which is zero at z = 0 and, inside this range, at no x
    const facts = meshFacts(await trace((x, _, z) => Math.sin(Math.PI * (x + z)) - Math.sin(Math.PI * x) * Math.cos(Math.PI * z),
      { x: [-0.4, 0.4], y: [0, 1], z: [0.5, 1.5], cells: [8, 5, 10] }))
    expect(facts.area).toBeCloseTo(0.8, 9)
    expect(facts.points.every(p => Math.abs(p[2] - 1) < 1e-9)).toBe(true)
  })

  it('leaves out cubes without a value', async () => {
    const facts = meshFacts(await trace((x, y, z) => (z < 0 ? NaN : sphere(x, y, z)), { cells: [60, 60, 60] }))
    expect(facts.points.every(p => p[2] >= 0)).toBe(true)
    expect(Math.abs(facts.area / (2 * Math.PI) - 1)).toBeLessThan(0.03)
  })
})
