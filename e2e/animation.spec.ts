import type { Page } from '@playwright/test'
import { boardFile, countPictures, countsOf, expect, SLOW, test, type Board } from './fixtures'
import { expectNoProblems } from './access'

/** Animations: Python describes one once, and the board plays it. */

/** A word that goes 2 to the right, then 2 up, and then away. */
const CODE = `t = show_text('A', [0, 0])
v = draw([1, 1], '#00ff00')
play(t.move([2, 0]), v.to([1, 3]), time=1)
wait(0.5)
play(t.move([0, 2]), time=1)
play(fade_out(t), v.color('#ff0000'), time=1)`

const player = (page: Page) => page.getByRole('region', { name: 'Animation' })
const time = (page: Page) => player(page).getByRole('slider', { name: 'Time' })
const key = (page: Page, name: string) => player(page).getByRole('button', { name, exact: true })
const said = (page: Page) => page.getByTestId('step-news')

/** Where the word is, in units of its frame. Null while the picture still moves or has no word. */
async function placeOf(board: Board, word = 'A') {
  const texts = await board.textsAtRest()
  const found = texts.find(({ kind, text }) => kind === 'text' && text === word)
  if (!found) return null
  const plane = await board.plane()
  const box = (await board.canvas.boundingBox())!
  const [left, top] = plane(0, 0)
  const [right] = plane(1, 0)
  const middle = [0, 1].map(axis => (found.box.min[axis] + found.box.max[axis]) / 2)
  const unit = right - left
  return [(middle[0] + box.x - left) / unit, (top - middle[1] - box.y) / unit].map(value => Math.round(value * 10) / 10)
}

const start = (board: Board, code = CODE, parameters: object[] = []) => board.show(boardFile([{ code, parameters }]))

test('goes from step to step and back, by button, by key and with the slider, and says what each step does', async ({ board, page }) => {
  await start(board)
  await expect(player(page)).toBeVisible(SLOW)
  // The last picture comes first. The profile of the tests asks for less movement, so nothing played by itself
  await expect(time(page)).toHaveValue('3.5')
  expect(await placeOf(board)).toBeNull()
  await expect(said(page)).toHaveText('')
  await expect(key(page, 'Next step')).toBeDisabled()

  await key(page, 'Step back').click()
  await expect(time(page)).toHaveValue('2.5')
  const place = (await placeOf(board))!
  await expect(said(page)).toHaveText('Step 2 of 3. Text A moves by (0, 2)')
  await key(page, 'Step back').click()
  await expect(time(page)).toHaveValue('1')
  const before = (await placeOf(board))!
  expect(place[1] - before[1]).toBeCloseTo(2, 1)
  await expect(said(page)).toHaveText('Step 1 of 3. Text A moves by (2, 0). Vector (1, 1) becomes Vector (1, 3)')

  await time(page).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(time(page)).toHaveValue('0')
  const first = (await placeOf(board))!
  expect(before[0] - first[0]).toBeCloseTo(2, 1)
  await expect(key(page, 'Step back')).toBeDisabled()
  await page.keyboard.press('End')
  await expect(time(page)).toHaveValue('3.5')
  await time(page).fill('0.5')
  // Half of a smooth way is the middle
  expect((await placeOf(board))![0] - first[0]).toBeCloseTo(1, 1)
  await expectNoProblems(page, 'player')
})

