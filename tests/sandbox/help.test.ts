import type { PyodideAPI } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Help } from '../../sandbox/help'
import type { Session } from '../../sandbox/session'
import type { KnownName } from '../../src/runtime/protocol'
import { startHelp, startPython, VIEW_2D } from './python'

let python: PyodideAPI
let session: Session
let help: Help
let limits: unknown[]

beforeAll(async () => {
  ;({ python, session } = await startPython())
  const limit = () => python.runPython('import sys; sys.getrecursionlimit()') as number
  limits = [limit()]
  help = startHelp(python)
  expect(help.ask({ ask: 'check', code: 'a', names: [] })).toBeNull()
  while (await help.prepare());
  limits.push(limit())
}, 90_000)

/** The cursor is at the |. */
function place(text: string) {
  const before = text.slice(0, text.indexOf('|')).split('\n')
  return { code: text.replace('|', ''), line: before.length, column: [...before.at(-1)!].length }
}
const complete = (text: string, names: KnownName[] = [], is_private = false) => {
  const answer = help.ask({ ask: 'complete', ...place(text), names, is_private }) as { names: [string, string][]; is_all: boolean } | null
  return Object.fromEntries(answer?.names ?? [])
}
interface Description { title: string; about: string; arguments: { name: string; label: string; place: string; about: string }[] | null }
const call = (text: string, names: KnownName[] = []) => help.ask({ ask: 'call', ...place(text), names }) as Description | null
const about = (text: string, names: KnownName[] = []) => help.ask({ ask: 'about', ...place(text), names }) as Description | null
const check = (code: string, names: KnownName[] = []) => help.ask({ ask: 'check', code, names }) as { problem: { line: number; from: number; to: number; text: string } | null; unknown: { line: number; from: number; to: number; text: string }[] }

let id = 0
const run = (code: string, draft = false) => session.run({ id: ++id, frame: 'f', code, sliders: { k: 2 }, axes: axesOf(VIEW_2D), view: VIEW_2D, draft })

