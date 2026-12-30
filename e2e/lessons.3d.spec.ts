import type { Page } from '@playwright/test'
import { LESSONS } from '../src/examples/lessons'
import { expectNoProblems } from './access'
import { expect, SLOW, test } from './fixtures'

/** Every step of every lesson in the real app: it has no error, none of its frames is empty, and no text lies on another one. */

type Pictures = { empty: ImageData; before: Uint8ClampedArray }

/** Keeps the board as it looks now, before Python draws anything. */
const rememberEmpty = (page: Page) => page.locator('canvas.board-canvas').evaluate((canvas: HTMLCanvasElement) => {
  Object.assign(globalThis, { empty: canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height) })
})

/** How many pixels of the left and of the right half of the free board are not as on the empty one, and if the picture is still. */
const look = (page: Page) => page.locator('canvas.board-canvas').evaluate((canvas: HTMLCanvasElement) => {
  const pictures = globalThis as unknown as Pictures
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const middle = document.querySelector('.board-lesson')!.getBoundingClientRect().left / 2 * (canvas.width / canvas.clientWidth)
  const drawn = [0, 0]
  let moved = data.length === pictures.before?.length ? 0 : 1
  for (let at = 0; at < data.length; at += 4) {
    const differs = (other: Uint8ClampedArray) => Math.abs(data[at] - other[at]) + Math.abs(data[at + 1] - other[at + 1]) + Math.abs(data[at + 2] - other[at + 2]) > 60
    if (differs(pictures.empty.data)) drawn[(at / 4) % canvas.width < middle ? 0 : 1]++
    if (moved === 0 && differs(pictures.before)) moved = 1
  }
  pictures.before = data
  return { drawn, isStill: moved === 0, hasSameSize: canvas.width === pictures.empty.width && canvas.height === pictures.empty.height }
})

/** The player takes a part of the board in steps with an animation. A higher window gives it back, so that the empty board can be compared. */
async function keepSize(page: Page, height: number) {
  const canvas = page.locator('canvas.board-canvas')
  const { width, height: whole } = page.viewportSize()!
  const missing = height - (await canvas.boundingBox())!.height
  if (missing !== 0) await page.setViewportSize({ width, height: Math.round(whole + missing) })
}

for (const { name, title } of LESSONS) {
  test(`goes through every step of the lesson ${name}`, async ({ board, page }) => {
    // Python waits until the empty board was seen
    let start = () => {}
    const mayStart = new Promise<void>(resolve => { start = resolve })
    await page.route(url => url.pathname.endsWith('.wasm') || url.pathname.endsWith('pyodide.asm.js') || url.pathname.endsWith('.whl'), async route => {
      await mayStart
      await route.continue()
    })
    await page.goto(`/lessons/${name}`)
    const lesson = page.getByRole('region', { name: `Lesson: ${title}` })
    await expect(lesson.getByRole('heading')).toHaveText(title)
    const frames = Number(/(\d+) frames?\./.exec(await page.getByText(/^\d+ frames?\. /).textContent() ?? '')![1])
    // On a busy computer the board can come after its text
    await expect(page.locator('.board-canvas[data-drawn]')).toBeVisible(SLOW)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(600)
    await rememberEmpty(page)
    const { height } = (await page.locator('canvas.board-canvas').boundingBox())!
    start()
    await board.ready()

    const steps = Number(/of (\d+)$/.exec((await lesson.getByText(/^Step 1 of \d+$/).textContent())!)![1])
    const titles = new Set<string>()
    for (let step = 1; step <= steps; step++) {
      await expect(lesson.getByText(`Step ${step} of ${steps}`)).toBeVisible()
      titles.add((await lesson.getByRole('heading').textContent())!)
      // Each frame says that it is done, and with how many objects
      await expect.poll(async () => (await page.getByTestId('announcer').textContent())!.match(/: done, [1-9]\d* object/g)?.length, SLOW).toBe(frames)
      let seen = await look(page)
      // The player loads with the first animation, so it can come a little later than the picture
      await expect.poll(async () => {
        await keepSize(page, height)
        seen = await look(page)
        return [seen.isStill, seen.hasSameSize]
      }, SLOW).toEqual([true, true])
      await expect.poll(() => board.touchingTexts(), `step ${step}`).toEqual([])
      if (frames === 1) expect(seen.drawn[0] + seen.drawn[1], `step ${step}`).toBeGreaterThan(150)
      else for (const drawn of seen.drawn) expect(drawn, `step ${step}`).toBeGreaterThan(100)
      await expect(page.getByTestId('run-news')).toHaveCount(0)
      if (step < steps) await lesson.getByRole('button', { name: 'Next' }).click()
    }
    expect(titles.size).toBe(steps)
    await expect(lesson.getByRole('button', { name: 'Next' })).toHaveCount(0)
    await expectNoProblems(page, name)
    // Reading a lesson does not make a board of the user
    expect(await board.stored()).toEqual([])
    await lesson.getByRole('link', { name: 'More lessons' }).click()
    await expect(page).toHaveURL(/\/lessons$/)
    await expect(page.getByRole('link', { name: new RegExp(title.replace('?', '\\?')) })).toBeVisible()
  })
}
