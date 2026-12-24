import { describe, expect, it } from 'vitest'
import type { SceneObject } from '../../../src/core/board/scene'
import { describeFrame, describeObject, listObjects } from '../../../src/core/code/describe'
import { readCall } from '../../../src/core/code/call'
import { newFrame } from '../../../src/core/board/create'

const color = '#ff0000'
const vector = (line?: number): SceneObject => ({ type: 'vector', start: [0, 0], end: [2, -3.5], color, line })
const curve = (source: 'plot' | 'plot_parametric' | 'plot_implicit', line?: number): SceneObject =>
  ({ type: 'curve', source, dimension: 2, points: new Float64Array([0, 0, 1, 1]), ends: new Uint32Array([2]), color, line })

describe('describeObject', () => {
  it('uses the numbers of the object, and the formula of the code', () => {
    expect(describeObject(vector()).title).toBe('Vector (2, −3.5)')
    expect(describeObject({ type: 'vector', start: [3, 4], end: [4, 6], color }).title).toBe('Vector (1, 2) from (3, 4)')
    expect(describeObject(curve('plot'), readCall("plot('a*x**2', -5, 2*np.pi)"))).toEqual({ title: 'y = a·x²', detail: 'x from −5 to 2π' })
    expect(describeObject(curve('plot_parametric'), readCall("plot_parametric('cos(t)', 'sin(t)', 0, 1)")).title).toBe('Path (cos(t), sin(t))')
    expect(describeObject(curve('plot_implicit'), readCall("plot_implicit('x**2 - 4', -5, 5, -5, 5)")).title).toBe('x² − 4 = 0')
    expect(describeObject(curve('plot'), readCall('plot(f, 0, 1)')).title).toBe('y = f(x)')
    expect(describeObject(curve('plot'), readCall('plot(lambda x: x, 0, 1)'))).toEqual({ title: 'Function', detail: 'x from 0 to 1' })
    expect(describeObject({ type: 'determinant', dimension: 2, vectors: [[2, 0], [1, 1]], determinant: 2, color })).toEqual({ title: 'Area of (2, 0) and (1, 1)', detail: 'Determinant 2' })
    expect(describeObject({ type: 'points', dimension: 2, points: new Float64Array([1, 2, 3, 4]), size: 7, color }).title).toBe('2 points')
  })
})

describe('listObjects', () => {
  it('puts the objects of a loop together, and knows which line draws only one', () => {
    const code = 'draw([2, -3.5])\nfor i in range(2):\n    draw([i, 1])\nif True:\n    draw([1, 1])\nplot("x", 0, 1); draw([0, 1])'
    const list = listObjects([vector(1), vector(3), curve('plot', 6), vector(3), vector(5), vector(6)], code)
    expect(list.map(({ title, line, isAlone }) => [title, line, isAlone])).toEqual([
      ['Vector (2, −3.5)', 1, true], ['2 vectors', 3, false], ['Function', 6, false], ['Vector (2, −3.5)', 5, false], ['Vector (2, −3.5)', 6, false],
    ])
  })

  it('takes the objects of one call that belong together as one, with what it says about them', () => {
    const about = (text: string, one: SceneObject): SceneObject => ({ ...one, about: text })
    const code = "plot_tangent('x', 1)\nfor t in range(2):\n    draw_line([0, t], [1, 0])"
    const list = listObjects([about('Tangent', curve('plot', 1)), about('Tangent', vector(1)), about('Line A', vector(3)), about('Line B', vector(3))], code)
    expect(list.map(({ title, line, isAlone }) => [title, line, isAlone])).toEqual([['Tangent', 1, true], ['Line A', 3, false], ['Line B', 3, false]])
  })

  it('does not trust the lines of code that has changed', () => {
    expect(listObjects([vector(1)], null)[0].line).toBeNull()
  })
})

it('describes a frame in a sentence', () => {
  const frame = newFrame({ id: 'a', name: 'Waves', parentId: null, mode: '2d', origin: [0, 0, 0], bounds: { x: 0, y: 0, width: 1, height: 1 } })
  expect(describeFrame(frame, [])).toBe('Waves, 2D. Empty')
  expect(describeFrame(frame, listObjects(Array.from({ length: 7 }, () => vector()), null))).toMatch(/^Waves, 2D\. Vector \(2, −3\.5\); .*; and 2 more$/)
})
