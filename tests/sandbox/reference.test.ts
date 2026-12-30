import { readFileSync } from 'node:fs'
import type { PyodideInterface } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { DOCUMENTED, DRAWING_FUNCTIONS } from '../../src/core/code/drawing'
import { listObjects } from '../../src/core/code/describe'
import { pictureAt } from '../../src/core/board/film'
import { isScene } from '../../src/core/board/scene'
import { isMethod, needsCoordinates, needsSpace, signatureOf } from '../../src/core/code/reference'
import { startPython, VIEW_2D, VIEW_3D } from './python'

let python: PyodideInterface
let session: Session
beforeAll(async () => { ({ python, session } = await startPython()) }, 60_000)

it('has every function of the package, with the arguments that Python knows', () => {
  const known = JSON.parse(python.runPython(`
import inspect, json, yudimath
json.dumps({name: [[one.name, None if one.default is one.empty else repr(one.default)] for one in inspect.signature(getattr(yudimath, name)).parameters.values()] for name in yudimath.__all__})
`) as string) as Record<string, [string, string | null][]>
  const read = Object.fromEntries(DRAWING_FUNCTIONS.map(({ name, arguments: list }) => [name, list.map(one => [one.name, one.standard?.replaceAll('"', "'") ?? null])]))
  expect(read).toEqual(known)
})

it('has every change of something drawn, with the arguments that Python knows', () => {
  const known = JSON.parse(python.runPython(`
import inspect, json
from yudimath._animate import Drawn
from yudimath._frame import NAMES
owners = {"v": Drawn, **{name: type(one) for name, one in NAMES.items()}}
json.dumps({f"{owner}.{name}": [one.name for one in inspect.signature(method).parameters.values()][1:] for owner, kind in owners.items() for name, method in vars(kind).items() if not name.startswith("_")})
`) as string) as Record<string, string[]>
  expect(Object.fromEntries(DOCUMENTED.filter(isMethod).map(({ name, arguments: list }) => [name, list.map(one => one.name)]))).toEqual(known)
})

it('documents every function and every argument', () => {
  for (const one of DOCUMENTED) {
    expect(one.summary, one.name).toMatch(/^[A-Z].*\.$/)
    expect(one.examples.length, one.name).toBeGreaterThan(0)
    for (const { name, text } of one.arguments) expect(text, `${one.name} ${name}`).toMatch(/^[A-Z].*\.$/)
  }
  expect(signatureOf(DRAWING_FUNCTIONS.find(({ name }) => name === 'plot')!)).toBe('plot(formula, x_min, x_max, color=…)')
})

describe('every example works', () => {
  it.each(DOCUMENTED.flatMap(one => one.examples.map(code => [code, one] as const)))('%s', (code, one) => {
    const view = needsSpace(one) ? VIEW_3D : VIEW_2D
    const { error, scene, warnings, timeline } = session.run({ id: 1, frame: 'f', code, sliders: {}, axes: axesOf(view), view, center: [0, 0, 0], draft: false, ...(needsCoordinates(one) && { coordinates: { type: 'polar' } }) })
    expect({ error, warnings }).toEqual({ error: null, warnings: [] })
    expect(isScene(scene)).toBe(true)
    if (timeline) return expect(pictureAt({ scene, timeline }, timeline.length).length).toBe(one.name === 'fade_out' ? 0 : one.name === 'wait' ? 2 : 1)
    // The example of an intersection draws the lines too
    expect(listObjects(scene, code).length).toBe(code.split(/(?<=.)draw_line\(/).length)
  })
})

describe('every example of the page about Python works', () => {
  const page = readFileSync('src/features/docs/DocsPage.tsx', 'utf8')
  // The text between the marks is a string of JavaScript that is also one of JSON
  const examples = [...page.matchAll(/<Code>\{(".*")\}<\/Code>/g)].map(([, text]) => JSON.parse(text) as string)
  it('and is found', () => { expect(examples.length).toBeGreaterThanOrEqual(7) })
  it.each(examples)('%s', code => {
    const { error, scene, warnings } = session.run({
      id: 1, frame: 'f', code, sliders: { a: 1.5 }, axes: axesOf(VIEW_2D), view: VIEW_2D, center: [0, 0, 0], draft: false, ...(code.includes('polar') && { coordinates: { type: 'polar' } }),
    })
    expect({ error, warnings }).toEqual({ error: null, warnings: [] })
    expect(isScene(scene)).toBe(true)
    expect(scene.length).toBeGreaterThan(0)
  })
})
