import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Help } from '../../sandbox/help'
import type { KnownName } from '../../src/runtime/protocol'
import { startHelp, startPython } from './python'

/** What the editor says about the large packages, none of which is loaded here. */

let help: Help
let imported: () => string[]

beforeAll(async () => {
  const { python } = await startPython()
  help = startHelp(python)
  expect(await help.addPackage('pandas')).toBeNull()
  while (await help.prepare());
  for (const name of ['scipy', 'sympy', 'pandas', 'sklearn']) expect(await help.addPackage(name)).toBe(true)
  imported = () => JSON.parse(python.runPython('import json, sys; json.dumps([name for name in sys.modules if name.split(".")[0] in ("scipy", "sympy", "pandas", "sklearn")])') as string) as string[]
}, 90_000)

/** The cursor is at the |. */
function place(text: string) {
  const before = text.slice(0, text.indexOf('|')).split('\n')
  return { code: text.replace('|', ''), line: before.length, column: [...before.at(-1)!].length }
}
const complete = (text: string, names: KnownName[] = []) => Object.fromEntries((help.ask({ ask: 'complete', ...place(text), names, is_private: false }) as { names: [string, string][] } | null)?.names ?? [])
interface Description { title: string; about: string; arguments: { name: string; label: string; place: string; about: string }[] | null }
const call = (text: string, names: KnownName[] = []) => help.ask({ ask: 'call', ...place(text), names }) as Description | null
const about = (text: string, names: KnownName[] = []) => help.ask({ ask: 'about', ...place(text), names }) as Description | null
const labels = (text: string) => call(text)?.arguments?.map(one => one.label)

const SP = 'import sympy as sp\n'
const PD = 'import pandas as pd\n'

