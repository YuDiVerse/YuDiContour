import { expect, type Browser } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { Board } from '../e2e/fixtures.ts'

/**
 * Drags a slider in the real app, and counts the pictures that arrive in a second. This includes the
 * way through the store, React and the drawing.
 */

export interface SliderCase { name: string; mode: '2d' | '3d'; code: string }

export const SLIDER_CASES: SliderCase[] = [
  { name: 'y = tan(t1*x)', mode: '2d', code: "plot('tan(t1*x)', -10, 10)" },
  { name: 'parametric (tan t, t1·cot t)', mode: '2d', code: "plot_parametric(lambda t: (np.tan(t), t1 * np.cos(t) / np.sin(t)), -10, 10)" },
  { name: 'y = tan(t1*x), implicit', mode: '2d', code: "plot_implicit('y - tan(t1*x)', -10, 10, -10, 10)" },
  { name: 'tan(x*y) = t1, implicit, grid 400', mode: '2d', code: "plot_implicit('tan(x*y) - t1', -10, 10, -10, 10, resolution=400)" },
  { name: 'z = sin(t1*x)*cos(y)', mode: '3d', code: "plot_surface('sin(t1*x)*cos(y)', -5, 5, -5, 5)" },
  { name: 'z = tan(x + t1*y)', mode: '3d', code: "plot_surface('tan(x + t1*y)', -5, 5, -5, 5)" },
]

/** Pictures for each second. */
export const FEWEST_UPDATES = { '2d': 20, '3d': 10 }

const SECONDS = 2
type Counting = typeof globalThis & { results: number }

/** Counts the answers of Python. Runs in the page, before the app. */
function countResults() {
  const page = globalThis as Counting
  page.results = 0
  const Original = MessageChannel
  globalThis.MessageChannel = class extends Original {
    constructor() {
      super()
      this.port1.addEventListener('message', ({ data }) => { if (data?.type === 'result') page.results++ })
    }
  }
}

/** Until phase 6 only a frame inside a 3D frame shows its plots. The user gets one with a board file. */
async function openWithInnerFrame({ page }: Board) {
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Board' }).click()
  const file = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
  const [outer] = file.frames
  file.frames.push({ ...outer, id: 'inner', parentId: outer.id, origin: [0, 0, 0], parameters: [{ name: 't1', value: 1 }] })
  await page.getByLabel('Board file').setInputFiles({ name: 'inner.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  await page.getByRole('button', { name: 'Open as a new board' }).click()
  await page.waitForTimeout(500)
  // Only the inner frame has the slider t1, so this shows which of the two was hit
  for (const [x, y] of [[525, 375], [540, 390], [510, 390], [525, 350], [500, 370], [550, 370], [470, 320]]) {
    await page.mouse.click(x, y)
    await page.waitForTimeout(300)
    if (await page.getByLabel('t1', { exact: true }).isVisible()) return
  }
  throw new Error('The inner frame cannot be selected')
}

export async function dragSlider(browser: Browser, url: string, { name, mode, code }: SliderCase): Promise<number> {
  const page = await browser.newPage({ baseURL: url, viewport: { width: 1400, height: 900 } })
  try {
    await page.addInitScript(countResults)
    const board = new Board(page)
    await board.open()
    await board.drawFrame()
    if (mode === '3d') {
      await page.getByRole('button', { name: '3D', exact: true }).click()
      await openWithInnerFrame(board)
    }
    else await page.getByRole('button', { name: '+ Add' }).click()
    await board.run(code)
    await expect(page.getByText('Code executed successfully')).toBeVisible()
    if (process.env.BENCH_PICTURES) await page.screenshot({ path: `${process.env.BENCH_PICTURES}/${name.replace(/\W+/g, '_')}.png` })
    await page.getByRole('button', { name: 'Frame Properties' }).click()
    return await page.getByLabel('t1', { exact: true }).evaluate(async (slider: HTMLInputElement, seconds) => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      // The slider has steps of 0.1, so a short way would have fewer values than pictures
      const [least, most] = [0.5, 6]
      const drag = async (duration: number) => {
        const started = performance.now()
        for (let now = started; now - started < duration; now = performance.now()) {
          const way = ((now - started) / duration) * 2
          setValue.call(slider, String(least + (most - least) * (way < 1 ? way : 2 - way)))
          slider.dispatchEvent(new Event('input', { bubbles: true }))
          await new Promise(requestAnimationFrame)
        }
        return (performance.now() - started) / 1000
      }
      await drag(700)
      const before = (globalThis as Counting).results
      const took = await drag(seconds * 1000)
      return ((globalThis as Counting).results - before) / took
    }, SECONDS)
  } finally {
    await page.close()
  }
}
