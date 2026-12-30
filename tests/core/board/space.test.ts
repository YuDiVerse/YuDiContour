import { describe, expect, it } from 'vitest'
import type { Scene, SceneObject } from '../../../src/core/board/scene'
import type { Frame } from '../../../src/core/board/schema'
import { boundsOf, contentOf } from '../../../src/core/board/bounds'
import { pickInSpace } from '../../../src/core/board/pick'
import { cameraFor, rootOf, spaceOf } from '../../../src/core/board/space'
import { apply } from '../../../src/core/math/affine'
import type { Vec2, Vec3 } from '../../../src/core/math/vec'
import { frame } from './helpers'

const SIZE = { width: 600, height: 600 }
const space = (id: string, parentId: string | null = null, changes: Partial<Frame> = {}) => frame(id, parentId, { mode: '3d', ...changes })
const camera = (position: Vec3, target: Vec3 = [0, 0, 0], isOrthographic?: boolean) => ({ position, target, ...(isOrthographic && { isOrthographic }) })

describe('where frames lie in space', () => {
  it('puts a frame into the coordinates of its parent, and the root at zero', () => {
    const root = space('root', null, { origin: [7, 8, 9], basis: [[2, 0, 0], [0, 1, 0], [0, 0, 1]], view: { x: 3, y: 3, zoom: 5 } })
    const a = space('a', 'root', { origin: [1, 2, 3], basis: [[1, 1, 0], [0, 1, 0], [0, 0, 2]] })
    const b = space('b', 'a', { origin: [1, 0, 1] })
    const all = spaceOf([b, a, space('other'), root], root)
    expect(all.map(one => one.frame.id)).toEqual(['root', 'a', 'b'])
    expect(apply(all[0].toWorld, [1, 1, 1])).toEqual([2, 1, 1])
    // [1, 1, 1] of b is [2, 1, 2] of a. That is 2·i + j + 2·k + the origin = [3, 5, 7] of the root
    expect(apply(all[2].toWorld, [1, 1, 1])).toEqual([6, 5, 7])
  })

  it('finds the frame with the camera', () => {
    const frames = [frame('flat'), space('root', 'flat'), space('a', 'root'), space('b', 'a')]
    expect(frames.map(one => rootOf(frames, one)?.id)).toEqual([undefined, 'root', 'root', 'root'])
    expect(rootOf(frames, undefined)).toBeNull()
  })

  it('shows z upwards, or y', () => {
    const at = (up: 'y' | 'z', point: Vec3) => cameraFor(camera([12, 7, 8]), up, SIZE).project(point)!
    expect(at('z', [0, 0, 1]).x).toBeCloseTo(300, 6)
    expect(at('z', [0, 0, 1]).y).toBeLessThan(290)
    expect(at('y', [0, 1, 0]).x).toBeCloseTo(300, 6)
    expect(at('y', [0, 1, 0]).y).toBeLessThan(290)
  })
})

