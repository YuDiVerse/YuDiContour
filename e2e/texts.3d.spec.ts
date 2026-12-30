import type { Page } from '@playwright/test'
import { EXAMPLES } from '../src/examples/examples'
import { LESSONS } from '../src/examples/lessons'
import { boardFile, expect, SLOW, test } from './fixtures'

/** Texts in space, and that no number, name, legend or text of a lesson or an example lies on another one. */

test('hides a formula behind a surface, and shows it when the camera looks from the other side', async ({ board, page }) => {
  await board.show(boardFile([{
    mode: '3d', x: -5, y: -5, width: 10, height: 10,
    code: "show_formula(r'\\rule{3em}{3em}', [0, 0, -1], color='#ff0000', side='center')\nplot_surface('0*x + 2', -5, 5, -5, 5, color='#0000ff', grid=False)",
  }]))
  await board.shows('blue', 5000, SLOW)
  await board.showsTexts(1)
  await board.shows('red', 0)

  // Down with the camera until it is below the surface
  const [x, y] = await board.at(0, 0)
  await page.mouse.click(x, y)
  await board.drag([x, y], [x, y - 250])
  await board.shows('red', 1000)
  // Beside the formula, which would move now that one sees it
  await board.drag([x + 150, y], [x + 150, y + 250])
  await board.shows('red', 0)
})

test('shows every formula in space, also when one is ready later than the other', async ({ board }) => {
  const rule = (z: number, color: string, height: number) => `show_formula(r'\\rule{3em}{${height}em}', [0, 0, ${z}], color='${color}', side='center')`
  await board.show(boardFile([{ mode: '3d', x: -5, y: -5, width: 10, height: 10, code: `${rule(2, '#ff0000', 3)}\n${rule(-2, '#0000ff', 2)}` }]))
  await board.shows('red', 1000, SLOW)
  await board.shows('blue', 1000, SLOW)
})

const SIZES = { laptop: { width: 1366, height: 768 }, phone: { width: 390, height: 844 } }

async function allDone(page: Page, frames: number) {
  await expect.poll(async () => (await page.getByTestId('announcer').textContent())!.match(/: done, [1-9]\d* object/g)?.length ?? 0, SLOW).toBeGreaterThanOrEqual(frames)
}

for (const [size, viewport] of Object.entries(SIZES)) {
  // The steps of the lessons on a laptop are in `lessons.3d.spec.ts`, which goes through them anyway
  if (size === 'phone') {
    for (const { name } of LESSONS) {
      test(`keeps the texts of the lesson ${name} apart on a phone`, async ({ board, page }) => {
        await page.setViewportSize(viewport)
        await page.goto(`/lessons/${name}`)
        const frames = Number(/(\d+) frames?\./.exec(await page.getByText(/^\d+ frames?\. /).textContent() ?? '')![1])
        const lesson = page.getByRole('region', { name: /^Lesson: / })
        const steps = Number(/of (\d+)$/.exec((await lesson.getByText(/^Step 1 of \d+$/).textContent())!)![1])
        for (let step = 1; step <= steps; step++) {
          await expect(lesson.getByText(`Step ${step} of ${steps}`)).toBeVisible()
          await allDone(page, frames)
          await expect.poll(() => board.touchingTexts(), `step ${step}`).toEqual([])
          if (step < steps) await lesson.getByRole('button', { name: 'Next' }).click()
        }
      })
    }
  }
  // Several in one test, because each test starts with an empty page
  for (const part of [0, 1, 2]) {
    test(`keeps the texts of the examples apart on a ${size}, part ${part + 1}`, async ({ board, page }) => {
      test.setTimeout(120_000)
      await page.setViewportSize(viewport)
      for (const { name } of EXAMPLES.filter((_, index) => index % 3 === part)) {
        await page.goto(`/examples/${name}`)
        await allDone(page, 1)
        await expect.poll(() => board.touchingTexts(), name).toEqual([])
      }
    })
  }
}
