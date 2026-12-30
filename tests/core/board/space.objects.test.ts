import { describe, expect, it } from 'vitest'
import { dropLines } from '../../../src/core/board/drop'
import { objectInSpace } from '../../../src/core/board/grab'
import { groundInSpace, placeOf } from '../../../src/core/board/ground'
import type { Scene, SceneObject } from '../../../src/core/board/scene'
import type { Coordinates } from '../../../src/core/board/schema'
import { snapped, type SnapOrder } from '../../../src/core/board/snap'
import { cameraFor, type SpaceFrame } from '../../../src/core/board/space'
import { apply, type Affine } from '../../../src/core/math/affine'
import type { Vec2, Vec3 } from '../../../src/core/math/vec'
import { newFrame } from '../../../src/core/board/create'

/** Objects of a 3D frame under the pointer, and the way from the pointer to their numbers. */

const SIZE = { width: 600, height: 600 }
const PLAIN: Affine<Vec3> = { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }
/** Inside another frame, with skewed base vectors that are not one unit long. */
const NESTED: Affine<Vec3> = { origin: [1, -1, 0.5], basis: [[2, 0.5, 0], [0, 1, 0.3], [0.2, 0, 1.5]] }
const camera = cameraFor({ position: [12, 7, 8], target: [0, 0, 0] }, 'z', SIZE)
const corner: Vec2 = [40, 20]
const sight = (toWorld: Affine<Vec3>) => ({ toWorld, camera, corner })
const seen = (toWorld: Affine<Vec3>, place: Vec3): Vec2 => {
  const { x, y } = camera.project(apply(toWorld, place))!
  return [x + corner[0], y + corner[1]]
}

describe('the ground in space', () => {
  it('finds the place in the plane of the floor through a point, and keeps the height exactly', () => {
    for (const toWorld of [PLAIN, NESTED]) {
      const ground = groundInSpace(undefined, sight(toWorld), [1, 1, 0.7], false)!
      const at = ground.at(seen(toWorld, [2.5, -1.25, 0.7]))!
      expect(at[0]).toBeCloseTo(2.5, 9)
      expect(at[1]).toBeCloseTo(-1.25, 9)
      expect(at[2]).toBe(0.7)
      expect(ground.screenOf([2.5, -1.25, 0.7])[0]).toBeCloseTo(seen(toWorld, [2.5, -1.25, 0.7])[0], 9)
    }
  })

  it('knows which places are in reach, also when their three numbers all change', () => {
    const spherical: Coordinates = { type: 'spherical' }
    // One unit above the floor of a sphere with the radius 2, and the same height further out
    const height = (r: number, above: number) => [r, 0.3, Math.acos(above / r)]
    const floor = groundInSpace(spherical, sight(PLAIN), height(2, 1), false)!
    expect([floor.has(height(3, 1)), floor.has(height(3, 2))]).toEqual([true, false])
    const up = groundInSpace(spherical, sight(PLAIN), [2, 0.3, Math.PI / 2], true)!
    expect([up.has([Math.hypot(2, 1), 0.3, Math.atan2(2, 1)]), up.has([3, 0.3, Math.PI / 2])]).toEqual([true, false])
  })

  it('goes up and down from a point, and keeps the other numbers exactly', () => {
    for (const toWorld of [PLAIN, NESTED]) {
      const at = groundInSpace(undefined, sight(toWorld), [1.1, 0.9, 0], true)!.at(seen(toWorld, [1.1, 0.9, 2.25]))!
      expect(at.slice(0, 2)).toEqual([1.1, 0.9])
      expect(at[2]).toBeCloseTo(2.25, 9)
    }
  })

  it('has the coordinates of the frame', () => {
    const cylindrical: Coordinates = { type: 'cylindrical' }
    const spherical: Coordinates = { type: 'spherical' }
    const floor = groundInSpace(cylindrical, sight(PLAIN), [2, 0, 1], false)!
    // (0, 3) is r = 3 and θ = 90°
    const [r, angle, z] = floor.at(seen(PLAIN, [0, 3, 1]))!
    expect([r, angle, z].map(value => Number(value.toFixed(9)))).toEqual([3, Number((Math.PI / 2).toFixed(9)), 1])
    // Right above the point (1, 0, 0) at the height 1 it is 45° from the axis
    const [far, around, down] = groundInSpace(spherical, sight(PLAIN), [1, 0, Math.PI / 2], true)!.at(seen(PLAIN, [1, 0, 1]))!
    expect(far).toBeCloseTo(Math.SQRT2, 9)
    expect(around).toBe(0)
    expect(down).toBeCloseTo(Math.PI / 4, 9)
    // Two numbers lie on the floor
    expect(placeOf(spherical, [2, 0])).toEqual([2, 0, expect.closeTo(0, 12)])
  })

  it('has no place where the floor is seen from the side, or above the horizon', () => {
    const flat = cameraFor({ position: [12, 0, 0.1], target: [0, 0, 0] }, 'z', SIZE)
    expect(groundInSpace(undefined, { toWorld: PLAIN, camera: flat, corner }, [0, 0, 0], false)!.at([340, 320])).toBeNull()
    expect(groundInSpace(undefined, { toWorld: { ...PLAIN, basis: [[1, 0, 0], [2, 0, 0], [0, 0, 1]] }, camera, corner }, [0, 0, 0], false)).toBeNull()
  })

  it('snaps in the plane, and to another point only at the same height', () => {
    const ground = groundInSpace(undefined, sight(PLAIN), [0, 0, 1], false)!
    const order: SnapOrder = { ground, gridStep: 1, angleUnit: 'pi', others: [] }
    expect(snapped(seen(PLAIN, [2.1, 0.9, 1]), order)).toEqual([2, 1, 1])
    expect(snapped(seen(PLAIN, [2.1, 0.9, 1]), { ...order, others: [[2.12, 0.88, 0]] })).toEqual([2, 1, 1])
    expect(snapped(seen(PLAIN, [2.1, 0.9, 1]), { ...order, others: [[2.12, 0.88, 1]] })).toEqual([2.12, 0.88, 1])
  })
})

