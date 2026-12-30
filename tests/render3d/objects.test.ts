import { describe, expect, it } from 'vitest'
import type { Material, Mesh as ThreeMesh, Object3D } from 'three'
import type { Scene } from '../../src/core/board/scene'
import { spaceOf } from '../../src/core/board/space'
import { apply, type Affine } from '../../src/core/math/affine'
import { dot, type Vec3 } from '../../src/core/math/vec'
import { Glass, matrixOf, ORDER, sceneObjects } from '../../src/render3d/objects'
import { frame } from '../core/board/helpers'
import { randomVec, seededRandom } from '../core/math/helpers'

const COLOURS = { heights: ['#000000', '#ffffff'] }
const NONE: Affine<Vec3> = { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }
const attribute = (object: Object3D, name: string) => (object as ThreeMesh).geometry.getAttribute(name)

describe('transparent triangles', () => {
  it('are painted from far to near, for every direction', () => {
    const random = seededRandom(5)
    const count = 500
    const areas = [0, 1].map(which => ({
      toWorld: which ? { origin: [3, 0, 1], basis: [[1, 1, 0], [0, 2, 0], [0, 0, 1]] } as Affine<Vec3> : NONE,
      positions: Float64Array.from({ length: 9 * count }, () => 10 * random()), normals: new Float64Array(9 * count).fill(1),
      triangles: Uint32Array.from({ length: 3 * count }, (_, index) => index), colours: new Uint8Array(12 * count), levels: new Float32Array(3 * count),
    }))
    const glass = new Glass(areas)
    const points = attribute(glass.object, 'position')
    for (let turn = 0; turn < 10; turn++) {
      const back = randomVec<Vec3>(random, 3, 1)
      glass.sort(back)
      const index = glass.object.geometry.getIndex()!
      const depths = Array.from({ length: 2 * count }, (_, triangle) => [0, 1, 2].reduce((sum, corner) => {
        const at = index.getX(3 * triangle + corner)
        return sum + dot([points.getX(at), points.getY(at), points.getZ(at)], back) / 3
      }, 0))
      depths.slice(1).forEach((depth, at) => expect(depth).toBeGreaterThan(depths[at] - 0.001))
      // All of them are still there
      expect(new Set(index.array).size).toBe(6 * count)
    }
  })
})

