import { describe, expect, it } from 'vitest'
import { toPython } from '../../../src/core/code/formula'
import { latexOf, treeOfLatex } from '../../../src/core/formula/latex'
import { pythonOf, treeOfPython } from '../../../src/core/formula/python'
import { rowOf, treeOf } from '../../../src/core/formula/row'
import { call, fraction, integral, matrix, name, negative, number, power, product, relation, root, slot, sum, total, type Tree } from '../../../src/core/formula/tree'
import { randomFormulas } from './random'

const [x, y, one, two] = [name('x'), name('y'), number('1'), number('2')]

const KNOWN: [Tree, latex: string, python: string][] = [
  [sum([power(x, two), one], ['+', '+']), 'x^{2} + 1', 'x**2 + 1'],
  [fraction(sum([x, one], ['+', '-']), product([two, x])), String.raw`\frac{x - 1}{2x}`, '(x - 1)/(2*x)'],
  [product([two, number('3')]), String.raw`2 \cdot 3`, '2*3'],
  [product([x, sum([x, one], ['+', '+'])]), String.raw`x\left(x + 1\right)`, 'x*(x + 1)'],
  [sum([x, sum([y, one], ['+', '+'])], ['+', '-']), String.raw`x - \left(y + 1\right)`, 'x - (y + 1)'],
  [power(negative(x), two), String.raw`\left(- x\right)^{2}`, '(-x)**2'],
  [negative(power(x, two)), '- x^{2}', '-x**2'],
  [power(call('sin', x), two), String.raw`\sin^{2}\left(x\right)`, 'sin(x)**2'],
  [root(sum([power(name('a'), two), power(name('b'), two)], ['+', '+'])), String.raw`\sqrt{a^{2} + b^{2}}`, 'sqrt(a**2 + b**2)'],
  [root(x, number('4')), String.raw`\sqrt[4]{x}`, 'power(x, 1/4)'],
  [integral(fraction(power(x, two), two), x, [number('0'), one]), String.raw`\int_{0}^{1} \frac{x^{2}}{2}\,\mathrm{d}{x}`, 'quad(lambda x: x**2/2, 0, 1)[0]'],
  [total(fraction(one, name('k')), name('k'), one, name('n')), String.raw`\sum_{k=1}^{n} \frac{1}{k}`, 'sum(1/k for k in range(1, n + 1))'],
  [total(name('k'), name('k'), one, number('10')), String.raw`\sum_{k=1}^{10} k`, 'sum(k for k in range(1, 11))'],
  [matrix(2, [one, two, number('3'), name('theta')]), String.raw`\begin{bmatrix}1 & 2 \\ 3 & \theta\end{bmatrix}`, 'np.array([[1, 2], [3, theta]])'],
  [product([matrix(1, [one, two]), matrix(2, [x, y])]), String.raw`\begin{bmatrix}1 \\ 2\end{bmatrix}\begin{bmatrix}x & y\end{bmatrix}`, 'np.array([[1], [2]])@np.array([[x, y]])'],
]

