import { describe, expect, it } from 'vitest'
import { insertOperator, insertShape, leave, nextEmpty, remove, select, START, step, stepUpDown, stopsOf, type, type Editing } from '../../../src/core/formula/edit'
import { latexOf, latexOfRow, readLatex } from '../../../src/core/formula/latex'
import { drop, partsAt, placesOf, take, takeDigit } from '../../../src/core/formula/move'
import { rowOf, treeOf, type Row } from '../../../src/core/formula/row'
import type { Tree } from '../../../src/core/formula/tree'

/** Types like a person. `>` in braces goes right, `_` out of the row, `<` left, `~` deletes. */
function typed(keys: string, start: Editing = START): Editing {
  const special: Record<string, (editing: Editing) => Editing> = {
    '{>}': editing => step(editing, 1), '{<}': editing => step(editing, -1), '{_}': leave, '{~}': editing => remove(editing), '{up}': editing => stepUpDown(editing, -1), '{down}': editing => stepUpDown(editing, 1),
    '{tab}': editing => nextEmpty(editing, 1) ?? editing, '{shift<}': editing => step(editing, -1, true),
  }
  return (keys.match(/\{[^}]+\}|[^]/gu) ?? []).reduce((editing, key) => (key in special ? special[key](editing) : type(editing, key)), start)
}
const latex = ({ row }: Editing) => latexOfRow(row)
const rowFrom = (text: string) => readLatex(text) as Row

describe('typing at the cursor', () => {
  it.each([
    ['x^2+1', 'x^{2} + 1'],
    ['x²+1', 'x^{2} + 1'],
    ['x^10-x', 'x^{10} - x'],
    ['x^n+1', 'x^{n + 1}'],
    ['x+1/2', String.raw`x + \frac{1}{2}`],
    ['2x/3{_}+1', String.raw`\frac{2x}{3} + 1`],
    ['sin2x)+1', String.raw`\sin\left(2x\right) + 1`],
    ['sin(x)cos(x)', String.raw`\sin\left(x\right)\cos\left(x\right)`],
    ['sinhx', String.raw`\sinh\left(x\right)`],
    ['sin(h', String.raw`\sin\left(h\right)`],
    ['arcsinx', String.raw`\arcsin\left(x\right)`],
    ['asinx', String.raw`a\sin\left(x\right)`],
    ['theta', String.raw`\theta`],
    ['epsilon', String.raw`\epsilon`],
    ['2pir', String.raw`2\pi r`],
    ['sqrta^2+b^2', String.raw`\sqrt{a^{2} + b^{2}}`],
    ['x_12+y', 'x_{12} + y'],
    ['|x|<=1', String.raw`\left|x\right| \le 1`],
    ['1,5x', '1.5x'],
    ['int0{_}1{_}x^2{_}', String.raw`\int_{0}^{1} x^{2}\,\mathrm{d}{x}`],
    ['sum1{tab}n{tab}k', String.raw`\sum_{k=1}^{n} k`],
    ['matrixa{_}-b{_}c{_}sinx', String.raw`\begin{bmatrix}a & - b \\ c & \sin\left(x\right)\end{bmatrix}`],
    ['(x+1)(x-1)', String.raw`\left(x + 1\right)\left(x - 1\right)`],
    ['1/2{up}3', String.raw`\frac{13}{2}`],
    ['x^2{down}y', 'x^{2}y'],
    ['x¹²+1', 'x^{12} + 1'],
    ['x^2{_}^3{_}+1', String.raw`\left(x^{2}\right)^{3} + 1`],
    ['2x^2{_}^3', String.raw`2\left(x^{2}\right)^{3}`],
    ['sin(x)²{_}^3', String.raw`\left(\sin\left(x\right)^{2}\right)^{3}`],
  ])('%s', (keys, expected) => {
    expect(latex(typed(keys))).toBe(expected)
  })

  it('deletes a part with something in it only at the second press', () => {
    const fraction = typed('x+1/2{_}')
    const once = remove(fraction)
    expect(latex(once)).toBe(latex(fraction))
    expect(latex(remove(once))).toBe(String.raw`x + \square`)
    expect(latex(typed('sin{~}'))).toBe(String.raw`\square`)
    // At the beginning of a root, the root goes and its inside stays
    expect(latex(typed('sqrtxy{<}{<}{~}'))).toBe('xy')
  })

  it('never writes two exponents in a row, which LaTeX cannot read', () => {
    const between = typed('x^2{_}+')
    const row = [...between.row.slice(0, 2), ...rowFrom('y^{3}').slice(1)]
    expect(latexOfRow(row)).toBe('x^{2}{}^{3}')
    expect(rowFrom(latexOfRow(row))).toEqual(row)
  })

  it('does not lose an integral with an empty limit', () => {
    const inLimit = typed('int0{_}1{_}x/2{_}{_}')
    const lower: Editing = { row: inLimit.row, cursor: { path: [[0, 2]], at: 1, from: 1 } }
    const empty = remove(lower)
    const once = remove(empty)
    expect(latex(once)).toBe(latex(empty))
    expect(once.cursor).toEqual({ path: [], at: 1, from: 0 })
    // With nothing in it, one press is enough
    expect(remove(typed('int')).row).toEqual([])
    expect(remove(typed('sum')).row).toEqual([])
  })

  it('goes through every place and back', () => {
    const { row } = typed(String.raw`int0{_}1{_}x/2`)
    const stops = stopsOf(row)
    let editing: Editing = { row, cursor: { path: [], at: 0, from: 0 } }
    const seen = [editing.cursor]
    for (let count = 1; count < stops.length; count++) seen.push((editing = step(editing, 1)).cursor)
    expect(seen.map(({ path, at }) => ({ path, at }))).toEqual(stops.map(({ path, at }) => ({ path, at })))
    for (let count = 1; count < stops.length; count++) editing = step(editing, -1)
    expect(editing.cursor.at).toBe(0)
  })

  it('puts a shape around what is selected', () => {
    const all = select(typed('x+1'), { path: [], from: 0, to: 3 })
    expect(latex(insertShape(all, { kind: 'power', exponent: '2' }))).toBe(String.raw`\left(x + 1\right)^{2}`)
    expect(latex(insertShape(all, { kind: 'root' }))).toBe(String.raw`\sqrt{x + 1}`)
    expect(latex(insertShape(all, { kind: 'fraction' }))).toBe(String.raw`\frac{x + 1}{\square}`)
    expect(latex(insertShape(all, { kind: 'matrix', lines: 2, columns: 2 }))).toBe(String.raw`\begin{bmatrix}x + 1 & \square \\ \square & \square\end{bmatrix}`)
    expect(latex(insertOperator(all, '='))).toBe(String.raw`x + 1 = \square`)
    expect(latex(typed('ab{shift<}{shift<}c'))).toBe('c')
  })
})

