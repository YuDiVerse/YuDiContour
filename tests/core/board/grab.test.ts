import { describe, expect, it } from 'vitest'
import { distanceToSegment, objectAt, withHandleAt } from '../../../src/core/board/grab'
import type { Scene, SceneObject } from '../../../src/core/board/scene'
import type { Affine } from '../../../src/core/math/affine'
import type { Vec2 } from '../../../src/core/math/vec'

const toScreen: Affine<Vec2> = { origin: [0, 0], basis: [[50, 0], [0, -50]] }
const vector = (end: Vec2, start: Vec2 = [0, 0]): SceneObject => ({ type: 'vector', start, end, color: '#ff0000' })
const curve = (...points: number[]): SceneObject => ({ type: 'curve', source: 'plot', dimension: 2, points: Float64Array.from(points), ends: Uint32Array.of(points.length / 2), color: '#ff0000' })
const at = (scene: Scene, x: number, y: number, near = 7, box?: { min: Vec2; max: Vec2 }) => objectAt(scene, toScreen, [50 * x, -50 * y], near, () => box)

describe('what is under the pointer', () => {
  it('takes the tip, the start and the line of an arrow', () => {
    const scene = [vector([2, 1], [1, 0])]
    expect(at(scene, 2.05, 1)).toEqual({ index: 0, handle: { part: 'tip', index: 0 } })
    expect(at(scene, 1, 0.1)).toEqual({ index: 0, handle: { part: 'start', index: 0 } })
    expect(at(scene, 1.5, 0.5)).toEqual({ index: 0, handle: null })
    expect(at(scene, 1.5, 0.9)).toBeNull()
    // A finger reaches further
    expect(at(scene, 1.5, 0.9, 18)).not.toBeNull()
  })

  it('finds a large cloud with a click, but offers none of its points', () => {
    const cloud: SceneObject = { type: 'points', dimension: 2, points: Float64Array.from({ length: 5000 }, (_, index) => index / 100), size: 4, color: '#ff0000' }
    expect(at([cloud], 1.01, 1.01)).toEqual({ index: 0, handle: null })
    expect(at([cloud], 1, 3)).toBeNull()
    expect(objectAt([cloud], toScreen, [50, -50], 7, () => undefined, true)).toBeNull()
  })

  it('takes a point before the line that goes through it, and a line before the area below', () => {
    const area: SceneObject = { type: 'determinant', dimension: 2, vectors: [[2, 0], [0, 2]], determinant: 4, color: '#ff000080' }
    const points: SceneObject = { type: 'points', dimension: 2, points: Float64Array.of(5, 5, 1, 1), size: 7, color: '#ff0000' }
    const scene = [points, area, curve(0, 0, 1, 1, 2, 2)]
    expect(at(scene, 1, 1)).toEqual({ index: 0, handle: { part: 'point', index: 1 } })
    expect(at(scene, 0.5, 0.5)).toEqual({ index: 2, handle: null })
    expect(at(scene, 0.5, 1.5)).toEqual({ index: 1, handle: null })
    expect(at(scene, 2, 0)).toEqual({ index: 1, handle: { part: 'column', index: 0 } })
  })

  it('takes the one on top of two at the same place', () => {
    expect(at([vector([2, 1]), vector([2, 1])], 2, 1)?.index).toBe(1)
  })

  it('takes a text by its box, and a corner has no place', () => {
    const text = { type: 'text', text: 'A' } as const
    const box = { min: [0, -50], max: [50, 0] } as { min: Vec2; max: Vec2 }
    expect(at([{ ...text, position: [3, 3] }], 0.5, 0.5, 7, box)).toEqual({ index: 0, handle: { part: 'place', index: 0 } })
    expect(at([{ ...text, corner: 'top left' }], 0.5, 0.5, 7, box)).toEqual({ index: 0, handle: null })
    expect(at([{ ...text, position: [3, 3] }], 3, 3, 7, box)).toBeNull()
  })

  it('does not join two parts of a curve', () => {
    const broken: SceneObject = { ...curve(0, 0, 1, 0, 3, 0, 4, 0), ends: Uint32Array.of(2, 4) } as SceneObject
    expect(at([broken], 2, 0)).toBeNull()
    expect(at([broken], 3.5, 0)).not.toBeNull()
  })
})

it('measures from a point to a line between two others', () => {
  expect(distanceToSegment([1, 3], [0, 0], [2, 0])).toBe(3)
  expect(distanceToSegment([5, 4], [0, 0], [2, 0])).toBe(5)
  expect(distanceToSegment([3, 4], [0, 0], [0, 0])).toBe(5)
})

it('puts one point of an object somewhere else and leaves the object as it was', () => {
  const points: SceneObject = { type: 'points', dimension: 2, points: Float64Array.of(5, 5, 1, 1), size: 7, color: '#ff0000' }
  expect(withHandleAt(points, { part: 'point', index: 1 }, [7, 8])).toMatchObject({ points: Float64Array.of(5, 5, 7, 8) })
  expect(points.points).toEqual(Float64Array.of(5, 5, 1, 1))
  expect(withHandleAt(vector([1, 1]), { part: 'tip', index: 0 }, [4, 5])).toMatchObject({ start: [0, 0], end: [4, 5] })
})