describe('names', () => {
  it('knows the modules, also under another name', () => {
    expect(complete('np.linalg.|')).toMatchObject({ eig: 'function', det: 'function', LinAlgError: 'class' })
    expect(complete('np.|')).toMatchObject({ sin: 'function', pi: 'value', linalg: 'module', ndarray: 'class' })
    expect(complete('import numpy.linalg as la\nla.|')).toHaveProperty('eig')
    expect(complete('from numpy import random as r\nr.|')).toHaveProperty('default_rng')
    expect(complete('import random\nrandom.|')).toMatchObject({ choice: 'function' })
    expect(complete('import random\nrandom.|')).not.toHaveProperty('_os')
    expect(complete('for x in np.arange(3):\n    np.|')).toHaveProperty('sin')
    expect(complete('import math as np\nnp.|')).not.toHaveProperty('linalg')
  })

  it('knows what the code defines, where it is defined', () => {
    const code = 'speed = 3\ndef area(width, height):\n    inside = width\n    |\n'
    expect(complete(code)).toMatchObject({ speed: 'value', area: 'function', width: 'value', inside: 'value', print: 'function', for: 'keyword' })
    const outside = complete(`${code.replace('|', 'pass')}|`)
    expect(outside).toHaveProperty('area')
    expect(outside).not.toHaveProperty('inside')
    expect(complete('name = "x"\nname.|')).toHaveProperty('upper')
    expect(complete('def twice(x):\n    return [x, x]\ntwice(1).|')).toHaveProperty('append')
    expect(complete('class Circle:\n    def grow(self): ...\nc = Circle()\nc.|')).toEqual({ grow: 'function' })
    expect(complete('class Circle:\n    def _grow(self): ...\nCircle()._|', [], true)).toHaveProperty('_grow')
  })

  it('counts signs as Python does, also after letters of two units', () => {
    expect(complete('text = "𝑥𝑦"; text.|')).toHaveProperty('upper')
  })

  it('knows the members of an array, before a run by the function and after it by the value', () => {
    expect(complete('a = np.zeros((3, 2))\na.|')).toHaveProperty('mean')
    const { names } = run('a = np.zeros((3, 2)) @ np.ones((2, 2))\nb = a.T')
    expect(names).toEqual([
      { name: 'a', about: 'array, 3 × 2', like: { type: 'ndarray', shape: [3, 2] } }, { name: 'b', about: 'array, 2 × 3', like: { type: 'ndarray', shape: [2, 3] } },
    ])
    expect(complete('c = a @ a\na.|', names)).toMatchObject({ mean: 'function', shape: 'value' })
    expect(complete('b.T.|', names)).toHaveProperty('mean')
    // The text is newer than the run
    expect(complete('a = [1, 2]\na.|', names)).toHaveProperty('append')
    expect(complete('def f(a):\n    a.|', names)).not.toHaveProperty('mean')
  })

  it('believes the last run as long as the text says nothing else', () => {
    const names: KnownName[] = [{ name: 'a', about: 'array, 5 values', like: { type: 'ndarray', shape: [5] } }]
    for (const code of [
      'a = 2 * np.arange(5)', 'a = (b + c) / 2', 'a = 0.5 * x**2', 'a = -b', 'a = [1]\na = np.array(a)', '# for the matrix a in 3D\na = b @ b', 'def f(x): return np.dot(x, a)',
      'def f(a, b=(1, 2)):\n    return a\na = f(1)', 'x = "for a in b"', 'for a in b: pass', '"""\ndef a(): ...\n"""',
    ]) expect(complete(`${code}\na.|`, names), code).toHaveProperty('mean')
    for (const code of ['a = 5', 'a = -5', 'a = (1, 2)', 'a = [', 'a = b\na = "x"', 'def a(): ...', 'class a: ...', 'def f(b, a):\n    x = 1\n']) expect(complete(`${code}\n    a.|`, names), code).not.toHaveProperty('mean')
  })

  it('knows the parts that NumPy loads when they are used', () => {
    for (const [part, name] of [['fft', 'ifft'], ['polynomial', 'Polynomial'], ['ma', 'masked_array']]) expect(complete(`np.${part}.|`)).toHaveProperty(name)
    expect(complete('np.|')).toMatchObject({ fft: 'module', ma: 'module' })
    expect(call('np.fft.fft(|')!.arguments![0]).toMatchObject({ name: 'a' })
  })

  it('shows numpy under its own name', () => {
    expect(complete('import numpy\n|')).toHaveProperty('numpy')
    expect(complete('import numpy\n|')).not.toHaveProperty('nump_')
    expect(about('def f():\n    """Uses numpy for it."""\nf|')!.about).toBe('Uses numpy for it.')
  })

  it('needs no memory for the members of a large array', () => {
    const size = () => python.runPython('import tracemalloc; tracemalloc.get_traced_memory()[1]') as number
    python.runPython('import tracemalloc; tracemalloc.start()')
    const names: KnownName[] = [{ name: 'a', about: 'array', like: { type: 'ndarray', shape: [5000, 5000] } }]
    expect(complete('a.|', names)).toHaveProperty('imag')
    expect(help.ask({ ask: 'item', name: 'imag' })).toMatchObject({ about: 'array, 5000 × 5000' })
    expect(size()).toBeLessThan(20e6)
    python.runPython('tracemalloc.stop()')
  })

  it('lists what belongs to a large package only after a run, because this worker does not load it', () => {
    const names: KnownName[] = [{ name: 'sp', about: 'module sympy', members: ['diff()', 'pi'] }]
    expect(complete('import sympy as sp\nsp.|')).toEqual({})
    expect(complete('import sympy as sp\nsp.|', names)).toEqual({ diff: 'function', pi: 'value' })
  })

  it('describes one name of the last list', () => {
    complete('np.linalg.|')
    expect(help.ask({ ask: 'item', name: 'det' })).toMatchObject({ title: 'det', about: 'Compute the determinant of an array.' })
    complete('def area(width):\n    """Says how large it is."""\n|')
    expect(help.ask({ ask: 'item', name: 'area' })).toMatchObject({ title: 'area', arguments: [{ label: 'width' }], about: 'Says how large it is.' })
    expect(help.ask({ ask: 'item', name: 'nothing' })).toBeNull()
  })
})

