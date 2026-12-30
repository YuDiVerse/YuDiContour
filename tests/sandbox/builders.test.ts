import type { PyodideInterface } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { newCoordinates, systemsIn } from '../../src/core/board/coordinates'
import { drawnOf, type SceneObject } from '../../src/core/board/scene'
import type { Coordinates, Mode } from '../../src/core/board/schema'
import { modesFor, readForm, startForm, WAYS, writeForm, type BuilderName, type Form } from '../../src/core/code/builders'
import { FORMULA_CONSTANTS, FORMULA_FUNCTIONS, toValue } from '../../src/core/code/formula'
import { renamed } from '../../src/core/code/rename'
import { startPython, VIEW_2D, VIEW_3D } from './python'

/** What the forms write has to run in the real Python and draw what the user asked for. */

let python: PyodideInterface
let session: Session
beforeAll(async () => { ({ python, session } = await startPython()) }, 60_000)

let id = 0
function draw(form: Form, mode: '2d' | '3d', sliders: Record<string, number> = {}, coordinates?: Coordinates): SceneObject {
  const { line, problems } = writeForm(form, { mode, coordinates }, Object.keys(sliders))
  expect(problems).toEqual({})
  const view = mode === '2d' ? VIEW_2D : VIEW_3D
  const { error, scene, warnings } = session.run({ id: ++id, frame: 'f', code: line!, sliders, axes: axesOf(view), view, draft: false, coordinates })
  expect({ error, warnings }).toEqual({ error: null, warnings: [] })
  const drawn = drawnOf(scene)
  expect(drawn).toHaveLength(1)
  return drawn[0]
}
const start = (builder: BuilderName, way?: string, values = {}) => {
  const form = startForm(builder, '#3b82f6', way)
  return { ...form, values: { ...form.values, ...values } }
}

const all = Object.entries(WAYS).flatMap(([builder, ways]) => Object.keys(ways).flatMap(way =>
  modesFor({ builder: builder as BuilderName, way }).map(mode => [builder as BuilderName, way, mode] as const)))

it.each(all)('%s (%s) in a frame that is %s draws one thing without a warning', (builder, way, mode) => {
  draw(start(builder, way), mode)
})

describe('a new form in a frame with other coordinates', () => {
  const systems = (['2d', '3d'] as Mode[]).flatMap(mode => systemsIn(mode).flatMap((type): [Mode, Coordinates][] => (type === 'logarithmic'
    ? [[true, false], [false, true], [true, true]].map(([x, y]) => [mode, { type, x, y, base: 10 }])
    : [[mode, newCoordinates(type, mode)]])))
  // An area is a shape, whose sides would not be straight
  const forms = systems.flatMap(([mode, coordinates]) => all.filter(([, way, one]) => one === mode && way !== 'area')
    .map(([builder, way]) => [JSON.stringify(coordinates).slice(0, 60), builder, way, mode, coordinates] as const))

  it.each(forms)('%s: %s (%s) draws one thing, and the form can read its line', (_, builder, way, mode, coordinates) => {
    const form = startForm(builder, '#3b82f6', way, { mode, coordinates })
    draw(form, mode, {}, coordinates)
    const { line } = writeForm(form, { mode, coordinates }, [])
    const again = readForm(line!, { mode, coordinates })
    expect(again && writeForm(again, { mode, coordinates }, []).line).toBe(line)
  })
})

