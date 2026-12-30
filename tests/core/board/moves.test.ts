import { describe, expect, it } from 'vitest'
import type { Handle } from '../../../src/core/board/grab'
import { startMove } from '../../../src/core/board/moves'
import type { SceneObject } from '../../../src/core/board/scene'
import type { Coordinates, Parameter } from '../../../src/core/board/schema'
import { movableAt } from '../../../src/core/code/movable'
import type { Vec } from '../../../src/core/math/vec'

const slider = (name: string, value: number, parts: Partial<Parameter> = {}): Parameter => ({ name, value, min: -5, max: 5, step: 0.5, ...parts })
const arrow = (start: Vec, end: Vec): SceneObject => ({ type: 'vector', start, end, color: '#ff0000' })
const TIP: Handle = { part: 'tip', index: 0 }
const START: Handle = { part: 'start', index: 0 }

function moveOf(code: string, object: SceneObject, handle: Handle | null, parameters: Parameter[] = [], coordinates?: Coordinates) {
  const movable = movableAt(code, 1, object.type, parameters.map(({ name }) => name))
  if ('why' in movable) throw new Error(movable.why)
  return startMove({ code, parameters, coordinates, object, movable, handle })
}

describe('moving a vector', () => {
  it('changes its numbers with the tip, which count from the start', () => {
    const move = moveOf('draw([2, 1], start=[1, 1])', arrow([1, 1], [3, 2]), TIP)!
    expect(move.at).toEqual([3, 2])
    expect(move.to([5, 0])).toMatchObject({ at: [5, 0], code: 'draw([4, -1], start=[1, 1])', object: { start: [1, 1], end: [5, 0] }, movesSliders: false })
  })

  it('moves all of it with the start or the line, and writes a start when there is none', () => {
    for (const handle of [START, null]) {
      expect(moveOf('draw([2, 1])', arrow([0, 0], [2, 1]), handle)!.to([1, -1])).toMatchObject({ code: 'draw([2, 1], start=[1, -1])', object: { start: [1, -1], end: [3, 0] } })
    }
  })

  it('moves a slider on its steps and within its range', () => {
    const move = moveOf('draw([a, 1])', arrow([0, 0], [2, 1]), TIP, [slider('a', 2)])!
    expect(move.to([3.2, 4])).toMatchObject({ at: [3, 4], code: 'draw([a, 4])', sliders: [{ value: 3 }], movesSliders: true, object: { end: [3, 4] } })
    expect(move.to([99, 1])).toMatchObject({ at: [5, 1], code: 'draw([a, 1])', sliders: [{ value: 5 }] })
    expect(move.to([2, 1])).toMatchObject({ code: 'draw([a, 1])', movesSliders: false })
  })

  it('leaves the numbers that do not move as they are written', () => {
    expect(moveOf('draw([1, 1/3])', arrow([0, 0], [1, 1 / 3]), TIP)!.to([2, 1 / 3]).code).toBe('draw([2, 1/3])')
    expect(moveOf('draw([1, 1, np.pi/4])', arrow([0, 0, 0], [1, 1, Math.PI / 4]), TIP)!.to([3, 2, Math.PI / 4]).code).toBe('draw([3, 2, np.pi/4])')
  })

  it('takes a tip that Python calculates along with the start', () => {
    expect(moveOf('draw([f(1), f(2)], start=[1, 2])', arrow([1, 2], [2, 2]), START)!.to([3, 2])).toMatchObject({ code: 'draw([f(1), f(2)], start=[3, 2])', object: { start: [3, 2], end: [4, 2] } })
  })

  it('does not run away from the pointer when the start has the same slider', () => {
    expect(moveOf('draw([a, 1], start=[a, 0])', arrow([2, 0], [4, 1]), TIP, [slider('a', 2)])!.to([5, 1])).toMatchObject({ at: [5, 1], sliders: [{ value: 2.5 }], object: { start: [2.5, 0], end: [5, 1] } })
  })

  it('moves no point when fewer are drawn than the list has', () => {
    const points: SceneObject = { type: 'points', dimension: 2, points: Float64Array.of(1, 10, 2, 100), size: 9, color: '#ff0000' }
    expect(moveOf('draw_points([[1, -1], [1, 10], [2, 100]])', points, { part: 'point', index: 1 })).toBeNull()
    expect(moveOf('draw_points([[1, 10], [2, 100]])', points, { part: 'point', index: 1 })!.to([3, 100]).code).toBe('draw_points([[1, 10], [3, 100]])')
  })

  it('follows a slider that is in two places', () => {
    // The start is [a, 0] and the tip [a + a, 1]
    const move = moveOf('draw([a, 1], start=[a, 0])', arrow([2, 0], [4, 1]), START, [slider('a', 2)])!
    expect(move.to([3, 2])).toMatchObject({ code: 'draw([a, 1], start=[a, 2])', object: { start: [3, 2], end: [6, 3] } })
    expect(moveOf('draw([a, a])', arrow([0, 0], [2, 2]), TIP, [slider('a', 2)])!.to([3, 4])).toMatchObject({ at: [3.5, 3.5], sliders: [{ value: 3.5 }] })
  })

  it('stays on the coordinate that the code calculates', () => {
    const move = moveOf('draw([2*b, 1])', arrow([0, 0], [6, 1]), TIP)!
    expect(move.at).toEqual([6, 1])
    expect(move.to([1, 3])).toMatchObject({ at: [6, 3], code: 'draw([2*b, 3])', object: { end: [6, 3] } })
  })

  it('leaves the picture to Python when a slider changes something that is calculated', () => {
    expect(moveOf('draw([2*a, a])', arrow([0, 0], [4, 2]), TIP, [slider('a', 2)])!.to([4, 3]).object).toBeNull()
  })
})

