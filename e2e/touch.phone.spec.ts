import { expectNoProblems } from './access'
import { expect, SLOW, test } from './fixtures'

/** With fingers, on a screen of 390 by 844 pixels. */

test('makes a function and a vector with fingers only', async ({ board, page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'New board' }).tap()
  await page.getByRole('button', { name: 'A function' }).tap()
  const form = page.getByRole('form')
  await form.getByRole('textbox').first().fill('0*x + 2')
  await form.getByRole('button', { name: 'Add' }).tap()
  await expect(form).toBeHidden()
  const said = page.getByTestId('announcer')
  await expect(said).toContainText('done, 1 object', SLOW)

  await board.tools.getByRole('button', { name: 'Vector' }).tap()
  await form.getByRole('textbox').nth(0).fill('3')
  await form.getByRole('textbox').nth(1).fill('-1')
  await form.getByRole('button', { name: 'Add' }).tap()
  await expect(said).toContainText('done, 2 objects')
  await expect.poll(async () => (await board.frames()).map(({ code }) => code)).toEqual([expect.stringMatching(/^plot\('0\*x \+ 2'.*\ndraw\(\[3, -1\]/)])

  // The list is in a sheet, and the board stays above it
  await page.getByRole('button', { name: 'Panel' }).tap()
  await expect(page.getByRole('list', { name: /^Objects of/ })).toContainText('Vector (3, −1)')
  const [canvas, sheet] = await Promise.all([board.canvas.boundingBox(), page.getByRole('complementary', { name: 'Panel' }).boundingBox()])
  expect(canvas!.height).toBeGreaterThan(200)
  expect(canvas!.y + canvas!.height).toBeLessThanOrEqual(sheet!.y + 1)
})

test('has room for fingers, and nothing is wider than the screen', async ({ board, page }) => {
  /** What is smaller than 44 pixels in both directions, or hard to hit. Links in a sentence may be small. */
  const small = () => page.evaluate(() => [...document.querySelectorAll('button, input:not([hidden]), select, a.key, [role=tab]')].flatMap(element => {
    const target = element.closest('label') ?? element
    // Not the box on the screen: a button is a little smaller while it is pressed
    const { offsetWidth: width, offsetHeight: height } = target as HTMLElement
    const isShown = width > 0 && getComputedStyle(element).visibility !== 'hidden' && !element.matches('.link, .sr-only')
    return isShown && (width < 24 || height < 24 || Math.max(width, height) < 44) ? [`${element.getAttribute('aria-label') ?? element.textContent} ${Math.round(width)}×${Math.round(height)}`] : []
  }))
  const isTooWide = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  for (const path of ['/', '/boards', '/lessons', '/examples', '/docs']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await isTooWide(), path).toBe(false)
    expect(await small(), path).toEqual([])
    await expectNoProblems(page, path)
  }
  await board.open('/examples/tangent')
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  // All tools can be seen without scrolling
  const last = (await board.tools.getByRole('button', { name: 'Slider' }).boundingBox())!
  expect(last.x + last.width).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: 'Panel' }).tap()
  for (const tab of ['Objects', 'Code', 'Properties'] as const) {
    await board.tab(tab)
    // It loads when it is needed, and has to be there for the checks
    if (tab === 'Code') await expect(board.editor).toBeVisible()
    expect(await isTooWide(), tab).toBe(false)
    expect(await small(), tab).toEqual([])
    await expectNoProblems(page, tab)
  }
})

test('reads a lesson with fingers, and sees picture, text and slider together', async ({ board, page }) => {
  await page.goto('/lessons')
  await page.getByRole('link', { name: /How steep is a curve/ }).tap()
  const lesson = page.getByRole('region', { name: /^Lesson/ })
  await lesson.getByRole('button', { name: 'Next' }).tap()
  await expect(lesson.getByRole('heading')).toHaveText('Take a second point')
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  for (const part of [lesson.getByRole('button', { name: 'Next' }), page.getByRole('slider', { name: 'h' })]) await expect(part).toBeInViewport({ ratio: 1 })
  const [canvas, card] = await Promise.all([board.canvas.boundingBox(), lesson.boundingBox()])
  expect(card!.y - canvas!.y).toBeGreaterThan(250)
  await expectNoProblems(page, 'a lesson')
})

test('a table from a file fits on the screen', async ({ board, page }) => {
  await board.open()
  await board.tools.getByRole('button', { name: 'Data' }).tap()
  await page.getByLabel('Data file').setInputFiles({ name: 'trees.csv', mimeType: 'text/csv', buffer: Buffer.from('kind,height,age,place,note\noak,2.5,20,park,tall\nfir,3,30,wood,old\n') })
  const add = page.getByRole('button', { name: 'Add to the board' })
  await expect(add).toBeInViewport()
  await expectNoProblems(page, 'the preview of data on a phone')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await add.tap()
  await expect(page.getByTestId('announcer')).toContainText('trees: done', SLOW)
})
