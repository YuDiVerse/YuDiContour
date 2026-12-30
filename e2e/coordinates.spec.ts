import type { Coordinates } from '../src/core/board/schema'
import { boardFile, expect, SLOW, test, type Board } from './fixtures'

/** Frames whose numbers are not x and y. The maths behind it has its own tests in `tests/core` and `tests/sandbox`. */

type Channel = 'red' | 'green' | 'blue'

/** If the middle of what has this colour is here, in units of the board from its middle. */
async function isAt(board: Board, channel: Channel, x: number, y: number): Promise<boolean> {
  const { count, left, top, width, height } = await board.drawnIn(channel)
  const canvas = (await board.canvas.boundingBox())!
  const [foundX, foundY] = [(left + (width + 1) / 2 - canvas.width / 2) / 50, (canvas.height / 2 - top - (height + 1) / 2) / 50]
  return count > 20 && Math.abs(foundX - x) < 0.03 && Math.abs(foundY - y) < 0.03
}

test('makes a polar frame, draws a rose with a form, and shows it with straight axes and back', async ({ board, page }) => {
  await board.open()
  await board.tools.getByRole('button', { name: 'Frame' }).click()
  await page.getByRole('radio', { name: 'Polar' }).check({ force: true })
  await expect(page.getByText('A graph is r = f(θ).')).toBeVisible()
  await board.drag(await board.at(-7, 4), await board.at(2, -3))
  await expect(page.getByRole('form', { name: 'New frame' })).toBeHidden()

  await board.tools.getByRole('button', { name: 'Function' }).click()
  const form = page.getByRole('form')
  await expect(form.getByRole('textbox', { name: 'Formula for r' })).toHaveValue('2cos(2θ)')
  await form.getByRole('button', { name: 'Add to the board' }).click()
  await board.tab('Objects')
  await expect(page.getByTitle('r = 2cos(2θ)')).toBeVisible(SLOW)

  const straight = page.getByRole('button', { name: /^Straight axes in / })
  await expect(straight).toHaveAttribute('aria-pressed', 'false')
  await straight.click()
  await expect(straight).toHaveAttribute('aria-pressed', 'true')
  await board.saved()
  const coordinates = async () => (await board.frames() as unknown as { coordinates?: Coordinates }[])[0].coordinates
  await expect.poll(async () => (await coordinates())?.straight?.scale.length).toBe(2)
  await page.keyboard.press('Control+z')
  await expect(straight).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(coordinates).toEqual({ type: 'polar' })
})

test('puts a point where its coordinates say, in each system', async ({ board, page }) => {
  const place = { y: -3.5, width: 5.4, height: 7 }
  await board.show(boardFile([
    { ...place, x: -8.4, coordinates: { type: 'polar' }, code: "draw_points([[2, np.pi/2]], color='#ff0000', size=9)" },
    { ...place, x: -2.7, coordinates: { type: 'logarithmic', x: false, y: true, base: 10 }, code: "draw_points([[1, 100]], color='#00ff00', size=9)" },
    { ...place, x: 3, coordinates: { type: 'own', x: 'u + v', y: 'u - v', u: [-4, 4], v: [-4, 4] }, code: "draw_points([[0.5, 1]], color='#0000ff', size=9)" },
  ]))
  // By hand: r = 2 straight up, 100 = 10² and (0.5 + 1, 0.5 − 1), each from the middle of its frame
  await expect.poll(() => isAt(board, 'red', -5.7, 2), SLOW).toBe(true)
  await expect.poll(() => isAt(board, 'green', 1, 2), SLOW).toBe(true)
  await expect.poll(() => isAt(board, 'blue', 7.2, -0.5), SLOW).toBe(true)

  await page.mouse.click(...await board.at(4, 3))
  await board.tab('Properties')
  await page.getByRole('textbox', { name: 'Place x' }).fill('u + v - 1')
  await expect.poll(() => isAt(board, 'blue', 6.2, -0.5), SLOW).toBe(true)
  // Half of a formula changes nothing
  await page.getByRole('textbox', { name: 'Place x' }).fill('u + ')
  await expect(page.getByText('Something is missing after "+".')).toBeVisible()
  expect(await isAt(board, 'blue', 6.2, -0.5)).toBe(true)
})

test('says what has no place, and why a circle is not drawn', async ({ board, page }) => {
  await board.show(boardFile([{ coordinates: { type: 'logarithmic', x: false, y: true, base: 10 }, code: 'draw_points([[1, 10], [2, 0], [3, -5]])' }]))
  await expect(page.getByTestId('run-news').getByText(/2 of 3 points cannot be shown/)).toBeVisible(SLOW)
  await board.show(boardFile([{ coordinates: { type: 'polar' }, code: "draw_circle([0, 0], 1, color='#ff0000')" }]))
  await expect(page.getByTestId('run-news').getByText(/draw_circle\(\)/)).toBeVisible(SLOW)
  await page.mouse.click(...await board.at(-3, 3))
  await board.tab('Properties')
  await page.getByRole('checkbox', { name: /Bend shapes too/ }).check({ force: true })
  await board.shows('red', 50, SLOW)
})