describe('picking', () => {
  const root = space('root', null, { camera: camera([0, 0, 40]) })
  const pick = (frames: Frame[], point: Vec3, scenes: Record<string, Scene> = {}, look = root.camera) => {
    const all = spaceOf(frames, frames[0])
    const view = cameraFor(look, 'z', SIZE)
    const { x, y } = view.project(point)!
    return pickInSpace(all, scenes, view, [x, y] as Vec2).frame
  }

  it('needs a hit on the real floor of a skewed frame, and not only on the box around it', () => {
    // The floor goes from -3 to 3 along both vectors: a narrow parallelogram from [-12, -9] to [12, 9]
    const skewed = space('skewed', 'root', { basis: [[3, 2, 0], [1, 1, 0], [0, 0, 1]] })
    expect(pick([root, skewed], [8.5, 6, 0])).toBe('skewed')
    expect(pick([root, skewed], [0.5, 0.2, 0])).toBe('skewed')
    // In the box around it, but beside the parallelogram
    expect(pick([root, skewed], [-9, 6, 0])).toBe('root')
    expect(pick([root, skewed], [9, -6, 0])).toBe('root')
  })

  it('takes the nearest frame', () => {
    const low = space('low', 'root', { origin: [0, 0, -5] })
    const high = space('high', 'root', { origin: [0, 0, 5] })
    expect(pick([root, low, high], [1.5, 1.3, 5])).toBe('high')
    expect(pick([root, high, low], [1.5, 1.3, 5])).toBe('high')
    expect(pick([root, high, low], [1.5, 1.3, 5], {}, camera([0, 0, -40]))).toBe('low')
  })

  it('sees through a floor to what lies behind it, but not through its border', () => {
    const high = space('high', 'root', { origin: [0, 0, 5] })
    const scenes: Record<string, Scene> = {
      root: [{ type: 'mesh', source: 'plot_surface', positions: Float64Array.of(-9, -9, 0, 9, -9, 0, 0, 9, 0), normals: new Float64Array(9), triangles: Uint32Array.of(0, 1, 2), grid: true }],
    }
    expect(pick([root, high], [1.5, -1.3, 5], scenes)).toBe('root')
    expect(pick([root, high], [3, -1.3, 5], scenes)).toBe('high')
    expect(pick([root, high], [1.5, -1.3, 5])).toBe('high')
  })

  it('hits what a frame has drawn, in both projections', () => {
    const away = space('away', 'root', { origin: [8, 0, 0] })
    const scenes: Record<string, Scene> = {
      away: [
        { type: 'vector', start: [0, 0, 0], end: [-6, 6, 2], color: '#000000' },
        { type: 'points', points: Float64Array.of(-14, 5, 1), dimension: 3, color: '#000000', size: 6 },
        { type: 'curve', source: 'plot', points: Float64Array.of(-14, -5, -10, -5, -8, -8, -4, -8), dimension: 2, ends: Uint32Array.of(2, 4), color: '#000000' },
        { type: 'mesh', source: 'plot_surface', positions: Float64Array.of(-8, -3, 0, -6, -3, 0, -8, -1, 0), normals: new Float64Array(9), triangles: Uint32Array.of(0, 1, 2), grid: true },
        { type: 'arrows', points: Float64Array.of(-15, 9, 0, -13, 9, 0, -15, 7, 0, -13, 7, 0), dimension: 3, color: '#000000' },
        { type: 'determinant', vectors: [[-2, 9, 0], [-3, 9, 0], [0, 0, 1]], dimension: 3, determinant: 9, color: '#000000' },
      ],
    }
    for (const look of [camera([0, 0, 40]), camera([0, 0, 40], [0, 0, 0], true)]) {
      const hits = (x: number, y: number, z = 0) => pick([root, away], [x, y, z], scenes, look) === 'away'
      expect(hits(4, 4, 4 / 3)).toBe(true)
      expect(hits(4.5, 4.8, 1.5)).toBe(false)
      expect(hits(-6, 5, 1)).toBe(true)
      expect(hits(-6, 6, 1)).toBe(false)
      expect(hits(-4, -5)).toBe(true)
      // The gap between the two parts of the curve
      expect(hits(-1, -6.5)).toBe(false)
      expect(hits(0.4, -2.4)).toBe(true)
      expect([hits(-6, 7), hits(-6, 9), hits(-6, 8)]).toEqual([true, true, false])
      expect(hits(1.8, -1.2)).toBe(false)
      expect(hits(5.6, 9, 1)).toBe(true)
    }
  })
})

describe('what lies in a frame in the plane', () => {
  const graph = { type: 'curve', source: 'plot', points: Float64Array.of(-50, 0, 50, 0), dimension: 2, ends: Uint32Array.of(2), color: '#000000' } as const
  it('has everything with a place of its own, and not what goes on forever', () => {
    expect(contentOf([])).toEqual({ box: null, hasMore: false })
    expect(contentOf([graph])).toEqual({ box: null, hasMore: true })
    const cells: SceneObject = { type: 'cells', corner: [1, 2], size: [3, 4], columns: 1, rows: 1, colors: new Uint8Array(4) }
    const endless = { type: 'area', points: Float64Array.of(-1e5, 0, 1e5, 0, 0, 1), ends: Uint32Array.of(3), endless: true, color: '#000000' } as const
    const legend: SceneObject = { type: 'legend', title: '', entries: [] }
    expect(contentOf([cells, endless, legend])).toEqual({ box: { min: [1, 2], max: [4, 6] }, hasMore: true })
    expect(contentOf([cells, { ...graph, source: 'drawn' }])).toEqual({ box: { min: [-50, 0], max: [50, 6] }, hasMore: false })
  })
})

describe('the box around everything', () => {
  it('has all objects, and ignores a pole', () => {
    const root = space('root')
    const a = space('a', 'root', { origin: [10, 0, 0] })
    expect(boundsOf(spaceOf([root], root), {})).toBeNull()
    expect(boundsOf(spaceOf([root, a], root), {})).toEqual({ min: [7, -3, 0], max: [13, 3, 0] })
    const values = Array.from({ length: 400 }, (_, index) => [index / 100, 0, index === 77 ? 1e9 : (index % 5)]).flat()
    const scenes: Record<string, Scene> = {
      root: [{ type: 'points', points: Float64Array.from(values), dimension: 3, color: '#000000', size: 4 }, { type: 'vector', start: [0, 0], end: [-2, 5], color: '#000000' }],
    }
    expect(boundsOf(spaceOf([root], root), scenes)).toEqual({ min: [-2, 0, 0], max: [3.99, 5, 4] })
  })
})