describe('names before a run', () => {
  it('has those of each module', () => {
    expect(complete(`${SP}sp.|`)).toMatchObject({ diff: 'function', Matrix: 'class', pi: 'value', geometry: 'module' })
    expect(complete(`${PD}pd.|`)).toMatchObject({ DataFrame: 'class', read_csv: 'function' })
    expect(complete('import scipy\nscipy.|')).toMatchObject({ stats: 'module', optimize: 'module' })
    expect(complete('import scipy\nscipy.optimize.|')).toMatchObject({ minimize: 'function' })
    expect(complete('from scipy import stats\nstats.|')).toMatchObject({ norm: 'value', ttest_ind: 'function' })
    expect(complete('import sklearn.cluster as c\nc.|')).toMatchObject({ KMeans: 'class' })
    expect(complete('import scipy.special as s\ns.|')).toMatchObject({ erf: 'function', gamma: 'function' })
  })

  it('has them in a line with an import', () => {
    expect(complete('from sklearn.cluster import |')).toMatchObject({ KMeans: 'class' })
    expect(complete('from sklearn.linear_model import Ridge, |')).toMatchObject({ LinearRegression: 'class' })
    expect(complete('from sklearn.|')).toMatchObject({ cluster: 'module', decomposition: 'module' })
    expect(complete('import scipy.|')).toMatchObject({ stats: 'module' })
    expect(complete('import scipy.|')).not.toHaveProperty('test')
    expect(complete('from math import |')).toMatchObject({ sin: 'function' })
  })

  it('knows what the code imports', () => {
    expect(complete('from sklearn.cluster import KMeans\n|')).toMatchObject({ KMeans: 'class', print: 'function' })
    expect(complete('from sympy import *\n|')).toMatchObject({ symbols: 'function', Symbol: 'class' })
    expect(complete('from sympy.abc import x\nx.|')).toMatchObject({ diff: 'function' })
    expect(complete(`${SP}sp = 5\nsp.|`)).not.toHaveProperty('diff')
  })

  it('knows what a call gives', () => {
    const cases: [code: string, name: string][] = [
      ["x = sp.symbols('x')\nx.|", 'diff'], ["x, y = sp.symbols('x y')\ny.|", 'subs'], ["x = sp.Symbol('x')\nf = sp.sin(x) + x**2\nf.|", 'integrate'],
      ["x = sp.Symbol('x')\n(x + 1).|", 'expand'], ["x = sp.Symbol('x')\ny = 2 * (x + 1).|", 'expand'], ["x = sp.Symbol('x')\nf = sp.diff(\n    x**2,\n    x,\n)\nf.|", 'evalf'], ['m = sp.Matrix([[1, 2], [3, 4]])\nm.|', 'det'],
      ['m = sp.Matrix([[1, 2], [3, 4]])\nn = m.inv() * 2\nn.|', 'eigenvals'], ['sp.pi.|', 'evalf'],
    ]
    for (const [code, name] of cases) expect(complete(SP + code), code).toHaveProperty(name)
    const tables: [code: string, name: string][] = [
      ["df = pd.read_csv('a.csv')\ndf.|", 'groupby'], ["df = pd.DataFrame({'a': [1]})\ndf['a'].|", 'value_counts'], ["df = pd.DataFrame({'a': [1]})\ndf[['a']].|", 'groupby'],
      ["df = pd.DataFrame({'a': [1]})\nold = df[df['a'] > 3]\nold.|", 'groupby'], ["df = pd.DataFrame({'a': [1]})\ndf = df.dropna()\ndf.|", 'groupby'],
      ["df = pd.DataFrame({'a': [1]})\ndf.groupby('a').|", 'agg'], ["df = pd.DataFrame({'a': [1]})\ndf.groupby('a').mean().|", 'plot'], ["s = pd.Series(['x'])\ns.str.|", 'upper'],
      ["df = pd.DataFrame({'a': [1]})\ndf.to_numpy().|", 'reshape'],
    ]
    for (const [code, name] of tables) expect(complete(PD + code), code).toHaveProperty(name)
    const others: [code: string, name: string][] = [
      ['from sklearn.cluster import KMeans\nmodel = KMeans(3).fit(X)\nmodel.|', 'labels_'], ['from sklearn.linear_model import LinearRegression\nLinearRegression().|', 'coef_'],
      ['from scipy import stats\nd = stats.norm(0, 1)\nd.|', 'pdf'], ['from scipy import stats\nstats.poisson(3).|', 'pmf'], ['from scipy import optimize\nr = optimize.minimize(f, 0)\nr.|', 'fun'],
      ['from sklearn.cluster import KMeans\nlabels = KMeans(3).fit_predict(X)\nlabels.|', 'reshape'],
    ]
    for (const [code, name] of others) expect(complete(code), code).toHaveProperty(name)
  })

  it('says nothing when it does not know', () => {
    expect(complete(`${SP}a = sp.symbols('x y')\na.|`)).not.toHaveProperty('diff')
    expect(complete(`${PD}def f(df):\n    df.|`)).toEqual({})
    expect(complete(`${PD}df = pd.DataFrame()\ndf = 'x'\ndf.|`)).toHaveProperty('upper')
    expect(complete(`${PD}df.|\ndf = pd.DataFrame()`)).toEqual({})
    expect(complete(`${PD}${Array.from({ length: 200 }, (_, index) => `a${index + 1} = a${index}`).join('\n')}\na200.|`)).toEqual({})
  })

  it('reads assignments and not what looks like one', () => {
    const table = `${PD}df = pd.DataFrame({'a': [1]})\n`
    expect(complete(`${table}show(\n    df=df,\n)\ndf.|`)).toHaveProperty('groupby')
    expect(complete(`${table}text = '''\ndf = 5\n'''\ndf.|`)).toHaveProperty('groupby')
    // The usual start of a chain, which is not finished
    expect(complete(`${table}df = (\n    df.|`)).toHaveProperty('groupby')
    expect(complete(`${PD}x = (1, 2\ndf = pd.DataFrame()\ndf.|`)).toHaveProperty('groupby')
  })

  it('knows matrices, comparisons and functions of SymPy', () => {
    const start = `${SP}x = sp.Symbol('x')\nM = sp.Matrix([[1, 2], [3, 4]])\n`
    expect(complete(`${start}N = x * M\nN.|`)).toHaveProperty('det')
    expect(complete(`${start}c = x > 0\nc.|`)).not.toHaveProperty('diff')
    expect(complete(`${start}f, g = sp.symbols('f g', cls=sp.Function)\ny = f(x)\ny.|`)).toHaveProperty('diff')
    expect(complete(`${start}s = sp.solveset(x, x)\ns.|`)).not.toHaveProperty('args')
  })

  it('offers in an import only what is there', () => {
    expect(complete('from sympy import *\nfrom numpy import |')).not.toHaveProperty('symbols')
    expect(complete(`${PD}import |`)).not.toHaveProperty('pd')
    const start = performance.now()
    complete(`import ${Array.from({ length: 200 }, (_, index) => `a${index}`).join(', ')}, |`)
    expect(performance.now() - start).toBeLessThan(3000)
    expect(complete('import numpy, scipy.|')).toHaveProperty('stats')
  })

  it('has an end for code that doubles the work with each line', () => {
    const start = performance.now()
    complete(`${SP}a0 = f(sp)\n${Array.from({ length: 28 }, (_, index) => `a${index + 1} = a${index} + a${index}`).join('\n')}\na28.|`)
    complete(`${PD}pd.DataFrame(${'('.repeat(150)}${'['.repeat(200)}\n${'x.'.repeat(5000)}|`)
    expect(performance.now() - start).toBeLessThan(3000)
  })
})

