import { expect, type Browser, type Page } from '@playwright/test'
import { Board, boardFile } from '../e2e/fixtures.ts'
import type { Coordinates } from '../src/core/board/schema.ts'
import { countResults, resultsOf } from './count.ts'

/**
 * Moves the board or a vector, turns 3D frames or plays an animation in the real app, and measures the time between two pictures. The browser runs without
 * its limit of 60 pictures a second, so the time contains the work of the page and of the graphics card.
 */

export interface DrawCase {
  name: string
  /** Milliseconds for one picture. */
  target: number
  frames: BenchFrame[]
  /** `turn` turns every frame for each picture. `drag` moves the tip of a vector, which is in the middle of the first frame. `play` plays the animation. */
  move: 'pan' | 'zoom' | 'turn' | 'drag' | 'play'
  /** At least so many points must be in the picture. */
  points: number
}

interface BenchFrame { x: number; y: number; size: number; code: string; mode?: '3d'; coordinates?: Coordinates }

/** Two triangles for each cell, so 224 cells across are 100,352 triangles. */
const surface = (resolution: number, more = '') => `plot_surface('sin(x)*cos(y)', -5, 5, -5, 5, resolution=${resolution}${more})`

const CURVES = [
  "plot('sin(x)', -5, 5, color='#ef4444')",
  "plot('tan(x)', -5, 5, color='#10b981')",
  "plot('x**2 / 4 - 1', -5, 5, color='#f59e0b')",
  "plot_parametric('2*cos(3*t)', '2*sin(2*t)', 0, 2*np.pi, color='#8b5cf6')",
  "plot_implicit('x**2 + y**2 - 1.5', -2, 2, -2, 2, color='#06b6d4', resolution=100)",
]

/** Each formula is another one, and each looks for a free side of its point. */
const formulas = (count: number, height: string) => `for k in range(${count}):
    x, y = 0.8*(k % 10) - 3.8, 1.4*(k // 10 % 5) - 2.6
    show_formula(rf'\\frac{{x_{{{k}}}^2}}{{\\sqrt{{{k} + 2}}}} = {k}', [x, y${height}], size=13, side='free')`

/** Formulas in which signs move, come, go and change their outline. */
const changing = (count: number, place: string) => `ways = []
for k in range(${count}):
    at = [${place}]
    ways.append(show_formula(rf'a_{{{k}}} + b^2 = c', at).to(show_formula(rf'b^2 = c - a_{{{k}}}', at)))`

const CLOUD = 'x, y, z = np.random.default_rng(1).normal(size=(3, 100_000))'

