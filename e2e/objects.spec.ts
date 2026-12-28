import { boardFile, expect, SLOW, test, type Board } from './fixtures'

/** Moving what is in a frame, and putting something new into it. 3D is in `objects.3d.spec.ts`, and a finger in `touch.phone.spec.ts`. */

const RED = "color='#ff0000'"
const codes = async (board: Board) => (await board.frames()).map(({ code }) => code)

test('drags the tip of a vector in every kind of frame, and changes nothing but its numbers', async ({ board, page }) => {
  await board.show(boardFile([
    { x: -8, y: 1, width: 4, height: 4, code: `draw( [1,  1], ${RED} )  # keep  me\nprint("still here")` },
    { x: -3, y: 1, width: 4, height: 4, basis: [[1, 0.5, 0], [0, 1, 0], [0, 0, 1]], code: `draw([1, -1], ${RED})` },
    { id: 'outer', x: -8, y: -5, width: 4, height: 4 },
    // Its middle is at (0.5, 0.5) of the outer one, and a unit is half as long
    { parentId: 'outer', x: -1, y: -1, width: 3, height: 3, basis: [[0.5, 0, 0], [0, 0.5, 0], [0, 0, 1]], code: `draw([1, 1], ${RED})` },
    { x: -3, y: -5, width: 4, height: 4, coordinates: { type: 'polar' }, code: `draw([1, 0], ${RED})` },
  ]))
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  await board.shows('red', 300)
  const drag = async ([x, y]: [number, number], [a, b]: [number, number]) => board.drag(await board.at(x, y), await board.at(a, b))
  // The middle of the first frame is at (-6, 3) of the board
  await drag([-5, 4], [-7, 3.98])
  await expect.poll(async () => (await codes(board))[0]).toBe(`draw( [-1,  1], ${RED} )  # keep  me\nprint("still here")`)
  // (1, -1) lies at (1, -0.5) from the middle at (-1, 3), and (-1, 1) at (-1, 0.5)
  await drag([0, 2.5], [-2, 3.52])
  await expect.poll(async () => (await codes(board))[1]).toBe(`draw([-1, 1], ${RED})`)
  await drag([-5, -2], [-6, -2.02])
  await expect.poll(async () => (await codes(board))[3]).toBe(`draw([-1, 1], ${RED})`)
  // From the angle 0 to a quarter of a turn, and out to r = 1.5
  await drag([0, -3], [-1, -1.52])
  await expect.poll(async () => (await codes(board))[4]).toBe(`draw([1.5, np.pi/2], ${RED})`)

  // Each was one step
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await codes(board)).slice(3)).toEqual([`draw([-1, 1], ${RED})`, `draw([1, 0], ${RED})`])
})

test('puts a new vector down with two clicks, and with the keys alone', async ({ board, page }) => {
  await board.show(boardFile([{ code: '# mine' }]))
  await page.mouse.click(...await board.at(-3, 3))
  await board.tools.getByRole('button', { name: 'Vector' }).click()
  await page.mouse.click(...await board.at(1, 1))
  await page.mouse.move(...await board.at(3, 2))
  await expect(page.getByTestId('written-line')).toContainText('draw([2, 1]')
  await page.mouse.click(...await board.at(3, 2))
  const LINE = /^# mine\ndraw\(\[2, 1\], color='#[0-9a-f]{6}', start=\[1, 1\]\)$/
  await expect.poll(async () => (await codes(board))[0]).toMatch(LINE)

  // The number of the tool, twice to the right, Enter, and up from there
  await page.mouse.move(5, 5)
  for (const key of ['2', 'ArrowLeft', 'ArrowDown', 'Enter', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'Enter']) await page.keyboard.press(key)
  await expect.poll(async () => (await codes(board))[0]).toMatch(/\ndraw\(\[0, 3\], color='#[0-9a-f]{6}', start=\[-1, -1\]\)$/)
})

test('moves with the keys what was chosen in the list, and deletes it', async ({ board, page }) => {
  await board.show(boardFile([{ code: `draw([2, 1], ${RED})\ndraw([-1, 2])` }]))
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  const rows = page.getByRole('list', { name: /^Objects of/ }).getByRole('button', { name: /^Vector \(/ })
  const row = rows.filter({ hasText: '(2, 1)' })
  await row.focus()
  await page.keyboard.press('Enter')
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  // Once more takes the tip
  for (const key of ['Enter', 'ArrowRight', 'ArrowDown', 'Enter']) await page.keyboard.press(key)
  await expect.poll(async () => (await codes(board))[0]).toBe(`draw([3, 0], ${RED})\ndraw([-1, 2])`)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('hand-news')).toContainText('(4, 0)')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await codes(board))[0]).toBe('draw([-1, 2])')
  await expect(rows).toHaveCount(1)
})

test('loses nothing but the drag when the page closes', async ({ board, page }) => {
  await board.show(boardFile([{ code: `draw([2, 1], ${RED})` }]))
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  await board.saved()
  await page.mouse.move(...await board.at(2, 1))
  await page.mouse.down()
  await page.mouse.move(...await board.at(1, -1))
  await page.mouse.move(...await board.at(-1, -1))
  await page.reload()
  await page.mouse.up()
  await expect(board.canvas).toBeVisible()
  expect(await codes(board)).toEqual([`draw([2, 1], ${RED})`])
  await board.ready()
  await board.shows('red', 50, SLOW)
  await board.drag(await board.at(2, 1), await board.at(-1, 2))
  await expect.poll(() => codes(board)).toEqual([`draw([-1, 2], ${RED})`])
})
