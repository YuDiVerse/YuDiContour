import { expect, it } from 'vitest'
import type { FilmData } from '../../../src/core/board/film'
import type { Scene } from '../../../src/core/board/scene'
import type { State } from '../../../src/core/board/timeline'
import { tellStep } from '../../../src/core/code/steps'
import { enlargedBy, movedBy, STAYS, turned } from '../../../src/core/math/place'

const way = { from: 0, ease: 'smooth' } as const
const scene: Scene = [
  { type: 'vector', start: [0, 0], end: [2, 1], color: '#ff0000', line: 1 },
  { type: 'vector', start: [0, 0], end: [1, 3], color: '#ff0000', line: 1 },
  { type: 'curve', source: 'plot', dimension: 2, color: '#ff0000', points: Float64Array.of(0, 0, 1, 1), ends: Uint32Array.of(2), line: 2 },
  { type: 'curve', source: 'plot', dimension: 2, color: '#ff0000', points: Float64Array.of(0, 0, 1, 1), ends: Uint32Array.of(2), line: 3 },
]
const code = "v = draw([2, 1])\np = plot('tan(x)', -5, 5)\nplay(p.to(plot('sin(x)', -5, 5)), time=2)"
const step = { from: 0, to: 2 }
const told = (...tracks: State[][]) => tellStep({ scene, timeline: { length: 4, steps: [step], tracks } } satisfies FilmData, step, code, { mode: '2d' })

it('says what each kind of change does', () => {
  const to = (state: Partial<State>) => told([{ at: 0, object: 0 }, { at: 2, object: 0, way, ...state }])
  const [axis, center, still] = [[0, 0, 1], [0, 0, 0], [0, 0, 0]] as [number, number, number][]
  expect(to({ place: movedBy([1, -2, 0], STAYS) })).toBe('Vector (2, 1) moves by (1, −2)')
  expect(to({ place: turned(Math.PI / 2, axis, center), way: { ...way, turn: { angle: Math.PI / 2, axis, center, by: still } } })).toBe('Vector (2, 1) turns by 90°')
  expect(to({ place: enlargedBy(2, [5, 5, 0]), color: '#00ff00' })).toBe('Vector (2, 1) gets 2 times as large and changes its colour')
  expect(to({ place: enlargedBy(0.5, center) })).toBe('Vector (2, 1) shrinks to 50%')
  expect(to({ opacity: 0.3 })).toBe('Vector (2, 1) fades')
  expect(to({ opacity: 0 })).toBe('Vector (2, 1) disappears')
  expect(to({ object: 1 })).toBe('Vector (2, 1) becomes Vector (1, 3)')
  expect(told([{ at: 0, object: 0, opacity: 0 }, { at: 2, object: 0, way }])).toBe('Vector (2, 1) appears')
  expect(told([{ at: 0, object: 0, opacity: 0 }, { at: 2, object: 0, way: { ...way, isWritten: true } }])).toBe('Vector (2, 1) is written')
  const marks = [{ part: 'b^2', color: '#ff0000', box: '#00ff00' }]
  expect(to({ marks })).toBe('Vector (2, 1) colours b^2 and shows a frame around b^2')
  expect(told([{ at: 0, object: 0, marks }, { at: 2, object: 0, way, marks: [{ part: 'b^2', color: '#ff0000' }] }])).toBe('Vector (2, 1) takes the frame from b^2')
})

it('knows the formulas of drawings that have a name, or that others turn into', () => {
  expect(told([{ at: 0, object: 2 }, { at: 2, object: 3, way }])).toBe('y = tan(x) becomes y = sin(x)')
})

it('leaves out what happens at another time, and does not read a long list', () => {
  expect(told([{ at: 0, object: 0 }, { at: 4, object: 1, way: { ...way, from: 2 } }])).toBe('Nothing changes')
  const many = Array.from({ length: 8 }, (): State[] => [{ at: 0, object: 0 }, { at: 2, object: 1, way }])
  expect(told(...many)).toMatch(/\. And 3 more$/)
})