export const DRAW_CASES: DrawCase[] = [
  {
    name: 'pan 20 frames with 100 curves', target: 16, move: 'pan', points: 20_000,
    frames: Array.from({ length: 20 }, (_, index) => ({
      x: -13 + 5 * (index % 5), y: 4 - 4.2 * Math.floor(index / 5), size: 4, code: CURVES.join('\n'),
    })),
  },
  {
    name: 'zoom on an implicit curve', target: 16, move: 'zoom', points: 25_000,
    frames: [{ x: -10, y: -8, size: 16, code: "plot_implicit('sin(x*y)', -10, 10, -10, 10, resolution=400)" }],
  },
  {
    name: 'turn a surface with 100,000 triangles', target: 16, move: 'turn', points: 225 ** 2,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: surface(224) }],
  },
  {
    name: 'turn 4 frames with 100,000 triangles', target: 16, move: 'turn', points: 4 * 113 ** 2,
    frames: [[-8.5, 0.2], [0.2, 0.2], [-8.5, -8.5], [0.2, -8.5]].map(([x, y]) => ({ x, y, size: 8.3, mode: '3d', code: surface(112) })),
  },
  {
    name: 'turn 100,000 transparent triangles', target: 16, move: 'turn', points: 225 ** 2,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: surface(224, ", color='#3b82f680'") }],
  },
  {
    name: 'pan 4 frames with 14,400 arrows', target: 16, move: 'pan', points: 4 * 2 * 3600,
    frames: [[-8.5, 0.2], [0.2, 0.2], [-8.5, -8.5], [0.2, -8.5]].map(([x, y]) => ({
      x, y, size: 8.3, code: "plot_field(['-y', 'x + 0.1'], -4, 4, -4, 4, count=60)",
    })),
  },
  {
    name: 'pan 4 frames with 800 rectangles', target: 16, move: 'pan', points: 4 * 4 * 200,
    frames: [[-8.5, 0.2], [0.2, 0.2], [-8.5, -8.5], [0.2, -8.5]].map(([x, y]) => ({ x, y, size: 8.3, code: "plot_riemann('sin(x)', -4, 4, 200)" })),
  },
  {
    name: 'turn 1,728 arrows in 3D', target: 16, move: 'turn', points: 2 * 1728,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: "plot_field(['-y', 'x + 0.1', 'z/3'], -4, 4, -4, 4, count=12, z=[-4, 4])" }],
  },
  {
    name: 'turn 3,600 columns', target: 16, move: 'turn', points: 4 * 3600,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: "plot_columns('9 - x**2 - y**2', -2, 2, -2, 2, count=60)" }],
  },
  {
    name: 'pan 100,000 points', target: 16, move: 'pan', points: 100_000,
    frames: [{ x: -13, y: -8.5, size: 17, code: `${CLOUD}\nscatter(3*x, 3*y, value=x*y)` }],
  },
  {
    name: 'zoom on 100,000 points with signs', target: 16, move: 'zoom', points: 100_000,
    frames: [{ x: -13, y: -8.5, size: 17, code: `${CLOUD}\nscatter(3*x, 3*y, group=np.arange(100_000) % 6)` }],
  },
  {
    name: 'turn 100,000 points in 3D', target: 16, move: 'turn', points: 100_000,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: `${CLOUD}\nscatter(2*x, 2*y, 2*z, group=np.arange(100_000) % 6)` }],
  },
  {
    name: 'pan 200 formulas', target: 16, move: 'pan', points: 200,
    frames: [[-8.5, 0.2], [0.2, 0.2], [-8.5, -8.5], [0.2, -8.5]].map(([x, y]) => ({ x, y, size: 8.3, code: formulas(50, '') })),
  },
  {
    name: 'pan 4 frames with bent grids', target: 16, move: 'pan', points: 1000,
    frames: ([[-8.5, 0.2, { type: 'polar' }], [0.2, 0.2, { type: 'logarithmic', x: true, y: true, base: 10 }], [-8.5, -8.5, { type: 'own', x: 'u + sin(v)/2', y: 'v + sin(u)/2', u: [-4, 4], v: [-4, 4] }], [0.2, -8.5, { type: 'own', x: 'u*cos(v)', y: 'u*sin(v)', u: [0, 4], v: [0, 6] }]] as [number, number, Coordinates][])
      .map(([x, y, coordinates]) => ({ x, y, size: 8.3, coordinates, code: "plot_parametric('2 + cos(5*t)', 't', 0.1, 6)" })),
  },
  {
    name: 'zoom on 200 formulas', target: 16, move: 'zoom', points: 200,
    frames: [[-8.5, 0.2], [0.2, 0.2], [-8.5, -8.5], [0.2, -8.5]].map(([x, y]) => ({ x, y, size: 8.3, code: formulas(50, '') })),
  },
  {
    name: 'turn 200 formulas in 3D', target: 16, move: 'turn', points: 200,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: `${surface(60, ", color='#3b82f680'")}\n${formulas(200, ', k // 50 - 1.5')}` }],
  },
  {
    name: 'drag a vector among 100 curves', target: 16, move: 'drag', points: 20_000,
    frames: [{ x: -8, y: -8, size: 16, code: 'draw([-2, 0], start=[2, 0])\nfor k in range(100):\n    plot(lambda x: np.sin(x + k/16) + k/16 - 3, -8, 8)' }],
  },
  {
    name: 'drag a vector beside 100,000 triangles', target: 16, move: 'drag', points: 225 ** 2,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: "draw([-2, 0, 0], start=[2, 0, 0])\nplot_surface('sin(x)*cos(y) - 2', -5, 5, -5, 5, resolution=224)" }],
  },
  // Longer than the measurement, so that everything moves in each picture
  {
    name: 'play 100 moving objects', target: 16, move: 'play', points: 100,
    frames: [{ x: -8, y: -8, size: 16, code: `things = []
for k in range(100):
    x, y = 1.4*(k % 10) - 6.5, 1.4*(k // 10) - 6.5
    kinds = [lambda: draw([x + 1, y + 0.5], start=[x, y]), lambda: draw_circle([x, y], 0.5), lambda: draw_points([[x, y], [x + 1, y], [x, y + 1]]), lambda: show_formula(rf'x_{{{k}}}^2', [x, y])]
    with drawing() as one:
        kinds[k % 4]()
    things.append(one)
play(*[one.rotate(6) if k % 2 else one.move([1, 1]) for k, one in enumerate(things)], *[one.color('#ef4444') for one in things], time=10)` }],
  },
  {
    name: 'play a surface with 20,000 triangles', target: 16, move: 'play', points: 101 ** 2,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: `s = ${surface(100)}\nplay(s.to(plot_surface('x*y/6', -5, 5, -5, 5, resolution=100)), time=10)` }],
  },
  {
    name: 'play 100 changing curves', target: 16, move: 'play', points: 20_000,
    frames: [{ x: -8, y: -8, size: 16, code: `ways = []
for k in range(100):
    p = plot(lambda x: np.sin(x + k/16) + k/16 - 3, -8, 8)
    ways.append(p.to(plot(lambda x: np.cos(2*x + k/16) + k/16 - 3, -8, 8)))
play(*ways, time=10)` }],
  },
  {
    name: 'play 100 formulas that become others', target: 16, move: 'play', points: 100,
    frames: [{ x: -8, y: -8, size: 16, code: `${changing(100, '1.5*(k % 10) - 6.7, 1.5*(k // 10) - 6.7')}\nplay(*ways, time=10)` }],
  },
  {
    name: 'play 50 changing formulas in 3D', target: 16, move: 'play', points: 50,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: `${surface(60)}\n${changing(50, '1.6*(k % 5) - 3.2, 1.6*(k // 5 % 5) - 3.2, k // 25 + 1.2')}\nplay(*ways, time=10)` }],
  },
  {
    name: 'play a space with 100 curves', target: 16, move: 'play', points: 20_000,
    frames: [{ x: -8, y: -8, size: 16, code: 'for k in range(100):\n    plot(lambda x: np.sin(x + k/16) + k/16 - 3, -8, 8)\nplay(space.to([[1, -1], [1, 1]]), time=10)' }],
  },
  {
    name: 'play a view with 100 curves', target: 16, move: 'play', points: 20_000,
    frames: [{ x: -8, y: -8, size: 16, code: 'for k in range(100):\n    plot(lambda x: np.sin(x + k/16) + k/16 - 3, -8, 8)\nplay(view.to([2, 1], zoom=3), time=10)' }],
  },
  {
    name: 'play axes that become round', target: 16, move: 'play', points: 5000,
    frames: [{ x: -8, y: -8, size: 16, coordinates: { type: 'polar' }, code: "for k in range(20):\n    plot(lambda a: 2 + k/8 + np.cos(5*a + k/10), 0, 6.28)\nplay(space.bend(), time=10)" }],
  },
  {
    name: 'play a camera around 100,000 triangles', target: 16, move: 'play', points: 225 ** 2,
    frames: [{ x: -8, y: -8, size: 16, mode: '3d', code: `${surface(224)}\nplay(camera.turn(2*np.pi), time=10)` }],
  },
]