describe('taking hold of an object in space', () => {
  const vector = (end: Vec3, start: Vec3 = [0, 0, 0]): SceneObject => ({ type: 'vector', start, end, color: '#ff0000', line: 1 })
  const space: SpaceFrame[] = [{ frame: newFrame({ id: 'a', mode: '3d', parentId: null, origin: [0, 0, 0], bounds: { x: 0, y: 0, width: 1, height: 1 } }), parent: null, toWorld: PLAIN, still: null, zoom: 1 }]
  const at = (scene: Scene, place: Vec3, onlyHandles = false) => {
    const { x, y } = camera.project(place)!
    return objectInSpace(space, { a: scene }, camera, [x, y], 7, () => undefined, onlyHandles)?.grabbed ?? null
  }
  /** A square that stands between the camera and the origin. */
  const wall = (color?: string): SceneObject => ({
    type: 'mesh', source: 'drawn', grid: false, color, line: 2, normals: new Float64Array(12), triangles: Uint32Array.of(0, 1, 2, 0, 2, 3),
    positions: Float64Array.of(4, -9, -9, 4, 9, -9, 4, 9, 9, 4, -9, 9),
  })

  it('finds the tip, the line and nothing', () => {
    expect(at([vector([2, 1, 3])], [2, 1, 3])).toEqual({ index: 0, handle: { part: 'tip', index: 0 } })
    expect(at([vector([2, 1, 3])], [1, 0.5, 1.5])).toEqual({ index: 0, handle: null })
    expect(at([vector([2, 1, 3])], [-2, 2, 0])).toBeNull()
  })

  it('takes the nearer one of two tips on the same place of the screen', () => {
    // Both lie on the line to the camera
    expect(at([vector([6, 3.5, 4]), vector([1.2, 0.7, 0.8])], [6, 3.5, 4])?.index).toBe(0)
    expect(at([vector([1.2, 0.7, 0.8]), vector([6, 3.5, 4])], [6, 3.5, 4])?.index).toBe(1)
  })

  it('takes nothing behind a surface, but through a clear one', () => {
    expect(at([vector([1, 1, 1]), wall()], [1, 1, 1])).toBeNull()
    expect(at([vector([1, 1, 1]), wall('#ff0000')], [1, 1, 1])).toBeNull()
    expect(at([vector([1, 1, 1]), wall('#ff000080')], [1, 1, 1])?.index).toBe(0)
    expect(at([vector([4, 1, 1]), wall()], [4, 1, 1])?.index).toBe(0)
  })
})

describe('the lines down to the floor', () => {
  it('go from both ends of an arrow, with its shadow between them', () => {
    const [lines, dots] = dropLines({ type: 'vector', start: [0, 0, 0], end: [2, 1, 3], color: '#ff0000' }, null)
    expect(lines).toMatchObject({ type: 'curve', points: Float64Array.of(2, 1, 3, 2, 1, 0, 0, 0, 0, 2, 1, 0), ends: Uint32Array.of(2, 4) })
    expect(dots).toMatchObject({ points: Float64Array.of(2, 1, 0) })
  })

  it('are not there for what lies on the floor', () => {
    expect(dropLines({ type: 'vector', start: [0, 0], end: [2, 1], color: '#ff0000' }, null)).toEqual([])
  })
})
