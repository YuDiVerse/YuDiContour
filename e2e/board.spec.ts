import { boardFile, countPictures, countsOf, expect, SLOW, test } from './fixtures'

/** How the board draws and answers to the pointer. The maths behind it has its own tests in `tests/core`. */

test('draws nothing while the board is still, and one picture after a change', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("plot('tan(x)', -5, 5)\nplot_implicit('x**2 + y**2 - 4', -3, 3, -3, 3)\nshow_formula(r'\\frac{1}{2}', [1, 1])")
  await board.showsTexts(1)
  await board.saved()
  await board.pictured()
  await page.waitForTimeout(500)

  await countPictures(page)
  await page.waitForTimeout(3000)
  expect(await countsOf(page)).toEqual({ pictures: 0, requests: 0 })

  await page.mouse.move(...await board.at(-8, -4))
  await page.mouse.wheel(0, 100)
  await expect.poll(async () => (await countsOf(page)).pictures).toBeGreaterThan(0)
  expect((await countsOf(page)).requests).toBe(1)
})

test('puts a point of a skewed frame in another frame where the calculation by hand says', async ({ board }) => {
  const frame = { gridStep: 1, camera: { position: [5, 5, 5], target: [0, 0, 0] }, parameters: [], mode: '2d' }
  await board.show({
    ...boardFile([]), view: { x: 1, y: 2, zoom: 40 },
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
  })
  await board.shows('red', 20)

  // By hand. In the inner frame: ([1, 0.75] - [0, 0.5]) · 2 = [2, 0.5], which is 2·i + 0.5·j + the origin
  //   = [1, 1] + [-0.5, 0.25] + [2, 1] = [2.5, 2.25] of the outer frame
  // In the outer frame: ([2.5, 2.25] - [1, 0]) · 1.5 = [2.25, 3.375], which is 2.25·i + 3.375·j + the origin
  //   = [2.25, 1.125] + [-0.84375, 3.375] + [1, 1] = [2.40625, 5.5] of the board
  // From the middle of the canvas: (2.40625 - 1) · 40 to the right, and (5.5 - 2) · 40 up
  const { left, top, width, height } = await board.drawnIn('red')
  const canvas = (await board.canvas.boundingBox())!
  expect(Math.abs(left + (width + 1) / 2 - canvas.width / 2 - 56.25)).toBeLessThan(1)
  expect(Math.abs(top + (height + 1) / 2 - canvas.height / 2 + 140)).toBeLessThan(1)
})

test('moves and pinches with fingers', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("draw([2, 0], color='#ff0000')")
  await board.shows('red')
  const before = await board.drawnIn('red')
  const canvas = (await board.canvas.boundingBox())!

  // Real touches of the browser, on the board beside the frame
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x: canvas.x + x, y: canvas.y + y, id })) })
  await touch('touchStart', [40, 400])
  await touch('touchMove', [70, 420])
  await touch('touchMove', [100, 440])
  await touch('touchEnd')
  await expect.poll(async () => (await board.drawnIn('red')).left).toBeCloseTo(before.left + 60, -0.5)
  const panned = await board.drawnIn('red')
  expect(Math.abs(panned.top - before.top - 40)).toBeLessThan(2)
  expect(Math.abs(panned.width - before.width)).toBeLessThan(2)

  await touch('touchStart', [40, 300])
  await touch('touchStart', [40, 300], [40, 400])
  await touch('touchMove', [40, 275], [40, 425])
  await touch('touchMove', [40, 250], [40, 450])
  await touch('touchEnd')
  // Twice as large, and the point between the fingers stayed
  await expect(page.getByRole('group', { name: 'Zoom' })).toContainText('200%')
  await expect.poll(async () => (await board.drawnIn('red')).left).toBeCloseTo(40 + 2 * (panned.left - 40), -0.8)
})

test('moves and resizes a frame, and draws one inside it', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  const drag = async (from: [number, number], to: [number, number]) => board.drag(await board.at(...from), await board.at(...to))
  const bounds = async () => (await board.frames()).map(frame => frame.bounds)
  await expect.poll(bounds).toEqual([{ x: -7, y: -3, width: 9, height: 7 }])
  await drag([-5, 4], [-4, 3])
  await expect.poll(bounds).toEqual([{ x: -6, y: -4, width: 9, height: 7 }])
  await drag([3, -4], [4, -3])
  await expect.poll(bounds).toEqual([{ x: -6, y: -3, width: 10, height: 6 }])

  await board.tools.getByRole('button', { name: 'Frame' }).click()
  await drag([-5, 1], [-3, -1])
  await expect.poll(async () => (await bounds()).length).toBe(2)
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
  await board.showsTexts(6)
  await expect(board.spokenTexts).toHaveCount(6)
  await expect(board.spokenTexts.filter({ hasText: 'This formula cannot be shown' })).toHaveCount(4)
  await expect(page.locator('main').locator('a[href^="javascript:"], img[src="x"], script, iframe')).toHaveCount(0)
  // The page still answers, and nothing of a formula ran
  await page.mouse.click(...await board.at(-3, 1))
  expect(await page.title()).toContain('Contour')
})

test('recomputes a plot when a slider moves, and the play button moves it', async ({ board, page }) => {
  await board.show(boardFile([{ code: "plot(lambda x: a * x, 0, 1, color='#ff0000')", parameters: [{ name: 'a', value: 0, min: -3, max: 3, step: 0.1 }] }]))
  await board.shows('red', 30, SLOW)
  expect((await board.drawnIn('red')).height).toBeLessThan(10)

  const slider = page.getByRole('slider', { name: 'a', exact: true })
  await slider.fill('3')
  await expect.poll(async () => Math.abs((await board.drawnIn('red')).height - 150)).toBeLessThan(8)

  await page.getByRole('button', { name: 'Play a' }).click()
  await expect.poll(() => slider.inputValue()).not.toBe('3')
  await page.getByRole('button', { name: 'Stop a' }).click()
})

test('moves the view with the keys, and shows everything again', async ({ board, page }) => {
  await board.show(boardFile([{ code: "draw([2, 0], color='#ff0000')" }]))
  await board.shows('red')
  const before = await board.drawnIn('red')
  await page.keyboard.down('d')
  await expect.poll(async () => (await board.drawnIn('red')).left).toBeLessThan(before.left - 100)
  await page.keyboard.up('d')
  await page.keyboard.press('0')
  await expect.poll(async () => Math.abs((await board.drawnIn('red')).left - before.left)).toBeLessThan(80)
})
