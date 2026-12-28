import { expect, it } from 'vitest'
import { LIMITS } from '../../../src/core/board/limits'
import { buffersOf, isScene, pointCount, type Scene, type SceneObject } from '../../../src/core/board/scene'
import { packScenes, unpackScenes } from '../../../src/core/board/snapshot'

const points: SceneObject = {
  type: 'points', dimension: 2, points: Float64Array.of(0, 0, 1, 1), size: 6, color: '#ff0000', sign: 'triangle',
  colors: Uint8Array.of(1, 2, 3, 255, 4, 5, 6, 128),
}
const cells: SceneObject = { type: 'cells', corner: [-1, 0], size: [2, 3], columns: 2, rows: 1, colors: Uint8Array.of(9, 8, 7, 255, 1, 1, 1, 0) }
const legend: SceneObject = {
  type: 'legend', title: 'Species', entries: [{ text: '<b>Adelie</b>', color: '#112233', sign: 'ring' }],
  scale: { colors: ['#000000', '#ffffff'], texts: ['0', '1'] },
}

it('accepts points with own colours, cells and legends, and nothing that only looks like them', () => {
  expect(isScene([points, cells, legend])).toBe(true)
  const wrong: object[] = [
    { ...points, sign: 'star' },
    { ...points, colors: new Uint8Array(4) },
    { ...points, colors: [1, 2, 3, 255, 4, 5, 6, 128] },
    { ...cells, columns: 3 },
    { ...cells, columns: 0, colors: new Uint8Array(0) },
    { ...cells, size: [2, -3] },
    { ...cells, corner: [0, NaN] },
    { ...legend, title: 'x'.repeat(LIMITS.legendText + 1) },
    { ...legend, title: undefined },
    { ...legend, entries: [{ text: 'a', color: 'red' }] },
    { ...legend, entries: Array.from({ length: LIMITS.legendEntries + 1 }, () => legend.entries[0]) },
    { ...legend, scale: { colors: ['url(x)'], texts: [] } },
  ]
  for (const one of wrong) expect(isScene([one]), JSON.stringify(one)).toBe(false)
  // Python counts an emoji as one character
  expect(isScene([{ ...legend, title: '😀'.repeat(LIMITS.legendText) }])).toBe(true)
  expect(isScene([{ ...legend, title: '😀'.repeat(LIMITS.legendText + 1) }])).toBe(false)
  // Many cells count like points
  const many = { ...cells, columns: 1000, rows: 501, colors: new Uint8Array(4 * 501_000) }
  expect(pointCount(many)).toBe(501_000)
  expect(isScene([many])).toBe(false)
  expect(buffersOf([points, cells, legend])).toHaveLength(3)
})

it('accepts texts with a whole look, and nothing that only looks like one', () => {
  const words: SceneObject = {
    type: 'text', text: '<b>words</b>', position: [0, 1, 2], side: 'above', size: 2, fixed: true, width: 5, distance: -3, turn: 45, background: 0.5, border: '#ff0000', opacity: 0.5, plane: [[1, 0, 0], [0, 0, 1]], yields: true, bold: true, italic: true, font: 'mono',
  }
  expect(isScene([words, { type: 'text', text: 'a', corner: 'top left' }, { type: 'formula', formula: 'x', position: [0, 1] }])).toBe(true)
  const wrong: object[] = [
    { text: 5 }, { text: 'x'.repeat(LIMITS.formulaLength + 1) }, { position: undefined }, { position: [0] }, { corner: 'top left' }, { position: undefined, corner: 'middle' },
    { side: 'free' }, { size: 0 }, { size: Infinity }, { fixed: 1 }, { width: -1 }, { distance: LIMITS.textDistance + 1 }, { turn: NaN }, { turn: 1e9 },
    { background: 'url(x)' }, { background: 2 }, { border: 0.5 }, { border: false }, { bold: 1 }, { italic: false }, { font: 'Arial' }, { opacity: 1.1 }, { plane: [[1, 0, 0]] }, { plane: [[1, 0], [0, 1]] }, { color: 'red' }, { yields: 1 },
  ]
  for (const one of wrong) expect(isScene([{ ...words, ...one }]), JSON.stringify(one)).toBe(false)
})

it('has no holes in its arrays, which would end the page', () => {
  const holes = (...rest: unknown[]) => Object.assign(new Array(rest.length + 1), Object.fromEntries(rest.map((one, index) => [index + 1, one]))) as unknown[]
  expect(isScene(new Array(3))).toBe(false)
  expect(isScene(holes(points))).toBe(false)
  for (const one of [
    { ...legend, entries: holes(legend.entries[0]) }, { ...legend, axes: holes('x', 'y') }, { ...legend, scale: { colors: holes('#ff0000'), texts: ['1'] } },
    { type: 'vector', color: '#ff0000', start: holes(1), end: [0, 1] }, { type: 'determinant', color: '#ff0000', dimension: 2, determinant: 1, vectors: holes([0, 1]) },
  ]) expect(isScene([one]), one.type).toBe(false)
})

it('keeps colours, cells and legends in a shared copy', async () => {
  const scenes = { one: [points, { ...points, colors: undefined }, cells, legend] }
  const bytes = await packScenes(scenes)
  const one = (await unpackScenes(bytes!))!.one as Scene
  expect(one[0]).toEqual(points)
  expect('colors' in one[1] && one[1].colors).toBeFalsy()
  expect(one.slice(2)).toEqual([cells, legend])
})
