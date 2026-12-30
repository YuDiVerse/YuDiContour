import { describe, expect, it } from 'vitest'
import { select, START, type, type Editing } from '../../src/core/formula/edit'
import { latexOf, latexOfRow, readLatex } from '../../src/core/formula/latex'
import { treeOf, type Atom, type Path, type Row } from '../../src/core/formula/row'
import { isSame } from '../../src/core/formula/tree'
import { dragLoose, dragPart, grabbed, layAside, putAtCursor, putDown, reduce, rowWith, startDesk, widened, type Desk } from '../../src/trial/desk'
import { entryAt, HALF, middleFor, MOST, placeOf, RADIUS, RING } from '../../src/trial/directions'
import { boxOf, boxOfEmpty, cursorBox, isMarkOf, markedLatex, nearestPlace, nearestStop, signAt } from '../../src/trial/picture'
import { goalOf, nextRun, startOf, TASKS, WAY_NAMES, type Result } from '../../src/trial/tasks'
import { outlineOf } from '../text/outlines'

const rowFrom = (latex: string) => readLatex(latex) as Row
const edited = (latex: string): Editing => ({ row: rowFrom(latex), cursor: { path: [], at: 0, from: 0 } })
async function pictureOf(row: Row) {
  const { latex, read } = markedLatex(row)
  return read(await outlineOf(latex))
}

const markedLatexMarks = (row: Row) => markedLatex(row).read({ width: 0, ascent: 0, descent: 0, glyphs: [], letters: [], meaning: ['math'], parts: [] })

/** Drags what is at a sign of the outer row to where the formula becomes `end`, or beside it. */
function moved(desk: Desk, index: number, end: string) {
  const reading = treeOf(desk.editing.row)
  const drag = dragPart(desk.editing.row, reading, grabbed(desk.editing, reading, [], index)!)
  const place = drag.places.find(one => latexOfRow(rowWith(drag, one).row) === end) ?? null
  if (end) expect(place, `${latexOf(drag.piece)} to ${end}`).not.toBeNull()
  return { drag, desk: putDown(desk, drag, place, 100, 100), ...(place ? rowWith(drag, place) : { row: drag.row, mine: new Set<Atom>() }) }
}

describe('the ring', () => {
  it('has at most eight entries in each ring', () => {
    expect(RING.length).toBeLessThanOrEqual(MOST)
    for (const one of RING) if ('entries' in one) expect(one.entries.length, one.name).toBeLessThanOrEqual(MOST)
  })

  it('knows the direction of every entry, and none in the middle', () => {
    for (const count of [5, 7, 8]) for (let index = 0; index < count; index++) expect(entryAt(...placeOf(index, count), count)).toBe(index)
    expect(entryAt(3, -4, 8)).toBeNull()
  })

  it('has circles that do not touch', () => {
    const [[ax, ay], [bx, by]] = [placeOf(0, MOST), placeOf(1, MOST)]
    expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(2 * HALF + 8)
  })

  it('stays complete at the border of the window', () => {
    for (const [width, height] of [[1280, 800], [390, 700]]) for (const point of [[0, 0], [width, height], [width / 2, 3], [width, 200]] as const) {
      const [x, y] = middleFor(point, width, height)
      for (const [at, size] of [[x, width], [y, height]]) {
        expect(at - RADIUS - HALF).toBeGreaterThanOrEqual(0)
        expect(at + RADIUS + HALF).toBeLessThanOrEqual(size)
      }
    }
    expect(middleFor([600, 400], 1280, 800)).toEqual([600, 400])
  })

  it('gives a formula that can be read with every entry', async () => {
    for (const one of RING) for (const entry of 'entries' in one ? one.entries : [one]) {
      const end = entry.does(select(edited('xy'), { path: [], from: 0, to: 1 }))
      expect(treeOf(end.row).tree.kind, entry.name).toBeTruthy()
      await expect(outlineOf(entry.latex), entry.name).resolves.toBeTruthy()
      await expect(outlineOf(latexOfRow(end.row)), entry.name).resolves.toBeTruthy()
    }
  })
})