async function openBench(page: Page, frames: BenchFrame[]): Promise<number> {
  await page.addInitScript(countResults)
  await new Board(page).show(boardFile(frames.map(({ size, ...frame }) => ({ ...frame, width: size, height: size }))))
  await expect.poll(async () => (await resultsOf(page)).results, { timeout: 30_000 }).toBeGreaterThanOrEqual(frames.length)
  await page.waitForTimeout(500)
  return (await resultsOf(page)).points
}

/** The board has 1411 by 900 pixels in this window, beside the panel and below the bar. */
export const WINDOW = { width: 2075, height: 964 }

export interface DrawTime { median: number; slow: number; pictures: number }

const SECONDS = 2.5

export async function measureDrawing(browser: Browser, url: string, { name, frames, move, points }: DrawCase): Promise<DrawTime> {
  const page = await browser.newPage({ baseURL: url, viewport: WINDOW, deviceScaleFactor: 2 })
  try {
    const drawn = await openBench(page, frames)
    if (drawn < points) throw new Error(`${name} has only ${drawn} points instead of ${points}`)
    const locator = page.locator('canvas.board-canvas')
    const box = (await locator.boundingBox())!
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    // Beside the frames, so that the board moves
    const centers = frames.map(({ x, y, size }) => ({ x: middle.x + 50 * (x + size / 2), y: middle.y - 50 * (y + size / 2) }))
    const start = move === 'pan' ? { x: box.x + box.width - 20, y: middle.y } : move === 'drag' ? centers[0] : middle
    await page.mouse.move(start.x, start.y)
    const isHeld = move === 'pan' || move === 'drag'
    if (isHeld) await page.mouse.down()
    // It plays by itself after the run. This first time is the slowest, because every colour of a formula is new
    if (move === 'play') await page.getByRole('region', { name: 'Animation' }).getByRole('button', { name: 'Pause', exact: true }).waitFor()
    const times = await locator.evaluate(async (canvas: HTMLCanvasElement, { move, start, centers, seconds }) => {
      // A picture is there when the app has drawn a line on its canvas
      let drawings = 0
      const stroke = CanvasRenderingContext2D.prototype.stroke
      CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, ...path: unknown[]) {
        if (this.canvas === canvas) drawings++
        return stroke.apply(this, path as [Path2D])
      }
      // The graphics card works later than the page. Copying the picture there and reading one pixel waits for it.
      // Reading the canvas itself would make the browser draw it with the processor from then on
      const gl = document.createElement('canvas').getContext('webgl2')!
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
      const finish = () => {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      }

      // The browser knows no pointer behind these events
      canvas.setPointerCapture = () => {}
      const point = (type: string, x: number, y: number) =>
        canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true }))
      const times: number[] = []
      const begin = performance.now()
      for (let started = begin; started - begin < seconds * 1000; started = performance.now()) {
        const angle = (started - begin) / 400
        const before = drawings
        if (move === 'pan' || move === 'drag') {
          point('pointermove', start.x + 120 * Math.sin(angle), start.y + 90 * Math.sin(0.7 * angle))
        } else if (move === 'turn') {
          for (const { x, y } of centers) {
            point('pointerdown', x, y)
            point('pointermove', x + 4, y + 3 * Math.sin(angle))
            point('pointerup', x + 4, y + 3 * Math.sin(angle))
          }
        } else if (move === 'zoom') {
          canvas.dispatchEvent(new WheelEvent('wheel', { clientX: start.x, clientY: start.y, deltaY: 40 * Math.cos(angle), bubbles: true, cancelable: true }))
        }
        do await new Promise(requestAnimationFrame)
        while (drawings === before && performance.now() - started < 1000)
        finish()
        times.push(performance.now() - started)
      }
      CanvasRenderingContext2D.prototype.stroke = stroke
      return times
    }, { move, start, centers, seconds: SECONDS })
    if (move === 'drag') await page.mouse.move(start.x + 100, start.y + 50)
    if (isHeld) await page.mouse.up()
    // Otherwise the frame has moved, and not the vector
    if (move === 'drag') await expect.poll(async () => (await new Board(page).frames())[0].code, 'the code of the vector').not.toContain(frames[0].code)
    if (process.env.BENCH_PICTURES) await page.screenshot({ path: `${process.env.BENCH_PICTURES}/${name.replace(/\W+/g, '_')}.png` })
    const sorted = times.slice(5).sort((a, b) => a - b)
    return { median: sorted[sorted.length >> 1], slow: sorted[Math.floor(0.95 * sorted.length)], pictures: sorted.length }
  } finally {
    await page.close()
  }
}
