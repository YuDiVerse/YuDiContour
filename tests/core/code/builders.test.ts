import { describe, expect, it } from 'vitest'
import type { Mode } from '../../../src/core/board/schema'
import { changeWay, readForm, resizeMatrix, startForm, writeForm, type BuilderName, type Form } from '../../../src/core/code/builders'

const start = (builder: BuilderName, way?: string) => startForm(builder, '#3b82f6', way)
const lineOf = (form: Form, mode: Mode = '2d', sliders: string[] = []) => writeForm(form, { mode }, sliders).line

describe('a new form', () => {
  it.each<[BuilderName, string | undefined, Mode, string]>([
    ['vector', undefined, '2d', "draw([2, 1], color='#3b82f6')"],
    ['vector', undefined, '3d', "draw([2, 1, 1], color='#3b82f6')"],
    ['function', undefined, '2d', "plot('sin(x)', -5, 5, color='#3b82f6')"],
    ['curve', 'path', '2d', "plot_parametric('2*cos(t)', '2*sin(t)', 0, 2*np.pi, color='#3b82f6')"],
    ['curve', 'path', '3d', "plot_parametric('2*cos(t)', '2*sin(t)', 't/3', 0, 2*np.pi, color='#3b82f6')"],
    ['curve', 'equation', '2d', "plot_implicit('x**2 + y**2 - 4', -5, 5, -5, 5, color='#3b82f6')"],
    ['surface', 'height', '3d', "plot_surface('sin(x)*cos(y)', -5, 5, -5, 5)"],
    ['surface', 'equation', '3d', "plot_implicit_3d('x**2 + y**2 + z**2 - 9', -4, 4, -4, 4, -4, 4)"],
    ['matrix', 'area', '2d', "fill_determinant([[2, 1], [0, 1]], color='#3b82f6')"],
    ['matrix', 'numbers', '2d', 'draw_matrix([[2, 1], [0, 1]], [1, 3])'],
    ['text', 'words', '2d', "show_text('A point', [1, 1], side='free')"],
    ['text', 'words', '3d', "show_text('A point', [1, 1, 1], side='free')"],
    ['text', 'formula', '2d', "show_formula('a^2 + b^2 = c^2', [1, 1], side='free')"],
  ])('of %s (%s) in %s writes code', (builder, way, mode, line) => {
    expect(lineOf(start(builder, way), mode)).toBe(line)
    // And the form can read its own line
    expect(lineOf(readForm(line)!, mode)).toBe(line)
  })
})

it('uses sliders in numbers and formulas', () => {
  const vector = { ...start('vector'), values: { x: '2a', y: 'sin(a)', z: '0' } }
  expect(lineOf(vector, '2d', ['a'])).toBe("draw([2*a, np.sin(a)], color='#3b82f6')")
  const graph = start('function')
  expect(lineOf({ ...graph, values: { ...graph.values, formula: 'y = ax²' } }, '2d', ['a'])).toBe("plot('a*x**2', -5, 5, color='#3b82f6')")
})

it('says which field has which problem, and which sliders are missing', () => {
  const graph = start('function')
  expect(writeForm({ ...graph, values: { formula: 'ax + b', xMin: '5', xMax: '1' } }, { mode: '2d' }, [])).toEqual({
    line: null, unknown: ['a', 'b'],
    problems: { formula: 'a and b have no value yet.', xMax: 'The end of x must be larger than its start.' },
  })
  expect(writeForm({ ...start('vector'), values: { x: '', y: '1' } }, { mode: '2d' }, []).problems).toEqual({ x: 'Write a number.' })
  const matrix = { ...start('matrix'), matrix: [['1', 'k'], ['0', '1']] }
  expect(writeForm(matrix, { mode: '2d' }, []).problems).toEqual({ '0,1': 'k has no value yet.' })
})

it('reads a comma as in 1,5', () => {
  expect(lineOf({ ...start('vector'), values: { x: '1,5', y: '−2', z: '0' } })).toBe("draw([1.5, -2], color='#3b82f6')")
})

it.each([
  ["plot('x**2**3', 0, 1, color='#ff0000')"],
  ["plot('2*e+3', 0, 2*np.e+3, color='#ff0000')", "plot('2*e + 3', 0, 2*np.e + 3, color='#ff0000')"],
  ["plot('np.sin(x)**(2)', -np.pi/2, np.sqrt(2), color='#ff0000')", "plot('sin(x)**2', -np.pi/2, np.sqrt(2), color='#ff0000')"],
  ["draw([1e-3*2, .5], color='#ff0000')"],
])('writes %s with the same meaning', (line, back = line) => {
  expect(lineOf(readForm(line)!)).toBe(back)
})

it('keeps arguments that it does not show', () => {
  const line = "plot_implicit('x*y - 1', -5, 5, -5, 5, color='#ff0000', resolution=400)"
  expect(lineOf(readForm(line)!)).toBe(line)
})

