import { test, expect } from './fixtures'

test('draws a vector and a function in a 2D frame', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("import numpy as np\ndraw([2, 3], color='#ff0000')\nplot(lambda x: np.sin(x), -5, 5)")

  await expect(page.getByText('Code executed successfully')).toBeVisible()
  await expect.poll(async () => (await board.frame())?.vectors).toEqual([
    expect.objectContaining({ start: [0, 0], end: [2, 3], color: '#ff0000' }),
  ])
  await expect.poll(async () => (await board.frame())?.functions?.length).toBe(1)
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
  await board.run('plot(lambda x: t1 * x, 0, 1)')
  await expect(page.getByText('Code executed successfully')).toBeVisible()

  await page.getByRole('button', { name: 'Frame Properties' }).click()
  await page.locator('input[type=range]').last().fill('3')

  const lastY = async () => (await board.frame())?.functions?.[0]?.points?.at(-1)?.[1]
  await expect.poll(lastY).toBeCloseTo(3, 6)
})

test('keeps the board after a reload', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run('draw([1, 1])')
  await expect.poll(async () => (await board.frame())?.vectors?.length).toBe(1)

  await page.reload()
  await expect.poll(async () => (await board.frame())?.code).toContain('draw([1, 1])')
})

test('loads less than 200 kB of its own compressed JavaScript at the start', async ({ page }) => {
  await page.goto('/')
  const sizes = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => entry.name.startsWith(location.origin) && entry.name.endsWith('.js'))
    .map(entry => (entry as PerformanceResourceTiming).encodedBodySize))
  expect(sizes.length).toBeGreaterThan(0)
  expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(200_000)
})