describe('calls', () => {
  it('has the arguments of NumPy with what they mean, also where its stubs know nothing', () => {
    const { arguments: list, about: text } = call('np.linspace(|0, 1)')!
    expect(text).toBe('Return evenly spaced numbers over a specified interval.')
    expect(list!.map(one => one.label).slice(0, 4)).toEqual(['start', 'stop', 'num=50', 'endpoint=True'])
    expect(list![2].about).toBe('Number of samples to generate.')
    expect(call('np.array(|')!.arguments![0]).toMatchObject({ name: 'object', place: 'any' })
    expect(call('np.sin(|')).toMatchObject({ title: 'np.sin', about: 'Trigonometric sine, element-wise.' })
  })

  it('has those of Python, and of functions that the user wrote', () => {
    expect(call('max(|')!.title).toMatch(/^max\(iterable/)
    expect(call('print(|')!.arguments![0]).toMatchObject({ label: '*args', place: 'many' })
    const own = 'def area(width, height=2, *, unit="cm"):\n    """Says how large it is.\n\n    width: From left to right.\n    """\narea(|'
    expect(call(own)).toEqual({
      title: 'area', about: 'Says how large it is.', arguments: [
        { name: 'width', label: 'width', place: 'any', about: 'From left to right.' }, { name: 'height', label: 'height=2', place: 'any', about: '' },
        { name: 'unit', label: 'unit="cm"', place: 'named', about: '' },
      ],
    })
    expect(call('x = 1\nx(|')).toBeNull()
  })

  it('has those of a member of an array', () => {
    expect(call('a.reshape(|', run('a = np.ones(4)').names)!.title).toMatch(/^a\.reshape/)
  })
})

describe('descriptions', () => {
  it('says what a name is', () => {
    expect(about('np.pi|')).toEqual({ title: 'np.pi', arguments: null, about: 'float, 3.141592653589793' })
    expect(about('np.linalg.det|')).toMatchObject({ title: 'np.linalg.det', arguments: [{ name: 'a' }] })
    expect(about('def area(width):\n    """Says how large."""\narea|(2)')).toMatchObject({ title: 'area', about: 'Says how large.' })
    expect(about('n = 3\nn|')).toMatchObject({ title: 'n', about: 'int' })
    expect(about('nothing|')).toBeNull()
  })

  it('says nothing about a size or a value that only a run can know', () => {
    expect(about('a = np.zeros((3, 2))\na|')).toMatchObject({ title: 'a', about: 'array' })
    expect(about('a = np.zeros((3, 2))\na.size|')).toMatchObject({ about: 'int' })
    const { names } = run('a = np.zeros((3, 2))\nx = np.float64(2.5)')
    expect(about('a|', names)).toMatchObject({ about: 'array, 3 × 2' })
    expect(about('a.T|', names)).toMatchObject({ about: 'array, 2 × 3' })
    expect(about('a.size|', names)).toMatchObject({ about: 'int, 6' })
    expect(about('a.itemsize|', names)).toMatchObject({ about: 'int' })
    expect(about('x|', names)).toMatchObject({ about: 'float64, 2.5' })
    expect(about('x.real|', names)).toMatchObject({ about: 'float64' })
  })
})

describe('mistakes', () => {
  it('finds the place where Python cannot read on', () => {
    expect(check('x = 1\nplot(x,, 2)').problem).toMatchObject({ line: 2, from: 7, text: 'SyntaxError: invalid syntax' })
    expect(check('if True:\nx = 1').problem).toMatchObject({ line: 2, text: expect.stringMatching(/^IndentationError/) })
    expect(check('return 1').problem).toMatchObject({ line: 1 })
    expect(check('𝑎 = 1\nfor x in range(3):\n    print(x)')).toEqual({ problem: null, unknown: [] })
  })

  it('finds names that nobody has defined, and nothing else', () => {
    const { unknown } = check('"é"; lenght = plott(1)\nprint(lenght)')
    expect(unknown).toEqual([{ line: 1, from: 14, to: 19, text: 'The name plott is not defined here. Did you mean plot?' }])
    expect(check('plot(sin(x), 0, 1)').unknown.map(one => one.text)).toEqual([
      expect.stringContaining('Write np.sin'), expect.stringContaining("Write a formula between quotes"),
    ])
    for (const code of [
      'def f(a, *b, c=1, **d):\n    return a, b, c, d, later\nlater = f(1)', '[q for q in range(3)]', 'import numpy.linalg as la\nla.det', 'from math import *\nprint(sin(1))',
      'try: pass\nexcept ValueError as e: print(e)', 'with open("x") as g: g', 'lambda t: t', 'if (n := 3): n', 'exec("w = 1")\nw', 'match [1]:\n    case [first, *rest]: print(first, rest)',
      '__name__', 'draw(origin)', 'k + base_i', 'del_ = 1\nglobal_ = del_', 'class A:\n    z = 1\n    y = z',
    ]) expect(check(code, [{ name: 'k', about: '' }, { name: 'origin', about: '' }, { name: 'base_i', about: '' }]).unknown, code).toEqual([])
  })
})

describe('code of a stranger', () => {
  it('is only read', () => {
    const trap = `import builtins, sys\nsys.trapped = 1\nclass Trap:\n    """<img src=x onerror=alert(1)>"""\n    def __getattr__(self, name): sys.trapped = 2\n    @property\n    def inside(self): sys.trapped = 3\n    def __init_subclass__(cls): sys.trapped = 4\nt = Trap()\n@(lambda f: setattr(sys, 'trapped', 5))\ndef g(x=setattr(sys, 'trapped', 6)): ...\n`
    expect(complete(`${trap}t.|`)).toHaveProperty('inside')
    complete(`${trap}|`)
    complete(`${trap}t.inside.|`)
    call(`${trap}g(|`)
    call(`${trap}Trap(|`)
    expect(about(`${trap}Trap|`)!.about).toBe('<img src=x onerror=alert(1)>')
    about(`${trap}t.inside|`)
    check(trap)
    expect(python.runPython('import sys; hasattr(sys, "trapped")')).toBe(false)
  })

  it('imports only the modules that it knows', () => {
    const before = new Set(JSON.parse(python.runPython('import json, sys; json.dumps(sorted(sys.modules))') as string) as string[])
    for (const name of ['antigravity', 'this', 'test.autotest', 'webbrowser', 'pip', 'js', 'pyodide_js', '_pyodide_core', '_yudimath_host']) {
      complete(`import ${name}\n${name}.|`)
      complete(`from ${name} import |`)
      about(`import ${name}|`)
    }
    const after = JSON.parse(python.runPython('import json, sys; json.dumps(sorted(sys.modules))') as string) as string[]
    expect(after.filter(name => !before.has(name) && !/^(jedi|parso)\b/.test(name))).toEqual([])
  })

  it('has answers with an end', () => {
    const many = Array.from({ length: 3000 }, (_, index) => `name_${index} = 1`).join('\n')
    const { names, is_all } = help.ask({ ask: 'complete', ...place(`${many}\n|`), names: [], is_private: false }) as { names: unknown[]; is_all: boolean }
    expect(names).toHaveLength(1000)
    expect(is_all).toBe(false)
    const long = `def f(${'a'.repeat(5000)}):\n    """${'x '.repeat(50_000)}"""\n`
    const answer = JSON.stringify([call(`${long}f(|`), about(`${long}f|`), complete(`${long}|`)])
    expect(answer.length).toBeLessThan(20_000)
    expect(check(Array.from({ length: 200 }, (_, index) => `unknown_${index}`).join('\n')).unknown).toHaveLength(20)
  })

  it('cannot bring it down with a text that is hard to read', () => {
    for (const code of [`x = ${'('.repeat(3000)}`, `x = ${'['.repeat(150)}1${']'.repeat(150)}`, 'def ', '\0', 'x = "', '\\', '\t x\n  y', `x${'.x'.repeat(3000)}`, `x = ${'1+'.repeat(3000)}1`, `x = ${'-'.repeat(3000)}1`, `if x: x\n${'elif x: x\n'.repeat(3000)}`]) {
      complete(`${code}\n|`)
      call(`${code}\nf(|`)
      about(`${code}\nx|`)
      check(code)
    }
    expect(complete('np.linalg.|')).toHaveProperty('eig')
  })
})

describe('the text of another board', () => {
  it('is gone when the help forgets it', () => {
    const code = 'sesame_word = [1]\ndef sesame_help(x):\n    """Says sesame."""\n    return sesame_word\nsesame_help(1).|\nsesame_help('
    const names: KnownName[] = [{ name: 'sesame_array', about: 'array, 3 values', like: { type: 'ndarray', shape: [3] } }]
    const where = python.runPython(`
import gc
def where():
    found = [(one, part) for one in gc.get_objects() for part in gc.get_referents(one) if isinstance(part, str) and ''.join(('ses', 'ame')) in part]
    # Python keeps single names in a table of its own, from each name to itself
    return '\\n'.join(f'{type(one)} {part[:200]!r}' for one, part in found if not (type(one) is dict and one.get(part) is part))
where`) as () => string
    expect(where()).toBe('')
    expect(complete(code, names)).toHaveProperty('append')
    expect(complete(`${code.replace('|', '')}|`, names)).toHaveProperty('sesame_array')
    expect(help.ask({ ask: 'item', name: 'sesame_help' })).toMatchObject({ about: 'Says sesame.' })
    expect(call(`${code.replace('|', '')}|`, names)).toMatchObject({ title: 'sesame_help' })
    expect(about('sesame_word = 1\nsesame_word|')).not.toBeNull()
    check('sesame_nobody')
    expect(where()).not.toBe('')
    help.forget()
    expect(where()).toBe('')
    // And it still answers
    expect(complete('np.linalg.|')).toHaveProperty('det')
  })
})

describe('the runs in the same worker, which comes next when the first one ends', () => {
  it('leaves them as they were', () => {
    expect(limits[1]).toBe(limits[0])
    expect(run('draw([1, k])').error).toBeNull()
    expect(run('def f(n): return f(n + 1)\nf(0)').error?.message).toMatch(/^RecursionError/)
  })

  it('describes what they left, without the values, and not while a slider moves', () => {
    const code = `import random
_hidden = 1
n, x, s, l, d = 5, 2.5, 'long text', [1, 2], {'a': 1}
flags = np.array([True])
one = np.array(3)
k = 7
class Own:
    def __len__(self): raise SystemExit
    def __getattr__(self, name): raise SystemExit
own = Own()
def f(): ...`
    expect(run(code, true).names).toBeUndefined()
    const { names, error } = run(code)
    expect(error).toBeNull()
    expect(Object.fromEntries(names!.map(one => [one.name, one.about]))).toEqual({
      n: 'int, 5', x: 'float, 2.5', s: 'str, 9 characters', l: 'list, 2 items', d: 'dict, 1 item', flags: 'array, 1 value, bool', one: 'array, one value, int32', k: 'int, 7',
    })
    expect(run('a = 1\nb').names).toBeUndefined()
    expect(run('import builtins\nglobals()[5] = 1\na = [1]\nbuiltins.len = builtins.type = None').names).toEqual([{ name: 'a', about: 'list, 1 item', like: { type: 'list' } }])
    expect(run(Array.from({ length: 300 }, (_, index) => `n${index} = 1`).join('\n')).names).toHaveLength(200)
  })
})