describe('the picture', () => {
  it('finds each sign and each empty place again', async () => {
    const row = rowFrom(String.raw`\frac{x + 1}{\square} = \sqrt{y}`)
    const picture = await pictureOf(row)
    const fraction = boxOf(picture, { path: [], from: 0, to: 1 })!
    const top = boxOf(picture, { path: [[0, 0]], from: 0, to: 3 })!
    const empty = boxOfEmpty(picture, [[0, 1]], 0)!
    expect(top.bottom).toBeLessThan(empty.top)
    expect(fraction.left).toBeLessThanOrEqual(top.left)
    expect(fraction.bottom).toBeGreaterThanOrEqual(empty.bottom)
    expect(signAt(picture, (empty.left + empty.right) / 2, (empty.top + empty.bottom) / 2, 0)).toEqual({ path: [[0, 1]], at: 0, isEmpty: true })
    const y = boxOf(picture, { path: [[2, 0]], from: 0, to: 1 })!
    expect(signAt(picture, (y.left + y.right) / 2, (y.top + y.bottom) / 2, 0)).toMatchObject({ path: [[2, 0]], at: 0 })
    expect(picture.marks.every(({ glyphs }) => glyphs.length > 0)).toBe(true)
  })

  it('puts the cursor where one points', async () => {
    const row = rowFrom('x^{2} + y')
    const picture = await pictureOf(row)
    for (const stop of [{ path: [], at: 0 }, { path: [], at: 3 }, { path: [], at: 4 }] as const) {
      const box = cursorBox(picture, row, stop.path, stop.at)
      expect(nearestStop(picture, row, box.left, (box.top + box.bottom) / 2)).toEqual(stop)
    }
    const two = boxOf(picture, { path: [[1, 0]], from: 0, to: 1 })!
    expect(nearestStop(picture, row, two.left, two.top).path).toEqual([[1, 0]])
  })
})

