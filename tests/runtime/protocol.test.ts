import { describe, expect, it } from 'vitest'
import { readReply, readRequest } from '../../src/runtime/protocol'

/** The worker runs code of strangers, so every message from there can be made up. */

const curve = { type: 'curve', source: 'plot', dimension: 2, color: '#ff0000', points: Float64Array.of(0, 0, 1, 1, 2, 2), ends: Uint32Array.of(2, 3) }
const mesh = {
  type: 'mesh', source: 'plot_surface', color: '#ff0000', positions: new Float64Array(9), normals: new Float64Array(9), triangles: Uint32Array.of(0, 1, 2), grid: true,
}
const vector = { type: 'vector', color: '#ff000080', start: [0, 0], end: [1, 2] }
const arrows = { type: 'arrows', dimension: 2, color: '#ff0000', points: Float64Array.of(0, 0, 1, 1), about: 'Field' }
const area = { type: 'area', color: '#ff0000', points: Float64Array.of(0, 0, 1, 0, 0, 1), ends: Uint32Array.of(3) }
const grid = { type: 'grid', dimension: 2, points: Float64Array.of(0, 0, 1, 0), ends: Uint32Array.of(2), axes: Uint8Array.of(1), labels: [{ text: '1', at: [0, 0], axis: 1 }] }
const determinant = { type: 'determinant', color: '#ff0000', dimension: 2, vectors: [[1, 0], [0, 1]], determinant: 1 }
const formula = { type: 'formula', color: '#ff0000', formula: 'x', position: [0, 0, 0], size: 12 }
const result = (scene: unknown, parts = {}) => ({ type: 'result', id: 1, scene, warnings: [], output: '', error: null, rounds: 1, ...parts })