it.each([
  'plot(lambda x: x**2, -5, 5)', "plot('x', x_min=0, x_max=1, color='#ff0000')", 'draw([1, 2])', "draw(v, color='#ff0000')", "print('x')", 'x = 1',
  "draw([1, 2], color=c)", "draw_matrix(m, [0, 0])",
  // The text for the form would mean something else
  "draw([v[0], 1], color='#ff0000')", "draw([1_000, 1], color='#ff0000')", "draw([1, 2j], color='#ff0000')", "plot('x', 0, f(2), color='#ff0000')",
  "plot('x|1', 0, 1, color='#ff0000')", "draw_matrix([[1, v[0]]], [0, 0])", "draw([1, 2)], color='#ff0000')",
])('leaves %s to the editor', line => {
  expect(readForm(line)).toBeNull()
})

it('changes the size of a matrix, and makes it square for an area', () => {
  expect(resizeMatrix([['2', '1'], ['0', '1']], 3, 3)).toEqual([['2', '1', '0'], ['0', '1', '0'], ['0', '0', '1']])
  expect(resizeMatrix([['2', '1'], ['0', '1']], 1, 2)).toEqual([['2', '1']])
  const wide = { ...start('matrix', 'numbers'), matrix: [['1', '2', '3', '4']] }
  expect(changeWay(wide, 'area', '#000000').matrix).toEqual([['1', '2'], ['0', '1']])
})

describe('texts', () => {
  const words = start('text', 'words')
  const change = (form: Form, values: Record<string, string>): Form => ({ ...form, values: { ...form.values, ...values } })

  it('write every part of their look, and only what is not usual', () => {
    const form = change({ ...words, color: '#ff0000' }, {
      text: "Two\nlines, it's", side: 'above left', distance: '4', size: '2a', bold: 'True', italic: 'True', font: 'serif', fixed: 'True', width: '10', turn: '90', background: 'True', border: '#00ff00', opacity: '0.5', plane: 'xz',
    })
    const look = "color='#ff0000', side='above left', distance=4, size=2*a, bold=True, italic=True, font='serif', fixed=True, width=10, turn=90, background=True, border='#00ff00', opacity=0.5"
    expect(lineOf(form, '2d', ['a'])).toBe(`show_text('Two\\nlines, it\\'s', [1, 1], ${look})`)
    expect(lineOf(form, '3d', ['a'])).toBe(`show_text('Two\\nlines, it\\'s', [1, 1, 1], ${look}, plane='xz')`)
    for (const mode of ['2d', '3d'] as const) {
      const line = lineOf(form, mode, ['a'])!
      expect(lineOf(readForm(line)!, mode, ['a'])).toBe(line)
    }
  })

  it('have no side and no distance in a corner', () => {
    const form = change(words, { place: 'top left', distance: '4', plane: 'xy', x: 'not a number' })
    expect(lineOf(form, '3d')).toBe("show_text('A point', 'top left')")
    expect(readForm("draw_matrix([[1, 2]], 'bottom right', size=20)")!.values).toMatchObject({ place: 'bottom right', size: '20', side: 'below right' })
  })

  it('keep the backslashes of a formula readable', () => {
    const line = String.raw`show_formula(r'\frac{a}{b}', [1, 2])`
    const form = readForm(line)!
    expect(form.values.latex).toBe(String.raw`\frac{a}{b}`)
    expect(lineOf(form)).toBe(line)
    // An r before the quotes cannot have these inside
    for (const latex of ["f'\\,", '\\alpha\\']) expect(readForm(lineOf(change(form, { latex }))!)!.values.latex).toBe(latex)
  })

  it('stay when words become a formula, except for the words', () => {
    const form = changeWay(change(words, { place: 'top left', bold: 'True', italic: 'True', background: '0.5' }), 'formula', '#000000')
    expect(lineOf(form)).toBe("show_formula('a^2 + b^2 = c^2', 'top left', bold=True, background=0.5)")
  })

  it('have a colour with all of its digits, because its strength is written behind them', () => {
    expect(readForm("show_text('a', [0, 0], background='#fde', border='#ABCD')")!.values).toMatchObject({ background: '#ffddee', border: '#aabbccdd' })
    expect(readForm("show_text('a', [0, 0], background='#fdea8')")).toBeNull()
  })

  it('say what is missing', () => {
    expect(writeForm(change(words, { text: ' ', size: 'k' }), { mode: '2d' }, [])).toMatchObject({ line: null, problems: { text: 'Write some words.', size: 'k has no value yet.' } })
  })

  it.each([
    "show_text(f'{a}', [0, 0])", "show_text('a', p)", "show_text('a', 'middle')", "show_text('a', [0, 0], side='somewhere')", "show_text('a', [0, 0], plane=[u, v])",
    "show_formula('a', [0, 0], width=3)", "show_formula('a', [0, 0], italic=True)", "show_text('a', [0, 0], font='Arial')", "show_text('a', [0, 0], background=2)", "show_text('a', [0, 0], border=0.5)", "show_text('a', [0, 0], background='red')", "show_text('a')", "show_text('a', [0, 0], units='yes')", "draw_matrix([[1]], [0, 0], place='point')",
  ])('are left to the editor when the form cannot show them: %s', line => {
    expect(readForm(line)).toBeNull()
  })
})