describe('arguments and descriptions', () => {
  it('has them for functions, classes and methods', () => {
    expect(labels(`${SP}sp.symbols(|`)).toEqual(['names', "cls=<class 'sympy.core.symbol.Symbol'>", '**args'].map((one, index) => (index === 1 ? 'cls=…' : one)))
    expect(call(`${PD}pd.read_csv(|`)!.arguments![0]).toMatchObject({ name: 'filepath_or_buffer', place: 'any' })
    expect(call(`${PD}pd.read_csv(|`)!.arguments![1]).toMatchObject({ name: 'sep', place: 'named' })
    const fit = call('from sklearn.cluster import KMeans\nKMeans(|')!
    expect(fit.arguments!.map(one => one.label)).toEqual(expect.arrayContaining(['n_clusters=8', "init='k-means++'"]))
    expect(fit.arguments![0].about).toMatch(/number of clusters/)
    // Never the value itself
    expect(labels(`${PD}df = pd.DataFrame()\ndf.groupby(|`)![0]).toBe('by=None')
    expect(labels(`${PD}df = pd.DataFrame()\ndf.groupby('a').agg(|`)).toContain('func=None')
    expect(labels('from scipy import stats\nstats.norm.pdf(|')).toEqual(['x', '*args', '**kwds'])
    expect(labels('from scipy import stats\nstats.norm(|')).toEqual(['*args', '**kwds'])
    expect(call(`${SP}sp.pi(|`)).toBeNull()
  })

  it('says what a name means', () => {
    expect(about(`${SP}sp.diff|`)).toMatchObject({ title: 'sp.diff', about: expect.stringMatching(/Differentiate f with respect to symbols/) })
    expect(about('from sklearn.cluster import KMeans\nKMeans|')!.about).toMatch(/K-Means/)
    expect(about(`${PD}df = pd.DataFrame()\ndf.groupby('a').mean|`)).toMatchObject({ title: 'mean', about: expect.stringMatching(/mean/i) })
    expect(about(`${PD}df = pd.DataFrame()\ndf|`)!.about).toBe('DataFrame')
    expect(about('import scipy.stats\nscipy.stats|')!.about).toMatch(/[Ss]tatistic/)
  })

  it('never makes up a value', () => {
    expect(about('from scipy.constants import c\nc|')!.about).toBe('float')
    expect(about('from scipy import constants\nconstants.pi|')!.about).toBe('float')
    complete('from scipy import constants\nconstants.|')
    expect(help.ask({ ask: 'item', name: 'pi' })).toMatchObject({ about: 'float' })
    complete(`${PD}df.|`, [{ name: 'df', about: 'DataFrame, 2 × 1', type: 'pandas.DataFrame', members: ['age'] }])
    expect((help.ask({ ask: 'item', name: 'size' }) as Description).about).not.toMatch(/0/)
  })

  it('does not take a method for a variable with the same name', () => {
    const names: KnownName[] = [{ name: 'mean', about: 'float, 3.2' }, { name: 'stats', about: 'Odd', members: ['turn()'] }]
    expect(about(`${PD}df = pd.DataFrame()\ndf.groupby('a').mean|`, names)!.about).toMatch(/mean of/i)
    expect(complete('foo(1).stats.|', names)).not.toHaveProperty('turn')
  })

  it('says what a function does, and not only what is old in it', () => {
    expect(about(`${SP}sp.integrate|`)!.about).toMatch(/Compute definite or indefinite integral/)
    expect(complete(`${PD}s = pd.Series(['a b'])\nparts = s.str.split(' ')\nparts.|`)).toEqual({})
  })

  it('describes one name of the last list', () => {
    complete(`${PD}pd.|`)
    expect(help.ask({ ask: 'item', name: 'concat' })).toMatchObject({ title: 'concat', about: expect.stringMatching(/Concatenate/) })
    complete('from sklearn.cluster import KMeans\n|')
    expect(help.ask({ ask: 'item', name: 'KMeans' })).toMatchObject({ about: expect.stringMatching(/K-Means/) })
  })
})

it('joins what the run knows, such as the columns of a table', () => {
  const names: KnownName[] = [{ name: 'people', about: 'DataFrame, 2 × 1', type: 'pandas.DataFrame', members: ['age', 'groupby()'] }]
  const found = complete(`${PD}people.|`, names)
  expect(found).toMatchObject({ age: 'value', groupby: 'function', merge: 'function' })
  expect(call(`${PD}people.groupby(|`, names)!.arguments![0].name).toBe('by')
  expect(about(`${PD}people|`, names)!.about).toBe('DataFrame, 2 × 1')
  // Of a type that no file has, the run says all there is
  expect(complete('thing.|', [{ name: 'thing', about: 'Odd', type: 'pandas.core.Odd', members: ['turn()'] }])).toEqual({ turn: 'function' })
})

it('loads none of the packages', () => { expect(imported()).toEqual([]) })

it('has files that were made with the packages of this Pyodide', () => {
  const lock = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('pyodide/pyodide-lock.json'), 'utf8')) as { packages: Record<string, { version: string }> }
  for (const [file, name] of [['scipy', 'scipy'], ['sympy', 'sympy'], ['pandas', 'pandas'], ['sklearn', 'scikit-learn']]) {
    const { version } = JSON.parse(readFileSync(new URL(`../../sandbox/editor/packages/${file}.json`, import.meta.url), 'utf8')) as { version: string }
    expect(version, `Run node scripts/package-help.ts for ${name}`).toBe(lock.packages[name].version)
  }
})
