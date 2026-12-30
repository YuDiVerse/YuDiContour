import { boardFile, expect, SLOW, test } from './fixtures'

test('a moment in 3D has the same picture after every way to it', async ({ board, page }) => {
  await board.show(boardFile([{
    mode: '3d', width: 10,
    code: "s = plot_surface(lambda x, y: x*y/3, -3, 3, -3, 3)\nwith drawing() as d:\n    fill_determinant([[1, 0, 0], [0, 1, 0], [0, 0, 1]], '#3b82f655')\nplay(s.to(plot_surface(lambda x, y: np.sin(x)*np.cos(y), -3, 3, -3, 3)), d.move([0, 0, 2]), time=2)\nplay(s.opacity(0.3), d.rotate(1), d.scale(1.5), time=2)\nplay(fade_out(d))",
  }]))
  const time = page.getByRole('slider', { name: 'Time' })
  await expect(time).toBeVisible(SLOW)
  /** The board when nothing moves any more. */
  const picture = async () => {
    await board.textsAtRest(SLOW)
    return board.canvas.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  }
  const go = async (to: number) => { await time.fill(String(to)); return picture() }
  await expect.poll(async () => (await page.getByText('Loading the 3D view').count()), SLOW).toBe(0)
  await go(0)
  const forwards = await go(3)
  await go(5)
  const backwards = await go(3)
  await go(1)
  expect(await go(3)).toBe(forwards)
  expect(backwards).toBe(forwards)
  expect(await go(1)).not.toBe(forwards)
})
