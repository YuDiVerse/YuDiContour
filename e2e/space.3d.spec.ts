import type { Page } from '@playwright/test'
import { countPictures, countsOf, expect, test, type Board } from './fixtures'

/** The pictures of 3D frames, in the production build and in development. */

type Colour = readonly [number, number, number]
interface Part { x: number; y: number; width: number; height: number }

const RED: Colour = [1, 0, 0]
const GREEN: Colour = [0, 1, 0]
const BLUE: Colour = [0, 0, 1]
const PINK: Colour = [1, 0, 1]

/** The rectangle around all strong pixels of one colour on the board, however much light is on them. */
const seen = (page: Page, colour: Colour, part?: Part) => page.locator('canvas').first().evaluate((canvas: HTMLCanvasElement, { colour, part }) => {
  const { x: left, y: top, width, height } = part ?? { x: 0, y: 0, width: canvas.width, height: canvas.height }
  const { data } = canvas.getContext('2d')!.getImageData(left, top, width, height)
  const found = { count: 0, left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (let at = 0; at < data.length; at += 4) {
    const most = Math.max(data[at], data[at + 1], data[at + 2])
    if (most < 90 || !colour.every((value, one) => Math.abs(data[at + one] / most - value) < 0.25)) continue
    const [x, y] = [left + ((at / 4) % width), top + Math.floor(at / 4 / width)]
    found.count++
    found.left = Math.min(found.left, x)
    found.right = Math.max(found.right, x)
    found.top = Math.min(found.top, y)
    found.bottom = Math.max(found.bottom, y)
  }
  return found
}, { colour, part })
const amount = async (page: Page, colour: Colour, part?: Part) => (await seen(page, colour, part)).count

const spaceFrame = (id: string, [x, y]: [number, number], size: number, code: string) => ({
  id, parentId: null, mode: '3d', origin: [x + size / 2, y + size / 2, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  bounds: { x, y, width: size, height: size }, gridStep: 1, view: { x: 0, y: 0, zoom: 1 },
  camera: { position: [12, 7, 8], target: [0, 0, 0] }, code, parameters: [],
})
const boardFile = (frames: object[]) => ({
  format: 'yudimath-board', version: 1, id: 'space', settings: { name: 'Space', gridStep: 1 }, view: { x: 0, y: 0, zoom: 40 }, frames,
})

/** Three.js tells its developer tools about every renderer. The tests listen there, so the app needs no way in for them. */
interface Renderer { info: { memory: { geometries: number; textures: number } }; getContext(): WebGL2RenderingContext }
const listenForRenderer = (page: Page) => page.addInitScript(() => {
  const tools = new EventTarget()
  tools.addEventListener('observe', event => {
    const { detail } = event as CustomEvent<object>
    if ('info' in detail) Object.assign(globalThis, { renderer: detail })
  })
  Object.assign(globalThis, { __THREE_DEVTOOLS__: tools })
})
const memory = (page: Page) => page.evaluate(() => {
  const { geometries, textures } = (globalThis as unknown as { renderer: Renderer }).renderer.info.memory
  return { geometries, textures }
})

async function makeSpace(board: Board, page: Page, code: string) {
  await board.open()
  await board.drawFrame()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await board.run(code)
}

const EVERYTHING = `
draw([0, 0, 4], color='#ff0000')
plot_parametric('3*cos(t)', '3*sin(t)', '-3', 0, 2*np.pi, color='#00ff00')
plot_surface('x*y/4', -2, 2, -2, 2, color='#ff00ff')
plot_implicit_3d('(x-3)**2 + (y+3)**2 + (z-2)**2 - 1', 1, 5, -5, -1, 0, 4, color='#0000ff', resolution=20)
show_formula(r'\\frac{1}{2}', [0, 0, 3])
`

test('shows what the code of a 3D frame on the board draws, with z up, and is still afterwards', async ({ board, page }) => {
  await makeSpace(board, page, EVERYTHING)
  for (const colour of [GREEN, BLUE, PINK]) await expect.poll(() => amount(page, colour)).toBeGreaterThan(300)
  await expect(page.locator('.formula-group .katex')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(1)

  // The vector goes along z. The frame goes from x = 290 to 740 and from y = 200 to 550, and zero is in its middle
  const axis = { x: 510, y: 200, width: 11, height: 350 }
  const up = await seen(page, RED, axis)
  expect(up.bottom - up.top).toBeGreaterThan(70)
  expect(up.top).toBeLessThan(290)
  expect(up.bottom).toBeLessThan(380)

  await board.saved()
  await page.mouse.move(20, 700)
  await page.waitForTimeout(500)
  await countPictures(page)
  await page.waitForTimeout(3000)
  expect(await countsOf(page)).toEqual({ pictures: 0, requests: 0 })

  // Turning it shows another picture
  await page.mouse.move(400, 300)
  await page.mouse.down()
  await page.mouse.move(400, 480)
  await page.mouse.up()
  await expect.poll(async () => { const now = await seen(page, RED, axis); return now.bottom - now.top }).not.toBe(up.bottom - up.top)
})

test('shows 20 frames in 3D at the same time, and again after the graphics card stopped', async ({ board, page }) => {
  await listenForRenderer(page)
  await board.open()
  const places = Array.from({ length: 20 }, (_, index): [number, number] => [-8 + 4 * (index % 5), 4 - 3.4 * Math.floor(index / 5)])
  await board.openFile(boardFile(places.map((place, index) => spaceFrame(`frame${index}`, place, 3, "draw_points([[0, 0, 0]], color='#ff00ff', size=20)"))))
  await board.runAll()
  // On the screen: 640 + 40·x, and 400 - 40·y for the upper border
  const parts = places.map(([x, y]) => ({ x: 640 + 40 * x, y: 400 - 40 * (y + 3), width: 120, height: 120 }))
  const amounts = () => Promise.all(parts.map(part => amount(page, PINK, part)))
  await expect.poll(async () => Math.min(...await amounts()), { timeout: 45_000 }).toBeGreaterThan(100)

  await page.evaluate(() => {
    const { renderer } = globalThis as unknown as { renderer: Renderer }
    const loss = renderer.getContext().getExtension('WEBGL_lose_context')!
    Object.assign(globalThis, { loss })
    loss.loseContext()
  })
  await expect(page.getByRole('alert')).toContainText('The graphics card stopped')
  await expect.poll(async () => Math.max(...await amounts())).toBe(0)
  await page.evaluate(() => (globalThis as unknown as { loss: { restoreContext(): void } }).loss.restoreContext())
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect.poll(async () => Math.min(...await amounts())).toBeGreaterThan(100)
  // The background is still that of the board, and not black
  const light = await page.locator('canvas').first().evaluate((canvas: HTMLCanvasElement, { x, y }) =>
    Math.min(...canvas.getContext('2d')!.getImageData(x + 100, y + 100, 15, 15).data), parts[0])
  expect(light).toBeGreaterThan(100)
})

test('shows its own picture again after another frame filled the window twice', async ({ board, page }) => {
  await board.open()
  const point = (colour: string) => `draw_points([[0, 0, 0]], color='${colour}', size=60)`
  await board.openFile(boardFile([spaceFrame('a', [-15.5, -7.5], 15, point('#ff00ff')), spaceFrame('b', [0.5, -7.5], 15, point('#00ff00'))]))
  await board.runAll()
  await expect.poll(async () => Math.min(await amount(page, PINK), await amount(page, GREEN))).toBeGreaterThan(500)
  const [pink, green] = [await amount(page, PINK), await amount(page, GREEN)]
  // Both together need more than half of the pixels of a frame that fills the window, so the 3D canvas keeps its size
  await page.mouse.click(400, 500)
  for (let time = 0; time < 2; time++) {
    await page.getByRole('button', { name: 'Maximize' }).click()
    await expect(page.locator('canvas')).toHaveCount(2)
    await page.waitForTimeout(300)
    await page.keyboard.press('Escape')
    await expect(page.locator('canvas')).toHaveCount(1)
    await page.waitForTimeout(300)
  }
  expect(Math.abs(await amount(page, PINK) / pink - 1)).toBeLessThan(0.05)
  expect(Math.abs(await amount(page, GREEN) / green - 1)).toBeLessThan(0.05)
})

test('frees everything of frames that are deleted', async ({ board, page }) => {
  await listenForRenderer(page)
  await board.open()
  await board.drawFrame()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect.poll(() => page.evaluate(() => 'renderer' in globalThis)).toBe(true)
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect.poll(async () => (await memory(page)).geometries).toBe(0)
  const start = await memory(page)

  await board.openFile(boardFile(Array.from({ length: 50 }, (_, index) =>
    spaceFrame(`frame${index}`, [-9 + 1.8 * (index % 10), 4 - 1.8 * Math.floor(index / 10)], 1.6, EVERYTHING.replaceAll('#ff00ff', '#ff00ff80')))))
  await board.runAll()
  await expect.poll(async () => (await memory(page)).geometries, { timeout: 45_000 }).toBeGreaterThan(50 * 8)
  await expect(page.getByText('Saved in this browser')).toBeVisible()
  await page.getByTitle('Clear Board').click()
  await expect.poll(() => memory(page)).toEqual(start)
})
