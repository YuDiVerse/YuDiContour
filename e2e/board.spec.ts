import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** How the board draws and answers to the pointer. The maths behind it has its own tests in `tests/core`. */

/** Counts how often the app draws, from now on. */
const countPictures = (page: Page) => page.evaluate(() => {
  const counts = { pictures: 0, requests: 0 }
  Object.assign(globalThis, { counts })
  const { stroke } = CanvasRenderingContext2D.prototype
  CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, ...path: unknown[]) {
    counts.pictures++
    return stroke.apply(this, path as [Path2D])
  }
  const request = window.requestAnimationFrame
  window.requestAnimationFrame = callback => {
    counts.requests++
    return request.call(window, callback)
  }
})
const countsOf = (page: Page) => page.evaluate(() => (globalThis as unknown as { counts: { pictures: number; requests: number } }).counts)

test('draws nothing while the board is still, and one picture after a change', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("plot('tan(x)', -5, 5)\nplot_implicit('x**2 + y**2 - 4', -3, 3, -3, 3)\nshow_formula(r'\\frac{1}{2}', [1, 1])")
  await expect(page.locator('.formula-group .katex')).toBeVisible()
  await board.saved()
  await page.waitForTimeout(500)

  await countPictures(page)
  await page.waitForTimeout(3000)
  expect(await countsOf(page)).toEqual({ pictures: 0, requests: 0 })

  await page.mouse.move(100, 500)
  await page.mouse.wheel(0, 100)
  await expect.poll(async () => (await countsOf(page)).pictures).toBeGreaterThan(0)
  expect((await countsOf(page)).requests).toBe(1)
})

test('puts a point of a skewed frame in another frame where the calculation by hand says', async ({ board, page }) => {
  const frame = { gridStep: 1, camera: { position: [5, 5, 5], target: [0, 0, 0] }, parameters: [], mode: '2d' }
  const file = {
    format: 'yudimath-board', version: 1, id: 'skewed', settings: { name: 'Skewed', gridStep: 1 }, view: { x: 1, y: 0, zoom: 40 },
    frames: [
      {
        ...frame, id: 'outer', parentId: null, origin: [1, 1, 0], basis: [[1, 0.5, 0], [-0.25, 1, 0], [0, 0, 1]],
        bounds: { x: -5, y: -5, width: 14, height: 12 }, view: { x: 1, y: 0, zoom: 1.5 }, code: '',
      },
      {
        ...frame, id: 'inner', parentId: 'outer', origin: [2, 1, 0], basis: [[0.5, 0.5, 0], [-1, 0.5, 0], [0, 0, 1]],
        bounds: { x: 0, y: -1, width: 4, height: 4 }, view: { x: 0, y: 0.5, zoom: 2 }, code: "draw_points([[1, 0.75]], color='#ff0000', size=9)",
      },
    ],
  }
  await board.open()
  await page.getByLabel('Board file').setInputFiles({ name: 'skewed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  await page.getByRole('button', { name: 'Open as a new board' }).click()
  await page.getByRole('button', { name: 'Run all frames' }).click({ timeout: 45_000 })
  await expect.poll(async () => (await board.drawnIn('red')).count, { timeout: 45_000 }).toBeGreaterThan(20)

  // By hand. In the inner frame: ([1, 0.75] - [0, 0.5]) · 2 = [2, 0.5], which is 2·i + 0.5·j + the origin
  //   = [1, 1] + [-0.5, 0.25] + [2, 1] = [2.5, 2.25] of the outer frame
  // In the outer frame: ([2.5, 2.25] - [1, 0]) · 1.5 = [2.25, 3.375], which is 2.25·i + 3.375·j + the origin
  //   = [2.25, 1.125] + [-0.84375, 3.375] + [1, 1] = [2.40625, 5.5] of the board
  // On the screen: 640 + (2.40625 - 1) · 40 = 696.25 and 400 - 5.5 · 40 = 180
  const { left, top, width, height } = await board.drawnIn('red')
  expect(Math.abs(left + (width + 1) / 2 - 696.25)).toBeLessThan(1)
  expect(Math.abs(top + (height + 1) / 2 - 180)).toBeLessThan(1)
})

test('moves and pinches with fingers', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("draw([2, 0], color='#ff0000')")
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(50)
  const before = await board.drawnIn('red')

  // Real touches of the browser, on the board beside the frame
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  await touch('touchStart', [100, 400])
  await touch('touchMove', [130, 420])
  await touch('touchMove', [160, 440])
  await touch('touchEnd')
  await expect.poll(async () => (await board.drawnIn('red')).left).toBeCloseTo(before.left + 60, -0.5)
  const panned = await board.drawnIn('red')
  expect(Math.abs(panned.top - before.top - 40)).toBeLessThan(2)
  expect(Math.abs(panned.width - before.width)).toBeLessThan(2)

  await touch('touchStart', [100, 300])
  await touch('touchStart', [100, 300], [100, 400])
  await touch('touchMove', [100, 275], [100, 425])
  await touch('touchMove', [100, 250], [100, 450])
  await touch('touchEnd')
  // Twice as large, and the point between the fingers stayed
  await expect(page.getByText('100.0x')).toBeVisible()
  await expect.poll(async () => (await board.drawnIn('red')).left).toBeCloseTo(100 + 2 * (panned.left - 100), -0.8)
})

test('moves and resizes a frame, and draws one inside it', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  // It lies from (290, 200) to (740, 550)
  const drag = async (from: [number, number], to: [number, number]) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)
    await page.mouse.move(...to)
    await page.mouse.up()
  }
  const bounds = async () => (await board.stored())[0]?.board.frames.map(frame => (frame as unknown as { bounds: object }).bounds)
  await expect.poll(bounds).toEqual([{ x: -7, y: -3, width: 9, height: 7 }])
  await drag([400, 200], [450, 250])
  await expect.poll(bounds).toEqual([{ x: -6, y: -4, width: 9, height: 7 }])
  await drag([790, 600], [840, 550])
  await expect.poll(bounds).toEqual([{ x: -6, y: -3, width: 10, height: 6 }])

  await page.getByTitle('Draw Frame').click()
  await drag([390, 350], [490, 450])
  await expect.poll(async () => (await bounds())?.length).toBe(2)
  await page.keyboard.press('Control+Z')
  await page.keyboard.press('Control+Z')
  await expect.poll(bounds).toEqual([{ x: -6, y: -4, width: 9, height: 7 }])
})

test('shows hostile formulas without harm', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run([
    "show_formula(r'\\href{javascript:document.title=1}{click}', [-4, 3])",
    "show_formula(r'\\def\\a{\\a\\a}\\a', [-4, 2])",
    "show_formula(r'\\sqrt{' * 100 + 'x' + '}' * 100, [-4, 1])",
    "show_formula('<img src=x onerror=document.title=1>', [-4, 0])",
    "show_formula(r'\\rule{1e9em}{1e9em}', [-4, -1])",
    "show_formula('x^2', [-4, -2])",
  ].join('\n'))
  await expect(page.locator('.formula-group > *')).toHaveCount(6)
  await expect(page.locator('.formula-problem')).toHaveCount(2)
  await expect(page.locator('.formula-group').locator('a, img, script, iframe')).toHaveCount(0)
  // The page still answers, and nothing of a formula ran
  await page.mouse.click(600, 450)
  expect(await page.title()).toContain('YuDiMath')
})