describe('dragging', () => {
  /** Takes the part with this LaTeX and gives what is left with all places. */
  function taken(text: string, part: string) {
    const reading = treeOf(rowFrom(text))
    const find = (tree: Tree): Tree | undefined => (latexOf(tree) === part ? tree : tree.parts.map(find).find(Boolean))
    const { rest, piece } = take(reading.tree, find(reading.tree)!)
    const now = treeOf(rowOf(rest))
    return { piece: latexOf(piece), rest: latexOf(rest), ends: placesOf(now, piece).map(place => latexOf(drop(now.tree, place, piece))), now, piece_: piece }
  }

  it('takes a term with its sign', () => {
    expect(taken('x - 3 = y', '3')).toMatchObject({ piece: '- 3', rest: 'x = y' })
    expect(taken('x - 3 = y', 'x')).toMatchObject({ piece: 'x', rest: '- 3 = y' })
    expect(taken('2x + 1', '2')).toMatchObject({ piece: '2', rest: 'x + 1' })
    expect(taken('x^{2} + 1', '2')).toMatchObject({ rest: String.raw`x^{\square} + 1` })
    expect(taken('x + 1 = y', 'x + 1')).toMatchObject({ rest: String.raw`\square = y` })
  })

  it('keeps the sign on the other side, because it does not calculate', () => {
    const { ends } = taken('x - 3 = y', '3')
    expect(ends).toContain('x = y - 3')
    expect(ends).toContain('x = - 3 + y')
    expect(ends).toContain('x - 3 = y')
    expect(ends).not.toContain('x = y + 3')
  })

  it('puts brackets where a sum becomes a factor', () => {
    const { ends } = taken(String.raw`\frac{x + 1}{y}`, 'x + 1')
    expect(ends).toContain(String.raw`y\left(x + 1\right)`)
    expect(ends).toContain('y + x + 1')
    expect(ends).toContain(String.raw`\frac{x + 1}{y}`)
  })

  it('offers places that all give a formula which can be read', () => {
    for (const text of ['a + bx = y', String.raw`\int_{0}^{1} \frac{x^{2}}{x + 1}\,\mathrm{d}{x}`, String.raw`\begin{bmatrix}\cos\left(t\right) & - \sin\left(t\right) \\ 1 & 2\end{bmatrix}`, String.raw`2\left(x - \left(a + b\right)\right)^{n}`]) {
      const row = rowFrom(text)
      const reading = treeOf(row)
      const all: Tree[] = []
      const visit = (tree: Tree) => { all.push(tree); tree.parts.forEach(visit) }
      visit(reading.tree)
      for (const part of all) {
        const { rest, piece } = take(reading.tree, part)
        const now = treeOf(rowOf(rest))
        const places = placesOf(now, piece)
        expect(places.length).toBeGreaterThan(0)
        for (const place of places) {
          const end = drop(now.tree, place, piece)
          expect(treeOf(rowOf(end)).tree, latexOf(end)).toEqual(end)
        }
      }
    }
  })

  const after = (text: string, take: (reading: ReturnType<typeof treeOf>) => { rest: Tree; piece: Tree }) => {
    const { rest, piece } = take(treeOf(rowFrom(text)))
    const now = treeOf(rowOf(rest))
    return { rest: latexOf(rest), ends: placesOf(now, piece).map(place => `${place.kind}: ${latexOf(drop(now.tree, place, piece))}`) }
  }

  it('takes one side out of a fraction, and the other side makes a new one with it', () => {
    const { rest, ends } = after(String.raw`\frac{a}{b}`, ({ tree }) => take(tree, tree.parts[1]))
    expect(rest).toBe('a')
    expect(ends).toEqual(['term: b + a', 'term: a + b', 'factor: ba', 'factor: ab', String.raw`top: \frac{b}{a}`, String.raw`bottom: \frac{a}{b}`])
  })

  it('makes a fraction of a factor, of its term, and of the whole side', () => {
    const { ends } = after('cx + a = y', ({ tree }) => take(tree, tree.parts[1]))
    for (const end of [String.raw`cx + \frac{a}{y}`, String.raw`\frac{c}{y}x + a`, String.raw`\frac{cx}{y} + a`, String.raw`\frac{cx + a}{y}`]) expect(ends).toContain(`bottom: ${end} = \\square`.replace('\\\\', '\\'))
    // Not in the small rows, and not of a fraction itself, whose sides are above and below
    expect(after('x^{2} = y', ({ tree }) => take(tree, tree.parts[1])).ends.filter(end => end.startsWith('top'))).toEqual([String.raw`top: \frac{y}{x^{2}} = \square`])
    expect(after(String.raw`\frac{a}{b} = y`, ({ tree }) => take(tree, tree.parts[1])).ends.filter(end => /^(top|bottom)/.test(end))).toEqual([])
  })

  it('takes a digit out of a number, and back into one', () => {
    const { rest, ends } = after('12 + x', ({ tree }) => takeDigit(tree, tree.parts[0], 1))
    expect(rest).toBe('1 + x')
    expect(ends).toContain('digit: 12 + x')
    expect(ends).toContain('digit: 21 + x')
    expect(ends).toContain(String.raw`factor: 1 + x \cdot 2`)
    expect(ends.filter(end => end.startsWith('factor') && /1 \\cdot 2|2 \\cdot 1/.test(end))).toEqual([])
  })

  it('takes more with each step', () => {
    const row = rowFrom('y = 3x^{2} + 1')
    const reading = treeOf(row)
    const steps = (path: [number, number][], at: number) => partsAt(reading, path, at).map(latexOf)
    // The x under the exponent goes with it
    expect(steps([], 3)).toEqual(['x^{2}', '3x^{2}', '3x^{2} + 1', 'y = 3x^{2} + 1'])
    expect(steps([[4, 0]], 0)).toEqual(['2', 'x^{2}', '3x^{2}', '3x^{2} + 1', 'y = 3x^{2} + 1'])
    // The plus belongs to the term behind it
    expect(steps([], 5)).toEqual(['1', '3x^{2} + 1', 'y = 3x^{2} + 1'])
    expect(steps([], 1)).toEqual(['y = 3x^{2} + 1'])
  })
})