describe('the picture is the one that was asked for', () => {
  /** The points of a curve, as x and y. */
  const pointsOf = (object: SceneObject) => {
    if (object.type !== 'curve') throw new Error(object.type)
    return Array.from({ length: object.points.length / object.dimension }, (_, index) => [...object.points.slice(index * object.dimension, (index + 1) * object.dimension)])
  }

  it('vector', () => {
    expect(draw(start('vector', undefined, { x: 'a', y: '√2' }), '2d', { a: 3 })).toMatchObject({ end: [3, Math.SQRT2] })
    expect(draw(start('vector', undefined, { x: '1', y: '2', z: '−π/2' }), '3d')).toMatchObject({ end: [1, 2, -Math.PI / 2] })
  })

  it('function', () => {
    const points = pointsOf(draw(start('function', undefined, { formula: 'y = ax² − 1', xMin: '-1', xMax: '2' }), '2d', { a: 0.5 }))
    expect(points[0][0]).toBeCloseTo(-1)
    expect(points.at(-1)![0]).toBeCloseTo(2)
    for (const [x, y] of points) expect(y).toBeCloseTo(0.5 * x * x - 1, 9)
  })

  it('curve', () => {
    for (const [x, y] of pointsOf(draw(start('curve', 'path'), '2d'))) expect(Math.hypot(x, y)).toBeCloseTo(2, 9)
    for (const [x, y] of pointsOf(draw(start('curve', 'equation', { formula: 'x² + y² = 9' }), '2d'))) expect(Math.hypot(x, y)).toBeCloseTo(3, 2)
    for (const [x, y, z] of pointsOf(draw(start('curve', 'path'), '3d'))) {
      expect(x).toBeCloseTo(2 * Math.cos(3 * z), 9)
      expect(y).toBeCloseTo(2 * Math.sin(3 * z), 9)
    }
  })

  it('surface', () => {
    const height = draw(start('surface', 'height', { formula: 'z = x·y' }), '3d')
    const sphere = draw(start('surface', 'equation'), '3d')
    if (height.type !== 'mesh' || sphere.type !== 'mesh') throw new Error('No surface')
    for (let at = 0; at < height.positions.length; at += 3) {
      const [x, y, z] = height.positions.slice(at, at + 3)
      expect(Math.abs(z - x * y)).toBeLessThan(1e-9)
    }
    for (let at = 0; at < sphere.positions.length; at += 3) expect(Math.abs(Math.hypot(...sphere.positions.slice(at, at + 3)) - 3)).toBeLessThan(0.02)
  })

  it('matrix', () => {
    const matrix = [['2', '1'], ['0', 'k']]
    expect(draw({ ...start('matrix', 'area'), matrix }, '2d', { k: 3 })).toMatchObject({ vectors: [[2, 0], [1, 3]], determinant: 6 })
    expect(draw({ ...start('matrix', 'numbers'), matrix }, '2d', { k: 3 })).toMatchObject({ formula: String.raw`\begin{bmatrix} 2 & 1 \\ 0 & 3 \end{bmatrix}`, position: [1, 3] })
  })

  it('text', () => {
    const words = start('text', 'words')
    expect(draw(words, '2d')).toMatchObject({ type: 'text', text: 'A point', position: [1, 1] })
    const look = { ...words.values, text: 'Two\nlines', side: 'above', distance: '4', size: '2', bold: 'True', italic: 'True', font: 'mono', fixed: 'True', width: '10', turn: '90', background: 'True', border: '#00ff00', opacity: '0.5', plane: 'xz' }
    expect(draw({ ...words, values: look }, '3d')).toMatchObject({
      text: 'Two\nlines', side: 'above', distance: 4, size: 2, bold: true, italic: true, font: 'mono', fixed: true, width: 10, turn: 90, background: true, border: '#00ff00', opacity: 0.5, plane: [[1, 0, 0], [0, 0, 1]],
    })
    const formula = start('text', 'formula')
    expect(draw({ ...formula, values: { ...formula.values, latex: String.raw`\frac{a}{b}`, place: 'top left' } }, '2d')).toMatchObject({ type: 'formula', formula: String.raw`\frac{a}{b}`, corner: 'top left' })
  })
})

it('understands sin⁻¹ and the others as the inverse functions', () => {
  // Of a value in their range, the inverse gives the value back
  for (const name of ['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh', 'sec', 'csc', 'cot']) {
    const object = draw(start('function', undefined, { formula: `${name}⁻¹(${name}(x))`, xMin: '0.2', xMax: '1.4' }), '2d')
    const points = object.type === 'curve' ? [...object.points] : []
    expect(points.length).toBeGreaterThan(3)
    for (let at = 0; at < points.length; at += 2) expect(points[at + 1]).toBeCloseTo(points[at], 9)
  }
})

it('draws the same after a slider got another name', () => {
  const run = (code: string, sliders: Record<string, number>) => {
    const { error, scene, output } = session.run({ id: ++id, frame: 'f', code, sliders, axes: axesOf(VIEW_2D), view: VIEW_2D, draft: false })
    expect(error).toBeNull()
    return { scene, output }
  }
  for (const code of [
    "f = 'a*x'\nplot(f, -1, a)\nprint(f'{a:.1f}', [a for a in range(int(a))])",
    "def f(x):\n  return a*x\na = a + 1\nplot(f, 0, 1)\nplot('a', 0, 1)",
    'b = a\nfor a in range(3): draw([a, b])\nprint(a)',
    'for i in range(3):\n  draw([a, i])\n  a /= 2',
    'def f(a, b=a):\n  return a + b\nprint(f(a=a), (lambda a: a)(3), a)',
  ]) expect(run(renamed(code, 'a', 'speed'), { speed: 2 })).toEqual(run(code, { a: 2 }))
})

it('knows the same names as Python', () => {
  const [functions, constants] = JSON.parse(python.runPython(
    'import json; from yudimath._formula import FUNCTIONS, CONSTANTS; json.dumps([list(FUNCTIONS), list(CONSTANTS)])') as string) as [string[], string[]]
  expect([...FORMULA_FUNCTIONS].sort()).toEqual(functions.sort())
  expect([...FORMULA_CONSTANTS].sort()).toEqual(constants.sort())
})

it('writes numbers that Python can calculate', () => {
  for (const [text, value] of [['2π', 2 * Math.PI], ['asin(1)', Math.PI / 2], ['ln(e^2)', 2], ['max(1, 2)', 2], ['τ/2', Math.PI], ['|−3|', 3], ['sinh(1)', Math.sinh(1)]] as const) {
    expect(Number(python.runPython(`import numpy as np, math; float(${toValue(text).code})`))).toBeCloseTo(value, 12)
  }
})