test('plays once after Run and with Space, and Python has nothing to do with it', async ({ board, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(board)
  await expect(key(page, 'Pause')).toBeVisible(SLOW)
  await expect(key(page, 'Play')).toBeVisible({ timeout: 8000 })
  await expect(time(page)).toHaveValue('3.5')
  await board.textsAtRest()

  // No message goes to the worker or comes from it
  await page.evaluate(() => {
    const messages: string[] = []
    Object.assign(globalThis, { messages })
    const { postMessage } = MessagePort.prototype
    MessagePort.prototype.postMessage = function (this: MessagePort, ...all: Parameters<MessagePort['postMessage']>) {
      if ((all[0] as { type?: string } | null)?.type) messages.push((all[0] as { type: string }).type)
      return postMessage.apply(this, all)
    } as MessagePort['postMessage']
  })
  await board.canvas.focus()
  await page.keyboard.press('Space')
  await expect(key(page, 'Pause')).toBeVisible()
  await expect.poll(async () => Number(await time(page).inputValue())).toBeGreaterThan(0.3)
  await page.keyboard.press('Space')
  await expect(key(page, 'Play')).toBeVisible()
  const stopped = await time(page).inputValue()
  await countPictures(page)
  await page.waitForTimeout(600)
  expect(await time(page).inputValue()).toBe(stopped)
  // At most the one with better places for the texts
  const { pictures } = await countsOf(page)
  await page.waitForTimeout(500)
  expect((await countsOf(page)).pictures).toBe(pictures)
  await key(page, 'Play backwards').click()
  await expect(time(page)).toHaveValue('0', { timeout: 8000 })
  expect((await page.evaluate(() => (globalThis as unknown as { messages: string[] }).messages)).filter(type => ['run', 'sample'].includes(type))).toEqual([])
})

test('a slider runs the code again, and the time stays', async ({ board, page }) => {
  await start(board, "t = show_text('A', [0, 0])\nplay(t.move([a, 0]), time=2)", [{ name: 'a', value: 1, min: 0, max: 3, step: 1 }])
  await expect(player(page)).toBeVisible(SLOW)
  await time(page).fill('1')
  const before = (await placeOf(board))!
  await page.getByRole('slider', { name: 'a', exact: true }).fill('3')
  await expect.poll(async () => { const now = await placeOf(board); return now && Math.round(10 * (now[0] - before[0])) / 10 }, SLOW).toBe(1)
  await expect(time(page)).toHaveValue('1')
  // Without play() there is no player
  await board.run("show_text('B', [0, 0])")
  await expect(player(page)).toBeHidden(SLOW)
})

test('a picture has the moment that was chosen, and otherwise the end', async ({ board, page }) => {
  await start(board, "v = draw([2, 0], '#00ff00')\nplay(v.color('#ff0000'), time=2)")
  await expect(player(page)).toBeVisible(SLOW)
  await board.shows('red')
  await key(page, 'Step back').click()
  await board.shows('green')
  await board.shows('red', 0)
})

test('the space of a frame moves with everything in it, and the view goes to another place', async ({ board, page }) => {
  await start(board, "t = show_text('A', [1, 1])\ndraw([1, 0], '#00ff00')\nplay(space.to([[3, 0], [1, 1]]), time=2)\nplay(view.to([1, 1]), time=1)")
  await expect(player(page)).toBeVisible(SLOW)
  await expect(time(page)).toHaveValue('3')
  // In pixels, because the numbers of the axes move too
  const at = async () => {
    const { box } = (await board.textsAtRest()).find(({ text }) => text === 'A')!
    return [(box.min[0] + box.max[0]) / 2, -(box.min[1] + box.max[1]) / 2]
  }
  const seen = await at()
  await time(page).fill('0')
  const first = await at()
  const plane = await board.plane()
  const unit = plane(1, 0)[0] - plane(0, 0)[0]
  await time(page).fill('2')
  const moved = await at()
  const way = (from: number[], to: number[]) => to.map((value, axis) => Math.round(10 * (value - from[axis]) / unit) / 10)
  // (1, 1) is the sum of the columns afterwards, so it goes from (1, 1) to (3, 2)
  expect(way(first, moved)).toEqual([2, 1])
  // The view counts on the new axes too, so the same (1, 1) comes to the middle
  expect(way(moved, seen)).toEqual([-3, -2])
  await expect(said(page)).toHaveText(/^Step 1 of 2\. /)
  await expectNoProblems(page, 'player')
})

test('a step of a lesson plays once when one comes to it, and is then at its end', async ({ board, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/lessons/derivative')
  await board.ready()
  const lesson = page.getByRole('region', { name: /^Lesson: / })
  await expect(player(page)).toBeHidden()
  for (let step = 1; step < 3; step++) await lesson.getByRole('button', { name: 'Next' }).click()
  await expect(key(page, 'Pause')).toBeVisible(SLOW)
  await expect(key(page, 'Play')).toBeVisible({ timeout: 12_000 })
  await expect(time(page)).toHaveValue('4')
  expect(await board.textsAtRest()).toContainEqual(expect.objectContaining({ text: 'slope 1.125' }))
  // A slider begins where the animation ended, and plays nothing
  await page.getByRole('slider', { name: 'h', exact: true }).fill('1')
  await expect.poll(async () => (await board.textsAtRest()).map(({ text }) => text), SLOW).toContain('slope 1.25')
  await expect(key(page, 'Play')).toBeVisible()
  await expect(time(page)).toHaveValue('4')
})
