import { describe, expect, it } from 'vitest'
import { DRAWING_FUNCTIONS } from '../../../src/core/code/drawing'
import { renamed } from '../../../src/core/code/rename'

/** The slider a gets the name k. */
const rename = (code: string) => renamed(code, 'a', 'k')

describe('another name for a slider', () => {
  it.each([
    ['a formula, and not a colour', "plot('sin(a*x) + a', -a, 5, color='#a0a0a0')", "plot('sin(k*x) + k', -k, 5, color='#a0a0a0')"],
    ['every formula of a path', "plot_parametric('a*t', 'np.a + ab', 0, 1, '#a')", "plot_parametric('k*t', 'np.a + ab', 0, 1, '#a')"],
    ['the formulas of a field, and not a kind', "plot_field(['-a*y', 'x'], -a, 5)\nplot_riemann('a*x', 0, 1, kind='a')", "plot_field(['-k*y', 'x'], -k, 5)\nplot_riemann('k*x', 0, 1, kind='a')"],
    ['the kind without its name', "plot_riemann('a*x', a, 1, 8, 'a')", "plot_riemann('k*x', k, 1, 8, 'a')"],
    ['a formula in a variable', "f = 'a*x'\ng = 'a'\nplot(f, 0, 1)", "f = 'k*x'\ng = 'a'\nplot(f, 0, 1)"],
    ['no name after a point and no longer one', 'b = np.a + ab + a_ + a', 'b = np.a + ab + a_ + k'],
    ['the value of an argument, and not its name', 'draw_points(p, a=a)\nf(a == 3)', 'draw_points(p, a=k)\nf(k == 3)'],
    ['no text', "print('a', \"a\", '''\na''')  # a\nshow_formula(r'\\a + a', [a, 1])", "print('a', \"a\", '''\na''')  # a\nshow_formula(r'\\a + a', [k, 1])"],
    ['no escape', "plot('a*x', 0, 1)\nprint('\\a', a)", "plot('k*x', 0, 1)\nprint('\\a', k)"],
    ['the fields of f-strings', "print(f'a = {a:.2f} {{a}} {b!a} {b:{a}}', rf\"{x['a'] + a}\")", "print(f'a = {k:.2f} {{a}} {b!a} {b:{k}}', rf\"{x['a'] + k}\")"],
    ['the same quotes inside of an f-string', "print(f'{d['a'] + a} a', a)", "print(f'{d['a'] + k} a', k)"],
    ['a use inside of a function', 'def f(x):\n    return a*x\n', 'def f(x):\n    return k*x\n'],
    ['formulas in a list', "for f in ['sin(a*x)', 'cos(a*x)']: plot(f, -5, 5)", "for f in ['sin(k*x)', 'cos(k*x)']: plot(f, -5, 5)"],
    ['a formula that is an item', "f = ['a*x']\nplot(f[0], 0, 1)", "f = ['k*x']\nplot(f[0], 0, 1)"],
    ['formulas through two variables', "all = ('a*x',)\nfor f in all:\n    g = f\n    plot(g)", "all = ('k*x',)\nfor f in all:\n    g = f\n    plot(g)"],
    ['formulas beside their names', "for n, f in [('a', 'a*x'), ('b', 'x')]:\n    plot(f)\n    print(n)", "for n, f in [('a', 'k*x'), ('b', 'x')]:\n    plot(f)\n    print(n)"],
    ['formulas that go with something else', "for f, n in zip(['a*x'], ['a']): plot(f)\nfor i, f in enumerate(['a']): plot(f)", "for f, n in zip(['k*x'], ['a']): plot(f)\nfor i, f in enumerate(['k']): plot(f)"],
    ['formulas by name', "d = {'a': 'a*x'}\nplot(d['a'], 0, 1)", "d = {'a': 'k*x'}\nplot(d['a'], 0, 1)"],
    ['a formula for a function of the code', "def show(n, f='a'):\n    plot(f, 0, 1)\nshow('a', 'a*x')\nshow(1, f='a')", "def show(n, f='k'):\n    plot(f, 0, 1)\nshow('a', 'k*x')\nshow(1, f='k')"],
    ['a formula that depends on a word', "f = 'a*x' if n == 'a' else 'x + a'\nplot(f)", "f = 'k*x' if n == 'a' else 'x + k'\nplot(f)"],
    ['formulas of a list in one line', "[plot(f) for f in ['a*x']]", "[plot(f) for f in ['k*x']]"],
  ])('changes %s', (_, code, expected) => {
    expect(rename(code)).toBe(expected)
  })

  it.each([
    ['a variable of its own', 'a = 3\ndraw([a, 1])'],
    ['two at once', 'a, b = 1, 2\ndraw([a, b])'],
    ['a loop', 'for a in range(3):\n    draw([a, 1])'],
    ['a loop in one line', 'for a in range(3): draw([a, 1])'],
    ['a variable inside of a loop', 'for i in range(3):\n    a = i\n    draw([a, 1])\nprint(1)'],
    ['the variable of a function', 'def f(a, b=1):\n    a += b\n    return a\n'],
    ['a variable inside of a function', 'def f():\n    a = 1\n    return a\n'],
    ['the variable of a lambda', 'f = lambda a: a**2'],
    ['the variable of a list', 'print([a**2 for a in range(3) if a > 1])'],
    ['an import', 'import numpy as a\nprint(a)'],
  ])('leaves %s', (_, code) => {
    expect(rename(code)).toBe(code)
  })

  it.each([
    ['before the code sets it', 'b = 2*a\na = a + 1\ndraw([a, b])', 'b = 2*k\na = k + 1\ndraw([a, b])'],
    ['in what a loop goes through', 'for a in range(a):\n    print(a)', 'for a in range(k):\n    print(a)'],
    ['beside the variable of a list', 'print(a, [a for a in range(a)], a)', 'print(k, [a for a in range(k)], k)'],
    ['beside the variable of a lambda', 'plot(lambda a: a**2, 0, a)', 'plot(lambda a: a**2, 0, k)'],
    ['as the standard of a variable', 'def f(a=a):\n    return a\nf(a)', 'def f(a=k):\n    return a\nf(k)'],
  ])('changes only the slider %s', (_, code, expected) => {
    expect(rename(code)).toBe(expected)
  })

  // The value of the slider goes into the variable, or a formula reads the variable by the name of the slider
  it.each([
    ['a change of the slider', 'a += 1\ndraw([a, 1])', 'k += 1\ndraw([k, 1])'],
    ['a value that is only sometimes set', 'if b:\n    a = 1\ndraw([a, 1])', 'if b:\n    k = 1\ndraw([k, 1])'],
    ['a loop that goes on with it', 'for i in range(3):\n    draw([a, i])\n    a = a/2', 'for i in range(3):\n    draw([k, i])\n    k = k/2'],
    ['a formula after it', "a = 3\nplot('a*x', 0, 1)", "k = 3\nplot('k*x', 0, 1)"],
    ['a function that is called after it', 'def f(x):\n    return a*x\na = 3\nplot(f, 0, 1)', 'def f(x):\n    return k*x\nk = 3\nplot(f, 0, 1)'],
  ])('changes the variable too after %s', (_, code, expected) => {
    expect(rename(code)).toBe(expected)
  })

  it.each(['', 'a', "f'{a", "f'{a:", "'a", "'''a", 'f(a', 'a)', '(a]', 'def a', 'for a', 'lambda a', 'a =', '\\', 'a\\\n', '[a for'])('ends for %j, which is not finished', code => {
    expect(rename(code)).toHaveLength(code.length)
  })
})

it('knows every function that takes a kind, and its place', () => {
  for (const { name, arguments: list } of DRAWING_FUNCTIONS) {
    const place = list.findIndex(one => one.name === 'kind')
    if (place < 0) continue
    const call = `${name}(${list.slice(0, place).map(() => '1').join(', ')}, 'a')`
    expect(rename(call)).toBe(call)
  }
})
