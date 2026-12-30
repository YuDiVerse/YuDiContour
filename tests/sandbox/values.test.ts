import { beforeAll, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { startPython, VIEW_2D } from './python'

/** What a run says about values of the large packages. Without this, the editor knows nothing about them. */

let session: Session
let loaded: () => string[]

beforeAll(async () => {
  const { python, ...more } = await startPython()
  await python.loadPackage(['sympy', 'pandas', 'scipy'], { messageCallback: () => {} })
  session = more.session
  loaded = () => JSON.parse(python.runPython('import json, sys; json.dumps([name for name in sys.modules if name.startswith("scipy.")])') as string) as string[]
}, 90_000)

function run(code: string) {
  session.importPackages(code)
  const { names, error } = session.run({ id: 1, frame: 'f', code, sliders: {}, axes: axesOf(VIEW_2D), view: VIEW_2D, draft: false })
  expect(error).toBeNull()
  return (name: string) => names!.find(one => one.name === name)
}

it('has the own columns of each table', () => {
  const known = run("import pandas as pd\npeople = pd.DataFrame({'age': [1, 2]})\ncities = pd.DataFrame({'area': [3]})\nages = people['age']")
  expect(known('people')).toMatchObject({ about: 'DataFrame, 2 × 1', members: expect.arrayContaining(['age', 'groupby()', 'shape']) })
  expect(known('cities')!.members).toContain('area')
  expect(known('cities')!.members).not.toContain('age')
  expect(known('ages')).toMatchObject({ about: 'Series, 2', members: expect.arrayContaining(['mean()']) })
})

it('knows the variables of the user also after everything of SymPy', () => {
  const known = run("from sympy import *\nx = symbols('x')\nf = x**2 + 1")
  expect(known('x')).toMatchObject({ about: 'Symbol', members: expect.arrayContaining(['diff()', 'subs()', 'name']) })
  expect(known('f')).toMatchObject({ about: 'Add', members: expect.arrayContaining(['diff()', 'args']) })
})

it('keeps the result of a run with a very long name of a class', () => {
  const known = run(`import sympy\nlong = type('a' * 300, (), {'__module__': 'sympy'})()`)
  expect(known('long')).toBeDefined()
  expect(known('long')!.type).toBeUndefined()
})

it('imports nothing more to describe SciPy', () => {
  session.importPackages('import scipy.special')
  const before = loaded()
  const known = run('import scipy.special\nimport scipy')
  expect(known('scipy')!.members).toEqual(expect.arrayContaining(['optimize', 'special']))
  expect(loaded()).toEqual(before)
})
