import { boardFile, expect, SLOW, test } from './fixtures'

/** Words and formulas on a flat board. That they do not lie on each other has its test in `texts.3d.spec.ts`. */

const SQUARE = String.raw`show_formula(r'\rule{4em}{4em}', [2, 2], color='#ff0000', size=20, side='center')`
const AREA = "fill_determinant([[4, 0], [0, 4]], color='#0000ffff')"

test('puts a formula behind an area that comes later in the code, and before one that comes earlier', async ({ board }) => {
  await board.show(boardFile([{ code: `${SQUARE}\n${AREA}` }]))
  await board.shows('blue', 10_000, SLOW)
  await board.showsTexts(1)
  await board.shows('red', 0)

  await board.canvas.click()
  await board.run(`${AREA}\n${SQUARE}`)
  await board.shows('red', 3000)
  // Its middle is at the point, and it is 80 pixels wide
  const { left, top, width, height } = await board.drawnIn('red')
  const canvas = (await board.canvas.boundingBox())!
  const [x, y] = await board.at(2, 2)
  expect(Math.abs(left + width / 2 - (x - canvas.x))).toBeLessThan(2)
  expect(Math.abs(top + height / 2 - (y - canvas.y))).toBeLessThan(2)
  expect(Math.abs(width - 80)).toBeLessThan(3)
})

test('makes a text at a point larger with every zoom, one in a corner with its frame, and a fixed one never', async ({ board, page }) => {
  await board.show(boardFile([{ code: "show_text('point', [0, 0], side='center')\nshow_text('corner', 'top left')\nshow_text('fixed', [0, -1], side='center', fixed=True)" }]))
  await board.showsTexts(3, SLOW)
  const heights = async () => {
    await expect.poll(async () => (await board.drawnTexts())?.length ?? 0).toBeGreaterThan(0)
    const texts = (await board.drawnTexts())!
    return ['point', 'corner', 'fixed'].map(name => { const { box } = texts.find(({ text }) => text === name)!; return box.max[1] - box.min[1] })
  }
  const times = (now: number[], before: number[]) => now.map((height, index) => height / before[index])
  const [first, middle] = [await heights(), await board.at(0, 0)]
  const zoomIn = async (before: number[]) => {
    await page.mouse.move(...middle)
    await page.mouse.wheel(0, -300)
    // Then the board says again what it shows
    await expect.poll(async () => (await heights())[0]).toBeGreaterThan(1.2 * before[0])
  }

  await zoomIn(first)
  const [point, corner, fixed] = times(await heights(), first)
  expect(point).toBeGreaterThan(1.2)
  expect(corner).toBeCloseTo(point, 3)
  expect(fixed).toBeCloseTo(1, 3)

  // The wheel over a selected frame zooms what is in it
  const second = await heights()
  await page.mouse.click(...middle)
  await zoomIn(second)
  const [inFrame, inCorner, stays] = times(await heights(), second)
  expect(inFrame).toBeGreaterThan(1.2)
  expect(inCorner).toBeCloseTo(1, 3)
  expect(stays).toBeCloseTo(1, 3)
})

test('lets numbers and legends grow with their frame when the user prefers that', async ({ board, page }) => {
  await board.show(boardFile([{ code: "scatter([1, 2, 3], [1, 3, 2], group=['a', 'b', 'a'])" }]))
  const heightOf = async (kind: string) => {
    await expect.poll(async () => (await board.drawnTexts())?.some(one => one.kind === 'legend') ?? false, SLOW).toBe(true)
    const { box } = (await board.drawnTexts())!.find(one => one.kind === kind && one.frame !== null)!
    return box.max[1] - box.min[1]
  }
  const before = [await heightOf('number'), await heightOf('legend')]
  await page.getByRole('button', { name: 'Zoom in' }).click()
  expect([await heightOf('number'), await heightOf('legend')]).toEqual(before)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('radio', { name: 'Grows with the frame' }).check({ force: true })
  await page.keyboard.press('Escape')
  await expect.poll(() => heightOf('number')).toBeGreaterThan(1.1 * before[0])
  expect((await heightOf('legend')) / before[1]).toBeCloseTo((await heightOf('number')) / before[0], 1)
})

test('covers a text with a frame that lies on top', async ({ board }) => {
  const [below, above] = [{ code: SQUARE, x: -7, y: -4 }, { code: "plot('x', -1, 1, color='#0000ff')", x: -3, y: -4 }]
  await board.show(boardFile([below, above]))
  await board.shows('blue', 50, SLOW)
  await board.shows('red', 0)
  await board.showsTexts(1)
})

test('writes words and a formula with the form, and changes where they are', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.tools.getByRole('button', { name: 'Text' }).click()
  const form = page.getByRole('form')
  const line = page.getByTestId('written-line')
  await form.getByRole('textbox', { name: 'Words' }).fill('The top\nof the "hill"')
  await expect(line).toHaveText(`show_text('The top\\nof the "hill"', [1, 1], side='free')`)
  await form.getByRole('radio', { name: 'below right' }).check({ force: true })
  await expect(line).toContainText("[1, 1]")
  await expect(line).not.toContainText('side=')
  await form.getByLabel('Place').selectOption('In the bottom left corner')
  await expect(form.getByRole('textbox', { name: 'Coordinate x' })).toHaveCount(0)
  await form.getByText('Border, turn and more').click()
  await form.getByRole('textbox', { name: 'Size' }).fill('30')
  await form.getByRole('checkbox', { name: 'Bold' }).check()
  await form.getByRole('radio', { name: 'Serif' }).check({ force: true })
  await form.getByRole('radio', { name: 'As the frame' }).first().check({ force: true })
  await expect(line).toContainText("size=30, bold=True, font='serif', background=True")
  await form.getByRole('slider', { name: 'Strength' }).fill('50')
  await expect(line).toContainText('background=0.5')
  await form.getByRole('button', { name: 'Add' }).click()
  await expect(form).toBeHidden()
  await board.showsTexts(1, SLOW)
  const text = (await board.drawnTexts())!.find(({ kind }) => kind === 'text')!
  // The frame goes from x = -7 and y = -3 on the board
  const [canvas, [left, bottom]] = [(await board.canvas.boundingBox())!, await board.at(-7, -3)]
  expect(Math.abs(text.box.min[0] - (left - canvas.x) - 10)).toBeLessThan(2)
  expect(Math.abs(text.box.max[1] - (bottom - canvas.y) + 10)).toBeLessThan(2)
  expect(text.box.max[1] - text.box.min[1]).toBeGreaterThan(60)

  await board.tools.getByRole('button', { name: 'Text' }).click()
  await form.getByRole('radio', { name: 'Formula' }).check({ force: true })
  await form.getByRole('textbox', { name: 'Formula' }).fill(String.raw`\frac{1}{`)
  await form.getByRole('button', { name: 'Add' }).click()
  await board.showsTexts(2)
  // A mistake is said in its place, and a screen reader finds both
  await expect(board.spokenTexts).toHaveText([/^The top\s+of the "hill"$/, /^This formula cannot be shown: /])
})
