import { readFile } from 'node:fs/promises'
import { expect, SLOW, test } from './fixtures'

test('draws a vector and a function in a 2D frame', async ({ board }) => {
  await board.open()
  await board.drawFrame()
  await board.run("import numpy as np\ndraw([2, 3], color='#ff0000')\nplot(lambda x: 2 + 0*x, -3, 3, color='#00ff00')")

  await board.done()
  // One unit is 50 pixels
  await expect.poll(async () => (await board.drawnIn('red')).height).toBeGreaterThan(130)
  const [red, green] = [await board.drawnIn('red'), await board.drawnIn('green')]
  expect(red.height).toBeLessThan(170)
  expect(Math.abs(green.width - 300)).toBeLessThan(6)
  expect(green.height).toBeLessThan(6)
})

test('shows a mistake at its line, and keeps the picture that was there', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("draw([2, 1], color='#ff0000')")
  await board.shows('red')
  await board.run("draw([2, 1], color='#ff0000')\nplot(sin(x), -3, 3)")

  await expect(board.error).toContainText('There is a mistake in line 2')
  await expect(board.error).toContainText("plot('sin(x)')")
  await expect(board.editor.locator('.cm-lintRange-error')).toBeVisible()
  await board.shows('red')

  // The panel can be closed. Then the board says it
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await page.getByTestId('run-news').getByRole('button', { name: 'Show' }).click()
  await expect(board.error).toBeVisible()
})

test('undoes, redoes, reloads, exports and imports a board', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("draw([2, 1], color='#ff0000')")
  await board.shows('red')

  const clear = async () => {
    await page.mouse.click(...await board.at(6, 5))
    await board.tab('Properties')
    await page.getByRole('button', { name: 'Delete all frames' }).click()
  }
  await clear()
  await board.shows('red', 0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await board.shows('red')
  await page.keyboard.press('Control+Shift+Z')
  await board.shows('red', 0)
  await page.keyboard.press('Control+Z')
  await board.shows('red')

  // The code ran before, so the picture comes back by itself
  await page.getByLabel('Name of the board').fill('Waves')
  // A click on the canvas takes the focus from the field, so Delete is about the frame again
  await page.mouse.click(...await board.at(-4, -2))
  await page.keyboard.press('Delete')
  await board.shows('red', 0)
  await page.keyboard.press('Control+Z')
  await board.shows('red')
  await board.saved()
  await page.reload()
  await board.shows('red', 50, SLOW)
  await expect(page.getByLabel('Name of the board')).toHaveValue('Waves')

  await page.getByRole('button', { name: 'Share' }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as a file' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('Waves.json')
  const file = await readFile(await download.path(), 'utf8')
  expect(JSON.parse(file).frames[0].code).toContain('draw([2, 1]')

  await board.chooseFile(file.slice(0, -5))
  await expect(page.getByRole('dialog').last()).toContainText('The file is not complete JSON')
  await page.getByRole('button', { name: 'OK' }).click()

  // The code of a file waits for the user
  await board.openFile(JSON.parse(file))
  const runAll = page.getByRole('button', { name: 'Run all frames' })
  await expect(runAll).toBeVisible()
  await board.shows('red', 0)
  await expect.poll(async () => (await board.stored()).length).toBe(2)
  expect((await board.drawnIn('red')).count).toBe(0)
  await runAll.click()
  await board.shows('red')
})

test('gives every board an address, and My boards lists them with a picture', async ({ board, page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'New board' }).click()
  await expect(page).toHaveURL(/\/board\/new$/)
  await board.ready()
  await board.drawFrame()
  await page.getByLabel('Name of the board').fill('Circles')
  await expect(page).toHaveURL(/\/board\/(?!new$)[\w-]+$/)
  await board.saved()
  const address = page.url()

  await page.getByRole('link', { name: 'My boards' }).click()
  await expect(page).toHaveURL(/\/boards$/)
  await expect(page.getByRole('link', { name: /Circles/ }).locator('img')).toBeVisible()
  await page.getByRole('link', { name: /Circles/ }).click()
  await expect(page).toHaveURL(address)
  await expect(page.getByLabel('Name of the board')).toHaveValue('Circles')

  // Without its frame, the old picture would be wrong
  await page.getByRole('button', { name: /^Frame 1/ }).click()
  await page.keyboard.press('Delete')
  await page.getByRole('link', { name: 'My boards' }).click()
  await expect(page.getByRole('link', { name: /Circles/ }).locator('svg').first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Circles/ }).locator('img')).toHaveCount(0)
  await page.getByRole('button', { name: 'More about Circles' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete for ever' }).click()
  await expect(page.getByRole('link', { name: /Circles/ })).toHaveCount(0)

  // Its address says so
  await page.goto(address)
  await expect(page.getByRole('alert')).toContainText('does not exist')
  await expect(page).toHaveURL(/\/boards$/)
  await page.goto('/nothing/here')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Contour' })).toBeVisible()
})

test('opens an example that runs at once, and a function of the reference', async ({ board, page }) => {
  await page.goto('/examples')
  await page.getByRole('link', { name: /The slope of a curve/ }).click()
  await expect(page).toHaveURL(/\/examples\/tangent$/)
  await expect(page.getByTestId('announcer')).toContainText(/done, \d+ objects/, SLOW)
  // Nothing was changed, so nothing is saved
  expect(await board.stored()).toEqual([])

  await page.goto('/docs')
  await page.getByRole('link', { name: 'Try plot', exact: true }).click()
  await expect(page.getByTestId('announcer')).toContainText(/done, \d+ object/, SLOW)
})

test('tells the user when the board is open in another tab', async ({ board, page, profile }) => {
  await board.open()
  await board.drawFrame()
  await board.saved()

  const second = await profile.newPage()
  try {
    await second.goto(page.url())
    await expect(second.getByRole('alert')).toContainText('open in another tab')
    await page.goto('about:blank')
    await expect(second.getByRole('alert')).toBeHidden()
    await expect(second.getByText('Saved in this browser')).toBeVisible()
  } finally {
    await second.close()
  }
})

for (const path of ['/', '/board/new']) {
  test(`loads less than 200 kB of its own compressed JavaScript at the start of ${path}`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const sizes = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.startsWith(location.origin) && entry.name.endsWith('.js'))
      .map(entry => (entry as PerformanceResourceTiming).encodedBodySize))
    expect(sizes.length).toBeGreaterThan(0)
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(200_000)
  })
}

test('says when the browser has no WebGL, and everything else works', async ({ board, page }) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      return type.startsWith('webgl') ? null : getContext.call(this, type as '2d', options)
    } as typeof getContext
  })
  await board.open()
  await board.drawFrame('3d')
  await board.run("draw([1, 2], color='#ff0000')")
  await expect(page.getByRole('alert')).toContainText('This browser cannot draw in 3D')
  await page.getByLabel('Close this message').click()
  await board.tab('Properties')
  await page.getByRole('radio', { name: '2D' }).check({ force: true })
  await board.shows('red')
})
