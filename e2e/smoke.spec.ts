import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'

test('draws a vector and a function in a 2D frame', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("import numpy as np\ndraw([2, 3], color='#ff0000')\nplot(lambda x: 2 + 0*x, -3, 3, color='#00ff00')")

  await expect(page.getByText('Code executed successfully')).toBeVisible()
  // One unit is 50 pixels
  await expect.poll(async () => (await board.drawnIn('red')).height).toBeGreaterThan(130)
  const [red, green] = [await board.drawnIn('red'), await board.drawnIn('green')]
  expect(red.height).toBeLessThan(170)
  expect(Math.abs(green.width - 300)).toBeLessThan(6)
  expect(green.height).toBeLessThan(6)
})

test('shows a Python error to the user', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run('x = 1/0')

  await expect(page.locator('.code-editor-error-message')).toContainText('ZeroDivisionError')
})

test('recomputes a plot when a parameter slider moves', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await page.getByRole('button', { name: '+ Add' }).click()
  await board.run("plot(lambda x: t1 * x, 0, 1, color='#ff0000')")
  await expect(page.getByText('Code executed successfully')).toBeVisible()
  await expect.poll(async () => (await board.drawnIn('red')).height).toBeLessThan(10)

  await page.getByRole('button', { name: 'Frame Properties' }).click()
  await page.getByLabel('t1', { exact: true }).fill('3')
  await expect.poll(async () => Math.abs((await board.drawnIn('red')).height - 150)).toBeLessThan(8)
})

test('undoes, redoes, reloads, exports and imports a board', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("draw([2, 1], color='#ff0000')")
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(50)

  const undo = page.getByRole('button', { name: 'Undo (Ctrl+Z)' })
  await page.getByRole('button', { name: 'Clear Board' }).click()
  await expect.poll(async () => (await board.drawnIn('red')).count).toBe(0)
  await undo.click()
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(50)
  await page.keyboard.press('Control+Shift+Z')
  await expect.poll(async () => (await board.drawnIn('red')).count).toBe(0)
  await page.keyboard.press('Control+Z')
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(50)

  // The code ran before, so the picture comes back by itself
  await page.getByLabel('Name of the board').fill('Waves')
  // A click on the canvas takes the focus from the field, so Delete is about the frame again
  await page.mouse.click(600, 450)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await board.drawnIn('red')).count).toBe(0)
  await page.keyboard.press('Control+Z')
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(50)
  await board.saved()
  await page.reload()
  await expect.poll(async () => (await board.drawnIn('red')).count, { timeout: 45_000 }).toBeGreaterThan(50)
  await expect(page.getByLabel('Name of the board')).toHaveValue('Waves')

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Board' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('Waves.json')
  const file = await readFile(await download.path(), 'utf8')
  expect(JSON.parse(file).frames[0].code).toContain('draw([2, 1]')

  const choose = (name: string, text: string) =>
    page.getByLabel('Board file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
  await choose('broken.json', file.slice(0, -5))
  await expect(page.getByRole('dialog')).toContainText('The file is not complete JSON')
  await page.getByRole('button', { name: 'OK' }).click()

  // The code of a file waits for the user
  await choose('Waves.json', file)
  await page.getByRole('button', { name: 'Open as a new board' }).click()
  const runAll = page.getByRole('button', { name: 'Run all frames' })
  await expect(runAll).toBeVisible()
  await expect.poll(async () => (await board.drawnIn('red')).count).toBe(0)
  await expect.poll(async () => (await board.stored()).length).toBe(2)
  expect((await board.drawnIn('red')).count).toBe(0)
  await runAll.click()
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(50)
})

test('tells the user when the board is open in another tab', async ({ board, page, profile }) => {
  await board.open()
  await board.drawFrame()
  await expect.poll(async () => (await board.stored()).length).toBe(1)

  const second = await profile.newPage()
  try {
    await second.goto('/')
    await expect(second.getByRole('alert')).toContainText('open in another tab')
    await page.goto('about:blank')
    await expect(second.getByRole('alert')).toBeHidden()
    await expect(second.getByText('Saved in this browser')).toBeVisible()
  } finally {
    await second.close()
  }
})

test('loads less than 200 kB of its own compressed JavaScript at the start', async ({ page }) => {
  await page.goto('/')
  const sizes = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => entry.name.startsWith(location.origin) && entry.name.endsWith('.js'))
    .map(entry => (entry as PerformanceResourceTiming).encodedBodySize))
  expect(sizes.length).toBeGreaterThan(0)
  expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(200_000)
})

test('says when the browser has no WebGL, and everything else works', async ({ board, page }) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      return type.startsWith('webgl') ? null : getContext.call(this, type as '2d', options)
    } as typeof getContext
  })
  await board.open()
  await board.drawFrame()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await board.run("draw([1, 2], color='#ff0000')")
  await expect(page.getByRole('alert')).toContainText('This browser cannot draw in 3D')
  await page.getByLabel('Close this message').click()
  await page.getByRole('button', { name: 'Frame Properties' }).click()
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(50)
})
