import { expect, type Browser } from '@playwright/test'
import { Board, boardFile } from '../e2e/fixtures.ts'
import type { Coordinates } from '../src/core/board/schema.ts'
import { countResults } from './count.ts'
import { WINDOW } from './draw.ts'
import { keepAsking, openHelp } from './help.ts'

/**
 * Drags a slider in the real app, and counts the pictures that arrive in a second. This includes the
 * way through the store, React and the drawing.
 */

export interface SliderCase { name: string; mode: '2d' | '3d'; code: string; coordinates?: Coordinates; /** The editor asks Python for names all the time. */ isAsking?: true }

export const SLIDER_CASES: SliderCase[] = [
  { name: 'y = tan(t1*x)', mode: '2d', code: "plot('tan(t1*x)', -10, 10)" },
  { name: 'parametric (tan t, t1·cot t)', mode: '2d', code: "plot_parametric(lambda t: (np.tan(t), t1 * np.cos(t) / np.sin(t)), -10, 10)" },
  { name: 'y = tan(t1*x), implicit', mode: '2d', code: "plot_implicit('y - tan(t1*x)', -10, 10, -10, 10)" },
  { name: 'tan(x*y) = t1, implicit, grid 400', mode: '2d', code: "plot_implicit('tan(x*y) - t1', -10, 10, -10, 10, resolution=400)" },
  // The time of the change has to be from 0 to 1, and the slider goes to 6
  { name: 'the grid of a matrix changes', mode: '2d', code: 'draw_map([[2, 1], [1, 3]], t1 / 6)' },
  { name: 'field of 900 arrows', mode: '2d', code: "plot_field(['-t1*y', 'x'], -10, 10, -10, 10, count=30)" },
  { name: "slopes of y' = t1*sin(x*y)", mode: '2d', code: "plot_slopes('t1*sin(x*y)', -10, 10, -10, 10, count=30)" },
  { name: 'level curves of x**2 + t1*y**2', mode: '2d', code: "plot_levels('x**2 + t1*y**2', -10, 10, -10, 10)" },
  { name: '200 rectangles under sin(t1*x)', mode: '2d', code: "plot_riemann('sin(t1*x)', 0, 6, 200)" },
  { name: '900 columns under sin(t1*x)*cos(y)', mode: '3d', code: "plot_columns('sin(t1*x)*cos(y) + 1', -3, 3, -3, 3, count=30)" },
  { name: '3D field of 1,000 arrows', mode: '3d', code: "plot_field(['-t1*y', 'x', 'z'], -4, 4, -4, 4, count=10, z=[-4, 4])" },
  { name: 'z = sin(t1*x)*cos(y)', mode: '3d', code: "plot_surface('sin(t1*x)*cos(y)', -5, 5, -5, 5)" },
  { name: 'z = tan(x + t1*y)', mode: '3d', code: "plot_surface('tan(x + t1*y)', -5, 5, -5, 5)" },
  { name: 'polar r = tan(t1*theta)', mode: '2d', coordinates: { type: 'polar' }, code: "plot('tan(t1*theta)', 0, 2*np.pi)" },
  // Python calculates the grid again too
  { name: 'own mapping with t1 in it', mode: '2d', coordinates: { type: 'own', x: 'u + sin(t1*v)/2', y: 'v', u: [-5, 5], v: [-5, 5] }, code: "plot('tan(u)', -5, 5)" },
  { name: 'spherical r = 2 + sin(t1*phi)', mode: '3d', coordinates: { type: 'spherical' }, code: "plot_surface('2 + sin(t1*phi)', 0, 2*np.pi, 0, np.pi)" },
  { name: 'y = tan(t1*x), and names', mode: '2d', code: "plot('tan(t1*x)', -10, 10)\n", isAsking: true },
  { name: 'z = tan(x + t1*y), and names', mode: '3d', code: "plot_surface('tan(x + t1*y)', -5, 5, -5, 5)\n", isAsking: true },
]

/** Pictures for each second. */
export const FEWEST_UPDATES = { '2d': 20, '3d': 10 }

const SECONDS = 2

export async function dragSlider(browser: Browser, url: string, { name, mode, code, coordinates, isAsking }: SliderCase): Promise<number> {
  const page = await browser.newPage({ baseURL: url, viewport: WINDOW })
  try {
    await page.addInitScript(countResults)
    const board = new Board(page)
    await board.show(boardFile([{ mode, code, coordinates, x: -4.5, y: -3.5, width: 9, height: 7, parameters: [{ name: 't1', value: 1, min: -10, max: 10, step: 0.1 }] }]))
    await expect(page.getByTestId('announcer')).toContainText('done')
    if (process.env.BENCH_PICTURES) await page.screenshot({ path: `${process.env.BENCH_PICTURES}/${name.replace(/\W+/g, '_')}.png` })
    if (isAsking) await openHelp(board, page)
    let isOver = false
    const asking = isAsking ? keepAsking(page, () => isOver) : null
    const updates = await page.getByRole('slider', { name: 't1', exact: true }).evaluate(async (slider: HTMLInputElement, seconds) => {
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
    isOver = true
    const lists = await asking
    if (lists !== null && lists < 5) throw new Error(`Only ${lists} lists of names while the slider moved`)
    return updates
  } finally {
    await page.close()
  }
}