describe('the desk', () => {
  it('takes one sign, and after a selection what is selected', () => {
    const editing = edited('y = 3x^{2} + 12')
    const reading = treeOf(editing.row)
    const taken = (at: number, now = editing, path: Path = []) => latexOf(dragPart(editing.row, reading, grabbed(now, reading, path, at)!).piece)
    expect([0, 2, 3, 5, 6, 7].map(at => taken(at))).toEqual(['y', '3', 'x^{2}', '12', '1', '2'])
    expect(taken(0, editing, [[4, 0]])).toBe('2')
    const once = widened(editing, reading, [], 2)!
    expect(taken(2, once)).toBe('3')
    const twice = widened(once, reading, [], 2)!
    expect(taken(3, twice)).toBe('3x^{2}')
    expect(taken(3, widened(twice, reading, [], 2)!)).toBe('3x^{2} + 12')
    // A number that is selected stays together
    expect(taken(6, widened(editing, reading, [], 6)!)).toBe('12')
  })

  it('moves the parts of the second task', () => {
    let { desk } = startDesk(startOf(TASKS[1]))
    const move = (index: number, end: string) => { desk = moved(desk, index, end).desk }
    // First without a place, so it lies beside the formula
    move(5, '')
    expect(desk.loose.map(({ tree }) => latexOf(tree))).toEqual(['y'])
    expect(latexOfRow(desk.editing.row)).toBe(String.raw`a + bx = \square`)
    // The plus takes its term
    move(1, 'a = bx')
    move(0, String.raw`\square = bx + a`)
    const loose = dragLoose(treeOf(desk.editing.row), desk.loose[0])
    expect(loose.places.map(place => latexOfRow(rowWith(loose, place).row))).toContain('y = bx + a')
  })

  it('knows which signs of the new formula are the piece', () => {
    const colours = (formula: string, index: number, end: string) => {
      const { row, mine } = moved({ editing: edited(formula), loose: [] }, index, end)
      const { marks } = markedLatexMarks(row)
      return marks.map(mark => (isMarkOf(mark, row, mine) ? 1 : 0)).join('')
    }
    expect(colours('ab', 0, 'ba')).toBe('01')
    expect(colours('12 + x', 0, '21 + x')).toBe('0100')
    // The bar, the top and the bottom
    expect(colours('ab', 1, String.raw`\frac{a}{b}`)).toHaveLength(3)
    expect(colours('ab', 1, String.raw`\frac{a}{b}`).replaceAll('0', '')).toBe('1')
  })

  it.each([
    // x is taken out of a + bx, and the formula without it is a + b
    ['beside the b', 0, -0.25, 'a + bx'],
    ['a little above the middle', 0, -0.5, 'a + bx'],
    ['below the b', -0.3, 0.45, String.raw`a + \frac{b}{x}`],
    ['above the b', -0.3, -1, String.raw`a + \frac{x}{b}`],
    ['farther below', -0.3, 1.1, String.raw`\frac{a + b}{x}`],
    ['a little behind it', 0.5, -0.25, 'a + b + x'],
    ['far behind it', 2, -0.25, 'a + b + x'],
    ['far below', 0, 3, null],
  ])('finds the place by the height: %s', async (_, right, y, end) => {
    const editing = edited('a + bx')
    const reading = treeOf(editing.row)
    const drag = dragPart(editing.row, reading, grabbed(editing, reading, [], 3)!)
    const picture = await pictureOf(drag.row)
    const place = nearestPlace(picture, drag.row, drag.places, picture.width + right, y, 0.8)
    expect(place && latexOfRow(rowWith(drag, place).row)).toBe(end)
  })

  it('takes a number whole at its brackets and at its point', () => {
    const taken = (formula: string, path: Path, at: number) => {
      const row = rowFrom(formula)
      const editing: Editing = { ...START, row }
      const reading = treeOf(row)
      return latexOf(dragPart(row, reading, grabbed(editing, reading, path, at)!).piece)
    }
    expect(taken(String.raw`\left(12\right)`, [], 0)).toBe('12')
    expect(taken(String.raw`\left(12\right)`, [[0, 0]], 1)).toBe('2')
    expect(['1.5', '1.5', '.5'].map((text, index) => taken(text, [], [1, 0, 1][index]))).toEqual(['1.5', '1', '.5'])
  })

  it('can always go back, and a drag to there changes nothing', () => {
    const more = ['x^{\\frac{1}{2}}', String.raw`\left(a + b\right)x`, String.raw`1 + \frac{a + b}{c}`, String.raw`\frac{\frac{a}{b}}{c}`, String.raw`2 \cdot 3`, '3 - x', '1.5']
    for (const formula of [...more, ...TASKS.map(({ goal }) => goal)]) {
      const editing = edited(formula)
      const reading = treeOf(editing.row)
      for (const { path, index, isEmpty } of markedLatexMarks(editing.row).marks) {
        const grab = isEmpty ? null : grabbed(editing, reading, path, index)
        if (!grab) continue
        const drag = dragPart(editing.row, reading, grab)
        const desk = { editing, loose: [] }
        expect(putDown(desk, drag, 'home', 0, 0)).toBe(desk)
        const { row, mine } = rowWith(drag, 'home')
        expect(row).toBe(editing.row)
        expect(mine.size).toBeGreaterThan(0)
      }
    }
  })

  it('has places for digits and for factors beside a number', () => {
    const ends = (formula: string, index: number) => {
      const editing = edited(formula)
      const reading = treeOf(editing.row)
      const drag = dragPart(editing.row, reading, grabbed(editing, reading, [], index)!)
      return drag.places.map(place => latexOfRow(rowWith(drag, place).row))
    }
    expect(ends(String.raw`2 \cdot 3`, 2)).toEqual(expect.arrayContaining([String.raw`2 \cdot 3`, String.raw`3 \cdot 2`, '23', '32', '2 + 3']))
    expect(ends(String.raw`x5 \cdot 7`, 0)).toEqual(expect.arrayContaining([String.raw`5x \cdot 7`]))
    // Never two points
    expect(ends('1.5 + 2.5', 4).filter(end => /\.\d*\./.test(end))).toEqual([])
  })

  it('counts what was taken back', () => {
    let steps = startDesk()
    const edit = (to: Editing, isRemoving = false) => { steps = reduce(steps, { does: 'edit', to, isRemoving }) }
    edit(type(steps.desk.editing, 'x'))
    edit(type(steps.desk.editing, 'y'))
    expect(steps.wrong).toBe(0)
    edit({ ...START }, true)
    expect(steps.wrong).toBe(1)
    steps = reduce(steps, { does: 'undo' })
    expect(steps).toMatchObject({ wrong: 2 })
    expect(latexOfRow(steps.desk.editing.row)).toBe('xy')
    steps = reduce(reduce(steps, { does: 'undo' }), { does: 'redo' })
    expect(steps.wrong).toBe(3)
    expect(latexOfRow(steps.desk.editing.row)).toBe('xy')
  })

  it('counts a piece that was dropped in the wrong place, and not one that goes back', () => {
    let steps = startDesk(rowFrom('a + bx = y'))
    const move = (index: number, end: string) => {
      const { desk, drag } = moved(steps.desk, index, end)
      steps = reduce(steps, { does: 'lay', desk, drag, isPlaced: true })
      expect(latexOfRow(steps.desk.editing.row)).toBe(end)
    }
    move(0, 'a + bx = y')
    expect(steps).toMatchObject({ wrong: 0, past: [] })
    move(0, 'bx = a + y')
    expect(steps.wrong).toBe(0)
    // The a is taken again at once, and then something else
    move(3, 'bx = y + a')
    expect(steps.wrong).toBe(1)
    move(3, 'y + bx = a')
    expect(steps.wrong).toBe(1)
  })

  it('works without a drag too: aside, and back at the cursor', () => {
    const desk = { editing: select(edited('x - 3 = y'), { path: [], from: 2, to: 3 }), loose: [] }
    const aside = layAside(desk, 0, 0)!
    expect(latexOfRow(aside.editing.row)).toBe('x = y')
    const back = putAtCursor({ ...aside, editing: { ...aside.editing, cursor: { path: [], at: 3, from: 3 } } }, aside.loose[0])
    expect(latexOfRow(back.editing.row)).toBe('x = y - 3')
    expect(back.loose).toEqual([])
  })

  it.each([
    ['2', 1, '3', String.raw`2 \cdot 3`],
    ['2', 0, '3', String.raw`3 \cdot 2`],
    ['x', 1, '3', String.raw`x \cdot 3`],
    [String.raw`2 \cdot`, 2, 'a + b', String.raw`2 \cdot \left(a + b\right)`],
    ['x -', 2, 'a + b', String.raw`x - \left(a + b\right)`],
    ['x +', 2, 'a + b', 'x + a + b'],
    ['x +', 2, '-a', String.raw`x + \left(- a\right)`],
    ['x', 1, '-a', 'x - a'],
    ['x^{2}', 2, 'a + b', String.raw`x^{2}\left(a + b\right)`],
    ['y =', 2, 'a + b', 'y = a + b'],
    ['^{2}', 0, 'ab', String.raw`\left(ab\right)^{2}`],
  ])('keeps what a piece means: %s at %i gets %s', (formula, at, piece, expected) => {
    const editing: Editing = { row: rowFrom(formula), cursor: { path: [], at, from: at } }
    const { row } = putAtCursor({ editing, loose: [] }, { id: 1, tree: treeOf(rowFrom(piece)).tree, x: 0, y: 0 }).editing
    expect(latexOfRow(row)).toBe(expected)
  })

  it('takes the power of a function as one part', () => {
    const row = rowFrom(String.raw`3\sin^{2}\left(x\right) + 1`)
    const reading = treeOf(row)
    const once = select({ ...START, row }, { path: [], from: 1, to: 4 })
    expect(latexOf(layAside({ editing: once, loose: [] }, 0, 0)!.loose[0].tree)).toBe(String.raw`\sin^{2}\left(x\right)`)
    expect(latexOf(grabbed(once, reading, [], 1)!.part)).toBe(String.raw`\sin^{2}\left(x\right)`)
    expect(widened(once, reading, [], 1)!.cursor).toEqual({ path: [], at: 4, from: 0 })
  })
})

describe('the tasks', () => {
  it('can be read, and the start is not the goal', () => {
    for (const task of TASKS) expect(isSame(goalOf(task), treeOf(startOf(task)).tree), task.name).toBe(false)
  })

  it('asks for each task in each way, with another way first each time', () => {
    const results: Result[] = []
    const order: string[] = []
    for (let run = nextRun(results); run; run = nextRun(results)) {
      order.push(`${run.task} ${run.way}`)
      results.push({ ...run, seconds: 1, wrong: 0, inputs: [] })
    }
    expect(new Set(order).size).toBe(15)
    expect(order.filter((_, index) => index % 3 === 0)).toEqual(['0 ring', '1 typing', '2 both', '3 ring', '4 typing'])
    expect(WAY_NAMES).toHaveLength(4)
  })
})