describe('messages from the worker', () => {
  it.each([
    ['progress', { type: 'progress', step: 1, of: 3, text: 'x' }],
    ['ready', { type: 'ready' }],
    ['a scene with everything', result([curve, mesh, { ...mesh, color: undefined }, vector, { ...vector, line: 3 }, determinant, formula, arrows, area, grid, { ...mesh, source: 'drawn', about: '' }])],
    ['an error', result([], { error: { message: 'x', line: null, details: '' } })],
    ['what a run left', result([], { names: [{ name: 'a', about: 'array, 3 × 2', like: { type: 'ndarray', shape: [3, 2] } }, { name: 'sp', about: 'module sympy', members: ['diff()'] }] })],
    ['an answer for the editor', { type: 'helped', id: 1, answer: null }],
    ['the coordinates of a place', { type: 'located', id: 1, answers: [[1, 2], [3, 4]] }],
    ['a new grid', { type: 'sampled', id: 1, objects: [{ index: 0, object: grid }], warnings: [] }],
    ['new curves', { type: 'sampled', id: 1, objects: [{ index: 0, object: curve }], warnings: [] }],
  ])('accepts %s', (_, message) => expect(readReply(message)).toBe(message))

  it.each([
    ['nothing', null],
    ['a text', 'ready'],
    ['an unknown type', { type: 'navigate', url: 'https://example.com' }],
    ['a run without a number', { type: 'running' }],
    ['a scene that is no list', result({ length: 1 })],
    ['too many objects', result(Array(2001).fill(vector))],
    ['too many points', result([{ ...curve, points: new Float64Array(1_000_002), ends: Uint32Array.of(500_001) }])],
    ['an unknown object', result([{ type: 'html', color: '#ff0000', html: '<img onerror=alert(1)>' }])],
    ['a colour that is something else', result([{ ...vector, color: 'url(https://example.com/x)' }])],
    ['an arrow without an end', result([{ ...arrows, points: Float64Array.of(0, 0, 1, 1, 2, 2) }])],
    ['an area with a corner that is not there', result([{ ...area, ends: Uint32Array.of(4) }])],
    ['an area that is not finite', result([{ ...area, points: Float64Array.of(0, 0, Infinity, 0, 0, 1) }])],
    ['a surface from somewhere else', result([{ ...mesh, source: 'plot' }])],
    ['a long story about an object', result([{ ...vector, about: 'x'.repeat(201) }])],
    ['a line that is no line', result([{ ...vector, line: 0 }])],
    ['a line that is a text', result([{ ...formula, line: '1' }])],
    ['a position that is not finite', result([{ ...vector, end: [1, Infinity] }])],
    ['a position that is a text', result([{ ...vector, end: ['1', '2'] }])],
    ['a position with four numbers', result([{ ...vector, end: [1, 2, 3, 4] }])],
    ['a formula that is not a text', result([{ ...formula, formula: { toString: 'x' } }])],
    ['a formula without an end', result([{ ...formula, formula: 'x'.repeat(60_000) }])],
    ['points as a plain list', result([{ ...curve, points: [0, 0, 1, 1, 2, 2] }])],
    ['a point that is not a number', result([{ ...curve, points: Float64Array.of(0, 0, 1, NaN, 2, 2) }])],
    ['lines that end after the last point', result([{ ...curve, ends: Uint32Array.of(2, 9) }])],
    ['lines that go back', result([{ ...curve, ends: Uint32Array.of(3, 2) }])],
    ['a triangle with a corner that is not there', result([{ ...mesh, triangles: Uint32Array.of(0, 1, 3) }])],
    ['many more triangles than a surface has', result([{ ...mesh, triangles: new Uint32Array(3000) }])],
    ['too much printed text', result([], { output: 'x'.repeat(40_000) })],
    ['a line that is no number', result([], { error: { message: 'x', line: '<b>', details: '' } })],
    ['names that are no list', result([], { names: {} })],
    ['too many names', result([], { names: Array(201).fill({ name: 'a', about: '' }) })],
    ['a name with an object as its text', result([], { names: [{ name: 'a', about: { html: '<b>' } }] })],
    ['too many members', result([], { names: [{ name: 'a', about: '', members: Array(1001).fill('b') }] })],
    ['a shape that is no shape', result([], { names: [{ name: 'a', about: '', like: { type: 'ndarray', shape: [-1] } }] })],
    ['a grid whose lines belong to no coordinate', result([{ ...grid, axes: Uint8Array.of(2) }])],
    ['a grid with a number too few', result([{ ...grid, axes: new Uint8Array(0) }])],
    ['a grid with a label that is no text', result([{ ...grid, labels: [{ text: {}, at: [0, 0], axis: 1 }] }])],
    ['a grid with very many labels', result([{ ...grid, labels: Array(201).fill(grid.labels[0]) }])],
    ['coordinates that are texts', { type: 'located', id: 1, answers: [['1', '2']] }],
    ['very many coordinates', { type: 'located', id: 1, answers: Array(101).fill([1, 2]) }],
    ['another object as a new curve', { type: 'sampled', id: 1, objects: [{ index: 0, object: vector }], warnings: [] }],
  ])('refuses %s', (_, message) => expect(readReply(message)).toBeNull())
})

describe('messages from the app', () => {
  const view = { mode: '2d', seen: { toScreen: { origin: [0, 0], basis: [[1, 0], [0, 1]] }, visible: { min: [0, 0], max: [1, 1] } } }
  const run = { type: 'run', id: 1, frame: 'a', code: '', sliders: { a: 1 }, axes: { origin: [0, 0], basis: [[1, 0], [0, 1]] }, view, draft: false }

  it('accepts the requests', () => {
    for (const request of [run, { type: 'sample', id: 1, frame: 'a', view }, { type: 'sample', id: 1, frame: 'a', view, isExport: true }, { type: 'locate', id: 1, frame: 'a', at: [1, 2] }, { ...run, coordinates: { type: 'polar', bend: 0.5 } }, { type: 'forget', frame: 'a' }]) expect(readRequest(request)).toBe(request)
  })

  it.each([
    ['another type', { ...run, type: 'load' }],
    ['no frame', { ...run, frame: 1 }],
    ['a slider that is not a number', { ...run, sliders: { a: 'import os' } }],
    ['no base vectors', { ...run, axes: undefined }],
    ['base vectors with a text', { ...run, axes: { origin: [0, 0], basis: [[1, 0], ['0', 1]] } }],
    ['a view of another dimension', { ...run, view: { ...view, mode: '3d' } }],
    ['coordinates that nobody knows', { ...run, coordinates: { type: 'constructor' } }],
    ['a place that is no place', { type: 'locate', id: 1, frame: 'a', at: ['1', 2] }],
    ['a view without a size', { ...run, view: { mode: '2d' } }],
  ])('refuses %s', (_, request) => expect(readRequest(request)).toBeNull())
})
