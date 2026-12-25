import { test, expect } from './fixtures'

const LINES = `
plot('tan(x)', -5, 5, color='#ff0000')
plot('floor(2*x)/2', -5, 5, color='#ffff00')
plot('abs(sin(6*x))+1', -5, 5, color='#00ff00')
plot_parametric('2*cos(3*t)', '2*sin(2*t)', 0, 2*np.pi, color='#ff00ff')
plot_implicit('x**2 + y**2 - 2', -3, 3, -3, 3, color='#00ffff80')
`

/** Every sign, big points, and small ones with a colour each. */
const POINTS = `
import numpy as np
scatter([-4, -3, -2, -1, 0, 1]*3, [3]*6 + [2]*6 + [1]*6, group=['a', 'b', 'c', 'd', 'e', 'f']*3, size=24)
t = np.linspace(0, 1, 60)
scatter(np.tile(6*t - 5, 8), np.repeat(np.linspace(-2.5, 0, 8), 60), value=np.tile(t, 8), size=9)
scatter([1.5, 1.5], [0, 1], color='#ff0000', size=20)
`

for (const [what, code, least] of [['curves', LINES, 3000], ['points', POINTS, 3000]] as const) test(`draws the same ${what} with WebGL as with strokes`, async ({ board, page }) => {
  // WebGL works with the processor here, which the app refuses because strokes are faster then
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      const isForLines = type === 'webgl2' && options !== undefined && 'failIfMajorPerformanceCaveat' in options
      if (isForLines && sessionStorage.getItem('strokes')) return null
      if (isForLines) Object.assign(globalThis, { hasLineLayer: true })
      return getContext.call(this, type as '2d', isForLines ? { ...options, failIfMajorPerformanceCaveat: false } : options) as never
    }
  })
  const hasLineLayer = () => page.evaluate(() => 'hasLineLayer' in globalThis)
  const picture = () => board.canvas.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())

  await board.open()
  await board.drawFrame()
  await board.run(code)
  await expect.poll(async () => (await board.drawnIn('red')).count).toBeGreaterThan(200)
  await board.saved()
  await page.mouse.click(...await board.at(-8, -5))
  await page.waitForTimeout(300)
  expect(await hasLineLayer()).toBe(true)
  const withWebgl = await picture()

  await page.evaluate(() => sessionStorage.setItem('strokes', '1'))
  await page.reload()
  await expect.poll(async () => (await board.drawnIn('red')).count, { timeout: 45_000 }).toBeGreaterThan(200)
  await page.mouse.click(...await board.at(-8, -5))
  await page.waitForTimeout(300)
  expect(await hasLineLayer()).toBe(false)
  const result = await page.evaluate(async pictures => {
    const [a, b] = await Promise.all(pictures.map(async url => {
      const image = new Image()
      image.src = url
      await image.decode()
      const { width, height } = image
      const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!
      ctx.drawImage(image, 0, 0)
      return ctx.getImageData(0, 0, width, height).data
    }))
    // The light of all pixels together, and how many pixels are clearly different
    const differs = (at: number) => Math.max(...[0, 1, 2].map(one => Math.abs(a[at + one] - b[at + one])))
    let [coloured, different, light] = [0, 0, [0, 0]]
    for (let at = 0; at < a.length; at += 4) {
      light = [light[0] + a[at] + a[at + 1] + a[at + 2], light[1] + b[at] + b[at + 1] + b[at + 2]]
      if (Math.max(b[at], b[at + 1], b[at + 2]) - Math.min(b[at], b[at + 1], b[at + 2]) > 150) coloured++
      if (differs(at) > 90) different++
    }
    return { coloured, different, light: light[0] / light[1] }
  }, [withWebgl, await picture()])
  expect(result.coloured).toBeGreaterThan(least)
  expect(result.different / result.coloured).toBeLessThan(0.02)
  expect(Math.abs(result.light - 1)).toBeLessThan(0.002)
})
