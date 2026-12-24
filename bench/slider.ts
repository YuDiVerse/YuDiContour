import { expect, type Browser } from '@playwright/test'
import { Board, boardFile } from '../e2e/fixtures.ts'
import { countResults } from './count.ts'
import { WINDOW } from './draw.ts'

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

export async function dragSlider(browser: Browser, url: string, { name, mode, code }: SliderCase): Promise<number> {
  const page = await browser.newPage({ baseURL: url, viewport: WINDOW })
  try {
    await page.addInitScript(countResults)
    await new Board(page).show(boardFile([{ mode, code, x: -4.5, y: -3.5, width: 9, height: 7, parameters: [{ name: 't1', value: 1, min: -10, max: 10, step: 0.1 }] }]))
    await expect(page.getByTestId('announcer')).toContainText('done')
    if (process.env.BENCH_PICTURES) await page.screenshot({ path: `${process.env.BENCH_PICTURES}/${name.replace(/\W+/g, '_')}.png` })
    return await page.getByRole('slider', { name: 't1', exact: true }).evaluate(async (slider: HTMLInputElement, seconds) => {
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
      const before = (globalThis as unknown as { results: number }).results
      const took = await drag(seconds * 1000)
      return ((globalThis as unknown as { results: number }).results - before) / took
    }, SECONDS)
  } finally {
    await page.close()
  }
}
