import { cameraFor } from '../src/core/board/space'
import { expectNoProblems } from './access'
import { boardFile, expect, SLOW, test } from './fixtures'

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
  // While one can put it into the picture, the form is only a small card
  await page.getByRole('button', { name: 'Type the numbers' }).tap()
  await form.getByRole('textbox').nth(0).fill('3')
  await form.getByRole('textbox').nth(1).fill('-1')
  await form.getByRole('button', { name: 'Add' }).tap()
  await expect(said).toContainText('done, 2 objects')
  await expect.poll(async () => (await board.frames()).map(({ code }) => code)).toEqual([expect.stringMatching(/^plot\('0\*x \+ 2'.*\ndraw\(\[3, -1\]/)])

  // The list is in a sheet, and the board stays above it
  await page.getByRole('button', { name: 'Panel', exact: true }).tap()
  await expect(page.getByRole('list', { name: /^Objects of/ })).toContainText('Vector (3, −1)')
  const [canvas, sheet] = await Promise.all([board.canvas.boundingBox(), page.getByRole('complementary', { name: 'Panel' }).boundingBox()])
  expect(canvas!.height).toBeGreaterThan(200)
  expect(canvas!.y + canvas!.height).toBeLessThanOrEqual(sheet!.y + 1)
})

test('plays an animation with fingers, also beside the code, and nothing is wider than the screen', async ({ board, page }) => {
  await board.show(boardFile([{ code: 'v = draw([2, 1])\nplay(v.to([1, 3]))\nplay(v.rotate(1))', x: -3, y: -3, width: 6, height: 6 }]))
  const player = page.getByRole('region', { name: 'Animation' })
  await expect(player).toBeVisible(SLOW)
  const [canvas, below] = await Promise.all([board.canvas.boundingBox(), player.boundingBox()])
  expect(canvas!.y + canvas!.height).toBeLessThanOrEqual(below!.y + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const time = player.getByRole('slider', { name: 'Time' })
  await player.getByRole('button', { name: 'Step back' }).tap()
  await expect(time).toHaveValue('1')
  await expectNoProblems(page, 'player on a phone')
  await page.getByRole('button', { name: 'Panel', exact: true }).tap()
  await expect(time).toBeHidden()
  await player.getByRole('button', { name: 'Step back' }).tap()
  await expect(page.getByTestId('step-news')).toHaveText('The start')
})

test('puts a vector down with two taps, and moves its tip with a finger', async ({ board, page }) => {
  await board.show(boardFile([{ name: 'Plane', code: '# mine', x: -3, y: -3, width: 6, height: 6 }]))
  await page.touchscreen.tap(...await board.at(2, 2))
  await board.tools.getByRole('button', { name: 'Vector' }).tap()
  await expect(page.getByText('Tap where the vector starts.')).toBeVisible()
  // The card takes a part of the board, and then the frame lies somewhere else
  const at = await board.plane()
  await page.touchscreen.tap(...at(-1, -1))
  await expect(page.getByText('Tap where it points.')).toBeVisible()
  await page.touchscreen.tap(...at(1, 1))
  const code = async () => (await board.frames())[0].code
  await expect.poll(code).toMatch(/^# mine\ndraw\(\[2, 2\], color='#[0-9a-f]{6}', start=\[-1, -1\]\)$/)
  await expect(page.getByTestId('announcer')).toContainText('done, 1 object', SLOW)

  const now = await board.plane()
  // The point lies 20 pixels above the middle of the finger
  const [x, y] = now(2, -1)
  await board.pull(now(1, 1), [x, y + 20])
  await expect.poll(code).toMatch(/draw\(\[3, 0\], color='#[0-9a-f]{6}', start=\[-1, -1\]\)$/)
})

test('moves a tip in space with a finger, and up with the button for it', async ({ board, page }) => {
  await board.show(boardFile([{ mode: '3d', x: -3, y: -3, width: 6, height: 6, code: "draw([2, 1, 1], color='#ff0000')" }]))
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  const camera = cameraFor({ position: [12, 7, 8], target: [0, 0, 0] }, 'z', { width: 300, height: 300 })
  const [left, top] = await board.at(-3, 3)
  const at = (place: [number, number, number], below = 0): [number, number] => {
    const { x, y } = camera.project(place)!
    return [left + x, top + y + below]
  }
  const code = async () => (await board.frames())[0].code
  await page.touchscreen.tap(...at([2, 1, 1]))
  await board.pull(at([2, 1, 1]), at([2, 4, 1], 20))
  await expect.poll(code).toBe("draw([2, 4, 1], color='#ff0000')")
  // Nothing covers the button
  await page.getByRole('button', { name: 'Move up and down' }).tap()
  await board.pull(at([2, 4, 1]), at([2, 4, 3], 20))
  await expect.poll(code).toBe("draw([2, 4, 3], color='#ff0000')")
})

test('has room for fingers, and nothing is wider than the screen', async ({ board, page }) => {
  /** What is smaller than 44 pixels in both directions, or hard to hit. Links in a sentence may be small. */
  const small = () => page.evaluate(() => [...document.querySelectorAll('button, input:not([hidden]), select, a.key, [role=tab]')].flatMap(element => {
    const target = element.closest('label') ?? element
    // Not the box on the screen: a button is a little smaller while it is pressed
    const { offsetWidth: width, offsetHeight: height } = target as HTMLElement
    // What is only for a screen reader is one pixel wide
    const isShown = width > 1 && getComputedStyle(element).visibility !== 'hidden' && !element.matches('.link, .sr-only')
    return isShown && (width < 24 || height < 24 || Math.max(width, height) < 44) ? [`${element.getAttribute('aria-label') ?? element.textContent} ${Math.round(width)}×${Math.round(height)}`] : []
  }))
  const isTooWide = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  for (const path of ['/', '/boards', '/lessons', '/examples', '/docs', '/help', '/terms', '/privacy']) {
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
  await page.getByRole('button', { name: 'Panel', exact: true }).tap()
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

test('reaches the lower edge while the bar of the browser is hidden', async ({ board, page }) => {
  // Only a real phone has the bar. While it is hidden, Chrome still counts it for heights in percent, as here
  const hideBar = () => page.addStyleTag({ content: 'html { height: calc(100dvh - 56px) !important }' })
  const below = (selector: string) => page.locator(selector).evaluate(element => innerHeight - element.getBoundingClientRect().bottom)
  await board.open()
  await hideBar()
  expect(await below('.board-page')).toBe(0)
  await page.getByRole('button', { name: 'Panel', exact: true }).tap()
  for (const tab of ['Assistant', 'Objects'] as const) {
    await board.tab(tab)
    expect(await below('#panel'), tab).toBe(0)
  }
  await page.goto('/boards')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await hideBar()
  expect(await below('.shell')).toBeLessThanOrEqual(0)
})

test('writes code above the keyboard, and sees the picture after Run', async ({ board, page }) => {
  // Only a real phone has the keyboard. Safari tells about it in this way and changes nothing else
  await page.addInitScript(() => {
    const seen = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetLeft: 0, offsetTop: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { value: seen })
  })
  const keyboard = (height: number) => page.evaluate(height => {
    Object.assign(window.visualViewport!, { height: innerHeight - height })
    window.visualViewport!.dispatchEvent(new Event('resize'))
  }, height)
  await page.goto('/boards')
  await board.openFile(boardFile([{ code: Array.from({ length: 20 }, (_, line) => `# Line ${line + 1}`).join('\n') }]))
  await board.runAll()
  await page.getByRole('button', { name: 'Panel', exact: true }).tap()
  await page.getByRole('tab', { name: 'Code' }).tap()
  await board.editor.tap()
  await keyboard(336)
  const panel = page.getByRole('complementary', { name: 'Panel' })
  await expect.poll(() => panel.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 508 })
  // Ten lines are the least with which one can write
  const lines = await page.locator('.cm-scroller').evaluate(element => element.clientHeight / parseFloat(getComputedStyle(element.querySelector('.cm-line')!).lineHeight))
  expect(lines).toBeGreaterThan(10)
  await expectNoProblems(page, 'the editor above the keyboard')

  // The signs of Python, without closing the keyboard
  await board.editor.fill('draw')
  const signs = page.getByRole('toolbar', { name: 'Signs for Python' })
  for (const sign of ['(', '[']) await signs.getByRole('button', { name: sign, exact: true }).tap()
  await page.keyboard.type('2, 1')
  await expect(board.editor).toBeFocused()
  await expect(board.editor).toHaveText('draw([2, 1])')

  await page.getByRole('tabpanel').getByRole('button', { name: 'Run', exact: true }).tap()
  await expect(board.editor).not.toBeFocused()
  await keyboard(0)
  await expect(page.getByTestId('announcer')).toContainText('done, 1 object')
  await expect.poll(async () => (await board.canvas.boundingBox())!.height).toBeGreaterThan(200)
  expect((await panel.boundingBox())!.y).toBeGreaterThan(200)
})

test('has names and arguments above the keyboard', async ({ board, page }) => {
  await page.goto('/boards')
  await board.openFile(boardFile([{ code: 'a = np.ones((3, 2)) * 2\ndraw([1, 2])\n' }]))
  await board.runAll()
  await page.getByRole('button', { name: 'Panel', exact: true }).tap()
  await page.getByRole('tab', { name: 'Code' }).tap()
  await board.editor.tap()
  // The keyboard takes the rest
  await page.setViewportSize({ width: 390, height: 508 })
  await page.keyboard.press('Control+End')
  await page.keyboard.type('nobody')
  await expect(board.editor.locator('.cm-lintRange-hint')).toBeVisible(SLOW)
  await page.keyboard.press('Shift+Home')
  await page.keyboard.type('np.linspace(0, ')
  const line = page.locator('.cm-help-line')
  await expect(line.locator('.cm-help-active')).toHaveText('stop')
  // One line, and nothing about it anywhere else
  expect((await line.boundingBox())!.height).toBeLessThan(32)
  await expect(page.locator('.cm-help-call')).toHaveCount(0)
  await expectNoProblems(page, 'the arguments above the keyboard')

  await page.keyboard.type('a.')
  const list = page.locator('.cm-tooltip-autocomplete')
  await expect(list.getByRole('option').filter({ hasText: /^all$/ })).toBeVisible()
  const { x, y, width, height } = (await list.boundingBox())!
  expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
  expect(x + width).toBeLessThanOrEqual(390)
  expect(y + height).toBeLessThanOrEqual(508)
  await list.getByRole('option').filter({ hasText: /^argmax$/ }).tap()
  await expect(board.editor).toContainText('np.linspace(0, a.argmax')
  await expect(board.editor).toBeFocused()
})
