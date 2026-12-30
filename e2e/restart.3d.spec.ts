import { boardFile, expect, SLOW, test } from './fixtures'

/** The process for the graphics of the browser ends and starts again, as after an update of the driver. */

// Another list than in the other files, so that these tests get a browser of their own
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-process-crash-limit'] } })

test('shows the whole board again after the graphics card started again', async ({ board, page, profile }) => {
  const frames = [
    { x: -9, width: 5, height: 5, code: "draw_points([[0, 0]], color='#ff0000', size=60)" },
    { x: -2.5, width: 5, height: 5, code: "heat_map(np.arange(9).reshape(3, 3))" },
    { x: 4, width: 5, height: 5, mode: '3d' as const, code: "draw_points([[0, 0, 0]], color='#00ff00', size=60)" },
  ]
  await board.show(boardFile(frames))
  /** How much of each frame is coloured, and how bright the board is beside them. */
  const look = () => board.canvas.evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d')!
    const middle = [canvas.width / 2, canvas.height / 2]
    const coloured = [-9, -2.5, 4].map(x => {
      const { data } = ctx.getImageData(middle[0] + 50 * x + 25, middle[1] - 50, 200, 200)
      let count = 0
      for (let at = 0; at < data.length; at += 4) if (Math.max(data[at], data[at + 1], data[at + 2]) - Math.min(data[at], data[at + 1], data[at + 2]) > 60) count++
      return count
    })
    return [...coloured, 100 * ctx.getImageData(middle[0], 60, 1, 1).data[2]]
  })
  await expect.poll(async () => Math.min(...await look()), SLOW).toBeGreaterThan(500)
  const before = await look()

  const browser = await profile.browser()!.newBrowserCDPSession()
  await browser.send('Browser.crashGpuProcess')
  await page.waitForTimeout(1000)
  // Every frame looks as before, and nobody had to touch the board
  await expect.poll(async () => (await look()).every((amount, part) => amount > 0.9 * before[part] && amount < 1.1 * before[part]), SLOW).toBe(true)
  await expect(page.getByRole('alert')).toHaveCount(0)
})
