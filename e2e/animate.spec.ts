import { boardFile, expect, SLOW, test, type Board } from './fixtures'
import { expectNoProblems } from './access'

/** The form that animates what is on the board, for people who write no Python. */

const codes = async (board: Board) => (await board.frames()).map(({ code }) => code)

test('makes a moving vector without a line of Python: put it down, choose Animate, drag it to its end', async ({ board, page }) => {
  await board.show(boardFile([{ code: '' }]))
  await page.mouse.click(...await board.at(-3, 3))
  await board.tools.getByRole('button', { name: 'Vector' }).click()
  await page.mouse.click(...await board.at(0, 0))
  await page.mouse.click(...await board.at(2, 1))
  await expect.poll(async () => (await codes(board))[0], SLOW).toMatch(/^draw\(\[2, 1\]/)

  await page.getByRole('button', { name: /^Animate Vector/ }).click()
  const form = page.getByRole('form', { name: 'Animate' })
  await expect(form.getByRole('button', { name: 'Add to the board' })).toBeDisabled()
  await board.drag(await board.at(2, 1), await board.at(1, 3))
  await expect(form.getByRole('textbox', { name: 'End x' })).toHaveValue('1')
  await expect(form.getByRole('textbox', { name: 'End y' })).toHaveValue('3')
  await expect(page.getByTestId('written-line')).toHaveText('play(v.to([1, 3]))')
  // The player is there before anything of the board has changed
  const player = page.getByRole('region', { name: 'Animation' })
  await expect(player).toBeVisible(SLOW)
  expect((await codes(board))[0]).not.toContain('play')
  await expectNoProblems(page, 'the form for animations')
  await form.getByRole('button', { name: 'Add to the board' }).click()
  await expect(form).toBeHidden()
  await expect.poll(async () => (await codes(board))[0]).toMatch(/^v = draw\(\[2, 1\], .*\)\nplay\(v\.to\(\[1, 3\]\)\)$/)

  // It plays both ways, and the step says what happens
  await player.getByRole('button', { name: 'Step back' }).click()
  await player.getByRole('button', { name: 'Next step' }).click()
  await expect(page.getByRole('list', { name: /^Objects of/ })).toContainText('Vector (1, 3)')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await codes(board))[0]).toMatch(/^draw\(\[2, 1\]/)
  await expect(player).toBeHidden(SLOW)
})

test('adds a second step, takes the first one away, and deletes the thing with its animation', async ({ board, page }) => {
  await board.show(boardFile([{ code: "f = show_formula('a^2', [0, 1])\nplay(f.to([1, 1]))" }]))
  await expect(page.getByRole('region', { name: 'Animation' })).toBeVisible(SLOW)
  const animate = page.getByRole('button', { name: /^Animate Formula/ })
  await animate.click()
  await page.getByLabel('What happens').selectOption('Becomes another one')
  await page.getByRole('textbox', { name: 'Formula' }).fill('b^2')
  await page.getByRole('textbox', { name: 'Seconds' }).fill('2')
  await expect(page.getByTestId('written-line')).toHaveText("play(f.to(show_formula('b^2', [1, 1])), time=2)")
  await page.getByRole('button', { name: 'Add to the board' }).click()
  await expect.poll(async () => (await codes(board))[0].split('\n')).toHaveLength(3)

  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  await animate.click()
  await page.getByRole('button', { name: 'Delete step 1' }).click()
  await expect.poll(async () => (await codes(board))[0]).toBe("f = show_formula('a^2', [0, 1])\nplay(f.to(show_formula('b^2', [1, 1])), time=2)")
  await page.getByRole('button', { name: /^Delete Formula/ }).click()
  await expect.poll(async () => (await codes(board))[0]).toBe('')
})