it('writes angles with π in a polar frame, near the angle before', () => {
  // [2, π/4] is at [√2, √2]
  const polar: Coordinates = { type: 'polar' }
  const move = moveOf('draw([2, np.pi/4])', arrow([0, 0], [Math.SQRT2, Math.SQRT2]), TIP, [], polar)!
  const step = move.to([3, Math.PI / 2])
  expect(step.code).toBe('draw([3, np.pi/2])')
  expect((step.object as { end: number[] }).end[0]).toBeCloseTo(0, 9)
  expect((step.object as { end: number[] }).end[1]).toBeCloseTo(3, 9)
  // The picture gives angles from −π to π, and the code can have others
  expect(moveOf('draw([2, 2*np.pi])', arrow([0, 0], [2, 0]), TIP, [], polar)!.to([2, Math.PI / 6]).code).toBe('draw([2, 13*np.pi/6])')
})

it('moves a point, a column and a text', () => {
  const points: SceneObject = { type: 'points', dimension: 2, points: Float64Array.of(1, 2, 3, 1), size: 7, color: '#ff0000' }
  expect(moveOf('draw_points([[1, 2], [3, 1]])', points, { part: 'point', index: 1 })!.to([0, 0])).toMatchObject({ code: 'draw_points([[1, 2], [0, 0]])', object: { points: Float64Array.of(1, 2, 0, 0) } })
  // Nobody can say which of them the whole would be
  expect(moveOf('draw_points([[1, 2], [3, 1]])', points, null)).toBeNull()
  const area: SceneObject = { type: 'determinant', dimension: 2, vectors: [[2, 0], [1, 1]], determinant: 2, color: '#ff000080' }
  expect(moveOf('fill_determinant([[2, 1], [0, 1]])', area, { part: 'column', index: 1 })!.to([5, 6])).toMatchObject({ code: 'fill_determinant([[2, 5], [0, 6]])', object: { vectors: [[2, 0], [5, 6]] } })
  const text: SceneObject = { type: 'text', text: 'A', position: [1, 1] }
  expect(moveOf("show_text('A', [1, 1])", text, { part: 'place', index: 0 })!.to([2, 2])).toMatchObject({ code: "show_text('A', [2, 2])", object: { position: [2, 2] } })
})