describe('the objects of a scene', () => {
  const points = (object: Object3D, name: string) => {
    const values = attribute(object, name)
    return Array.from({ length: values.count }, (_, at) => [values.getX(at), values.getY(at), values.getZ(at)] as Vec3)
  }
  const placed = (object: Object3D, point: Vec3) => {
    const e = object.matrix.elements
    return [0, 1, 2].map(row => e[row] * point[0] + e[4 + row] * point[1] + e[8 + row] * point[2] + e[12 + row]) as Vec3
  }

  it('lie where the frame puts them, also far from zero', () => {
    const root = frame('root', null, { mode: '3d' })
    const inner = frame('inner', 'root', { mode: '3d', origin: [1, 2, 3], basis: [[1, 1, 0], [0, 1, 0], [0, 0, 2]] })
    const { toWorld } = spaceOf([root, inner], root)[1]
    const corners: Vec3[] = [[1e7, 0, 0], [1e7 + 0.25, 0, 0], [1e7, 0.5, 0]]
    const scene: Scene = [{ type: 'mesh', source: 'plot_surface', positions: Float64Array.from(corners.flat()), normals: new Float64Array(9), triangles: Uint32Array.of(0, 1, 2), color: '#ff0000', grid: false }]
    const { objects: [mesh], glass } = sceneObjects(scene, toWorld, COLOURS)
    expect(glass).toEqual([])
    points(mesh, 'position').forEach((point, index) => placed(mesh, point).forEach((value, axis) => expect(value).toBeCloseTo(apply(toWorld, corners[index])[axis], 6)))
    expect([...attribute(mesh, 'colour').array.slice(0, 4)]).toEqual([255, 0, 0, 255])
  })

  it('keep their digits beside a value that is far away', () => {
    const count = 441
    const positions = Float64Array.from({ length: 3 * count }, (_, at) => {
      const [x, y] = [Math.floor(at / 3 / 21) / 2 - 5, (Math.floor(at / 3) % 21) / 2 - 5]
      return [x, y, Math.exp(x * y)][at % 3]
    })
    const vector = (end: Vec3) => ({ type: 'vector', start: [0, 0, 0] as Vec3, end, color: '#ff0000' }) as const
    const { objects } = sceneObjects([
      { type: 'mesh', source: 'plot_surface', positions, normals: new Float64Array(3 * count), triangles: Uint32Array.of(0, 1, 2), grid: false },
      vector([1e8, 0, 0]), vector([1, 1, 1]),
    ], NONE, COLOURS)
    const at = (index: number) => Array.from(positions.subarray(3 * index, 3 * index + 3)) as Vec3
    points(objects[0], 'position').forEach((point, index) => {
      if (at(index)[2] < 10) placed(objects[0], point).forEach((value, axis) => expect(value).toBeCloseTo(at(index)[axis], 4))
    })
    placed(objects[1], points(objects[1], 'end')[1]).forEach(value => expect(value).toBeCloseTo(1, 6))
  })

  it('leave a gap between the parts of a curve', () => {
    const scene: Scene = [
      { type: 'curve', source: 'plot', points: Float64Array.of(0, 0, 1, 0, 5, 5, 6, 5, 7, 5), dimension: 2, ends: Uint32Array.of(2, 5), color: '#00ff00' },
      { type: 'curve', source: 'plot_parametric', points: Float64Array.of(0, 0, 1, 0, 0, 2), dimension: 3, ends: Uint32Array.of(2), color: '#0000ff' },
    ]
    const { objects: [lines] } = sceneObjects(scene, NONE, COLOURS)
    const colours = attribute(lines, 'colour')
    const opacity = Array.from({ length: colours.count }, (_, at) => colours.getW(at))
    expect(opacity).toEqual([1, 0, 1, 1, 0, 1])
  })

  it('share no transparent and opaque areas, and draw a vector without a length as a point', () => {
    const scene: Scene = [
      { type: 'determinant', vectors: [[1, 0], [0, 1]], dimension: 2, determinant: 1, color: '#ff000040' },
      { type: 'vector', start: [1, 1, 1], end: [1, 1, 1], color: '#ff0000' },
    ]
    const { objects, glass } = sceneObjects(scene, NONE, COLOURS)
    expect(glass).toHaveLength(1)
    expect(objects.map(({ type }) => type)).toEqual(['Mesh', 'Points'])
  })

  it('paint transparent lines and arrows once, after everything else, and points that hide nothing', () => {
    const scene: Scene = ['#ff0000', '#ff000040'].flatMap((color): Scene => [
      { type: 'curve', source: 'plot', dimension: 2, points: Float64Array.of(0, 0, 1, 1, 2, 0), ends: Uint32Array.of(3), color },
      { type: 'vector', start: [0, 0, 0], end: [1, 1, 1], color },
      { type: 'points', dimension: 2, points: Float64Array.of(0, 0), size: 5, color },
    ])
    const { objects } = sceneObjects(scene, NONE, COLOURS)
    const about = objects.map(one => {
      const { colorWrite, depthWrite, stencilWrite } = (one as ThreeMesh).material as Material
      return [one.renderOrder, colorWrite, depthWrite, stencilWrite]
    })
    const [solid, first, second] = [[true, true, false], [false, true, false], [true, false, true]]
    expect(about).toEqual([[ORDER.lines, ...solid], [ORDER.clear, ...first], [ORDER.clear, ...second], [ORDER.arrows, ...solid], [ORDER.clear, ...first], [ORDER.clear, ...second],
      [ORDER.points, ...solid], [ORDER.clear, true, false, false]])
  })

  it('draw all arrows of a frame together, and leave out those without a direction', () => {
    const scene: Scene = [
      { type: 'arrows', dimension: 2, points: Float64Array.of(0, 0, 1, 0, 3, 3, 3, 3), color: '#ff0000' },
      { type: 'arrows', dimension: 3, points: Float64Array.of(0, 0, 0, 1, 2, 3), color: '#00ff00' },
      { type: 'vector', start: [0, 0, 0], end: [1, 1, 1], color: '#0000ff' },
    ]
    const { objects: [arrows, ...rest] } = sceneObjects(scene, NONE, COLOURS)
    expect(rest).toEqual([])
    expect(points(arrows, 'end').map(end => placed(arrows, end))).toEqual([[1, 1, 1], [1, 0, 0], [1, 2, 3]])
  })

  it('use the matrix of the transform', () => {
    const lies: Affine<Vec3> = { origin: [1, 2, 3], basis: [[4, 5, 6], [7, 8, 9], [10, 11, 13]] }
    expect(matrixOf(lies).toArray()).toEqual([4, 5, 6, 0, 7, 8, 9, 0, 10, 11, 13, 0, 1, 2, 3, 1])
  })
})
