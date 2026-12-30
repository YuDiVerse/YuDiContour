import type { Page } from '@playwright/test'
import { expectNoProblems } from './access'
import { boardFile, expect, SLOW, test, type Board } from './fixtures'

/** A guest has two boards, and can read lessons and examples but not change them. The question comes before the work. */

const ask = (page: Page) => page.getByRole('dialog', { name: /^You have \d+ boards already$/ })
const signIn = (page: Page, what: string) => page.getByRole('dialog', { name: `Sign in to change this ${what}` })
const names = async (board: Board) => (await board.stored()).map(one => one.board.settings.name).sort()

async function makeTwo(board: Board, page: Page) {
  for (const name of ['First', 'Second']) {
    await page.goto('/boards')
    await board.openFile({ ...boardFile([{ code: 'draw([2, 1])' }]), settings: { name, gridStep: 1 } })
    await expect(page).toHaveURL(/\/board\/(?!new$)[\w-]+$/)
    await board.saved()
  }
}

test('asks a guest before a third board, for every way to one', async ({ board, page }) => {
  await makeTwo(board, page)
  const file = () => page.getByRole('button', { name: 'Open as a new board' }).click()
  const start = (name: string) => () => page.getByRole('list').getByRole('link', { name, exact: true }).click()
  const ways: [string, string, () => Promise<unknown>][] = [
    ['the button at the top', '/', () => page.getByRole('link', { name: 'New board' }).click()],
    ['an empty board', '/boards', start('Empty board')],
    ['a tool', '/boards', start('A function')],
    ['a tool in 3D', '/boards', start('A surface in 3D')],
    ['an address', '/boards', () => page.goto('/board/new')],
    ['a file', '/boards', async () => { await board.chooseFile(JSON.stringify(boardFile([]))); await file() }],
    ['a second one of the same', '/boards', async () => { await page.getByRole('button', { name: 'More about First' }).click(); await page.getByRole('button', { name: 'Duplicate' }).click() }],
  ]
  for (const [name, from, go] of ways) {
    await page.goto(from)
    await go()
    await expect(ask(page), name).toBeVisible()
    await expect(page, name).toHaveURL(/\/boards$/)
    await ask(page).getByRole('button', { name: 'Not now' }).click()
    await expect(page.getByRole('dialog'), name).toHaveCount(0)
    expect(await names(board), name).toEqual(['First', 'Second'])
  }
})

test('goes on with what the guest wanted, as soon as there is room', async ({ board, page }) => {
  await makeTwo(board, page)
  await page.getByRole('link', { name: 'My boards' }).click()
  await page.getByRole('link', { name: 'A function', exact: true }).click()
  await expectNoProblems(page, 'the question for a guest')
  // The file has the board before it goes
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as a file: First' }).click()
  expect((await download).suggestedFilename()).toContain('First')
  await page.getByRole('button', { name: 'Delete First', exact: true }).click()
  expect(await names(board)).toEqual(['First', 'Second'])
  await page.getByRole('button', { name: 'Delete for ever? First' }).click()
  const room = page.getByRole('dialog', { name: 'There is room now' })
  await expect(room).toBeVisible()
  expect(await names(board)).toEqual(['Second'])
  await room.getByRole('button', { name: 'Go on' }).click()
  await expect(page.getByRole('form').getByRole('textbox').first()).toBeVisible()
  await expect(page).toHaveURL(/\/board\/new/)
})

test('a guest goes through a lesson and moves its sliders, and nothing is stored', async ({ board, page }) => {
  await board.open('/lessons/derivative')
  const lesson = page.getByRole('region', { name: /^Lesson/ })
  const steps = Number(/of (\d+)$/.exec((await lesson.getByText(/^Step 1 of \d+$/).textContent())!)![1])
  let moved = 0
  for (let step = 1; step <= steps; step++) {
    await expect(lesson.getByText(`Step ${step} of ${steps}`)).toBeVisible()
    await expect(page.getByTestId('announcer')).toContainText(/done, \d+ object/, SLOW)
    // Not the time of an animation, which goes away a moment after a step without one has begun
    for (const slider of await page.getByRole('region', { name: 'Sliders' }).getByRole('slider').all()) {
      const before = await slider.inputValue()
      await slider.press(before === await slider.getAttribute('max') ? 'ArrowLeft' : 'ArrowRight')
      await expect(slider).not.toHaveValue(before)
      moved++
    }
    await expect(page.getByRole('dialog')).toHaveCount(0)
    if (step < steps) await lesson.getByRole('button', { name: 'Next' }).click()
  }
  expect(moved).toBeGreaterThan(0)
  await expect(page).toHaveURL(/\/lessons\/derivative$/)

  // Looking around and reading are no changes. Longer than the pause before a save
  await page.mouse.move(400, 300)
  await page.mouse.wheel(0, -300)
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await board.tab('Code')
  await expect(board.editor).toBeVisible()
  await expectNoProblems(page, 'a lesson that cannot be changed')
  await page.waitForTimeout(1500)
  expect(await board.stored()).toEqual([])
})

test('asks a guest to sign in before anything changes an example', async ({ board, page }) => {
  await board.open('/examples/tangent')
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  const ways: [string, () => Promise<unknown>][] = [
    ['a tool', () => board.tools.getByRole('button', { name: 'Function' }).click()],
    ['a slider', () => board.tools.getByRole('button', { name: 'Slider' }).click()],
    ['the name', async () => { await page.getByLabel('Name of the board').fill('Mine') }],
    ['the code', async () => { await board.tab('Code'); await board.editor.click(); await page.keyboard.type('x') }],
    ['the status', () => page.getByRole('banner').getByRole('status').getByRole('button').click()],
    ['a key', async () => { await board.canvas.click(); await page.keyboard.press('Delete') }],
  ]
  await board.tab('Code')
  const before = await board.editor.textContent()
  for (const [name, change] of ways) {
    await change()
    await expect(signIn(page, 'example'), name).toBeVisible()
    if (name === 'a tool') await expectNoProblems(page, 'the question about an example')
    await signIn(page, 'example').getByRole('button', { name: 'Not now' }).click()
    await expect(page.getByRole('dialog'), name).toHaveCount(0)
  }
  await board.canvas.click({ position: { x: 600, y: 300 } })
  await board.tab('Code')
  await expect(board.editor).toHaveText(before!)
  await expect(page.getByLabel('Name of the board')).not.toHaveValue('Mine')
  await page.waitForTimeout(1500)
  expect(await board.stored()).toEqual([])
  await expect(page).toHaveURL(/\/examples\/tangent$/)
})
