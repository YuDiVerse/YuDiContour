import type { PyodideInterface } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { DRAWING_FUNCTIONS } from '../../src/core/code/drawing'
import { signatureOf } from '../../src/core/code/reference'
import { startPython, VIEW_2D, VIEW_3D } from './python'

let python: PyodideInterface
let session: Session
beforeAll(async () => { ({ python, session } = await startPython()) }, 60_000)

it('has every function of the package, with the arguments that Python knows', () => {
  const known = JSON.parse(python.runPython(`
import inspect, json, yudimath
json.dumps({name: [[one.name, None if one.default is one.empty else repr(one.default)] for one in inspect.signature(getattr(yudimath, name)).parameters.values()] for name in yudimath.__all__})
`) as string) as Record<string, [string, string | null][]>
  const read = Object.fromEntries(DRAWING_FUNCTIONS.map(({ name, arguments: list }) => [name, list.map(one => [one.name, one.standard])]))
  expect(read).toEqual(known)
})

it('documents every function and every argument', () => {
  for (const one of DRAWING_FUNCTIONS) {
    expect(one.summary, one.name).toMatch(/^[A-Z].*\.$/)
    expect(one.examples.length, one.name).toBeGreaterThan(0)
    for (const { name, text } of one.arguments) expect(text, `${one.name} ${name}`).toMatch(/^[A-Z].*\.$/)
  }
  expect(signatureOf(DRAWING_FUNCTIONS.find(({ name }) => name === 'plot')!)).toBe('plot(formula, x_min, x_max, color=…)')
})

describe('every example works', () => {
  it.each(DRAWING_FUNCTIONS.flatMap(({ name, summary, examples }) => examples.map(code => [code, name, summary])))('%s', (code, name, summary) => {
    const view = /surface/.test(summary) || name.endsWith('3d') ? VIEW_3D : VIEW_2D
    const { error, scene, warnings } = session.run({ id: 1, frame: 'f', code, sliders: {}, axes: axesOf(view), view, draft: false })
    expect({ error, warnings, count: scene.length }).toEqual({ error: null, warnings: [], count: 1 })
  })
})
