import type { Page } from '@playwright/test'
import { boardFile, countPictures, countsOf, expect, SLOW, test } from './fixtures'

/** The pictures of 3D frames, in the production build and in development. */

type Colour = readonly [number, number, number]
interface Part { x: number; y: number; width: number; height: number }

const RED: Colour = [1, 0, 0]
const GREEN: Colour = [0, 1, 0]
const BLUE: Colour = [0, 0, 1]
const PINK: Colour = [1, 0, 1]

/** The rectangle around all strong pixels of one colour on the board, however much light is on them. */
const seen = (page: Page, colour: Colour, part?: Part) => page.locator('canvas.board-canvas').evaluate((canvas: HTMLCanvasElement, { colour, part }) => {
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

const spaceFrame = (x: number, y: number, size: number, code: string) => ({ mode: '3d' as const, x, y, width: size, height: size, code })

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

const EVERYTHING = `
draw([0, 0, 4], color='#ff0000')
plot_parametric('3*cos(t)', '3*sin(t)', '-3', 0, 2*np.pi, color='#00ff00')
plot_surface('x*y/4', -2, 2, -2, 2, color='#ff00ff')
plot_implicit_3d('(x-3)**2 + (y+3)**2 + (z-2)**2 - 1', 1, 5, -5, -1, 0, 4, color='#0000ff', resolution=20)
show_formula(r'\\frac{1}{2}', [0, 0, 3])
`

test('shows what the code of a 3D frame on the board draws, with z up, and is still afterwards', async ({ board, page }) => {
  await board.open()
  await board.drawFrame('3d')
  await board.run(EVERYTHING)
  for (const colour of [GREEN, BLUE, PINK]) await expect.poll(() => amount(page, colour)).toBeGreaterThan(300)
  await expect(page.locator('.formula-group .katex')).toBeVisible()
  await expect(page.locator('main canvas')).toHaveCount(1)

  // The vector goes along z. The frame goes from x = -7 to 2 and from y = -3 to 4 on the board, and zero is in its middle
  const canvas = (await board.canvas.boundingBox())!
  const [x, y] = [canvas.width / 2 - 125, canvas.height / 2 - 25]
  const axis = { x: Math.round(x) - 5, y: Math.round(y) - 175, width: 11, height: 350 }
  const up = await seen(page, RED, axis)
  expect(up.bottom - up.top).toBeGreaterThan(70)
  expect(up.top).toBeLessThan(y - 85)
  expect(up.bottom).toBeLessThan(y + 5)

  await board.saved()
  await page.mouse.move(...await board.at(-8, -5))
  await page.waitForTimeout(500)
  await countPictures(page)
  await page.waitForTimeout(3000)
  expect(await countsOf(page)).toEqual({ pictures: 0, requests: 0 })

  // Turning it shows another picture
  await board.drag(await board.at(-5, 2), await board.at(-5, -1.6))
  await expect.poll(async () => { const now = await seen(page, RED, axis); return now.bottom - now.top }).not.toBe(up.bottom - up.top)
})

test('shows 20 frames in 3D at the same time, and again after the graphics card stopped', async ({ board, page }) => {
  await listenForRenderer(page)
  const places = Array.from({ length: 20 }, (_, index): [number, number] => [-9.5 + 4 * (index % 5), 3.7 - 3.6 * Math.floor(index / 5)])
  await board.show(boardFile(places.map(place => spaceFrame(...place, 3, "draw_points([[0, 0, 0]], color='#ff00ff', size=20)")), 40))
  const canvas = (await board.canvas.boundingBox())!
  // From the middle of the canvas: 40·x to the right, and 40·y up for the lower border
  const parts = places.map(([x, y]) => ({ x: Math.round(canvas.width / 2 + 40 * x), y: Math.round(canvas.height / 2 - 40 * (y + 3)), width: 120, height: 120 }))
  const amounts = () => Promise.all(parts.map(part => amount(page, PINK, part)))
  await expect.poll(async () => Math.min(...await amounts()), SLOW).toBeGreaterThan(100)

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
  const corner = await board.canvas.evaluate((canvas: HTMLCanvasElement, { x, y }) =>
    Array.from(canvas.getContext('2d')!.getImageData(x + 100, y + 100, 15, 15).data), parts[0])
  expect(Math.min(...corner.filter((_, index) => index % 4 === 2))).toBeGreaterThan(20)
})

test('shows its own picture again after another frame filled the window twice', async ({ board, page }) => {
  const point = (colour: string) => `draw_points([[0, 0, 0]], color='${colour}', size=60)`
  await board.show(boardFile([spaceFrame(-10.5, -5, 10, point('#ff00ff')), spaceFrame(0.5, -5, 10, point('#00ff00'))], 40))
  await expect.poll(async () => Math.min(await amount(page, PINK), await amount(page, GREEN))).toBeGreaterThan(500)
  const [pink, green] = [await amount(page, PINK), await amount(page, GREEN)]
  // Both together need more than half of the pixels of a frame that fills the window, so the 3D canvas keeps its size
  await page.mouse.click(...await board.at(-8, -3, 40))
  const back = page.getByRole('button', { name: 'Show the board' })
  for (let time = 0; time < 2; time++) {
    await page.keyboard.press('m')
    await expect(back).toBeVisible()
    await expect.poll(() => amount(page, GREEN)).toBe(0)
    await page.keyboard.press('Escape')
    await expect(back).toBeHidden()
    await expect.poll(() => amount(page, GREEN)).toBeGreaterThan(0.9 * green)
  }
  expect(Math.abs(await amount(page, PINK) / pink - 1)).toBeLessThan(0.05)
  expect(Math.abs(await amount(page, GREEN) / green - 1)).toBeLessThan(0.05)
})

test('frees everything of frames that are deleted', async ({ board, page }) => {
  await listenForRenderer(page)
  await board.open()
  await board.drawFrame('3d')
  await expect.poll(() => page.evaluate(() => 'renderer' in globalThis)).toBe(true)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await memory(page)).geometries).toBe(0)
  const start = await memory(page)

  await page.getByRole('button', { name: 'Share' }).click()
  await board.openFile(boardFile(Array.from({ length: 50 }, (_, index) =>
    spaceFrame(-9 + 1.8 * (index % 10), 4 - 1.8 * Math.floor(index / 10), 1.6, EVERYTHING.replaceAll('#ff00ff', '#ff00ff80')))))
  await board.runAll()
  await expect.poll(async () => (await memory(page)).geometries, SLOW).toBeGreaterThan(50 * 8)
  await board.saved()
  await board.tab('Properties')
  await page.getByRole('button', { name: 'Delete all frames' }).click()
  await expect.poll(() => memory(page)).toEqual(start)
})