describe('a formula as a tree', () => {
  it.each(KNOWN)('%# is written and read', (tree, latex, python) => {
    expect(latexOf(tree)).toBe(latex)
    expect(pythonOf(tree)).toEqual({ code: python })
    expect(treeOfLatex(latex)).toEqual(tree)
    expect(treeOfPython(python)).toEqual(tree)
  })

  it('comes back from LaTeX and from Python without a change, 500 times', () => {
    const next = randomFormulas(23)
    const kinds = new Set<string>()
    const note = (tree: Tree) => { kinds.add(tree.kind); tree.parts.forEach(note) }
    for (let count = 0; count < 500; count++) {
      const tree = next()
      note(tree)
      const [latex, python] = [latexOf(tree), pythonOf(tree)]
      expect(treeOfLatex(latex), latex).toEqual(tree)
      expect(treeOf(rowOf(tree)).tree, latex).toEqual(tree)
      if ('problem' in python) throw new Error(`${latex}: ${python.problem}`)
      expect(treeOfPython(python.code), python.code).toEqual(tree)
      // One after the other
      expect(latexOf(treeOfPython(python.code) as Tree)).toBe(latex)
    }
    expect([...kinds].sort()).toEqual(['fraction', 'function', 'integral', 'matrix', 'name', 'number', 'power', 'product', 'root', 'sum', 'total'])
  })

  it('comes back from LaTeX with equations too', () => {
    const next = randomFormulas(5, true)
    for (let count = 0; count < 500; count++) {
      const tree = next()
      expect(treeOfLatex(latexOf(tree)), latexOf(tree)).toEqual(tree)
    }
  })

  it('reads LaTeX as people write it', () => {
    const same = (latex: string, tree: Tree) => expect(treeOfLatex(latex), latex).toEqual(tree)
    same('x^2+1', KNOWN[0][0])
    same(String.raw`\int_0^1 \dfrac{x^2}{2} dx`, KNOWN[10][0])
    same(String.raw`\int \sin x \, dx`, integral(call('sin', x), x))
    same(String.raw`\sin 2x`, call('sin', product([two, x])))
    same(String.raw`\sin^{-1} x`, call('arcsin', x))
    same(String.raw`2\pi r`, product([two, name('pi'), name('r')]))
    same(String.raw`\left|x\right| \le |y|`, relation([call('abs', x), call('abs', y)], ['<=']))
    same('1/2', fraction(one, two))
    same(String.raw`\sum_{k=1}^n (k + 1)`, total(sum([name('k'), one], ['+', '+']), name('k'), one, name('n')))
    same(String.raw`\begin{pmatrix} 1 & 2 \end{pmatrix}`, matrix(2, [one, two]))
  })

  it('says what it cannot read', () => {
    for (const latex of [String.raw`\frac{1}`, String.raw`\foo x`, '(x', 'x)', 'x}', String.raw`\begin{cases} x \end{cases}`, String.raw`\int x`, '2_3', String.raw`\begin{bmatrix}1 & 2 \\ 3\end{bmatrix}`]) {
      expect(treeOfLatex(latex), latex).toHaveProperty('problem')
    }
    for (const code of ['x +', 'x)', '(x', 'x if x > 0 else 1', 'x % 2', 'f(x) y', 'quad(x)', 'sum(k for k in range(1, n))', '"x"']) expect(treeOfPython(code), code).toHaveProperty('problem')
  })

  it('reads the Python of the forms', () => {
    const python = (text: string) => treeOfPython(toPython(text, { variables: ['x', 'y'], result: 'z' }).code)
    expect(python('z = 2sin x cos x')).toEqual(product([two, call('sin', x), call('cos', x)]))
    expect(python('x² − |y|')).toEqual(sum([power(x, two), call('abs', y)], ['+', '-']))
    expect(python('sin⁻¹(x)')).toEqual(call('arcsin', x))
    expect(treeOfPython('np.sin(x)/2')).toEqual(fraction(call('sin', x), two))
    expect(treeOfPython('2e-3')).toEqual(product([two, power(number('10'), negative(number('3')))]))
    expect(treeOfPython('a*b/c')).toEqual(fraction(product([name('a'), name('b')]), name('c')))
  })

  it('writes no zeros before a number, which Python refuses', () => {
    expect(['05 + 0', '00.50', '007'].map(text => pythonOf(treeOfLatex(text) as Tree))).toEqual([{ code: '5 + 0' }, { code: '0.50' }, { code: '7' }])
  })

  it('has no Python where there is no value', () => {
    for (const tree of [sum([x, slot()], ['+', '+']), relation([x, one], ['=']), integral(x, x), power(matrix(1, [one]), two), call('sin', matrix(1, [one])), fraction(one, matrix(1, [one]))]) {
      expect(pythonOf(tree)).toHaveProperty('problem')
    }
    expect(pythonOf(relation([x, one], ['<=']))).toEqual({ code: 'x <= 1' })
  })

  it('shows an empty place as a square, and reads what is unfinished', () => {
    expect(latexOf(fraction(slot(), x))).toBe(String.raw`\frac{\square}{x}`)
    expect(treeOfLatex(String.raw`x + \square`)).toEqual(sum([x, slot()], ['+', '+']))
    expect(latexOf(product([slot(), x, slot(), y]))).toBe(String.raw`\square \cdot x \cdot \square \cdot y`)
    expect(treeOfLatex(latexOf(product([slot(), x, slot(), y])))).toEqual(product([slot(), x, slot(), y]))
  })
})
