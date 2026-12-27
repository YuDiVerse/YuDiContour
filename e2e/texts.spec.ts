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