test('makes a surface with its form, and saves it as a picture', async ({ board, page }) => {
  await board.open()
  await board.tools.getByRole('button', { name: 'Surface' }).click()
  const form = page.getByRole('form')
  await form.getByRole('textbox').first().fill('2*sin(x)*cos(y)')
  await expect(page.getByTestId('written-line')).toContainText("plot_surface('2*sin(x)*cos(y)'")
  await page.keyboard.press('Enter')
  await expect(form).toBeHidden()
  await expect(page.getByTestId('announcer')).toContainText('done, 1 object')

  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByRole('img', { name: 'How the picture will look' })).toBeVisible()
  const colours = await page.getByRole('img', { name: 'How the picture will look' }).evaluate(async (image: HTMLImageElement) => {
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight })
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    let coloured = 0
    for (let at = 0; at < data.length; at += 4) if (Math.max(data[at], data[at + 1], data[at + 2]) - Math.min(data[at], data[at + 1], data[at + 2]) > 90) coloured++
    return coloured / (canvas.width * canvas.height)
  })
  // The surface with its colours of the height fills a good part of the picture, and its valleys have the accent
  expect(colours).toBeGreaterThan(0.05)
})

test('has a surface on the start page that one can turn, in the colours of the theme', async ({ page }) => {
  /** How many pixels of the stage are strongly coloured, how many nearly white, and a number for the whole picture. */
  const look = () => page.locator('.stage canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    const found = { strong: 0, pale: 0, sum: 0 }
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] < 250) continue
      const [most, least] = [Math.max(data[at], data[at + 1], data[at + 2]), Math.min(data[at], data[at + 1], data[at + 2])]
      if (most - least > 150) found.strong++
      if (least > 200) found.pale++
      found.sum = (31 * found.sum + data[at]) % 1_000_003
    }
    return found
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'A circle around a circle' }).click()
  await expect(page.locator('.stage[data-ready]')).toBeVisible(SLOW)
  // Its upper half is white in the light theme. Only the lowest part has the accent
  await expect.poll(async () => { const { strong, pale } = await look(); return pale > 10_000 && strong < pale / 10 }).toBe(true)

  const { sum } = await look()
  const box = (await page.locator('.stage canvas').boundingBox())!
  const [x, y] = [box.x + 0.6 * box.width, box.y + 0.4 * box.height]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 20, y + 60)
  await page.mouse.up()
  await expect.poll(async () => (await look()).sum).not.toBe(sum)
})

test('paints transparent lines as weak as they are, and shows what is behind a transparent point', async ({ board }) => {
  const circle = (colour: string) => `plot_parametric('3*cos(t)', '3*sin(t)', '0', 0, 2*np.pi, color='${colour}')\ndraw([0, 0, 4], color='${colour}')`
  await board.show(boardFile([
    spaceFrame(-9, -4, 8, circle('#ff00ff40')),
    // On the way from the camera to the middle
    spaceFrame(1, -4, 8, "draw_points([[3.6, 2.1, 2.4]], color='#00ff0030', size=70)\ndraw_points([[0, 0, 0]], color='#ff0000', size=30)"),
  ]))
  /** How many pixels are pink and strongly so, and how many are red. */
  const look = () => board.canvas.evaluate((canvas: HTMLCanvasElement) => {
    const read = (x: number) => canvas.getContext('2d')!.getImageData(canvas.width / 2 + 50 * x, canvas.height / 2 - 200, 400, 400).data
    const [lines, points] = [read(-9), read(1)]
    let [pink, strong, red] = [0, 0, 0]
    for (let at = 0; at < lines.length; at += 4) {
      const strength = Math.min(lines[at], lines[at + 2]) - lines[at + 1]
      if (strength > 25) pink++
      // A quarter of 255, where nothing is painted twice
      if (strength > 80) strong++
      if (points[at] > 120 && points[at] > 2 * points[at + 2]) red++
    }
    return { pink, strong, red }
  })
  await expect.poll(async () => (await look()).red, SLOW).toBeGreaterThan(300)
  await expect.poll(async () => (await look()).pink).toBeGreaterThan(300)
  // Only where it crosses an axis
  const { pink, strong } = await look()
  expect(strong / pink).toBeLessThan(0.05)
})
